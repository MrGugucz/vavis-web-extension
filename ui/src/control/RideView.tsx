// Pohled Jízda (pravý sloupec): výběr vlaku a trasa – klik na stanici = skok.
import { useState } from "react";
import { Search } from "lucide-react";
import { useVavis } from "@/lib/vavis/store";
import { formatSec } from "@/lib/vavis/format";
import type { TrainSummary } from "@/lib/vavis/types";
import { searchTrains, sendAction } from "@/lib/vavis/actions";
import { Btn, Empty, Section, cx } from "./ui";
import { RideOptions } from "./RideControls";
import { Mascot } from "@brand/Mascot";
import { LineLoader } from "./motion";

function TrainPicker() {
  const s = useVavis();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<TrainSummary[] | null>(null);
  const [busy, setBusy] = useState(false);

  const search = async () => {
    const q = query.trim();
    if (!q) return;
    setBusy(true);
    try {
      const r = await searchTrains(q);
      setResults(r);
      // přesná shoda s jedinou variantou → rovnou načíst
      const exact = r.find((t) => t.number === q);
      if (exact && exact.variants.length === 1) {
        void sendAction({ type: "loadRoute", number: exact.number, variantId: exact.variants[0].variantId });
        setResults(null);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
      >
        <input
          className="flex-1"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Číslo vlaku, např. 879"
          inputMode="numeric"
          aria-label="Číslo vlaku"
          disabled={!s.dataLoaded}
        />
        <Btn type="submit" disabled={!s.dataLoaded || busy || !query.trim()}>
          <Search /> Hledat
        </Btn>
      </form>
      {results && results.length === 0 ? <p className="m-0 text-[13px] text-c-muted">Vlak „{query}“ v jízdním řádu VAVIS není.</p> : null}
      {results && results.length > 0 ? (
        <ul className="m-0 p-0 list-none max-h-48 overflow-auto rounded-[10px] border border-c-line bg-c-raised">
          {results.flatMap((t) =>
            t.variants.map((v) => (
              <li key={t.number + v.variantId}>
                <button
                  type="button"
                  className="w-full text-left px-3 py-2 border-b border-c-line hover:bg-c-raised-hover cursor-pointer"
                  onClick={() => {
                    void sendAction({ type: "loadRoute", number: t.number, variantId: v.variantId });
                    setResults(null);
                  }}
                >
                  <span className="font-semibold tnum">
                    {v.category ?? ""} {t.number}
                  </span>{" "}
                  <span className="text-c-muted">
                    {v.originShort} – {v.destinationShort} · {v.stopCount} st. · {v.firstDep ?? ""}
                  </span>
                </button>
              </li>
            )),
          )}
        </ul>
      ) : null}
      {s.routeStatus === "error" && s.routeError ? <p className="m-0 text-[13px] text-c-bad">{s.routeError}</p> : null}
    </div>
  );
}

function RouteList() {
  const s = useVavis();
  const route = s.route;
  if (!route) {
    // nedostupný drží obrázek i během dalších pokusů o připojení (žádné přeblikávání)
    if (s.source === "hybrid" && s.wsStatus !== "connected" && s.vavisDown)
      return (
        <Empty mascot={<Mascot kind="oops" />} title="VAVIS.exe nedostupný">
          Spusť VAVIS.exe, aplikace se k němu připojí sama. Adresa připojení je v Nastavení.
        </Empty>
      );
    if (s.source === "hybrid" && s.wsStatus !== "connected")
      return (
        <Empty
          mascot={
            <span className="flex flex-col items-center gap-2.5">
              <Mascot kind="watch" />
              <LineLoader label="Hledám VAVIS.exe" />
            </span>
          }
          title="Hledám VAVIS.exe"
        >
          Po spuštění to může trvat až 20 s – VAVIS.exe zapíná spojení se zpožděním.
        </Empty>
      );
    if (!s.dataLoaded)
      return (
        <Empty mascot={<Mascot kind="sleep" />} title="Bez dat VAVIS">
          Zkontroluj v Nastavení složku VAVIS. Bez ní nejde najít vlak ani trasa.
        </Empty>
      );
    return (
      <Empty mascot={<Mascot kind="you" />} title="Zatím žádný vlak">
        {s.source === "hybrid" ? "Vyber vlak ve VAVIS.exe a jeho trasa se tu objeví." : "Napiš nahoře číslo vlaku a dej Hledat."}
      </Empty>
    );
  }
  const canJump = s.source === "sim" && s.phase !== "idle";
  const delaySec = s.delayMin * 60;

  return (
    <ol className="m-0 p-0 list-none">
      {route.stops.map((st, i) => {
        const done = i < s.current;
        const now = i === s.current && s.phase !== "idle";
        const planned = st.arrSec ?? st.depSec;
        const akt = s.akt[i];
        const actual = done ? (akt?.arr ?? akt?.dep ?? null) : planned !== null ? planned + delaySec : null;
        const late = actual !== null && planned !== null && Math.round((actual - planned) / 60) >= 1;
        return (
          <li key={st.sr70 + i}>
            <button
              type="button"
              disabled={!canJump}
              title={canJump ? `Skočit na ${st.shortName}` : undefined}
              onClick={() => sendAction({ type: "jumpToStation", index: i })}
              className={cx(
                "grid w-full grid-cols-[12px_1fr_auto] items-center gap-3 border-t border-c-line px-4 py-2 text-left",
                canJump ? "cursor-pointer hover:bg-c-raised-hover" : "cursor-default",
                now && "bg-c-raised",
                done && "text-c-muted",
              )}
            >
              <span className={cx("size-2.5 rounded-full border-2", now ? "border-c-act bg-c-act" : done ? "border-c-eye-off bg-c-eye-off" : "border-c-hover")} />
              <span className="min-w-0">
                <span className={cx("block truncate", now && "font-semibold")}>
                  {st.shortName}
                  {st.request ? <span className="ml-2 rounded-[4px] border border-c-warn/60 px-1.5 text-[11px] text-c-warn">na znamení</span> : null}
                  {st.priority ? <span className="ml-1.5 rounded-[4px] border border-c-line px-1.5 text-[11px] text-c-muted">přípoje</span> : null}
                </span>
                {now ? (
                  <span className="block text-[12px] text-c-muted">
                    {s.phase === "enRoute" ? `příští · ${Math.max(0, st.cumKm - s.positionKm).toFixed(1).replace(".", ",")} km` : s.phase === "atOrigin" ? "výchozí" : "ve stanici"}
                  </span>
                ) : null}
              </span>
              <span className="text-right tnum text-[13px] leading-tight">
                {formatSec(planned)}
                {late ? <span className="block text-c-warn">{formatSec(actual)}</span> : null}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export function RideView() {
  const route = useVavis((s) => s.route);
  const sim = useVavis((s) => s.source === "sim");
  return (
    <div className="flex flex-col gap-4 pb-2">
      {sim ? (
        <Section title="Vlak">
          <TrainPicker />
        </Section>
      ) : null}
      {route ? (
        <>
          <Section title="Trasa" actions={sim ? <span className="text-[12px] text-c-muted">klik na stanici = skok</span> : undefined} flush>
            <div className="mt-2">
              <RouteList />
            </div>
          </Section>
          <RideOptions />
        </>
      ) : (
        <RouteList />
      )}
    </div>
  );
}
