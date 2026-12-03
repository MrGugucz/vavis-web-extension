// Dok s velkými klávesami – nejčastější akce během streamu. Zkratky jdou změnit v Nastavení.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Bell, BellRing, Clock, MessageSquare, Pin, Toilet } from "lucide-react";
import { useVavis } from "@/lib/vavis/store";
import { isTauri, sendAction, type ShortcutAction } from "@/lib/vavis/actions";
import { SHORTCUT_ACTIONS, eventToKey, formatKey, useShortcutSettings } from "@/lib/vavis/shortcuts";
import { listen } from "@tauri-apps/api/event";
import type { ScreenKind } from "@/lib/vavis/types";
import { Kbd, cx } from "./ui";
import { Equalizer } from "./Mascot";
import { SCREEN_LABELS } from "./labels";

function Key({ k, icon, label, sub, on, primary, disabled, title, onPress, grow = 1, lamp, badge, pressAnim }: { k: string; icon: ReactNode; label: ReactNode; sub?: ReactNode; on?: boolean; primary?: boolean; disabled?: boolean; title?: string; onPress: () => void; grow?: number; lamp?: boolean; badge?: ReactNode; pressAnim?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      title={title}
      aria-pressed={on}
      onClick={onPress}
      style={{ flexGrow: grow }}
      className={cx(
        "relative flex basis-0 min-w-0 flex-col justify-between gap-1 rounded-[14px] border px-3.5 py-2.5 text-left transition-[border-color,background-color,filter,transform] duration-[120ms] ease-out cursor-pointer active:translate-y-px",
        "disabled:opacity-35 disabled:cursor-not-allowed [&_svg]:size-[18px]",
        pressAnim && "gg-press",
        primary ? "bg-c-act border-c-act text-c-act-ink hover:brightness-105" : on ? "bg-c-on border-transparent" : "bg-c-panel border-c-line hover:bg-c-raised",
      )}
    >
      {badge}
      <span className={cx("flex items-center justify-between", primary ? "text-c-act-ink" : on ? "text-c-ok" : "text-c-muted")}>
        <span className="flex items-center gap-2">
          {icon}
          {lamp ? <span aria-hidden="true" className="size-2.5 rounded-full bg-c-act" /> : null}
        </span>
        <Kbd>{k}</Kbd>
      </span>
      <span className="truncate text-[15px] font-semibold leading-tight">{label}</span>
      {sub ? <span className={cx("truncate text-[12px] leading-tight", primary ? "text-c-act-ink/80" : on ? "text-c-ok" : "text-c-muted")}>{sub}</span> : null}
    </button>
  );
}

const PIN_OPTIONS: (ScreenKind | null)[] = [null, "nextBig", "nextTable", "speed", "connections", "requestPressed", "originList", "arriving", "final"];

