// Pohled Zprávy: operativní zpráva na panelu + operativní hlášení VAVIS (druh, důvod z Parameters.json, text, délka).
import { useEffect, useState } from "react";
import { Radio, Square, Volume2 } from "lucide-react";
import { useVavis } from "@/lib/vavis/store";
import {
  getOperativeReasons,
  getReasons,
  sendAction,
} from "@/lib/vavis/actions";
import { Btn, Field, Section, Switch } from "./ui";
import { Page, PanelPreview } from "./Page";
import { MESSAGE_KINDS, capitalize } from "./labels";

export function MessagesView() {
  const s = useVavis();
  const [reasons, setReasons] = useState<string[]>([]);
  const [withSound, setWithSound] = useState<string[]>([]);
  const [kindId, setKindId] = useState(MESSAGE_KINDS[0].id);
  const [reason, setReason] = useState("");
  const [text, setText] = useState(MESSAGE_KINDS[0].text);
  const [seconds, setSeconds] = useState(20);
  const [announce, setAnnounce] = useState(true);
  const [last, setLast] = useState<{
    kind: string;
    reason: string | null;
    label: string;
  } | null>(null);
  const kind = MESSAGE_KINDS.find((k) => k.id === kindId) ?? MESSAGE_KINDS[0];

  useEffect(() => {
    getReasons()
      .then(setReasons)
      .catch(() => setReasons([]));
  }, [s.dataLoaded]);

  useEffect(() => {
    if (!kind.reason) return setWithSound([]);
    getOperativeReasons(kind.id)
      .then(setWithSound)
      .catch(() => setWithSound([]));
  }, [kind.id, kind.reason, s.dataLoaded]);

  const fill = (id: string, r: string) => {
    const t = MESSAGE_KINDS.find((x) => x.id === id) ?? MESSAGE_KINDS[0];
    setText(t.text.replace("{reason}", r || "…"));
  };
  const leftSec = s.message
    ? Math.max(
        0,
        Math.round((s.message.until - (Date.now() + s.clockOffsetMs)) / 1000),
      )
    : 0;
  // hlášení jde, když druh důvod nepotřebuje, nebo když má vybraný důvod nahrávku
  const canAnnounce =
    !kind.reason || (reason !== "" && withSound.includes(reason));
  const sortedReasons = [...reasons].sort(
    (a, b) => Number(withSound.includes(b)) - Number(withSound.includes(a)),
  );

  const send = () => {
    void sendAction({
      type: "setMessage",
      category: kind.category,
      text: text.trim() || kind.text,
      seconds,
      detail: reason ? capitalize(reason) : null,
    });
    const op = {
      kind: kind.id,
      reason: kind.reason ? reason : null,
      label: kind.title,
    };
    if (announce && canAnnounce)
      void sendAction({ type: "playOperative", ...op });
    setLast(canAnnounce ? op : null);
  };

  return (
    <Page title="Zprávy">
      <div className="grid grid-cols-[minmax(0,560px)_minmax(0,1fr)] items-start gap-6 pb-2 compact:grid-cols-1 compact:gap-4">
        <Section title="Operativní zpráva">
          <Field label="Hlášení">
            <select
              value={kindId}
              onChange={(e) => {
                setKindId(e.target.value);
                fill(e.target.value, reason);
              }}
            >
              {MESSAGE_KINDS.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.title}
                </option>
              ))}
            </select>
          </Field>
          {kind.reason ? (
            <Field
              label="Důvod"
              hint="Z Parameters.json. Nahoře jsou důvody s nahrávkou."
            >
              <select
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  fill(kindId, e.target.value);
                }}
              >
                <option value="">— vyber důvod —</option>
                {sortedReasons.map((r) => (
                  <option key={r} value={r}>
                    {withSound.includes(r) ? r : `${r} (jen text, bez hlášení)`}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
          <Field label="Text na panelu">
            <textarea
              rows={4}
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="resize-y"
            />
          </Field>
          <div className="flex items-end gap-2">
            <Field label="Délka (s)">
              <input
                className="w-24 tnum"
                type="number"
                min={5}
                max={300}
                value={seconds}
                onChange={(e) => setSeconds(Number(e.target.value) || 20)}
              />
            </Field>
            <p className="m-0 pb-2 text-[12px] text-c-muted">
              Spodní lišta: <span className="text-c-bad">{kind.category}</span>
              {reason && kind.reason ? (
                <>
                  {" "}
                  / <span className="text-c-bad">{capitalize(reason)}</span>
                </>
              ) : null}
            </p>
          </div>
          <Switch
            checked={announce && canAnnounce}
            disabled={!canAnnounce}
            onChange={setAnnounce}
            label="Zahlásit (zvuk z RawBank)"
            hint={
              canAnnounce
                ? "Ve všech jazycích vlaku, jako VAVIS."
                : kind.reason
                  ? "Nejdřív vyber důvod s nahrávkou."
                  : undefined
            }
          />
          <div className="grid grid-cols-2 gap-2">
            <Btn disabled={!s.route} onClick={send}>
              <Radio /> Vysílat zprávu
            </Btn>
            <Btn
              disabled={!s.messageActive}
              onClick={() => sendAction({ type: "clearMessage" })}
            >
              <Square /> Ukončit
            </Btn>
          </div>
          {s.messageActive && s.message ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="m-0 text-[13px] text-c-ok">
                Na panelu běží „{s.message.category}“ – zbývá {leftSec} s.
              </p>
              {last ? (
                <Btn
                  disabled={s.announce.playing}
                  onClick={() => sendAction({ type: "playOperative", ...last })}
                >
                  <Volume2 /> Zahlásit znovu
                </Btn>
              ) : null}
            </div>
          ) : !s.route ? (
            <p className="m-0 text-[13px] text-c-muted">
              Zprávu půjde vysílat, až načteš vlak.
            </p>
          ) : null}
          {s.announce.lastError && !s.announce.playing ? (
            <p className="m-0 text-[12px] text-c-bad">
              Hlášení: {s.announce.lastError}
            </p>
          ) : null}
        </Section>
        <Section title="Náhled panelu">
          <div className="flex flex-col gap-2">
            <PanelPreview />
            <span className="text-[12px] text-c-muted">
              Takhle zprávu uvidí OBS a zařízení v síti.
            </span>
          </div>
        </Section>
      </div>
    </Page>
  );
}
