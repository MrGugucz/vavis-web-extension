use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;
use vavis_web_extension::data::VavisData;
use vavis_web_extension::engine::runtime::*;
use vavis_web_extension::engine::state::*;

fn mini() -> Arc<VavisData> {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/mini_vavis");
    Arc::new(VavisData::load(&dir).expect("mini data"))
}

fn kind(snap: &str) -> (String, String) {
    let v: serde_json::Value = serde_json::from_str(snap).unwrap();
    (v["phase"].as_str().unwrap_or("").to_string(), v["activeScreen"]["kind"].as_str().unwrap_or("").to_string())
}

#[tokio::test(start_paused = true)]
async fn load_route_produces_snapshot_and_rotates() {
    let h = Engine::spawn(Some(mini()));
    let mut rx = h.snapshots.clone();
    h.send(EngineMsg::Action(Action::SetSource { value: DataSource::Sim }));
    h.send(EngineMsg::Action(Action::LoadRoute { number: "1".into(), variant_id: None }));
    tokio::time::timeout(Duration::from_secs(1), async {
        loop {
            rx.changed().await.unwrap();
            if kind(&rx.borrow_and_update()).0 == "atOrigin" {
                break;
            }
        }
    })
    .await
    .expect("snímek atOrigin do 1 s");
    let first = kind(&rx.borrow()).1;
    tokio::time::sleep(Duration::from_millis(10_000)).await;
    let later = kind(&rx.borrow()).1;
    assert_ne!(first, later, "obrazovka se po 10 s nezměnila");
}

#[tokio::test(start_paused = true)]
async fn client_count_lands_in_snapshot() {
    let h = Engine::spawn(None);
    let mut rx = h.snapshots.clone();
    h.send(EngineMsg::ClientCount(3));
    tokio::time::timeout(Duration::from_secs(1), async {
        loop {
            rx.changed().await.unwrap();
            let v: serde_json::Value = serde_json::from_str(&rx.borrow_and_update()).unwrap();
            if v["clients"] == 3 {
                break;
            }
        }
    })
    .await
    .expect("clients=3");
}
