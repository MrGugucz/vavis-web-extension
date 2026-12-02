// Dok s velkými klávesami F1–F6 – nejčastější akce během streamu.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Bell, BellRing, Clock, MessageSquare, Pin, Toilet } from "lucide-react";
import { useVavis } from "@/lib/vavis/store";
import { sendAction } from "@/lib/vavis/actions";
import type { ScreenKind } from "@/lib/vavis/types";
import { Kbd, cx } from "./ui";
import { SCREEN_LABELS } from "./labels";

function Key({ k, icon, label, sub, on, primary, disabled, title, onPress, grow = 1 }: { k: string; icon: ReactNode; label: ReactNode; sub?: ReactNode; on?: boolean; primary?: boolean; disabled?: boolean; title?: string; onPress: () => void; grow?: number }) {
  return (
    <button
      type="button"
      disabled={disabled}
      title={title}
      aria-pressed={on}
      onClick={onPress}
      style={{ flexGrow: grow }}
      className={cx(
        "flex basis-0 min-w-0 flex-col justify-between gap-1.5 rounded-[10px] border px-3 py-2.5 text-left transition-[border-color,background-color,filter] duration-150 ease-out cursor-pointer",
        "disabled:opacity-40 disabled:cursor-not-allowed [&_svg]:size-[18px]",
        primary ? "bg-c-accent border-c-accent text-c-accent-ink hover:brightness-110" : on ? "bg-c-on border-c-accent" : "bg-c-raised border-c-line hover:border-c-hover",
      )}
    >
      <span className={cx("flex items-center justify-between", primary ? "text-c-accent-ink" : "text-c-muted")}>
        {icon}
        <Kbd>{k}</Kbd>
      </span>
      <span className="truncate text-[15px] font-semibold leading-tight">{label}</span>
      {sub ? <span className={cx("truncate text-[12px] leading-tight", primary ? "text-c-accent-ink/80" : "text-c-muted")}>{sub}</span> : null}
    </button>
  );
}

const PIN_OPTIONS: (ScreenKind | null)[] = [null, "nextBig", "nextTable", "speed", "connections", "requestPressed", "originList", "arriving", "final"];

export function Dock({ onOpenMessages }: { onOpenMessages: () => void }) {
  const s = useVavis();
  const [pinOpen, setPinOpen] = useState(false);
  const pinRef = useRef<HTMLDivElement>(null);
  const hybrid = s.source === "hybrid";
  const nextStop = s.route?.stops[s.current];
  const requestActive = nextStop ? (s.requestOverride ?? nextStop.request) : false;
  const a = s.announce;

  const actions = useRef<Record<string, () => void>>({});
  actions.current = {
    F1: () => s.canAnnounce && sendAction({ type: "playZastavime" }),
    F2: () => !hybrid && requestActive && sendAction({ type: "setRequestPressed", value: !s.requestPressed }),
    F3: () => sendAction({ type: "setWaiting", value: !s.waiting }),
    F4: () => sendAction({ type: "setWcBroken", value: !s.wcBroken }),
    F5: () => onOpenMessages(),
    F6: () => setPinOpen((v) => !v),
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const f = actions.current[e.key];
      if (f && !e.repeat) {
        e.preventDefault();
        f();
      }
      if (e.key === "Escape") setPinOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!pinOpen) return;
    const close = (e: MouseEvent) => {
      if (pinRef.current && !pinRef.current.contains(e.target as Node)) setPinOpen(false);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [pinOpen]);

  const zastavimeSub = a.playing
    ? "Hraje…"
    : a.lastError
      ? a.lastError
      : s.canAnnounce
        ? nextStop?.shortName
        : "jen před zastávkou na znamení";

  return (
    <div className="relative flex gap-2.5">
      <Key
        k="F1"
        grow={1.7}
        primary={s.canAnnounce}
        disabled={!s.canAnnounce || a.playing}
        icon={<BellRing />}
        label="Zastavíme"
        sub={<span className={a.lastError && !a.playing ? "text-c-bad" : undefined}>{zastavimeSub}</span>}
        title={a.lastError ?? "Příští stanice …, zastavíme."}
        onPress={actions.current.F1}
      />
      <Key
        k="F2"
        on={s.requestPressed}
        disabled={hybrid || !requestActive}
        title={hybrid ? "Signalizaci posílá VAVIS.exe" : !requestActive ? "Příští stanice není na znamení" : undefined}
        icon={<Bell />}
        label="Signalizace"
        sub={s.requestPressed ? "stisknuta" : hybrid ? "ze VAVIS.exe" : "nestisknuta"}
        onPress={actions.current.F2}
      />
      <Key k="F3" on={s.waiting} icon={<Clock />} label="Čekání na přípoj" sub={s.waiting ? "zobrazeno" : "vypnuto"} onPress={actions.current.F3} />
      <Key k="F4" on={s.wcBroken} icon={<Toilet />} label="WC mimo provoz" sub={s.wcBroken ? "zobrazeno" : "vypnuto"} onPress={actions.current.F4} />
      <Key k="F5" on={s.messageActive} icon={<MessageSquare />} label="Operativní zpráva" sub={s.messageActive && s.message ? s.message.category : "otevřít"} onPress={actions.current.F5} />
      <div ref={pinRef} className="flex basis-0 grow min-w-0">
        <Key
          k="F6"
          on={s.pinnedScreen !== null}
          icon={<Pin />}
          label="Připnout obrazovku"
          sub={s.pinnedScreen ? SCREEN_LABELS[s.pinnedScreen] : "automaticky"}
          onPress={actions.current.F6}
        />
        {pinOpen ? (
          <div role="menu" className="absolute bottom-[calc(100%+8px)] right-0 w-64 rounded-[10px] border border-c-line bg-c-panel p-1.5 shadow-[0_12px_32px_rgba(0,0,0,.45)]">
            {PIN_OPTIONS.map((k) => (
              <button
                key={k ?? "auto"}
                role="menuitemradio"
                aria-checked={s.pinnedScreen === k}
                type="button"
                onClick={() => {
                  void sendAction({ type: "setPinnedScreen", value: k });
                  setPinOpen(false);
                }}
                className={cx("block w-full rounded-[7px] px-3 py-2 text-left text-[13.5px] cursor-pointer hover:bg-c-raised", s.pinnedScreen === k && "text-c-accent font-semibold")}
              >
                {k ? SCREEN_LABELS[k] : "Automatická rotace"}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
