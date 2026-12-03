// Ovládání jízdy: přepínač zdroje (v titulku), lišta pod náhledem (s VAVIS.exe i hodiny) a skupina „Ovládání“ vpravo.
import { useState } from "react";
import { Pause, Play, RotateCcw, SkipForward, Flag, ArrowRight } from "lucide-react";
import { useVavis } from "@/lib/vavis/store";
import { sendAction } from "@/lib/vavis/actions";
import { Btn, Section, Segmented, Switch } from "./ui";
import { ClockControl } from "./ClockControl";

const FEED_HOLD_MS = 10000;
const SCALES = [1, 5, 10, 30, 60, 120, 300];

/** Zdroj dat jízdy – vpravo v titulku stránky. */
export function SourceSwitch() {
  const source = useVavis((s) => s.source);
  return (
    <Segmented
      label="Zdroj dat"
      value={source}
      onChange={(v) => sendAction({ type: "setSource", value: v })}
      options={[
        { value: "hybrid", label: "VAVIS.exe" },
        { value: "sim", label: "Simulace" },
      ]}
    />
  );
}

/** Lišta pod náhledem: jen hlavní pohyb vlaku. */
export function RideToolbar() {
  const s = useVavis();
  const sim = s.source === "sim";
  const noTrain = !s.route || s.phase === "idle";
  const feedFresh = s.feedUpdatedAt !== null && Date.now() + s.clockOffsetMs - s.feedUpdatedAt < FEED_HOLD_MS;

  if (!sim)
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Btn
          disabled={feedFresh || (s.phase !== "atOrigin" && s.phase !== "atStation")}
          title="Ručně jen bez GPS, když VAVIS.exe mlčí"
          onClick={() => sendAction({ type: "forceDepart" })}
        >
          <ArrowRight /> Odjezd ze stanice
        </Btn>
        <span className="flex-1" />
        <ClockControl />
      </div>
    );

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Btn disabled={noTrain} onClick={() => sendAction({ type: "setRunning", value: !s.running })}>
        {s.running ? <Pause /> : <Play />}
        {s.running ? "Pauza" : "Jet"}
      </Btn>
      <Btn disabled={noTrain || s.phase === "atFinal"} onClick={() => sendAction({ type: "skip" })}>
        <SkipForward /> Další stanice
      </Btn>
      <Btn variant="ghost" disabled={noTrain} onClick={() => sendAction({ type: "jumpToStation", index: Math.max(0, (s.route?.stops.length ?? 1) - 1) })}>
        <Flag /> Konečná
      </Btn>
      <Btn variant="ghost" disabled={!s.route} title="Restart jízdy od výchozí stanice" onClick={() => sendAction({ type: "restart", delayMin: s.initialDelayMin })}>
        <RotateCcw /> Znovu
      </Btn>
      <span className="flex-1" />
      <label className="flex items-center gap-2 text-[13px] text-c-muted">
        Zrychlení
        <select value={s.timeScale} onChange={(e) => sendAction({ type: "setTimeScale", value: Number(e.target.value) })} aria-label="Zrychlení času">
          {SCALES.map((x) => (
            <option key={x} value={x}>
              {x}×
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

/** Skupina „Ovládání“: méně častá nastavení jízdy jako řádky. */
export function RideOptions() {
  const s = useVavis();
  const [delay, setDelay] = useState("");
  const sim = s.source === "sim";
  const noTrain = !s.route || s.phase === "idle";
  const nextStop = s.route?.stops[s.current];
  const requestActive = nextStop ? (s.requestOverride ?? nextStop.request) : false;

  const applyDelay = () => {
    const v = Number(delay.replace(",", "."));
    if (!Number.isFinite(v)) return;
    if (s.phase === "atOrigin" && sim) void sendAction({ type: "restart", delayMin: Math.max(0, v) });
    else void sendAction({ type: "applyDelay", min: Math.max(0, v) });
    setDelay("");
  };

  return (
    <Section title="Ovládání">
      {sim ? (
        <div className="flex items-center gap-3">
          <span className="min-w-0 flex-1">Řízení</span>
          <Segmented
            label="Režim simulace"
            value={s.mode}
            onChange={(v) => sendAction({ type: "setMode", value: v })}
            options={[
              { value: "auto", label: "Autopilot" },
              { value: "manual", label: "Ručně" },
            ]}
          />
        </div>
      ) : null}
      {sim && s.mode === "manual" ? (
        <label className="flex items-center gap-3">
          <span className="shrink-0">Rychlost</span>
          <input
            type="range"
            min={0}
            max={200}
            step={5}
            value={s.manualSpeed}
            onChange={(e) => sendAction({ type: "setManualSpeed", value: Number(e.target.value) })}
            className="min-w-0 flex-1 accent-[#22c3e6]"
            aria-label="Rychlost (ruční řízení)"
          />
          <span className="w-16 text-right tnum">{Math.round(s.manualSpeed)} km/h</span>
        </label>
      ) : null}
      {sim && s.mode === "auto" ? <Switch checked={s.catchUp} onChange={(v) => sendAction({ type: "setCatchUp", value: v })} label="Dohánět zpoždění" hint="Vlak jede rychleji, než se dostane do plánu." /> : null}
      {!sim ? <Switch checked={s.gpsPredict} onChange={(v) => sendAction({ type: "setGpsPredict", value: v })} label="Předvídat podle GPS" hint="Odjezd a příjezd podle polohy z RailDriveru." /> : null}
      {sim ? (
        <Switch
          checked={requestActive}
          disabled={!nextStop}
          onChange={(v) => nextStop && sendAction({ type: "setRequestOverride", value: v === nextStop.request ? null : v })}
          label="Příští stanice na znamení"
          hint={nextStop?.request ? "Podle jízdního řádu ano." : "Podle jízdního řádu ne."}
        />
      ) : null}
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          applyDelay();
        }}
      >
        <label htmlFor="delay" className="min-w-0 flex-1">
          Zpoždění
        </label>
        <input id="delay" className="w-16 tnum" inputMode="numeric" value={delay} placeholder={String(Math.round(s.delayMin))} onChange={(e) => setDelay(e.target.value)} />
        <span className="text-c-muted">min</span>
        <Btn type="submit" disabled={noTrain || delay.trim() === ""}>
          Nastavit
        </Btn>
      </form>
    </Section>
  );
}
