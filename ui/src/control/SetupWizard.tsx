// Průvodce prvním spuštěním: složka VAVIS → RailDriver → zvuk → OBS a mobil → klávesy F1–F5.
// Každý krok se ukládá hned; průvodce jde spustit znovu z Nastavení.
import { useEffect, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ArrowLeft, ArrowRight, Check, Copy, FolderOpen, Volume2 } from "lucide-react";
import { useVavis } from "@/lib/vavis/store";
import { audioDevices, getSettings, networkInfo, pickDllPath, pickVavisDir, saveSettings, type NetworkInfo, type Settings } from "@/lib/vavis/actions";
import { Btn, Dot, Kbd, cx } from "./ui";

const STEPS = ["Vítej", "Složka VAVIS", "RailDriver", "Zvuk", "OBS a mobil", "Hotovo"] as const;

const KEYS: [string, string][] = [
  ["F1", "Na znamení – signalizace a hlášení „Příští stanice …, zastavíme“"],
  ["F2", "Čekání na přípoj – zobrazit / skrýt"],
  ["F3", "WC mimo provoz – zobrazit / skrýt"],
  ["F4", "Operativní zpráva – otevře pohled Zprávy"],
  ["F5", "Připnutí obrazovky panelu"],
];

function Status({ tone, children }: { tone: "ok" | "warn" | "bad" | "off"; children: ReactNode }) {
  return (
    <p className="m-0 flex items-start gap-2 rounded-[10px] border border-c-line bg-c-raised px-3 py-2 text-[13px]">
      <span className="mt-1.5">
        <Dot tone={tone} />
      </span>
      <span>{children}</span>
    </p>
  );
}

