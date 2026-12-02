// Ovládání v okně aplikace. Dočasná kostra pro ověření (Task 11); nový design přijde v Task 12.
import { useEffect, useState } from "react";
import { VavisPanel } from "@/display/VavisPanel";
import { connectVavis } from "@/lib/vavis/socket";
import { useVavis } from "@/lib/vavis/store";
import { networkInfo, sendAction, type NetworkInfo } from "@/lib/vavis/actions";

export function ControlPage() {
  const s = useVavis();
  const [num, setNum] = useState("879");
  const [net, setNet] = useState<NetworkInfo | null>(null);

  useEffect(() => connectVavis(), []);
  useEffect(() => {
    networkInfo().then(setNet).catch(() => setNet(null));
  }, []);

  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 320px", gap: 16, padding: 16, font: "14px system-ui", background: "#111", color: "#eee", minHeight: "100%" }}>
      <div>
        <VavisPanel />
        <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
          <input value={num} onChange={(e) => setNum(e.target.value)} style={{ width: 90 }} />
          <button onClick={() => sendAction({ type: "loadRoute", number: num })}>Načíst vlak</button>
          <button onClick={() => sendAction({ type: "setSource", value: s.source === "sim" ? "hybrid" : "sim" })}>Zdroj: {s.source}</button>
          <button onClick={() => sendAction({ type: "skip" })}>Další stanice</button>
          <button onClick={() => sendAction({ type: "setRequestPressed", value: !s.requestPressed })}>Signalizace: {s.requestPressed ? "ano" : "ne"}</button>
          <button disabled={!s.canAnnounce} onClick={() => sendAction({ type: "playZastavime" })}>Zastavíme</button>
        </div>
        <pre style={{ fontSize: 12, opacity: 0.7 }}>
          fáze {s.phase} · obrazovka {s.activeScreen?.kind ?? "-"} · klienti {s.clients} · VAVIS {s.wsStatus} · DLL {s.raildriver.loaded ? "ano" : s.raildriver.error ?? "-"} · data {s.dataLoaded ? `${s.dataStats?.trains} vlaků` : "nenačtena"}
          {s.routeError ? `\nchyba: ${s.routeError}` : ""}
          {s.announce.lastError ? `\nhlášení: ${s.announce.lastError}` : ""}
        </pre>
      </div>
      <div>
        {net && (
          <>
            <div style={{ background: "white", padding: 8, borderRadius: 8 }} dangerouslySetInnerHTML={{ __html: net.qrSvg }} />
            <p>Zařízení: {net.panelUrl}</p>
            <p>OBS: {net.obsUrl}</p>
          </>
        )}
      </div>
    </div>
  );
}
