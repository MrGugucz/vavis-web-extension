// Stav jízdy a připojení: souhrnné Oči v záhlaví (detail v nápovědě) a titulek stránky Jízda.
import { useVavis } from "@/lib/vavis/store";
import { lineLabel } from "@/lib/vavis/format";
import { Eyes, type EyesState } from "./ui";
import { phaseLabel } from "./labels";
import { Equalizer, LineLoader } from "./Mascot";

type Conn = { tone: "ok" | "warn" | "bad" | "off"; text: string };

/** Stav připojení a souhrn pro Oči v záhlaví. */
export function useConnections() {
  const s = useVavis();
  const route = s.route;
  const vavis: Conn =
    s.source !== "hybrid"
      ? { tone: "off", text: "VAVIS.exe nepoužit (simulace)" }
      : s.wsStatus === "connected"
        ? { tone: "ok", text: "VAVIS.exe připojen" }
        : s.wsStatus === "connecting"
          ? { tone: "warn", text: "VAVIS.exe: připojuji…" }
          : { tone: "bad", text: "VAVIS.exe nedostupný" };

  const rd = s.raildriver;
  const rail: Conn = !rd.loaded
    ? { tone: "bad", text: "RailDriver: DLL nenalezena" }
    : rd.lastValue && !s.liveStale
      ? { tone: "ok", text: `RailDriver ${Math.round(rd.lastValue.speedKmh ?? 0)} km/h` }
      : { tone: "warn", text: "RailDriver čeká na hru" };

  // souhrn pro Oči: hlídá / čeká na tebe / živě / chyba
  const eyes: { state: EyesState; text: string } =
    s.link !== "open"
      ? { state: "error", text: "Jádro aplikace neodpovídá" }
      : s.source === "hybrid"
        ? vavis.tone === "bad"
          ? { state: "error", text: "VAVIS.exe nedostupný" }
          : !rd.loaded
            ? { state: "error", text: "RailDriver nenalezen" }
            : vavis.tone === "warn"
              ? { state: "you", text: "Připojuji VAVIS.exe…" }
              : !route
                ? { state: "watch", text: "Hlídá – VAVIS.exe připojen" }
                : rail.tone === "ok"
                  ? { state: "live", text: "Živě – hra posílá data" }
                  : { state: "you", text: "Čeká na hru" }
        : !route
          ? { state: "you", text: "Čeká na tebe – vyber vlak" }
          : s.running
            ? { state: "live", text: "Živě – simulace běží" }
            : { state: "watch", text: "Simulace stojí" };
  return { vavis, rail, eyes };
}

/** Oči v záhlaví okna. */
export function HeaderEyes() {
  const s = useVavis();
  const { eyes, vavis, rail } = useConnections();
  const devices = s.link === "open" ? `Panel otevřený na ${s.clients} zař.` : "Jádro nedostupné";
  const title = [vavis.text, rail.text, devices].join(" · ");
  // hlášení hraje: oči živě, pravé tepe, ekvalizér – jen po dobu hlášení
  if (s.announce.playing)
    return (
      <Eyes
        state="live"
        pulse
        title={title}
        label={
          <span className="inline-flex items-center gap-2 font-semibold">
            Hlášení hraje <Equalizer />
          </span>
        }
      />
    );
  return <Eyes state={eyes.state} label={eyes.text} title={title} />;
}

const APP_START = Date.now();
/** Jak dlouho po spuštění ukazovat „Načítám data VAVIS…“ – pak už data chybí. */
const DATA_LOAD_MS = 20_000;

/** Titulek a podtitulek stránky Jízda: vlak, fáze, zpoždění, rychlost. */
export function useRideHeading() {
  const s = useVavis();
  const route = s.route;
  if (!route && !s.dataLoaded && Date.now() - APP_START < DATA_LOAD_MS)
    return {
      title: "Jízda",
      subtitle: (
        <span className="inline-flex items-center gap-3">
          Načítám data VAVIS… <LineLoader width={160} label="Načítám data VAVIS" />
        </span>
      ),
    };
  if (!route && !s.dataLoaded) return { title: "Bez dat VAVIS", subtitle: "Zkontroluj složku VAVIS v Nastavení" };
  if (!route) return { title: "Žádný vlak", subtitle: s.source === "hybrid" ? "Vyber vlak ve VAVIS.exe" : "Vyber vlak vpravo" };
  const delay = Math.round(s.delayMin);
  return {
    title: `${lineLabel(route.category, route.number)} ${route.name}`.trim(),
    subtitle: (
      <>
        {phaseLabel(s.phase)}
        {delay >= 1 ? <span className="text-c-warn"> · zpoždění {delay} min</span> : " · včas"}
        {` · ${Math.round(s.speedKmh)} km/h · ${s.positionKm.toFixed(1).replace(".", ",")} km`}
      </>
    ),
  };
}
