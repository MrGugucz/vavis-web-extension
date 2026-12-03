// Pohled Nastavení: složka VAVIS, VAVIS.exe, port, zvukový výstup, zkratky. Ukládá se do %APPDATA%.
import { useEffect, useState } from "react";
import { FolderOpen, RefreshCw, Save, Wand2 } from "lucide-react";
import { getVersion } from "@tauri-apps/api/app";
import { checkForUpdate, installUpdate, UpdateStatus, type UpdateState } from "./Updates";
import { useVavis } from "@/lib/vavis/store";
import { audioDevices, getSettings, networkInfo, pickVavisDir, saveSettings, shortcutErrors, type Settings } from "@/lib/vavis/actions";
import { DEFAULT_SHORTCUTS } from "@/lib/vavis/shortcuts";
import { ShortcutsSection } from "./ShortcutsSection";
import { Btn, Field, Section, Switch } from "./ui";
import guguWordmark from "@/assets/gugu/gugu-wordmark-dark.svg";

export function SettingsView({ onOpenWizard }: { onOpenWizard: () => void }) {
  const s = useVavis();
  const [form, setForm] = useState<Settings | null>(null);
  const [saved, setSaved] = useState<Settings | null>(null);
  const [devices, setDevices] = useState<string[]>([]);
  const [vavisDir, setVavisDir] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [upd, setUpd] = useState<UpdateState>({ kind: "idle" });
  const [version, setVersion] = useState("");

  useEffect(() => {
    getSettings().then((x) => {
      const full = { ...x, shortcuts: { ...DEFAULT_SHORTCUTS, ...x.shortcuts }, requestKeyMode: x.requestKeyMode ?? "toggle", randomRequest: x.randomRequest ?? { enabled: false, oneIn: 3 } };
      setForm(full);
      setSaved(full);
    });
    shortcutErrors()
      .then((errs) => errs.length && setMsg({ ok: false, text: `Globální zkratky: ${errs.join("; ")}` }))
      .catch(() => undefined);
    audioDevices().then(setDevices).catch(() => setDevices([]));
    getVersion().then(setVersion).catch(() => undefined);
    networkInfo()
      .then((n) => setVavisDir(n.vavisDir))
      .catch(() => undefined);
  }, []);

  if (!form || !saved) return <p className="m-0 p-4 text-[13px] text-c-muted">Načítám…</p>;
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setForm({ ...form, [k]: v });
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const needsRestart = form.port !== saved.port || form.audioDevice !== saved.audioDevice;

  const save = async () => {
    try {
      // průvodce mohl mezitím uložit „hotovo“ – nepřepsat ho starou hodnotou
      const cur = await getSettings();
      const errs = await saveSettings({ ...form, setupDone: cur.setupDone });
      if (errs.length) setMsg({ ok: false, text: `Uloženo, ale některé globální zkratky nejdou: ${errs.join("; ")}` });
      else setMsg({ ok: true, text: needsRestart ? "Uloženo. Port a zvukový výstup se použijí po restartu aplikace." : "Uloženo." });
      setSaved(form);
    } catch (e) {
      setMsg({ ok: false, text: String(e) });
    }
  };

  return (
    <div className="flex flex-col gap-6 p-4">
      <Section title="Data VAVIS">
        <div className="flex gap-2">
          <input readOnly className="flex-1" value={form.vavisDir ?? vavisDir ?? ""} placeholder="Nenalezeno – vyber složku VAVIS" aria-label="Složka VAVIS" />
          <Btn
            onClick={async () => {
              const p = await pickVavisDir();
              if (p) set("vavisDir", p);
            }}
          >
            <FolderOpen /> Vybrat…
          </Btn>
        </div>
        <p className="m-0 text-[12px] text-c-muted">
          {s.dataLoaded && s.dataStats
            ? `Načteno ${s.dataStats.trains.toLocaleString("cs-CZ")} vlaků a ${s.dataStats.stations.toLocaleString("cs-CZ")} stanic. Soubory VAVIS se jen čtou.`
            : "Data nejsou načtená. Složka musí obsahovat Data\\TimeTable.xml."}
        </p>
      </Section>

      <Section title="VAVIS.exe a GPS">
        <Field label="WebSocket VAVIS.exe">
          <input value={form.wsUrl} onChange={(e) => set("wsUrl", e.target.value)} spellCheck={false} />
        </Field>
        <Switch checked={form.gpsPredict} onChange={(v) => set("gpsPredict", v)} label="Předvídat odjezd a příjezd podle GPS" hint="když VAVIS.exe při hlášení na chvíli vypadne" />
      </Section>

      <Section title="Server a zvuk">
        <Field label="Port (pro OBS a zařízení)">
          <input className="w-28 tnum" type="number" min={1024} max={65000} value={form.port} onChange={(e) => set("port", Number(e.target.value) || 8080)} />
        </Field>
        <Field label="Zvukový výstup hlášení">
          <select value={form.audioDevice ?? ""} onChange={(e) => set("audioDevice", e.target.value || null)}>
            <option value="">Výchozí zařízení Windows</option>
            {devices.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </Field>
      </Section>

      <Section title="Náhodný cestující">
        <Switch
          checked={form.randomRequest.enabled}
          onChange={(v) => set("randomRequest", { ...form.randomRequest, enabled: v })}
          label="Cestující občas zmáčkne znamení"
          hint="u zastávky na znamení se během jízdy rozsvítí signalizace a zazní „zastavíme“"
        />
        <Field label="Jak často">
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <span>1 ku</span>
            <input
              className="w-20 tnum"
              type="number"
              min={1}
              max={100}
              disabled={!form.randomRequest.enabled}
              value={form.randomRequest.oneIn}
              onChange={(e) => set("randomRequest", { ...form.randomRequest, oneIn: Math.min(100, Math.max(1, Math.round(Number(e.target.value) || 1))) })}
              aria-label="Náhodný cestující: 1 ku N"
            />
            <span className="text-c-muted">
              {form.randomRequest.oneIn <= 1 ? "– zmáčkne na každé zastávce na znamení" : `– v průměru na každé ${form.randomRequest.oneIn}. zastávce na znamení`}
            </span>
          </div>
        </Field>
      </Section>

      <ShortcutsSection
        shortcuts={form.shortcuts}
        requestKeyMode={form.requestKeyMode}
        onShortcuts={(v) => set("shortcuts", v)}
        onRequestKeyMode={(v) => set("requestKeyMode", v)}
      />

      <Section title="Průvodce">
        <div>
          <Btn onClick={onOpenWizard}>
            <Wand2 /> Spustit průvodce nastavením znovu
          </Btn>
        </div>
      </Section>

      <Section title="Aktualizace">
        <Switch checked={form.checkUpdates} onChange={(v) => set("checkUpdates", v)} label="Při spuštění hledat novou verzi na GitHubu" hint="jen upozorní – instaluje se až po kliknutí" />
        <div className="flex flex-wrap items-center gap-3 text-[13px]">
          <Btn
            disabled={upd.kind === "checking" || upd.kind === "installing"}
            onClick={async () => {
              setUpd({ kind: "checking" });
              setUpd(await checkForUpdate());
            }}
          >
            <RefreshCw /> Zkontrolovat teď
          </Btn>
          <UpdateStatus state={upd} onInstall={() => upd.kind === "available" && void installUpdate(upd.update, setUpd)} />
        </div>
        {version ? <p className="m-0 text-[12px] text-c-muted">Nainstalovaná verze {version}</p> : null}
      </Section>

      <div className="flex items-center gap-3">
        <Btn disabled={!dirty} onClick={() => void save()}>
          <Save /> Uložit
        </Btn>
        {msg ? <span className={`text-[13px] ${msg.ok ? "text-c-ok" : "text-c-bad"}`}>{msg.text}</span> : null}
      </div>

      <footer className="flex items-center gap-3 border-t border-c-line pt-4 text-[12px] text-c-muted">
        <img src={guguWordmark} alt="gugu. studios" className="h-6 w-auto" draggable={false} />
        <span>VAVIS Web Extension{version ? ` ${version}` : ""}</span>
      </footer>
    </div>
  );
}
