// Pohled Nastavení: složka VAVIS, VAVIS.exe, port, zvukový výstup, zkratky. Ukládá se do %APPDATA%.
import { useEffect, useState } from "react";
import { FolderOpen, RefreshCw, Save, Wand2 } from "lucide-react";
import { getVersion } from "@tauri-apps/api/app";
import {
  checkForUpdate,
  installUpdate,
  UpdateStatus,
  type UpdateState,
} from "./Updates";
import { useVavis } from "@/lib/vavis/store";
import {
  audioDevices,
  getSettings,
  networkInfo,
  pickVavisDir,
  saveSettings,
  shortcutErrors,
  type Settings,
} from "@/lib/vavis/actions";
import { DEFAULT_SHORTCUTS } from "@/lib/vavis/shortcuts";
import { ShortcutsSection } from "./ShortcutsSection";
import { setWlsekSfx, wlsekSay, wlsekSfxOn } from "./sfx";
import { Btn, Eyes, Field, Section, Switch, cx } from "./ui";
import { Columns, Page } from "./Page";
import { useConnections } from "./StatusBar";
import guguWordmark from "@/assets/gugu/gugu-wordmark-dark.svg";

export function SettingsView({ onOpenWizard }: { onOpenWizard: () => void }) {
  const s = useVavis();
  const [form, setForm] = useState<Settings | null>(null);
  const [saved, setSaved] = useState<Settings | null>(null);
  const [devices, setDevices] = useState<string[]>([]);
  const [vavisDir, setVavisDir] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; n?: number } | null>(null);
  const [upd, setUpd] = useState<UpdateState>({ kind: "idle" });
  const [version, setVersion] = useState("");
  const [sfx, setSfx] = useState(wlsekSfxOn);

  useEffect(() => {
    getSettings().then((x) => {
      const full = {
        ...x,
        shortcuts: { ...DEFAULT_SHORTCUTS, ...x.shortcuts },
        requestKeyMode: x.requestKeyMode ?? "toggle",
        randomRequest: x.randomRequest ?? { enabled: false, oneIn: 3 },
        liveDelay: x.liveDelay ?? true,
        panelFade: x.panelFade ?? false,
      };
      setForm(full);
      setSaved(full);
    });
    shortcutErrors()
      .then(
        (errs) =>
          errs.length &&
          setMsg({ ok: false, text: `Globální zkratky: ${errs.join("; ")}` }),
      )
      .catch(() => undefined);
    audioDevices()
      .then(setDevices)
      .catch(() => setDevices([]));
    getVersion()
      .then(setVersion)
      .catch(() => undefined);
    networkInfo()
      .then((n) => setVavisDir(n.vavisDir))
      .catch(() => undefined);
  }, []);

  if (!form || !saved)
    return (
      <Page title="Nastavení">
        <p className="m-0 text-[13px] text-c-muted">Načítám…</p>
      </Page>
    );
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) =>
    setForm({ ...form, [k]: v });
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const needsRestart =
    form.port !== saved.port || form.audioDevice !== saved.audioDevice;

  const save = async () => {
    try {
      // průvodce mohl mezitím uložit „hotovo“ – nepřepsat ho starou hodnotou
      const cur = await getSettings();
      const errs = await saveSettings({ ...form, setupDone: cur.setupDone });
      if (errs.length)
        setMsg({
          ok: false,
          text: `Uloženo, ale některé globální zkratky nejdou: ${errs.join("; ")}`,
        });
      else
        setMsg({
          ok: true,
          n: Date.now(), // nový klíč = „Uloženo“ odskočí i při dalším uložení
          text: needsRestart
            ? "Uloženo. Port a zvukový výstup se použijí po restartu aplikace."
            : "Uloženo.",
        });
      setSaved(form);
    } catch (e) {
      setMsg({ ok: false, text: String(e) });
    }
  };

  const saveBar = (
    <span className="flex items-center gap-3">
      {msg ? (
        <span
          key={msg.n}
          className={cx(
            "inline-flex items-center gap-1.5 text-[13px]",
            msg.ok ? "gg-pop font-semibold text-c-ok" : "text-c-bad",
          )}
        >
          {msg.ok ? (
            <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
              <path className="gg-check" d="M5 12.5 L10 17.5 L19 7" pathLength={100} fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          ) : null}
          {msg.text}
        </span>
      ) : dirty ? (
        <span className="text-[13px] text-c-warn">Máš neuložené změny.</span>
      ) : null}
      <Btn disabled={!dirty} onClick={() => void save()}>
        <Save /> Uložit
      </Btn>
    </span>
  );

  return (
    <Page title="Nastavení" actions={saveBar}>
      <Columns>
        <Section title="Data VAVIS">
          <Field
            label="Složka VAVIS"
            hint={
              s.dataLoaded && s.dataStats
                ? `Načteno ${s.dataStats.trains.toLocaleString("cs-CZ")} vlaků a ${s.dataStats.stations.toLocaleString("cs-CZ")} stanic. Soubory VAVIS se jen čtou.`
                : "Data nejsou načtená. Složka musí obsahovat Data\\TimeTable.xml."
            }
          >
            <span className="flex gap-2">
              <input
                readOnly
                className="flex-1"
                value={form.vavisDir ?? vavisDir ?? ""}
                placeholder="Nenalezeno – vyber složku VAVIS"
                aria-label="Složka VAVIS"
              />
              <Btn
                onClick={async (e) => {
                  e.preventDefault();
                  const p = await pickVavisDir();
                  if (p) set("vavisDir", p);
                }}
              >
                <FolderOpen /> Vybrat…
              </Btn>
            </span>
          </Field>
        </Section>

        <Section title="VAVIS.exe a GPS">
          <Field
            label="WebSocket VAVIS.exe"
            hint="Adresa, na které VAVIS.exe posílá jízdu."
          >
            <input
              value={form.wsUrl}
              onChange={(e) => set("wsUrl", e.target.value)}
              spellCheck={false}
            />
          </Field>
          <Switch
            checked={form.gpsPredict}
            onChange={(v) => set("gpsPredict", v)}
            label="Předvídat odjezd a příjezd podle GPS"
            hint="Když VAVIS.exe při hlášení na chvíli vypadne."
          />
        <Switch
          checked={form.liveDelay}
          onChange={(v) => set("liveDelay", v)}
          label="Průběžně odhadovat zpoždění podle GPS"
          hint="Mezi stanicemi podle polohy vlaku. Na panelu se mění nejvýš jednou za 30 s, ve stanici platí přesný čas."
        />
          <ConnectionRow />
        </Section>

        <Section title="Server a zvuk">
          <Field
            label="Port pro OBS a zařízení"
            hint="Změna se projeví po restartu aplikace."
          >
            <input
              className="w-28 tnum"
              type="number"
              min={1024}
              max={65000}
              value={form.port}
              onChange={(e) => set("port", Number(e.target.value) || 8080)}
            />
          </Field>
          <Field label="Zvukový výstup hlášení">
            <select
              value={form.audioDevice ?? ""}
              onChange={(e) => set("audioDevice", e.target.value || null)}
            >
              <option value="">Výchozí zařízení Windows</option>
              {devices.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </Field>
        </Section>

        <Section title="Panel ČD">
          <Switch
            checked={form.panelFade}
            onChange={(v) => set("panelFade", v)}
            label="Plynulé přepínání obrazovek"
            hint="Text, který se mění, nejdřív zmizí a pak se objeví nový. Klidnější pro stream, platí i v OBS."
          />
        </Section>

        <Section title="Náhodný cestující">
          <Switch
            checked={form.randomRequest.enabled}
            onChange={(v) =>
              set("randomRequest", { ...form.randomRequest, enabled: v })
            }
            label="Cestující občas zmáčkne znamení"
            hint="U zastávky na znamení se během jízdy rozsvítí signalizace a zazní „zastavíme“."
          />
          <div
            className={cx(
              "flex items-center gap-3",
              !form.randomRequest.enabled && "opacity-40",
            )}
          >
            <span className="min-w-0 flex-1">
              Jak často
              <small className="block text-[12px] text-c-muted">
                {form.randomRequest.oneIn <= 1
                  ? "Zmáčkne na každé zastávce na znamení."
                  : `V průměru na každé ${form.randomRequest.oneIn}. zastávce na znamení.`}
              </small>
            </span>
            <span className="text-c-muted">1 ku</span>
            <input
              className="w-20 tnum"
              type="number"
              min={1}
              max={100}
              disabled={!form.randomRequest.enabled}
              value={form.randomRequest.oneIn}
              onChange={(e) =>
                set("randomRequest", {
                  ...form.randomRequest,
                  oneIn: Math.min(
                    100,
                    Math.max(1, Math.round(Number(e.target.value) || 1)),
                  ),
                })
              }
              aria-label="Náhodný cestující: 1 ku N"
            />
          </div>
        </Section>

        <ShortcutsSection
          shortcuts={form.shortcuts}
          requestKeyMode={form.requestKeyMode}
          onShortcuts={(v) => set("shortcuts", v)}
          onRequestKeyMode={(v) => set("requestKeyMode", v)}
        />

        <Section title="Aktualizace">
          <Switch
            checked={form.checkUpdates}
            onChange={(v) => set("checkUpdates", v)}
            label="Při spuštění hledat novou verzi na GitHubu"
            hint="Jen upozorní – instaluje se až po kliknutí."
          />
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
            <UpdateStatus
              state={upd}
              onInstall={() =>
                upd.kind === "available" &&
                void installUpdate(upd.update, setUpd)
              }
            />
          </div>
        </Section>

        <Section title="O aplikaci">
          <div className="flex items-center gap-3">
            <span className="min-w-0 flex-1">
              VAVIS Web Extension
              <small className="block text-[12px] text-c-muted tnum">
                {version ? `Verze ${version}` : "Verze –"}
              </small>
            </span>
            <img
              src={guguWordmark}
              alt="gugu. studios"
              className="h-7 w-auto"
              draggable={false}
            />
          </div>
          <Switch
            checked={sfx}
            onChange={(v) => {
              setWlsekSfx(v);
              setSfx(v);
              if (v) wlsekSay("pop");
            }}
            label="Zvuky Wlška"
            hint="Potichu „pop“, když Wlšek něco říká, a „hmmm“, když přemýšlí."
          />
          <div>
            <Btn onClick={onOpenWizard}>
              <Wand2 /> Projít aplikaci s Wlškem znovu
            </Btn>
          </div>
        </Section>
      </Columns>
    </Page>
  );
}

/** Řádek se stavem připojení k VAVIS.exe (Oči podle ukázky Skupina nastavení). */
function ConnectionRow() {
  const { vavis } = useConnections();
  const state = (
    { ok: "watch", warn: "you", bad: "error", off: "off" } as const
  )[vavis.tone];
  return (
    <div className="flex items-center gap-3">
      <span className="min-w-0 flex-1">
        Připojení k VAVIS.exe
        <span className="mt-0.5 flex text-[12px]">
          <Eyes state={state} label={vavis.text} />
        </span>
      </span>
    </div>
  );
}
