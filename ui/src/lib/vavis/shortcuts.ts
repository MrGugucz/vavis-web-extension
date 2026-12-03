// Klávesové zkratky doku: zápis kláves, zobrazení a aktuální nastavení pro okno aplikace.
import { useEffect, useState } from "react";
import { getSettings, isTauri, type RequestKeyMode, type Settings, type ShortcutAction, type Shortcuts } from "./actions";

export const SHORTCUT_ACTIONS: { id: ShortcutAction; label: string }[] = [
  { id: "requestStop", label: "Na znamení" },
  { id: "waiting", label: "Čekání na přípoj" },
  { id: "wcBroken", label: "WC mimo provoz" },
  { id: "message", label: "Operativní zpráva" },
  { id: "pin", label: "Připnout obrazovku" },
];

export const DEFAULT_SHORTCUTS: Shortcuts = {
  requestStop: { key: "F1", global: false },
  waiting: { key: "F2", global: false },
  wcBroken: { key: "F3", global: false },
  message: { key: "F4", global: false },
  pin: { key: "F5", global: false },
};

const MODIFIER_CODES = new Set(["ControlLeft", "ControlRight", "ShiftLeft", "ShiftRight", "AltLeft", "AltRight", "MetaLeft", "MetaRight"]);

/** Zápis stisknuté klávesy (`Ctrl+Shift+KeyN`), null pro samotný modifikátor. */
export function eventToKey(e: KeyboardEvent): string | null {
  if (MODIFIER_CODES.has(e.code) || !e.code) return null;
  const mods = [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift"].filter(Boolean);
  return [...mods, e.code].join("+");
}

/** Čitelný popis zkratky pro tlačítka: KeyN → N, Digit1 → 1, Numpad1 → Num 1. */
export function formatKey(key: string | null | undefined): string {
  if (!key) return "—";
  return key
    .split("+")
    .map((p) =>
      p
        .replace(/^Key([A-Z])$/, "$1")
        .replace(/^Digit(\d)$/, "$1")
        .replace(/^Numpad(.+)$/, "Num $1")
        .replace(/^Arrow(.+)$/, "$1"),
    )
    .join(" + ");
}

export interface ShortcutSettings {
  shortcuts: Shortcuts;
  requestKeyMode: RequestKeyMode;
}

const pick = (s: Settings): ShortcutSettings => ({ shortcuts: { ...DEFAULT_SHORTCUTS, ...s.shortcuts }, requestKeyMode: s.requestKeyMode ?? "toggle" });

/** Aktuální zkratky; po uložení nastavení (událost `vavis-settings`) se obnoví bez restartu. */
export function useShortcutSettings(): ShortcutSettings {
  const [v, setV] = useState<ShortcutSettings>({ shortcuts: DEFAULT_SHORTCUTS, requestKeyMode: "toggle" });
  useEffect(() => {
    if (!isTauri()) return;
    getSettings()
      .then((s) => setV(pick(s)))
      .catch(() => undefined);
    const onSaved = (e: Event) => setV(pick((e as CustomEvent<Settings>).detail));
    window.addEventListener("vavis-settings", onSaved);
    return () => window.removeEventListener("vavis-settings", onSaved);
  }, []);
  return v;
}
