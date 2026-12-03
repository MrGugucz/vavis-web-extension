// Nastavení → Zkratky: vlastní klávesy doku, globální zkratky a chování tlačítka „Na znamení“.
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { RequestKeyMode, ShortcutAction, Shortcuts } from "@/lib/vavis/actions";
import { SHORTCUT_ACTIONS, eventToKey, formatKey } from "@/lib/vavis/shortcuts";
import { Btn, Field, Kbd, Section, Segmented, cx } from "./ui";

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
      <Field label="Na znamení – další stisk" hint="První stisk vždy zapne signalizaci a pustí „Příští stanice …, zastavíme“.">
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
      {SHORTCUT_ACTIONS.map(({ id, label }) => {
        const sc = shortcuts[id];
        const dup = sc.key ? (used.get(sc.key) ?? 0) > 1 : false;
        const rec = recording === id;
        return (
          <div key={id} className="flex items-center gap-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate">{label}</span>
              <label className="mt-0.5 flex w-fit cursor-pointer items-center gap-1.5 text-[12px] text-c-muted" title="Funguje i když je aktivní hra nebo jiný program">
                <input type="checkbox" className="accent-[#22c3e6]" checked={sc.global} onChange={(e) => onShortcuts({ ...shortcuts, [id]: { ...sc, global: e.target.checked } })} />
                globální
              </label>
            </span>
            {rec ? <span className="text-[12px] text-c-warn">stiskni klávesu…</span> : <span className={cx(dup && "[&_kbd]:border-c-alarm [&_kbd]:text-c-bad")}><Kbd>{formatKey(sc.key)}</Kbd></span>}
            <Btn className={cx(rec && "border-c-act")} onClick={() => setRecording(rec ? null : id)} title="Klikni a stiskni novou klávesu (Esc = zrušit)">
              {rec ? "Zrušit" : "Změnit"}
            </Btn>
            <Btn variant="ghost" className="px-2" disabled={!sc.key} title="Bez zkratky" aria-label={`${label}: bez zkratky`} onClick={() => onShortcuts({ ...shortcuts, [id]: { ...sc, key: null } })}>
              <X />
            </Btn>
          </div>
        );
      })}
      {[...used.values()].some((n) => n > 1) ? <p className="m-0 text-[12px] text-c-bad">Stejná klávesa je u více akcí – použije se jen u první. Změň jednu z nich.</p> : null}
      <p className="m-0 text-[12px] text-c-muted">
        Globální zkratky (● v doku) fungují i ve hře, ale Windows je hře nepředá – vyber klávesy, které ve hře ani ve VAVIS.exe nepoužíváš
        {anyGlobal ? " (třeba s Ctrl nebo Alt)" : ""}.
      </p>
    </Section>
  );
}
