// Nastavení → Zkratky: vlastní klávesy doku, globální zkratky a chování tlačítka „Na znamení“.
import { useEffect, useState } from "react";
import { Keyboard, X } from "lucide-react";
import type { RequestKeyMode, ShortcutAction, Shortcuts } from "@/lib/vavis/actions";
import { SHORTCUT_ACTIONS, eventToKey, formatKey } from "@/lib/vavis/shortcuts";
import { Btn, Field, Section, Segmented, cx } from "./ui";

export function ShortcutsSection({
  shortcuts,
  requestKeyMode,
  onShortcuts,
  onRequestKeyMode,
}: {
  shortcuts: Shortcuts;
  requestKeyMode: RequestKeyMode;
  onShortcuts: (v: Shortcuts) => void;
  onRequestKeyMode: (v: RequestKeyMode) => void;
}) {
  const [recording, setRecording] = useState<ShortcutAction | null>(null);

  useEffect(() => {
    if (!recording) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") return setRecording(null);
      const key = eventToKey(e);
      if (!key) return; // jen Ctrl/Alt/Shift – čekáme na klávesu
      onShortcuts({ ...shortcuts, [recording]: { ...shortcuts[recording], key } });
      setRecording(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [recording, shortcuts, onShortcuts]);

  const used = new Map<string, number>();
  for (const { id } of SHORTCUT_ACTIONS) {
    const k = shortcuts[id].key;
    if (k) used.set(k, (used.get(k) ?? 0) + 1);
  }
  const anyGlobal = SHORTCUT_ACTIONS.some(({ id }) => shortcuts[id].global && shortcuts[id].key);

  return (
    <Section title="Zkratky">
      <Field label="Tlačítko Na znamení – další stisk">
        <Segmented<RequestKeyMode>
          label="Chování tlačítka Na znamení"
          value={requestKeyMode}
          onChange={onRequestKeyMode}
          options={[
            { value: "toggle", label: "zruší signalizaci" },
            { value: "repeat", label: "zopakuje hlášení" },
          ]}
        />
      </Field>
      <p className="m-0 text-[12px] text-c-muted">První stisk vždy zapne signalizaci a pustí „Příští stanice …, zastavíme“.</p>

      <div className="flex flex-col gap-1.5">
        {SHORTCUT_ACTIONS.map(({ id, label }) => {
          const sc = shortcuts[id];
          const dup = sc.key ? (used.get(sc.key) ?? 0) > 1 : false;
          return (
            <div key={id} className="flex items-center gap-2 rounded-[7px] border border-c-line bg-c-raised px-3 py-1.5">
              <span className="w-44 shrink-0 text-[13.5px]">{label}</span>
              <Btn
                className={cx("min-w-40 justify-center font-[Cascadia_Mono,Consolas,monospace]", recording === id && "border-c-accent text-c-accent", dup && "text-c-bad")}
                onClick={() => setRecording(recording === id ? null : id)}
                title="Klikni a stiskni novou klávesu (Esc = zrušit)"
              >
                <Keyboard /> {recording === id ? "stiskni klávesu…" : formatKey(sc.key)}
              </Btn>
              <Btn variant="ghost" disabled={!sc.key} title="Bez zkratky" aria-label={`${label}: bez zkratky`} onClick={() => onShortcuts({ ...shortcuts, [id]: { ...sc, key: null } })}>
                <X />
              </Btn>
              <label className="ml-auto flex cursor-pointer items-center gap-2 text-[13px]" title="Funguje i když je aktivní hra nebo jiný program">
                <input type="checkbox" checked={sc.global} onChange={(e) => onShortcuts({ ...shortcuts, [id]: { ...sc, global: e.target.checked } })} />
                globální
              </label>
            </div>
          );
        })}
      </div>
      {[...used.values()].some((n) => n > 1) ? <p className="m-0 text-[12px] text-c-bad">Stejná klávesa je u více akcí – použije se jen u první.</p> : null}
      <p className="m-0 text-[12px] text-c-muted">
        Globální zkratky (● v doku) fungují i ve hře, ale Windows je hře nepředá – vyber klávesy, které ve hře ani ve VAVIS.exe nepoužíváš
        {anyGlobal ? " (třeba s Ctrl nebo Alt)" : ""}.
      </p>
    </Section>
  );
}
