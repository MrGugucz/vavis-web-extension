// Nastavení → Opravy: nahradí TimeTable.xml / Config.xml ve VAVIS opravenou verzí (vždy se zálohou) a umí zálohu vrátit.
// Nahoře hlas soupravy Bee238 (Config.xml). Popis jádra v docs/opravy.md, design podle Gugu (DESIGN.md).
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { FolderOpen, RotateCcw, Save, Upload } from "lucide-react";
import {
  repairApply,
  repairOpenBackups,
  repairPickFile,
  repairRestore,
  repairStatus,
  voiceSave,
  voiceStatus,
  type RepairStatus,
  type VoiceSettings,
  type VoiceState,
} from "@/lib/vavis/actions";
import { LineLoader, Mascot } from "./Mascot";
import { Paw } from "./Paw";
import { wlsekSay } from "./sfx";
import { Banner, Btn, Dot, Empty, Section, Segmented, cx } from "./ui";
import { Columns, Page } from "./Page";

type Result = { ok: boolean; text: string; n: number };

/** Potvrzení zápisu do složky VAVIS – Wlšek drží tlapku „počkej“. */
function ConfirmDialog({ title, children, confirm, onConfirm, onCancel }: { title: string; children: ReactNode; confirm: string; onConfirm: () => void; onCancel: () => void }) {
  const okRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    okRef.current?.focus({ preventScroll: true });
    wlsekSay("pop");
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onCancel]);
  return (
    <div className="gg-fade-in fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
      <div className="gg-dialog-in flex w-full max-w-[460px] flex-col gap-4 rounded-[14px] border border-c-line bg-c-panel p-5 shadow-[0_18px_48px_rgba(0,0,0,.45)]">
        <div className="flex items-start gap-3.5">
          <div className="relative shrink-0" style={{ width: 92, height: 66 }}>
            <Mascot kind="you" size={64} />
            <div className="absolute" style={{ left: 44, top: 4 }}>
              <Paw kind="stop" size={52} decorative />
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-1.5 text-[14px]">
            <h2 id="confirm-title" className="m-0 font-[family-name:var(--font-display)] text-[20px] font-black leading-[1.1]">
              {title}
            </h2>
            {children}
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Btn variant="ghost" onClick={onCancel}>
            Zrušit
          </Btn>
          <Btn ref={okRef} variant="act" onClick={onConfirm}>
            {confirm}
          </Btn>
        </div>
      </div>
    </div>
  );
}

function fileName(path: string) {
  return path.split(/[\\/]/).pop() ?? path;
}

