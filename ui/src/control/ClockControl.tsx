// Hodiny jízdy v režimu VAVIS.exe: čas PC, vlastní čas (dál běží s PC) nebo čas ze hry přes RailDriver.
import { useState } from "react";
import { Clock } from "lucide-react";
import { useVavis, type TimeSource } from "@/lib/vavis/store";
import { sendAction } from "@/lib/vavis/actions";
import { Btn, Segmented } from "./ui";

const pad = (n: number) => String(n).padStart(2, "0");

/** Aktuální čas jízdy jako „HH:MM:SS“. */
function rideTime(offsetS: number): string {
  const d = new Date();
  const t = (((d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() + Math.round(offsetS)) % 86400) + 86400) % 86400;
  return `${pad(Math.floor(t / 3600))}:${pad(Math.floor((t % 3600) / 60))}:${pad(t % 60)}`;
}

export function ClockControl() {
  const s = useVavis();
  const [value, setValue] = useState("");

  const setCustom = () => {
    const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim());
    if (!m) return;
    const day = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] ?? 0);
    if (day >= 86400) return;
    void sendAction({ type: "setCustomTime", daySec: day });
    setValue("");
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="flex items-center gap-1.5 text-[13px] text-c-muted [&_svg]:size-4" title="Čas, podle kterého se počítá zpoždění a běží hodiny na panelu">
        <Clock /> Hodiny
      </span>
      <Segmented<TimeSource>
        label="Zdroj času"
        value={s.timeSource}
        onChange={(v) => sendAction({ type: "setTimeSource", value: v })}
        options={[
          { value: "pc", label: "PC" },
          { value: "custom", label: "Vlastní" },
          { value: "game", label: "Ze hry" },
        ]}
      />
      {s.timeSource === "custom" ? (
        <form
          className="flex items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            setCustom();
          }}
        >
          <input className="w-24 tnum" type="time" step={1} value={value} onChange={(e) => setValue(e.target.value)} aria-label="Vlastní čas" title="Zadaný čas dál běží s hodinami počítače" />
          <Btn type="submit" disabled={!value}>
            Nastavit
          </Btn>
        </form>
      ) : null}
      {s.timeSource !== "pc" ? (
        <span className="text-[13px] tnum" title={s.timeSource === "game" && !s.gameTimeLive ? "Hra neposílá čas – běží poslední známý posun" : undefined}>
          {rideTime(s.clockOffsetS)}
          {s.timeSource === "game" ? <span className={s.gameTimeLive ? "text-c-ok" : "text-c-warn"}> · {s.gameTimeLive ? "ze hry" : "čekám na hru"}</span> : null}
        </span>
      ) : null}
    </div>
  );
}
