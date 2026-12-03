// Stavový řádek: vlak, zpoždění a připojení (VAVIS.exe, RailDriver, zařízení) – vždy na očích.
import { useVavis } from "@/lib/vavis/store";
import { lineLabel } from "@/lib/vavis/format";
import { Dot, Eyes, type EyesState } from "./ui";
import { phaseLabel } from "./labels";

export function StatusBar() {
  const s = useVavis();
  const delay = Math.round(s.delayMin);
  const route = s.route;

  const vavis =
    s.source !== "hybrid"
      ? { tone: "off" as const, text: "VAVIS.exe nepoužit (simulace)" }
      : s.wsStatus === "connected"
        ? { tone: "ok" as const, text: "VAVIS.exe připojen" }
        : s.wsStatus === "connecting"
          ? { tone: "warn" as const, text: "VAVIS.exe: připojuji…" }
          : { tone: "bad" as const, text: "VAVIS.exe nedostupný" };

  const rd = s.raildriver;
  const rail = !rd.loaded
    ? { tone: "bad" as const, text: "RailDriver: DLL nenalezena" }
    : rd.lastValue && !s.liveStale
      ? { tone: "ok" as const, text: `RailDriver ${Math.round(rd.lastValue.speedKmh ?? 0)} km/h` }
      : { tone: "warn" as const, text: "RailDriver čeká na hru" };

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
                ? { state: "watch", text: "Hlídá VAVIS.exe" }
                : rail.tone === "ok"
                  ? { state: "live", text: "Živě" }
                  : { state: "you", text: "Čeká na hru" }
        : !route
          ? { state: "you", text: "Vyber vlak" }
          : s.running
            ? { state: "live", text: "Simulace běží" }
            : { state: "watch", text: "Simulace stojí" };

  return (
    <div className="flex min-w-0 items-center gap-5 min-h-8 text-[13px] text-c-muted compact:gap-3">
      {route ? (
        <span className="flex items-baseline gap-3 min-w-0">
          <b className="text-[16px] font-semibold text-c-text truncate">
            {lineLabel(route.category, route.number)} {route.name}
          </b>
          <span className="tnum whitespace-nowrap">
            {phaseLabel(s.phase)}
            {delay >= 1 ? <span className="text-c-warn"> · zpoždění {delay} min</span> : null}
          </span>
        </span>
      ) : (
        <b className="min-w-0 truncate text-[16px] font-semibold text-c-text">{s.dataLoaded ? "Žádný vlak – vyber vpravo" : "Načítám data VAVIS…"}</b>
      )}
      <span className="flex-1" />
      <Eyes state={eyes.state} label={<b className="font-semibold">{eyes.text}</b>} />
      <span className="flex items-center gap-2 whitespace-nowrap" title={`${vavis.text} · ${s.wsUrl}`}>
        <Dot tone={vavis.tone} />
        <span className="compact:hidden">{vavis.text}</span>
      </span>
      <span className="flex items-center gap-2 whitespace-nowrap" title={[rail.text, rd.error ?? rd.dllPath].filter(Boolean).join(" · ")}>
        <Dot tone={rail.tone} />
        <span className="compact:hidden">{rail.text}</span>
      </span>
      <span className="flex items-center gap-2 whitespace-nowrap">
        <Dot tone={s.link === "open" ? (s.clients > 0 ? "ok" : "off") : "bad"} />
        {s.link === "open" ? `${s.clients} ${s.clients === 1 ? "zařízení" : "zařízení"}` : "jádro nedostupné"}
      </span>
    </div>
  );
}