export function Dock({ onOpenMessages }: { onOpenMessages: () => void }) {
  const s = useVavis();
  const { shortcuts, requestKeyMode } = useShortcutSettings();
  const [pinOpen, setPinOpen] = useState(false);
  const pinRef = useRef<HTMLDivElement>(null);
  const hybrid = s.source === "hybrid";
  const nextStop = s.route?.stops[s.current];
  const requestActive = nextStop ? (s.requestOverride ?? nextStop.request) : false;
  const a = s.announce;

  // stisk signalizace (i od náhodného cestujícího): klávesa jednou pruží
  const [pressAnim, setPressAnim] = useState(false);
  const wasPressed = useRef(s.requestPressed);
  useEffect(() => {
    const prev = wasPressed.current;
    wasPressed.current = s.requestPressed;
    if (prev || !s.requestPressed) return;
    setPressAnim(true);
    const t = setTimeout(() => setPressAnim(false), 420);
    return () => clearTimeout(t);
  }, [s.requestPressed]);

  const actions = useRef<Record<ShortcutAction, () => void>>({} as Record<ShortcutAction, () => void>);
  actions.current = {
    // 1. stisk = signalizace (jádro samo pustí hlášení, jednou na stanici); další stisk podle Nastavení
    requestStop: () => {
      if (!requestActive) return;
      if (requestKeyMode === "repeat" && s.requestPressed) {
        if (s.canAnnounce && !a.playing) void sendAction({ type: "playZastavime" });
        return;
      }
      void sendAction({ type: "setRequestPressed", value: !s.requestPressed });
    },
    waiting: () => void sendAction({ type: "setWaiting", value: !s.waiting }),
    wcBroken: () => void sendAction({ type: "setWcBroken", value: !s.wcBroken }),
    message: () => onOpenMessages(),
    pin: () => setPinOpen((v) => !v),
  };

  // zkratky v okně aplikace (globální obsluhuje Windows → událost „shortcut“ níže)
  const shortcutsRef = useRef(shortcuts);
  shortcutsRef.current = shortcuts;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPinOpen(false);
      // F5 / Ctrl+R by v okně (WebView) znovu načetly stránku – i když na nich žádná zkratka není
      if (e.code === "F5" || (e.ctrlKey && e.code === "KeyR")) e.preventDefault();
      if (e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      const k = eventToKey(e);
      const hit = SHORTCUT_ACTIONS.find(({ id }) => !shortcutsRef.current[id].global && shortcutsRef.current[id].key === k);
      if (hit) {
        e.preventDefault();
        actions.current[hit.id]();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!isTauri()) return;
    const un = listen<ShortcutAction>("shortcut", (e) => actions.current[e.payload]?.());
    return () => {
      void un.then((f) => f());
    };
  }, []);

  useEffect(() => {
    if (!pinOpen) return;
    const close = (e: MouseEvent) => {
      if (pinRef.current && !pinRef.current.contains(e.target as Node)) setPinOpen(false);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [pinOpen]);

  const kbd = (id: ShortcutAction) => formatKey(shortcuts[id].key) + (shortcuts[id].global ? " ●" : "");
  const again = requestKeyMode === "repeat" ? "znovu = zopakovat hlášení" : "znovu = zrušit";
  const requestSub = a.playing ? (
    <span className="inline-flex items-center gap-2">
      Hraje hlášení <Equalizer />
    </span>
  ) : a.lastError
      ? a.lastError
      : s.requestPressed
        ? `stisknuta · ${again}`
        : requestActive
          ? nextStop?.shortName
          : "příští stanice není na znamení";

  return (
    <div className="relative flex gap-2.5">
      <Key
        k={kbd("requestStop")}
        grow={1.7}
        primary={requestActive && !s.requestPressed}
        on={s.requestPressed}
        disabled={!requestActive}
        icon={s.requestPressed ? <BellRing /> : <Bell />}
        label="Na znamení"
        sub={<span className={a.lastError && !a.playing ? "text-c-bad" : undefined}>{requestSub}</span>}
        lamp={s.requestPressed}
        pressAnim={pressAnim}
        badge={
          s.requestRandom && s.requestPressed ? (
            <span className="gg-drop absolute -top-3 left-3 flex h-6 items-center rounded-full bg-c-act-soft px-2.5 text-[12px] font-semibold text-c-warn">Cestující zmáčkl</span>
          ) : null
        }
        title={a.lastError ?? (!requestActive ? "Příští stanice není na znamení" : hybrid ? "Signalizace + „Příští stanice …, zastavíme“. Stisk vydrží do příjezdu do stanice." : "Signalizace + „Příští stanice …, zastavíme“.")}
        onPress={() => actions.current.requestStop()}
      />
      <Key k={kbd("waiting")} on={s.waiting} icon={<Clock />} label="Čekání na přípoj" sub={s.waiting ? "zobrazeno" : "vypnuto"} onPress={() => actions.current.waiting()} />
      <Key k={kbd("wcBroken")} on={s.wcBroken} icon={<Toilet />} label="WC mimo provoz" sub={s.wcBroken ? "zobrazeno" : "vypnuto"} onPress={() => actions.current.wcBroken()} />
      <Key k={kbd("message")} on={s.messageActive} icon={<MessageSquare />} label="Operativní zpráva" sub={s.messageActive && s.message ? s.message.category : "otevřít"} onPress={() => actions.current.message()} />
      <div ref={pinRef} className="flex basis-0 grow min-w-0">
        <Key
          k={kbd("pin")}
          on={s.pinnedScreen !== null}
          icon={<Pin />}
          label="Připnout obrazovku"
          sub={s.pinnedScreen ? SCREEN_LABELS[s.pinnedScreen] : "automaticky"}
          onPress={() => actions.current.pin()}
        />
        {pinOpen ? (
          <div role="menu" className="absolute bottom-[calc(100%+8px)] right-0 w-64 rounded-[14px] border border-c-line bg-c-panel p-1.5">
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
                className={cx("block w-full rounded-[8px] px-3 py-2 text-left text-[13.5px] cursor-pointer hover:bg-c-raised", s.pinnedScreen === k && "text-c-ok font-semibold")}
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