/** Záloha „TimeTable-20261209-203512.xml“ → „9. 12. 2026 20:35:12“. */
function backupLabel(name: string) {
  const m = /(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/.exec(name);
  return m ? `${Number(m[3])}. ${Number(m[2])}. ${m[1]} ${m[4]}:${m[5]}:${m[6]}` : name;
}

export function RepairView({ tabs }: { tabs?: ReactNode }) {
  const [items, setItems] = useState<RepairStatus[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [voice, setVoice] = useState<VoiceState | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceForm, setVoiceForm] = useState<VoiceSettings | null>(null);
  const [ask, setAsk] = useState<{ item: RepairStatus; what: string; job: () => Promise<string> } | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);

  const reload = useCallback(() => {
    voiceStatus()
      .then((v) => {
        setVoice(v);
        setVoiceError(null);
        setVoiceForm({ gong: v.gong ?? "new", voice: v.voice ?? "kacena", trainName: v.trainName ?? false });
      })
      .catch((e) => {
        setVoice(null);
        setVoiceError(String(e));
      });
    return repairStatus()
      .then((x) => {
        setItems(x);
        setError(null);
        return x;
      })
      .catch((e) => {
        setError(String(e));
        return null;
      });
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);

  const run = async (id: string, job: () => Promise<string>) => {
    const before = items?.find((i) => i.id === id)?.backups[0] ?? null;
    setBusy(id);
    try {
      const text = await job();
      setResult({ ok: true, text, n: Date.now() });
      wlsekSay("pop");
    } catch (e) {
      setResult({ ok: false, text: String(e), n: Date.now() });
      wlsekSay("hmm");
    } finally {
      setBusy(null);
      const next = await reload();
      // nová záloha přijede do seznamu
      const top = next?.find((i) => i.id === id)?.backups[0] ?? null;
      setFresh(top && top !== before ? top : null);
    }
  };

  const voiceDirty =
    !!voice && !!voiceForm && (voice.gong !== voiceForm.gong || voice.voice !== voiceForm.voice || voice.trainName !== voiceForm.trainName);

  const banner = result ? (
    <div key={result.n} className="gg-banner-in">
      <Banner
        tone={result.ok ? "watch" : "alarm"}
        icon={result.ok ? <Paw kind="thumb" size={28} decorative /> : <Mascot kind="oops" size={28} />}
        title={result.ok ? "Hotovo" : "Nepovedlo se – ve VAVIS se nic nezměnilo"}
        action={
          <Btn variant="ghost" onClick={() => setResult(null)}>
            Zavřít
          </Btn>
        }
      >
        <span className="text-c-muted">{result.text}</span>
      </Banner>
    </div>
  ) : null;

  const actions = (
    <Btn variant="ghost" onClick={() => void repairOpenBackups()}>
      <FolderOpen /> Otevřít zálohy
    </Btn>
  );

  if (error && !items)
    return (
      <Page title="Nastavení" tabs={tabs} actions={actions}>
        <Empty mascot={<Mascot kind="sleep" />} title="Není co opravit">
          {error.includes("VAVIS") ? error : `Opravy potřebují složku VAVIS. ${error}`}
        </Empty>
      </Page>
    );

  return (
    <Page title="Nastavení" subtitle="Opravy souborů VAVIS – původní soubor se vždy zazálohuje." tabs={tabs} actions={actions}>
      <div className="flex flex-col gap-4">
        {banner}
        {!items ? <LineLoader label="Načítám stav oprav" /> : null}
        <Columns>
          <Section
            title="Hlas soupravy Bee238"
            actions={
              <Btn
                disabled={!voiceDirty || busy !== null}
                onClick={() => voiceForm && void run("voice", () => voiceSave(voiceForm))}
              >
                <Save /> Uložit do Config.xml
              </Btn>
            }
          >
            {voiceError ? <p className="m-0 text-[13px] text-c-bad">{voiceError}</p> : null}
            {voice && voiceForm ? (
              <div className="flex flex-col gap-3 text-[14px]">
                {voice.selectedComposition !== "Bee238" ? (
                  <Banner tone="you" title="Vybraná je jiná souprava">
                    <span className="text-c-muted">
                      V Config.xml je souprava „{voice.selectedComposition}“, ne Bee238 – tohle nastavení se při hlášení nepoužije.
                      Nahraj dodaný Config.xml níže.
                    </span>
                  </Banner>
                ) : null}
                <VoiceRow label="Znělka" now={voice.gong === null ? (voice.rawGong ?? "nenastaveno") : null}>
                  <Segmented
                    label="Znělka"
                    value={voiceForm.gong}
                    onChange={(v) => setVoiceForm({ ...voiceForm, gong: v })}
                    options={[
                      { value: "new", label: "Nový gong" },
                      { value: "old", label: "Starý gong" },
                    ]}
                  />
                </VoiceRow>
                <VoiceRow label="Hlas" now={voice.voice === null ? (voice.rawLangFolders ?? "nenastaveno") : null}>
                  <Segmented
                    label="Hlas"
                    value={voiceForm.voice}
                    onChange={(v) => setVoiceForm({ ...voiceForm, voice: v })}
                    options={[
                      { value: "kacena", label: "Kačena" },
                      { value: "andula", label: "Andula" },
                    ]}
                  />
                </VoiceRow>
                <VoiceRow label="Jméno vlaku" now={null}>
                  <Segmented
                    label="Hlásit jméno vlaku"
                    value={voiceForm.trainName ? "ano" : "ne"}
                    onChange={(v) => setVoiceForm({ ...voiceForm, trainName: v === "ano" })}
                    options={[
                      { value: "ano", label: "Ano" },
                      { value: "ne", label: "Ne" },
                    ]}
                  />
                </VoiceRow>
                <p className="m-0 text-[12px] text-c-muted">
                  Mění se jen vůz Bee238 v Config.xml, před uložením se udělá záloha. Naše hlášení to použijí hned.
                </p>
              </div>
            ) : !voiceError ? (
              <LineLoader label="Načítám Config.xml" />
            ) : null}
          </Section>

          {items?.map((it) => {
            const state = !it.bundledFix ? "none" : it.applied ? "applied" : "ready";
            return (
              <Section key={it.id} title={it.label}>
                <div className="flex flex-col gap-1">
                  <span key={state} className="gg-state-in inline-flex items-center gap-2 text-[14px] font-semibold">
                    <Dot tone={state === "applied" ? "ok" : state === "ready" ? "warn" : "off"} />
                    {state === "applied" ? "Oprava nahraná" : state === "ready" ? "Oprava připravená, zatím nenahraná" : "Bez dodané opravy"}
                  </span>
                  <span className="break-all text-[12px] text-c-muted">
                    {it.targetPath}
                    {it.targetExists ? "" : " (soubor zatím neexistuje)"}
                  </span>
                </div>
                {busy === it.id ? (
                  <div className="flex items-center gap-3 text-[13px] text-c-muted">
                    <LineLoader width={120} label="Zálohuju a zapisuju" />
                    Zálohuju, kontroluju a zapisuju…
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Btn
                      disabled={busy !== null || !it.bundledFix || it.applied}
                      onClick={() => setAsk({ item: it, what: "dodanou opravou", job: () => repairApply(it.id, null) })}
                    >
                      <Upload /> Nahrát opravu
                    </Btn>
                    <Btn
                      variant="ghost"
                      disabled={busy !== null}
                      onClick={async () => {
                        const p = await repairPickFile();
                        if (p) setAsk({ item: it, what: `souborem ${fileName(p)}`, job: () => repairApply(it.id, p) });
                      }}
                    >
                      <FolderOpen /> Vybrat soubor…
                    </Btn>
                  </div>
                )}
                <div className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-semibold text-c-muted">Zálohy</span>
                  {it.backups.length === 0 ? (
                    <span className="text-[13px] text-c-muted">Zatím žádné – vzniknou při prvním nahrání.</span>
                  ) : (
                    <ul className="m-0 flex list-none flex-col gap-1 p-0">
                      {it.backups.map((b) => (
                        <li
                          key={b}
                          className={cx("flex items-center gap-2 rounded-[10px] px-2 py-1 text-[13px]", b === fresh && "gg-row-in bg-c-raised")}
                        >
                          <span className="min-w-0 flex-1 truncate tnum" title={b}>
                            {backupLabel(b)}
                          </span>
                          <Btn
                            variant="ghost"
                            disabled={busy !== null}
                            onClick={() => setAsk({ item: it, what: `zálohou z ${backupLabel(b)}`, job: () => repairRestore(it.id, b) })}
                          >
                            <RotateCcw /> Vrátit
                          </Btn>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </Section>
            );
          })}
        </Columns>
      </div>

      {ask ? (
        <ConfirmDialog
          title={`Přepsat ${fileName(ask.item.targetPath)}?`}
          confirm="Přepsat"
          onCancel={() => setAsk(null)}
          onConfirm={() => {
            const a = ask;
            setAsk(null);
            void run(a.item.id, a.job);
          }}
        >
          <p className="m-0">
            Nahradím ho {ask.what}. Původní soubor nejdřív zazálohuju, takže jde kdykoli vrátit.
          </p>
          <p className="m-0 text-[13px] text-c-muted">Ideálně nejdřív zavři VAVIS.exe, ať soubor nedrží.</p>
        </ConfirmDialog>
      ) : null}
    </Page>
  );
}

function VoiceRow({ label, now, children }: { label: string; now: string | null; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="w-28 shrink-0">
        {label}
        {now ? <small className="block text-[12px] text-c-muted">teď: {now}</small> : null}
      </span>
      {children}
    </div>
  );
}
