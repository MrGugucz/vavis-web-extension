// Pohled Zprávy: operativní zpráva na panelu (druh, důvod z Parameters.json, text, délka).
import { useEffect, useState } from "react";
import { Radio, Square } from "lucide-react";
import { useVavis } from "@/lib/vavis/store";
import { getReasons, sendAction } from "@/lib/vavis/actions";
import { Btn, Field, Section } from "./ui";
import { MESSAGE_KINDS, capitalize } from "./labels";

export function MessagesView() {
  const s = useVavis();
  const [reasons, setReasons] = useState<string[]>([]);
  const [kind, setKind] = useState(MESSAGE_KINDS[0].id);
  const [reason, setReason] = useState("");
  const [text, setText] = useState(MESSAGE_KINDS[0].text);
  const [seconds, setSeconds] = useState(20);

  useEffect(() => {
    getReasons()
      .then(setReasons)
      .catch(() => setReasons([]));
  }, [s.dataLoaded]);

  const station = s.route?.stops[s.current]?.shortName ?? "";
  const fill = (k: string, r: string) => {
    const t = MESSAGE_KINDS.find((x) => x.id === k) ?? MESSAGE_KINDS[0];
    setText(t.text.replace("{reason}", r || "…").replace("{station}", station));
  };
  const leftSec = s.message ? Math.max(0, Math.round((s.message.until - (Date.now() + s.clockOffsetMs)) / 1000)) : 0;

  return (
    <div className="flex flex-col gap-5 p-4">
      <Section title="Operativní zpráva">
        <div className="grid grid-cols-2 gap-2">
          <Field label="Druh">
            <select
              value={kind}
              onChange={(e) => {
                setKind(e.target.value);
                fill(e.target.value, reason);
              }}
            >
              {MESSAGE_KINDS.map((k) => (
                <option key={k.id}>{k.id}</option>
              ))}
            </select>
          </Field>
          <Field label="Důvod (Parameters.json)">
            <select
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                fill(kind, e.target.value);
              }}
            >
              <option value="">— bez důvodu —</option>
              {reasons.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Text na panelu">
          <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} className="resize-y" />
        </Field>
        <div className="flex items-end gap-2">
          <Field label="Délka (s)">
            <input className="w-24 tnum" type="number" min={5} max={300} value={seconds} onChange={(e) => setSeconds(Number(e.target.value) || 20)} />
          </Field>
          <p className="m-0 pb-2 text-[12px] text-c-muted">
            Spodní lišta: <span className="text-c-bad">{kind}</span>
            {reason ? (
              <>
                {" "}
                / <span className="text-c-bad">{capitalize(reason)}</span>
              </>
            ) : null}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Btn
            variant="primary"
            disabled={!s.route}
            onClick={() => sendAction({ type: "setMessage", category: kind, text: text.trim() || MESSAGE_KINDS[0].text, seconds, detail: reason ? capitalize(reason) : null })}
          >
            <Radio /> Vysílat zprávu
          </Btn>
          <Btn disabled={!s.messageActive} onClick={() => sendAction({ type: "clearMessage" })}>
            <Square /> Ukončit
          </Btn>
        </div>
        {s.messageActive && s.message ? (
          <p className="m-0 text-[13px] text-c-accent">
            Na panelu běží „{s.message.category}“ – zbývá {leftSec} s.
          </p>
        ) : !s.route ? (
          <p className="m-0 text-[13px] text-c-muted">Zprávu lze vysílat po načtení vlaku.</p>
        ) : null}
      </Section>
    </div>
  );
}
