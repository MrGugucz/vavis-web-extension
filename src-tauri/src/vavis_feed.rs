//! Feed z VAVIS.exe: WebSocket (ws://localhost:5000/ws) + záložní soubor traindata.xml.
//! Port efektu z `vavis2.3/src/components/vavis/useVavisEngine.ts`.
use crate::engine::runtime::{EngineHandle, EngineMsg};
use crate::engine::state::WsStatus;
use crate::feed::{feed_route_key, parse_train_info_xml, FeedStatus, ParsedFeed};
use futures_util::StreamExt;
use std::path::PathBuf;
use std::time::Duration;
use tokio::sync::watch;
use tokio_tungstenite::tungstenite::Message;

pub const RECONNECT_MS: u64 = 5_000;

/// Smí se použít záložní soubor? Jakmile WS doručil vlak, jen tentýž vlak
/// (VAVIS.exe během hlášení WS na chvíli vypíná – nesmí probliknout cizí vlak).
pub fn accept_fallback(ws_got_train: bool, current_route_key: Option<&str>, feed: &ParsedFeed) -> bool {
    match (ws_got_train, current_route_key) {
        (true, Some(key)) => feed.status == FeedStatus::Ok && !feed.route.is_empty() && feed_route_key(feed) == key,
        _ => true,
    }
}

#[derive(Clone)]
pub struct FeedHandle {
    url: watch::Sender<String>,
    traindata: watch::Sender<Option<PathBuf>>,
}

impl FeedHandle {
    pub fn set_url(&self, url: String) {
        self.url.send_replace(url);
    }

    /// Nová cesta k záložnímu `traindata.xml` (po změně složky VAVIS v Nastavení).
    pub fn set_traindata_path(&self, path: Option<PathBuf>) {
        self.traindata.send_replace(path);
    }
}

pub struct VavisFeed;

fn route_key_of(engine: &EngineHandle) -> Option<String> {
    let v: serde_json::Value = serde_json::from_str(&engine.latest()).ok()?;
    v.get("routeKey")?.as_str().map(String::from)
}

async fn read_fallback(path: &Option<PathBuf>, ws_got_train: bool, engine: &EngineHandle) {
    let Some(p) = path else { return };
    let Ok(bytes) = tokio::fs::read(p).await else { return };
    let Some(feed) = parse_train_info_xml(&String::from_utf8_lossy(&bytes)) else { return };
    if accept_fallback(ws_got_train, route_key_of(engine).as_deref(), &feed) {
        engine.send(EngineMsg::Feed(feed));
    }
}

impl VavisFeed {
    pub fn spawn(ws_url: String, traindata_path: Option<PathBuf>, engine: EngineHandle) -> FeedHandle {
        let (url_tx, mut url_rx) = watch::channel(ws_url);
        let (td_tx, mut td_rx) = watch::channel(traindata_path);
        tokio::spawn(async move {
            let mut ws_got_train = false;
            loop {
                let url = url_rx.borrow_and_update().clone();
                engine.send(EngineMsg::FeedStatus(WsStatus::Connecting));
                let conn = tokio::time::timeout(Duration::from_millis(RECONNECT_MS), tokio_tungstenite::connect_async(url.as_str())).await;
                match conn {
                    Ok(Ok((mut ws, _))) => {
                        engine.send(EngineMsg::FeedStatus(WsStatus::Connected));
                        loop {
                            tokio::select! {
                                m = ws.next() => match m {
                                    Some(Ok(Message::Text(t))) => {
                                        ws_got_train = true;
                                        if let Some(f) = parse_train_info_xml(t.as_str()) {
                                            engine.send(EngineMsg::Feed(f));
                                        }
                                    }
                                    Some(Ok(Message::Binary(b))) => {
                                        ws_got_train = true;
                                        if let Some(f) = parse_train_info_xml(&String::from_utf8_lossy(&b)) {
                                            engine.send(EngineMsg::Feed(f));
                                        }
                                    }
                                    Some(Ok(_)) => {}
                                    Some(Err(_)) | None => break,
                                },
                                r = url_rx.changed() => {
                                    if r.is_err() { return; }
                                    break;
                                }
                            }
                        }
                        engine.send(EngineMsg::FeedStatus(WsStatus::Disconnected));
                    }
                    _ => engine.send(EngineMsg::FeedStatus(WsStatus::Error)),
                }
                if url_rx.has_changed().unwrap_or(false) {
                    continue;
                }
                // čekání na nový pokus; mezitím záložní soubor
                let td = td_rx.borrow_and_update().clone();
                read_fallback(&td, ws_got_train, &engine).await;
                tokio::select! {
                    _ = tokio::time::sleep(Duration::from_millis(RECONNECT_MS)) => {}
                    _ = td_rx.changed() => {}
                    r = url_rx.changed() => { if r.is_err() { return; } }
                }
            }
        });
        FeedHandle { url: url_tx, traindata: td_tx }
    }
}
