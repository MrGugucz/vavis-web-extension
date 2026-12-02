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
    assert!(accept_fallback(false, None, &f));
    assert!(!accept_fallback(true, Some("879|a,b"), &f));
    let key = feed_route_key(&f);
    assert!(accept_fallback(true, Some(&key), &f));
    let mut bad = f.clone();
    bad.status = FeedStatus::NoTrainSelected;
    assert!(!accept_fallback(true, Some(&key), &bad));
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
async fn traindata_path_set_later_is_used() {
    // VAVIS.exe neběží (port zavřený) a složka VAVIS se vybere až v Nastavení
    let port = { std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port() };
    let h = Engine::spawn(None);
    h.send(EngineMsg::Action(Action::SetSource { value: DataSource::Hybrid }));
    let feed = VavisFeed::spawn(format!("ws://127.0.0.1:{port}/ws"), None, h.clone());
    tokio::time::sleep(Duration::from_millis(400)).await;
    feed.set_traindata_path(Some(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/traindata.xml")));
    wait_for(&h, 2, "vlak 879 ze záložního souboru", |v| v["route"]["number"] == "879").await;
}
