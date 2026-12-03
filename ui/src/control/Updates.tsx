// Aktualizace z GitHubu: kontrola při spuštění (lze vypnout v Nastavení) a ruční kontrola.
// Nikdy neinstaluje sama – jen upozorní; instaluje se až po kliknutí.
import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { getSettings, isTauri } from "@/lib/vavis/actions";
import { Btn } from "./ui";

export type UpdateState =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "none" }
  | { kind: "available"; update: Update }
  | { kind: "installing"; percent: number | null }
  | { kind: "error"; text: string };

export async function checkForUpdate(): Promise<UpdateState> {
  try {
    const u = await check();
    return u ? { kind: "available", update: u } : { kind: "none" };
  } catch (e) {
    return { kind: "error", text: `Kontrola aktualizací selhala: ${String(e)}` };
  }
}

/** Stáhne, nainstaluje (instalátor ukáže jen průběh) a znovu spustí aplikaci. */
export async function installUpdate(update: Update, onState: (s: UpdateState) => void) {
  let total = 0;
  let done = 0;
  onState({ kind: "installing", percent: null });
  try {
    await update.downloadAndInstall((ev) => {
      if (ev.event === "Started") total = ev.data.contentLength ?? 0;
      if (ev.event === "Progress") {
        done += ev.data.chunkLength;
        onState({ kind: "installing", percent: total ? Math.round((done / total) * 100) : null });
      }
    });
    await relaunch();
  } catch (e) {
    onState({ kind: "error", text: `Aktualizace se nepovedla: ${String(e)}` });
  }
}

export function UpdateStatus({ state, onInstall }: { state: UpdateState; onInstall: () => void }) {
  switch (state.kind) {
    case "checking":
      return <span className="text-c-muted">Hledám novou verzi…</span>;
    case "none":
      return <span className="text-c-ok">Máš nejnovější verzi.</span>;
    case "available":
      return (
        <span className="flex flex-wrap items-center gap-3">
          <span>
            Je dostupná verze <b className="text-c-ok">{state.update.version}</b>.
          </span>
          <Btn onClick={onInstall}>
            <Download /> Aktualizovat
          </Btn>
        </span>
      );
    case "installing":
      return <span className="text-c-muted">Stahuji a instaluji{state.percent != null ? ` (${state.percent} %)` : "…"} Aplikace se pak sama spustí znovu.</span>;
    case "error":
      return <span className="text-c-bad">{state.text}</span>;
    default:
      return null;
  }
}

/** Lišta nahoře v okně: ukáže se jen když je nová verze (nebo běží instalace). */
export function UpdateBanner() {
  const [state, setState] = useState<UpdateState>({ kind: "idle" });
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (!isTauri()) return;
    getSettings()
      .then((s) => (s.checkUpdates ? checkForUpdate() : ({ kind: "idle" } as UpdateState)))
      .then((st) => {
        // tichá kontrola: chybu sítě při startu neukazujeme, jen nalezenou verzi
        if (st.kind === "available") setState(st);
      })
      .catch(() => undefined);
  }, []);

  if (hidden || (state.kind !== "available" && state.kind !== "installing" && state.kind !== "error")) return null;
  return (
    <div role="status" className="flex items-center gap-3 rounded-[14px] bg-c-on px-3 py-2 text-[13px]">
      <div className="flex-1">
        <UpdateStatus state={state} onInstall={() => state.kind === "available" && void installUpdate(state.update, setState)} />
      </div>
      {state.kind !== "installing" && (
        <button type="button" aria-label="Skrýt" title="Později" onClick={() => setHidden(true)} className="cursor-pointer text-c-muted hover:text-c-text [&_svg]:size-4">
          <X />
        </button>
      )}
    </div>
  );
}
