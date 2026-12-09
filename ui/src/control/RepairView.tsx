// Pohled Opravy: nahradí TimeTable.xml / Config.xml ve VAVIS opravenou verzí (se zálohou) a umí zálohu vrátit.
// ZATÍM BEZ DESIGNU – jen funkční kostra ze stávajících prvků (Page, Section, Btn). Popis v docs/opravy.md.
import { useCallback, useEffect, useState } from "react";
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
import { Btn, Section } from "./ui";
import { Page } from "./Page";

export function RepairView() {
  const [items, setItems] = useState<RepairStatus[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [voice, setVoice] = useState<VoiceState | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceForm, setVoiceForm] = useState<VoiceSettings | null>(null);

  const reload = useCallback(() => {
    voiceStatus()
      .then((v) => {
        setVoice(v);
        setVoiceError(null);
        setVoiceForm({
          gong: v.gong ?? "new",
          voice: v.voice ?? "kacena",
          trainName: v.trainName ?? false,
        });
      })
      .catch((e) => {
        setVoice(null);
        setVoiceError(String(e));
      });
    repairStatus()
      .then((x) => {
        setItems(x);
        setError(null);
      })
      .catch((e) => setError(String(e)));
  }, []);
  useEffect(reload, [reload]);

  const run = async (job: () => Promise<string>) => {
    setBusy(true);
    try {
      setMsg({ ok: true, text: await job() });
    } catch (e) {
      setMsg({ ok: false, text: String(e) });
    } finally {
      setBusy(false);
      reload();
    }
  };

  const confirmWrite = (it: RepairStatus) =>
    window.confirm(
      `Přepsat ${it.targetPath}?\n\nPůvodní soubor se zazálohuje. Ideálně nejdřív zavři VAVIS.exe.`,
    );

  return (
    <Page
      title="Opravy"
      subtitle="Nahradí soubory VAVIS opravenou verzí. Původní soubor se vždy zazálohuje."
      actions={<Btn onClick={() => void repairOpenBackups()}>Otevřít zálohy</Btn>}
    >
      {msg ? (
        <p className={msg.ok ? "text-c-ok" : "text-c-bad"}>{msg.text}</p>
      ) : null}
      {error ? <p className="text-c-bad">{error}</p> : null}
      {!items && !error ? <p className="text-c-muted">Načítám…</p> : null}
      <div className="flex flex-col gap-4">
        <Section title="Hlas soupravy Bee238 (Config.xml)">
          {voiceError ? <p className="m-0 text-c-bad">{voiceError}</p> : null}
          {voice && voiceForm ? (
            <div className="flex flex-col gap-2 text-[13px]">
              {voice.selectedComposition !== "Bee238" ? (
                <p className="m-0 text-c-warn">
                  Pozor: v Config.xml je vybraná souprava „{voice.selectedComposition}“, ne Bee238 – tohle nastavení se
                  pak při hlášení nepoužije.
                </p>
              ) : null}
              <label className="flex items-center gap-2">
                Znělka
                <select
                  value={voiceForm.gong}
                  onChange={(e) => setVoiceForm({ ...voiceForm, gong: e.target.value as VoiceSettings["gong"] })}
                >
                  <option value="new">Nový gong (gong1)</option>
                  <option value="old">Starý gong (gong)</option>
                </select>
                {voice.gong === null ? <span className="text-c-muted">teď: {voice.rawGong ?? "nenastaveno"}</span> : null}
              </label>
              <label className="flex items-center gap-2">
                Hlas
                <select
                  value={voiceForm.voice}
                  onChange={(e) => setVoiceForm({ ...voiceForm, voice: e.target.value as VoiceSettings["voice"] })}
                >
                  <option value="kacena">Kačena (CZ3)</option>
                  <option value="andula">Andula (CZ4)</option>
                </select>
                {voice.voice === null ? (
                  <span className="text-c-muted">teď: {voice.rawLangFolders ?? "nenastaveno"}</span>
                ) : null}
              </label>
              <label className="flex items-center gap-2">
                Jméno vlaku
                <select
                  value={voiceForm.trainName ? "ano" : "ne"}
                  onChange={(e) => setVoiceForm({ ...voiceForm, trainName: e.target.value === "ano" })}
                >
                  <option value="ano">Ano (true)</option>
                  <option value="ne">Ne (false)</option>
                </select>
              </label>
              <div>
                <Btn disabled={busy} onClick={() => void run(() => voiceSave(voiceForm))}>
                  Uložit do Config.xml
                </Btn>
              </div>
            </div>
          ) : null}
        </Section>
        {items?.map((it) => (
          <Section key={it.id} title={it.label}>
            <div className="text-[13px]">
              <div>
                Soubor: <code>{it.targetPath}</code>{" "}
                {it.targetExists ? "" : "(neexistuje)"}
              </div>
              <div>
                Oprava s aplikací:{" "}
                {it.bundledFix
                  ? it.applied
                    ? "je nahraná"
                    : "je k dispozici, není nahraná"
                  : "žádná není dodaná"}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Btn
                disabled={busy || !it.bundledFix || it.applied}
                onClick={() =>
                  confirmWrite(it) && void run(() => repairApply(it.id, null))
                }
              >
                Nahrát dodanou opravu
              </Btn>
              <Btn
                disabled={busy}
                onClick={async () => {
                  const p = await repairPickFile();
                  if (p && confirmWrite(it))
                    void run(() => repairApply(it.id, p));
                }}
              >
                Vybrat soubor…
              </Btn>
            </div>
            <div className="text-[13px]">
              <div className="mb-1 font-semibold">Zálohy</div>
              {it.backups.length === 0 ? (
                <span className="text-c-muted">Zatím žádné.</span>
              ) : (
                <ul className="m-0 flex list-none flex-col gap-1 p-0">
                  {it.backups.map((b) => (
                    <li key={b} className="flex items-center gap-2">
                      <code className="flex-1">{b}</code>
                      <Btn
                        disabled={busy}
                        onClick={() =>
                          confirmWrite(it) &&
                          void run(() => repairRestore(it.id, b))
                        }
                      >
                        Vrátit
                      </Btn>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Section>
        ))}
      </div>
    </Page>
  );
}