export function SetupWizard({ onClose }: { onClose: () => void }) {
  const s = useVavis();
  const [step, setStep] = useState(0);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [net, setNet] = useState<NetworkInfo | null>(null);
  const [devices, setDevices] = useState<string[]>([]);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    getSettings().then(setSettings).catch(() => undefined);
    networkInfo().then(setNet).catch(() => undefined);
    audioDevices().then(setDevices).catch(() => setDevices([]));
  }, []);

  useEffect(() => setNote(null), [step]);

  const update = async (patch: Partial<Settings>) => {
    if (!settings) return;
    const next = { ...settings, ...patch };
    try {
      await saveSettings(next);
      setSettings(next);
      networkInfo().then(setNet).catch(() => undefined);
    } catch (e) {
      setNote({ ok: false, text: String(e) });
    }
  };

  const finish = async () => {
    await update({ setupDone: true });
    onClose();
  };

  const last = step === STEPS.length - 1;
  const rd = s.raildriver;

  let body: ReactNode = null;
  switch (step) {
    case 0:
      body = (
        <>
          <p className="m-0">Ukážu ti, co aplikace potřebuje, a co jsem našel sám. Zabere to minutu.</p>
          <ul className="m-0 flex flex-col gap-1.5 pl-5 text-c-muted">
            <li>Data jízdních řádů bere ze složky <b className="text-c-text">VAVIS</b> (nic v ní nemění).</li>
            <li>Rychlost a polohu ze hry čte přes <b className="text-c-text">RailDriver</b>.</li>
            <li>Panel posílá do <b className="text-c-text">OBS</b> a na <b className="text-c-text">mobil</b>, hlášení hraje do vybraného zvukového výstupu.</li>
          </ul>
        </>
      );
      break;
    case 1:
      body = (
        <>
          {s.dataLoaded && s.dataStats ? (
            <Status tone="ok">
              Našel jsem data: {s.dataStats.trains.toLocaleString("cs-CZ")} vlaků a {s.dataStats.stations.toLocaleString("cs-CZ")} stanic.
              <br />
              <span className="text-c-muted">{net?.vavisDir ?? settings?.vavisDir}</span>
            </Status>
          ) : (
            <Status tone="warn">Složku VAVIS jsem nenašel. Vyber tu, ve které je VAVIS.exe a podsložka Data.</Status>
          )}
          <div>
            <Btn
              onClick={async () => {
                const p = await pickVavisDir();
                if (p) await update({ vavisDir: p });
              }}
            >
              <FolderOpen /> Vybrat složku VAVIS…
            </Btn>
          </div>
        </>
      );
      break;
    case 2:
      body = (
        <>
          {rd.loaded ? (
            <Status tone="ok">
              RailDriver64.dll je načtená{rd.speedController ? ` – rychloměr „${rd.speedController}“` : " – rychloměr se ukáže, až pojedeš ve hře"}.
              <br />
              <span className="text-c-muted">{rd.dllPath}</span>
            </Status>
          ) : (
            <Status tone="warn">
              RailDriver64.dll zatím není načtená{rd.error ? ` (${rd.error})` : ""}. Bývá ve složce hry: <span className="text-c-muted">…\RailWorks\plugins\RailDriver64.dll</span>. Bez ní aplikace běží dál, jen bez rychlosti a GPS ze hry.
            </Status>
          )}
          <div>
            <Btn
              onClick={async () => {
                const p = await pickDllPath();
                if (p) await update({ dllPath: p });
              }}
            >
              <FolderOpen /> Vybrat RailDriver64.dll…
            </Btn>
          </div>
        </>
      );
      break;
    case 3:
      body = (
        <>
          <label className="flex flex-col gap-1.5 text-[13px] text-c-muted">
            Zvukový výstup pro hlášení (OBS ho zachytí jako zvuk počítače)
            <select value={settings?.audioDevice ?? ""} onChange={(e) => void update({ audioDevice: e.target.value || null })}>
              <option value="">Výchozí zařízení Windows</option>
              {devices.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <Btn
              onClick={() =>
                invoke("test_announcement")
                  .then(() => setNote({ ok: true, text: "Přehrávám zkušební hlášení…" }))
                  .catch((e) => setNote({ ok: false, text: String(e) }))
              }
            >
              <Volume2 /> Přehrát zkušební hlášení
            </Btn>
          </div>
          <p className="m-0 text-[12px] text-c-muted">Změněný výstup se použije po restartu aplikace; zkouška teď hraje na dosavadní.</p>
        </>
      );
      break;
    case 4:
      body = net ? (
        <div className="grid grid-cols-[1fr_auto] items-start gap-4">
          <div className="flex flex-col gap-3 text-[13px]">
            <div className="flex flex-col gap-1.5">
              <span className="text-c-muted">OBS → Zdroj prohlížeče, 1920 × 1080:</span>
              <div className="flex gap-2">
                <input readOnly value={net.obsUrl} className="flex-1" aria-label="Adresa pro OBS" />
                <Btn
                  onClick={() => {
                    void navigator.clipboard.writeText(net.obsUrl);
                    setCopied(true);
                  }}
                >
                  {copied ? <Check /> : <Copy />} {copied ? "Zkopírováno" : "Kopírovat"}
                </Btn>
              </div>
            </div>
            <p className="m-0 text-c-muted">
              Mobil nebo tablet ve stejné Wi-Fi: naskenuj QR kód. Kdyby se stránka nenačetla, povol aplikaci ve Windows Firewall (soukromé sítě).
            </p>
            {net.serverError ? <Status tone="bad">{net.serverError}</Status> : null}
          </div>
          {net.qrSvg ? <div className="size-36 overflow-hidden rounded-[10px] bg-white p-1 [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: net.qrSvg }} /> : null}
        </div>
      ) : (
        <p className="m-0 text-c-muted">Načítám…</p>
      );
      break;
    default:
      body = (
        <>
          <p className="m-0">Hotovo. Během streamu ti nejvíc pomůžou klávesy (jdou změnit v Nastavení → Zkratky, i jako globální, aby fungovaly ve hře):</p>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[13px]">
            {KEYS.map(([k, t]) => (
              <li key={k} className="flex items-center gap-3">
                <Kbd>{k}</Kbd>
                <span>{t}</span>
              </li>
            ))}
          </ul>
          <p className="m-0 text-[12px] text-c-muted">Průvodce jde kdykoli spustit znovu v Nastavení.</p>
        </>
      );
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-labelledby="wizard-title">
      <div className="flex max-h-full w-full max-w-[600px] flex-col gap-5 overflow-auto rounded-[14px] border border-c-line bg-c-panel p-6">
        <div className="flex flex-col gap-3">
          <div className="flex gap-1.5" aria-hidden="true">
            {STEPS.map((_, i) => (
              <span key={i} className="h-1 flex-1 overflow-hidden rounded-full bg-c-line">
                <span className={cx("block h-full origin-left rounded-full bg-c-accent transition-transform duration-300 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none", i <= step ? "scale-x-100" : "scale-x-0")} />
              </span>
            ))}
          </div>
          <div className="flex items-baseline justify-between">
            <h2 id="wizard-title" className="m-0 font-[family-name:var(--font-display)] text-[22px] font-black">
              {step === 0 ? "Vítej ve VAVIS Web Extension" : STEPS[step]}
            </h2>
            <span className="text-[12px] text-c-muted tnum">
              {step + 1} / {STEPS.length}
            </span>
          </div>
        </div>

        <div key={step} className="gg-slide flex flex-col gap-3 text-[14px]">
          {body}
        </div>
        {note ? <p className={cx("m-0 text-[13px]", note.ok ? "text-c-ok" : "text-c-bad")}>{note.text}</p> : null}

        <div className="flex items-center gap-2">
          {step === 0 ? (
            <Btn variant="ghost" onClick={() => void finish()}>
              Přeskočit
            </Btn>
          ) : (
            <Btn variant="ghost" onClick={() => setStep(step - 1)}>
              <ArrowLeft /> Zpět
            </Btn>
          )}
          <span className="flex-1" />
          <Btn variant="act" onClick={() => (last ? void finish() : setStep(step + 1))}>
            {last ? (
              <>
                <Check /> Začít
              </>
            ) : (
              <>
                Další <ArrowRight />
              </>
            )}
          </Btn>
        </div>
      </div>
    </div>
  );
}
