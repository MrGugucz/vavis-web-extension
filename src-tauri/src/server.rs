//! HTTP server pro OBS (Browser Source) a zařízení v síti: stránky + WebSocket se snímky.
use crate::engine::runtime::{EngineHandle, EngineMsg};
use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::{Path, State};
use axum::http::{header, StatusCode};
use axum::response::{IntoResponse, Redirect, Response};
use axum::routing::get;
use axum::Router;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;

/// Zdroj souborů webu (v aplikaci `ui/dist` vložený do exe).
pub trait AssetSource: Send + Sync + 'static {
    fn get(&self, path: &str) -> Option<Vec<u8>>;
}

#[derive(rust_embed::Embed)]
#[folder = "../ui/dist"]
#[allow_missing = true]
pub struct EmbeddedUi;

pub struct EmbeddedAssets;

impl AssetSource for EmbeddedAssets {
    fn get(&self, path: &str) -> Option<Vec<u8>> {
        EmbeddedUi::get(path).map(|f| f.data.into_owned())
    }
}

#[derive(Clone)]
struct AppState {
    engine: EngineHandle,
    assets: Arc<dyn AssetSource>,
    clients: Arc<AtomicUsize>,
}

fn file_response(assets: &dyn AssetSource, path: &str) -> Response {
    match assets.get(path) {
        Some(bytes) => {
            let mime = mime_guess::from_path(path).first_or_octet_stream();
            ([(header::CONTENT_TYPE, mime.as_ref().to_string()), (header::CACHE_CONTROL, "no-cache".to_string())], bytes).into_response()
        }
        None => (StatusCode::NOT_FOUND, "Nenalezeno").into_response(),
    }
}

async fn index(State(s): State<AppState>) -> Response {
    file_response(s.assets.as_ref(), "index.html")
}

async fn asset(State(s): State<AppState>, Path(p): Path<String>) -> Response {
    if p.contains("..") {
        return StatusCode::NOT_FOUND.into_response();
    }
    file_response(s.assets.as_ref(), &p)
}

async fn ws(State(s): State<AppState>, up: WebSocketUpgrade) -> Response {
    up.on_upgrade(move |socket| client(socket, s))
}

async fn client(mut socket: WebSocket, s: AppState) {
    let n = s.clients.fetch_add(1, Ordering::SeqCst) + 1;
    s.engine.send(EngineMsg::ClientCount(n));
    let mut rx = s.engine.snapshots.clone();
    let first = rx.borrow_and_update().clone();
    if socket.send(Message::Text(first.as_str().into())).await.is_ok() {
        loop {
            tokio::select! {
                ch = rx.changed() => {
                    if ch.is_err() { break; }
                    let snap = rx.borrow_and_update().clone();
                    if socket.send(Message::Text(snap.as_str().into())).await.is_err() { break; }
                }
                m = socket.recv() => match m {
                    Some(Ok(Message::Close(_))) | None | Some(Err(_)) => break,
                    _ => {}
                },
            }
        }
    }
    let n = s.clients.fetch_sub(1, Ordering::SeqCst) - 1;
    s.engine.send(EngineMsg::ClientCount(n));
}

pub fn router(engine: EngineHandle, assets: Arc<dyn AssetSource>) -> Router {
    let state = AppState { engine, assets, clients: Arc::new(AtomicUsize::new(0)) };
    Router::new()
        .route("/", get(|| async { Redirect::temporary("/panel") }))
        .route("/obs", get(index))
        .route("/panel", get(index))
        .route("/ws", get(ws))
        .route("/{*path}", get(asset))
        .with_state(state)
}

/// Spustí server na připraveném portu (běží, dokud běží aplikace).
pub async fn serve(listener: std::net::TcpListener, engine: EngineHandle, assets: Arc<dyn AssetSource>) -> std::io::Result<()> {
    listener.set_nonblocking(true)?;
    let l = tokio::net::TcpListener::from_std(listener)?;
    axum::serve(l, router(engine, assets)).await
}
