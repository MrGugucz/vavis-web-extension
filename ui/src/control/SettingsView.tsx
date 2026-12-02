// Pohled Nastavení: složka VAVIS, VAVIS.exe, port, zvukový výstup. Ukládá se do %APPDATA%.
import { useEffect, useState } from "react";
import { FolderOpen, Save } from "lucide-react";
import { useVavis } from "@/lib/vavis/store";
import { audioDevices, getSettings, networkInfo, pickVavisDir, saveSettings, type Settings } from "@/lib/vavis/actions";
import { Btn, Field, Section, Switch } from "./ui";

export function SettingsView() {
  const s = useVavis();
  const [form, setForm] = useState<Settings | null>(null);
  const [saved, setSaved] = useState<Settings | null>(null);
  const [devices, setDevices] = useState<string[]>([]);
  const [vavisDir, setVavisDir] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    getSettings().then((x) => {
      setForm(x);
      setSaved(x);
    });
    audioDevices().then(setDevices).catch(() => setDevices([]));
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
      await saveSettings(form);
      setMsg({ ok: true, text: needsRestart ? "Uloženo. Port a zvukový výstup se použijí po restartu aplikace." : "Uloženo." });
      setSaved(form);
    } catch (e) {
      setMsg({ ok: false, text: String(e) });
    }
  };

  return (
    <div className="flex flex-col gap-6 p-4">
      <Section title="Data VAVIS">
        <div className="flex gap-2">
          <input readOnly className="flex-1" value={form.vavisDir ?? vavisDir ?? ""} placeholder="Nenalezeno – vyberte složku VAVIS" aria-label="Složka VAVIS" />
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

      <div className="flex items-center gap-3">
        <Btn variant="primary" disabled={!dirty} onClick={() => void save()}>
          <Save /> Uložit
        </Btn>
        {msg ? <span className={`text-[13px] ${msg.ok ? "text-c-ok" : "text-c-bad"}`}>{msg.text}</span> : null}
      </div>
    </div>
  );
}
