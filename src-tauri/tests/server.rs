use futures_util::StreamExt;
use std::net::{IpAddr, Ipv4Addr, TcpListener as StdListener};
use std::time::Duration;
use vavis_web_extension::engine::runtime::Engine;
use vavis_web_extension::network::*;
use vavis_web_extension::server::*;
use vavis_web_extension::settings::*;

fn ip(s: &str) -> IpAddr {
    s.parse().unwrap()
}

fn la(s: &str, adapter: &str) -> LanAddr {
    LanAddr { ip: ip(s), adapter: adapter.into(), preferred: false }
}

#[test]
fn picks_physical_private_lan() {
    let v = vec![la("127.0.0.1", "Loopback"), la("169.254.3.4", "Wi-Fi 2"), la("192.168.1.15", "Ethernet"), la("172.20.0.1", "vEthernet (WSL)")];
    assert_eq!(pick_default_lan(&v), Some(ip("192.168.1.15")));
    assert_eq!(pick_default_lan(&[la("172.20.0.1", "vEthernet (WSL)")]), Some(ip("172.20.0.1")));
    assert_eq!(pick_default_lan(&[]), None);
    assert_eq!(pick_default_lan(&[la("127.0.0.1", "Loopback"), la("169.254.1.1", "Ethernet")]), None);
    assert_eq!(pick_default_lan(&[la("8.8.8.8", "Ethernet")]), None);
}

#[test]
fn free_port_skips_occupied() {
    // najdi volný port p, kde je volný i p+1, a obsaď p
    let mut p = 18_080;
    let held = loop {
        if let (Ok(a), Ok(_)) = (StdListener::bind(("0.0.0.0", p)), StdListener::bind(("0.0.0.0", p + 1))) {
            break a;
        }
        p += 2;
    };
    let (_l, got) = bind_free_port(p).unwrap();
    assert_eq!(got, p + 1);
    drop(held);
}

#[test]
fn qr_is_svg() {
    assert!(qr_svg("http://192.168.1.15:8080/panel").starts_with("<svg"));
}

#[test]
fn broken_settings_fall_back_to_defaults() {
    let d = tempfile::tempdir().unwrap();
    let p = d.path().join("settings.json");
    std::fs::write(&p, "{ tohle není json").unwrap();
    let s = Settings::load_from(&p);
    assert_eq!(s.port, 8080);
    assert_eq!(s.ws_url, "ws://localhost:5000/ws");
    let mut s2 = s.clone();
    s2.port = 9000;
    s2.lan_ip = Some(IpAddr::V4(Ipv4Addr::new(192, 168, 0, 2)));
    s2.save_to(&p).unwrap();
    assert_eq!(Settings::load_from(&p), s2);
}

struct TestAssets;
impl AssetSource for TestAssets {
    fn get(&self, path: &str) -> Option<Vec<u8>> {
        match path {
            "index.html" => Some(b"<!doctype html><title>t</title>".to_vec()),
            "assets/app.js" => Some(b"console.log(1)".to_vec()),
            _ => None,
        }
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn serves_pages_and_ws_snapshot() {
    let engine = Engine::spawn(None);
    let (listener, port) = bind_free_port(18_500).unwrap();
    tokio::spawn(serve(listener, engine.clone(), std::sync::Arc::new(TestAssets)));
    let get = |path: &'static str| async move {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let mut s = tokio::net::TcpStream::connect(("127.0.0.1", port)).await.unwrap();
        s.write_all(format!("GET {path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n").as_bytes()).await.unwrap();
        let mut out = String::new();
        s.read_to_string(&mut out).await.unwrap();
        out
    };
    let obs = get("/obs").await;
    assert!(obs.starts_with("HTTP/1.1 200"), "{obs}");
    assert!(obs.to_lowercase().contains("content-type: text/html"), "{obs}");
    let js = get("/assets/app.js").await;
    assert!(js.to_lowercase().contains("javascript"), "{js}");
    let root = get("/").await;
    assert!(root.contains("/panel"), "{root}");
    assert!(get("/assets/neni.js").await.starts_with("HTTP/1.1 404"));

    let (mut ws, _) = tokio_tungstenite::connect_async(format!("ws://127.0.0.1:{port}/ws")).await.unwrap();
    let msg = tokio::time::timeout(Duration::from_secs(2), ws.next()).await.unwrap().unwrap().unwrap();
    let v: serde_json::Value = serde_json::from_str(msg.to_text().unwrap()).unwrap();
    assert!(v.get("phase").is_some());
    // počet klientů se dostane do snímku
    let msg = tokio::time::timeout(Duration::from_secs(2), async {
        loop {
            let m = ws.next().await.unwrap().unwrap();
            let v: serde_json::Value = serde_json::from_str(m.to_text().unwrap()).unwrap();
            if v["clients"] == 1 {
                return v;
            }
        }
    })
    .await
    .expect("clients=1");
    assert_eq!(msg["clients"], 1);
}

#[test]
fn route_hint_beats_virtual_adapter_with_plain_name() {
    // VirtualBox host-only se ve Windows často jmenuje jen „Ethernet 2“ a bývá v seznamu dřív než Wi-Fi
    let v = vec![la("192.168.56.1", "Ethernet 2"), la("192.168.1.20", "Wi-Fi")];
    assert_eq!(pick_default_lan_with_route(&v, Some(ip("192.168.1.20"))), Some(ip("192.168.1.20")));
    // nápověda mimo seznam nebo neprivátní (VPN 100.64.x) se ignoruje
    assert_eq!(pick_default_lan_with_route(&v, Some(ip("100.64.0.5"))), Some(ip("192.168.56.1")));
    assert_eq!(pick_default_lan_with_route(&v, None), Some(ip("192.168.56.1")));
}

#[test]
fn free_port_skips_port_held_on_loopback_only() {
    // jiný program poslouchá jen na 127.0.0.1:p – OBS (localhost) by se připojil k němu
    let mut p = 18_300;
    let held = loop {
        if let (Ok(a), Ok(_)) = (StdListener::bind(("127.0.0.1", p)), StdListener::bind(("0.0.0.0", p + 1))) {
            break a;
        }
        p += 2;
    };
    let (_l, got) = bind_free_port(p).unwrap();
    assert_ne!(got, p, "port obsazený na 127.0.0.1 se nesmí vzít");
    drop(held);
}

#[test]
fn old_settings_file_checks_updates_by_default() {
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("settings.json");
    std::fs::write(&p, r#"{"port": 8081}"#).unwrap();
    let s = Settings::load_from(&p);
    assert_eq!(s.port, 8081);
    assert!(s.check_updates);
}

#[test]
fn first_run_wizard_not_done_by_default() {
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("settings.json");
    std::fs::write(&p, r#"{"port": 8081}"#).unwrap();
    assert!(!Settings::load_from(&p).setup_done);
    assert!(!Settings::default().setup_done);
}
