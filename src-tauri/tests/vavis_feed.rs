use futures_util::SinkExt;
use std::path::PathBuf;
use std::time::Duration;
use tokio::net::TcpListener;
use tokio_tungstenite::tungstenite::Message;
use vavis_web_extension::engine::runtime::{Engine, EngineHandle, EngineMsg};
use vavis_web_extension::engine::state::{Action, DataSource};
use vavis_web_extension::feed::*;
use vavis_web_extension::vavis_feed::*;

fn fixture() -> String {
    std::fs::read_to_string(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/traindata.xml")).unwrap()
}

fn parsed() -> ParsedFeed {
    parse_train_info_xml(&fixture()).unwrap()
}

#[test]
fn fallback_rules() {
    let f = parsed();
    // bez nedávného WS (VAVIS.exe zavřený) nikdy – soubor zůstává z minula
    assert!(!accept_fallback(false, None, &f));
    let key = feed_route_key(&f);
    assert!(!accept_fallback(false, Some(&key), &f));
    assert!(!accept_fallback(true, None, &f));
    assert!(!accept_fallback(true, Some("879|a,b"), &f));
    assert!(accept_fallback(true, Some(&key), &f));
    let mut bad = f.clone();
    bad.status = FeedStatus::NoTrainSelected;
    assert!(!accept_fallback(true, Some(&key), &bad));
}

#[test]
fn first_search_hides_unavailable_for_twenty_seconds() {
    use vavis_web_extension::vavis_feed::{report_unavailable, FIRST_SEARCH_MS};
    assert!(!report_unavailable(false, 0));
    assert!(!report_unavailable(false, u128::from(FIRST_SEARCH_MS) - 1));
    assert!(report_unavailable(false, u128::from(FIRST_SEARCH_MS)));
    // po prvním spojení už hned
    assert!(report_unavailable(true, 0));
}

async fn wait_for(h: &EngineHandle, secs: u64, what: &str, pred: impl Fn(&serde_json::Value) -> bool) {
    let mut rx = h.snapshots.clone();
    tokio::time::timeout(Duration::from_secs(secs), async {
        loop {
            {
                let v: serde_json::Value = serde_json::from_str(&rx.borrow_and_update()).unwrap();
                if pred(&v) {
                    return;
                }
            }
            rx.changed().await.unwrap();
        }
    })
    .await
    .unwrap_or_else(|_| panic!("nedočkal jsem se: {what}"));
}

#[tokio::test(flavor = "multi_thread")]
async fn ws_feed_reaches_engine_and_reconnects() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let (conn_tx, mut conn_rx) = tokio::sync::mpsc::unbounded_channel::<()>();
    let xml = fixture();
    tokio::spawn(async move {
        loop {
            let (sock, _) = listener.accept().await.unwrap();
            let _ = conn_tx.send(());
            let mut ws = tokio_tungstenite::accept_async(sock).await.unwrap();
            ws.send(Message::Text(xml.clone().into())).await.unwrap();
            tokio::time::sleep(Duration::from_millis(300)).await;
            let _ = ws.close(None).await;
        }
    });
    let h = Engine::spawn(None);
    h.send(EngineMsg::Action(Action::SetSource { value: DataSource::Hybrid }));
    let _feed = VavisFeed::spawn(format!("ws://127.0.0.1:{port}/ws"), None, h.clone());
    wait_for(&h, 3, "vlak 879", |v| v["route"]["number"] == "879").await;
    conn_rx.recv().await.unwrap();
    wait_for(&h, 3, "disconnected", |v| v["wsStatus"] == "disconnected").await;
    tokio::time::timeout(Duration::from_millis(5_500), conn_rx.recv()).await.expect("nový pokus do 5,5 s");
}

#[tokio::test(flavor = "multi_thread")]
async fn stale_traindata_is_ignored_when_vavis_is_not_running() {
    // VAVIS.exe neběží (port zavřený), traindata.xml zůstal z minula → žádný starý vlak
    let port = { std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port() };
    let h = Engine::spawn(None);
    h.send(EngineMsg::Action(Action::SetSource { value: DataSource::Hybrid }));
    let _feed = VavisFeed::spawn(
        format!("ws://127.0.0.1:{port}/ws"),
        Some(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/traindata.xml")),
        h.clone(),
    );
    tokio::time::sleep(Duration::from_millis(1_500)).await;
    let v: serde_json::Value = serde_json::from_str(&h.latest()).unwrap();
    assert!(v["route"].is_null(), "starý vlak ze souboru: {}", v["route"]["number"]);
    // během prvního hledání se nehlásí „nedostupný“
    assert_eq!(v["wsStatus"], "connecting");
}
