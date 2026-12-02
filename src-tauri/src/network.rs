//! Adresy v místní síti, volný port a QR kód.
use serde::Serialize;
use std::net::{IpAddr, TcpListener};

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LanAddr {
    pub ip: IpAddr,
    pub adapter: String,
    /// Doporučená adresa (skutečná síťovka, privátní rozsah).
    pub preferred: bool,
}

const VIRTUAL_ADAPTERS: [&str; 8] = ["vEthernet", "VirtualBox", "VMware", "Hyper-V", "TAP", "WireGuard", "Tailscale", "ZeroTier"];

fn is_private_v4(ip: &IpAddr) -> bool {
    matches!(ip, IpAddr::V4(v) if v.is_private())
}

fn is_virtual(adapter: &str) -> bool {
    let a = adapter.to_lowercase();
    VIRTUAL_ADAPTERS.iter().any(|v| a.contains(&v.to_lowercase()))
}

/// Privátní IPv4 (10/8, 172.16/12, 192.168/16); virtuální adaptéry jen když nic jiného není.
pub fn pick_default_lan(addrs: &[LanAddr]) -> Option<IpAddr> {
    pick_default_lan_with_route(addrs, None)
}

/// Jako `pick_default_lan`, ale přednost má adresa, přes kterou Windows posílá provoz ven
/// (`route`) – je-li privátní a v seznamu. Virtuální síťovky se jménem „Ethernet 2“ tak nevyhrají.
pub fn pick_default_lan_with_route(addrs: &[LanAddr], route: Option<IpAddr>) -> Option<IpAddr> {
    if let Some(r) = route.filter(|r| is_private_v4(r) && addrs.iter().any(|a| a.ip == *r)) {
        return Some(r);
    }
    let usable: Vec<&LanAddr> = addrs.iter().filter(|a| is_private_v4(&a.ip)).collect();
    usable.iter().find(|a| !is_virtual(&a.adapter)).or_else(|| usable.first()).map(|a| a.ip)
}

/// Všechny IPv4 adresy počítače (bez loopbacku a 169.254.x.x), doporučená označená.
pub fn list_lan_addresses() -> Vec<LanAddr> {
    let mut v: Vec<LanAddr> = local_ip_address::list_afinet_netifas()
        .unwrap_or_default()
        .into_iter()
        .filter(|(_, ip)| matches!(ip, IpAddr::V4(v) if !v.is_loopback() && !v.is_link_local() && !v.is_unspecified()))
        .map(|(adapter, ip)| LanAddr { ip, adapter, preferred: false })
        .collect();
    let best = pick_default_lan_with_route(&v, route_ip());
    for a in &mut v {
        a.preferred = Some(a.ip) == best;
    }
    v
}

/// Místní adresa, kterou systém použije pro cestu ven. UDP „connect“ nic neodesílá,
/// jen se zeptá směrovací tabulky; bez sítě vrátí None.
pub fn route_ip() -> Option<IpAddr> {
    let s = std::net::UdpSocket::bind(("0.0.0.0", 0)).ok()?;
    s.connect(("192.0.2.1", 9)).ok()?;
    s.local_addr().ok().map(|a| a.ip()).filter(|ip| !ip.is_unspecified())
}

/// Je port obsazený jen na loopbacku (127.0.0.1 nebo ::1)? Ve Windows pak bind na 0.0.0.0 projde,
/// ale prohlížeč na `localhost` by se připojil k cizímu programu.
fn loopback_taken(p: u16) -> bool {
    let in_use = |r: std::io::Result<TcpListener>| matches!(r, Err(e) if e.kind() == std::io::ErrorKind::AddrInUse);
    in_use(TcpListener::bind(("127.0.0.1", p))) || in_use(TcpListener::bind(("::1", p)))
}

/// První volný port v rozsahu start…start+19 (na všech rozhraních).
pub fn bind_free_port(start: u16) -> std::io::Result<(TcpListener, u16)> {
    let mut last = None;
    for p in start..=start.saturating_add(19) {
        if loopback_taken(p) {
            last = Some(std::io::Error::from(std::io::ErrorKind::AddrInUse));
            continue;
        }
        match TcpListener::bind(("0.0.0.0", p)) {
            Ok(l) => return Ok((l, p)),
            Err(e) => last = Some(e),
        }
    }
    Err(last.unwrap_or_else(|| std::io::Error::other("žádný volný port")))
}

/// QR kód jako SVG (černé moduly na bílém, s okrajem).
pub fn qr_svg(url: &str) -> String {
    let Ok(code) = qrcode::QrCode::new(url.as_bytes()) else { return String::new() };
    let svg = code
        .render::<qrcode::render::svg::Color>()
        .min_dimensions(240, 240)
        .dark_color(qrcode::render::svg::Color("#000000"))
        .light_color(qrcode::render::svg::Color("#ffffff"))
        .build();
    svg.find("<svg").map(|i| svg[i..].to_string()).unwrap_or(svg)
}

