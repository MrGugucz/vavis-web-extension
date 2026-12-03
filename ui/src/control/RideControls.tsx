// Ovládání jízdy pod náhledem: zdroj dat, simulace, zpoždění, zastávka na znamení.
import { useState } from "react";
import { Pause, Play, RotateCcw, SkipForward, Flag, ArrowRight } from "lucide-react";
import { useVavis } from "@/lib/vavis/store";
import { sendAction } from "@/lib/vavis/actions";
import { Btn, Segmented, Switch } from "./ui";
import { ClockControl } from "./ClockControl";

const FEED_HOLD_MS = 10000;
const SCALES = [1, 5, 10, 30, 60, 120, 300];

export function RideControls() {
  const s = useVavis();
  const [delay, setDelay] = useState("");
  const sim = s.source === "sim";
  const noTrain = !s.route || s.phase === "idle";
  const nextStop = s.route?.stops[s.current];
  const requestActive = nextStop ? (s.requestOverride ?? nextStop.request) : false;
  const feedFresh = s.feedUpdatedAt !== null && Date.now() + s.clockOffsetMs - s.feedUpdatedAt < FEED_HOLD_MS;

  const applyDelay = () => {
    const v = Number(delay.replace(",", "."));
    if (!Number.isFinite(v)) return;
    if (s.phase === "atOrigin" && sim) void sendAction({ type: "restart", delayMin: Math.max(0, v) });
    else void sendAction({ type: "applyDelay", min: Math.max(0, v) });
    setDelay("");
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          label="Zdroj dat"
          value={s.source}
          onChange={(v) => sendAction({ type: "setSource", value: v })}
          options={[
            { value: "hybrid", label: "VAVIS.exe + GPS" },
            { value: "sim", label: "Simulace" },
          ]}
        />
        {sim ? (
          <>
            <Btn variant={s.running ? "default" : "primary"} disabled={noTrain} onClick={() => sendAction({ type: "setRunning", value: !s.running })}>
              {s.running ? <Pause /> : <Play />}
              {s.running ? "Pauza" : "Jet"}
            </Btn>
            <Btn disabled={noTrain || s.phase === "atFinal"} onClick={() => sendAction({ type: "skip" })}>
              <SkipForward /> Další stanice
            </Btn>
            <Btn disabled={noTrain} onClick={() => sendAction({ type: "jumpToStation", index: Math.max(0, (s.route?.stops.length ?? 1) - 1) })}>
              <Flag /> Konečná
            </Btn>
            <label className="flex items-center gap-2 text-[13px] text-c-muted">
              Čas
              <select value={s.timeScale} onChange={(e) => sendAction({ type: "setTimeScale", value: Number(e.target.value) })} aria-label="Časová stupnice">
                {SCALES.map((x) => (
                  <option key={x} value={x}>
                    {x}×
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : (
          <Btn
            disabled={feedFresh || (s.phase !== "atOrigin" && s.phase !== "atStation")}
            title="Ručně jen bez GPS, když VAVIS.exe mlčí"
            onClick={() => sendAction({ type: "forceDepart" })}
          >
            <ArrowRight /> Odjezd ze stanice
          </Btn>
        )}
        {sim ? null : <ClockControl />}
        <span className="flex-1" />
        <form
          className="flex items-center gap-2 compact:hidden"
          onSubmit={(e) => {
            e.preventDefault();
            applyDelay();
          }}
        >
          <label className="text-[13px] text-c-muted" htmlFor="delay">
            Zpoždění
          </label>
          <input id="delay" className="w-16 tnum" inputMode="numeric" value={delay} placeholder={String(Math.round(s.delayMin))} onChange={(e) => setDelay(e.target.value)} />
          <span className="text-[13px] text-c-muted">min</span>
          <Btn type="submit" disabled={noTrain || delay.trim() === ""}>
            Nastavit
          </Btn>
          {sim ? (
            <Btn variant="ghost" disabled={!s.route} title="Restart jízdy od výchozí stanice" onClick={() => sendAction({ type: "restart", delayMin: s.initialDelayMin })}>
              <RotateCcw />
            </Btn>
          ) : null}
        </form>
      </div>

      <div className="grid grid-cols-4 gap-2 compact:hidden">
        {sim ? (
          <>
            <Segmented
              label="Režim simulace"
              value={s.mode}
              onChange={(v) => sendAction({ type: "setMode", value: v })}
              options={[
                { value: "auto", label: "Autopilot" },
                { value: "manual", label: "Ručně" },
              ]}
            />
            {s.mode === "auto" ? (
              <Switch checked={s.catchUp} onChange={(v) => sendAction({ type: "setCatchUp", value: v })} label="Dohánět zpoždění" hint="cíl = plán" />
            ) : (
              <label className="flex items-center gap-2 rounded-[7px] border border-c-line bg-c-raised px-3 text-[13px]">
                <input
                  type="range"
                  min={0}
                  max={200}
                  step={5}
                  value={s.manualSpeed}
                  onChange={(e) => sendAction({ type: "setManualSpeed", value: Number(e.target.value) })}
                  className="flex-1 !p-0 !border-0 accent-[#009fda]"
                  aria-label="Rychlost (ruční řízení)"
                />
                <span className="w-16 text-right tnum">{Math.round(s.manualSpeed)} km/h</span>
              </label>
            )}
          </>
        ) : (
          <>
            <Switch checked={s.gpsPredict} onChange={(v) => sendAction({ type: "setGpsPredict", value: v })} label="Předvídat podle GPS" hint="odjezd/příjezd z DLL" />
            <div />
          </>
        )}
        <Switch
          checked={requestActive}
          disabled={!nextStop || !sim}
          title={sim ? undefined : "Řídí VAVIS.exe"}
          onChange={(v) => nextStop && sendAction({ type: "setRequestOverride", value: v === nextStop.request ? null : v })}
          label="Příští na znamení"
          hint={sim ? (nextStop?.request ? "dle JŘ" : "dle JŘ: ne") : "ze VAVIS.exe"}
        />
        <div className="flex items-center justify-end gap-4 text-[13px] text-c-muted tnum">
          <span>{Math.round(s.speedKmh)} km/h</span>
          <span>{s.positionKm.toFixed(1).replace(".", ",")} km</span>
        </div>
      </div>
    </div>
  );
}
