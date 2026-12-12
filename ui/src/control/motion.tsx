// Obecné pohyby aplikace (nepatří ke značce Gugu Studios): čárový loader, ekvalizér a pauza smyček mimo okno.
import { useEffect } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { isTauri } from "@/lib/vavis/actions";

/** Čárový loader (modrá čára běží po šedé). */
export function LineLoader({ width = 160, label }: { width?: number; label?: string }) {
  return (
    <svg viewBox={`0 0 ${width} 8`} width={width} height={8} className="gg-loop block" role={label ? "progressbar" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <path d={`M4 4 H${width - 4}`} stroke="var(--color-c-line)" strokeWidth={4} strokeLinecap="round" fill="none" />
      <path className="gg-line" d={`M4 4 H${width - 4}`} pathLength={100} stroke="var(--color-c-accent)" strokeWidth={4} strokeLinecap="round" fill="none" />
    </svg>
  );
}

/** Tři sloupce ekvalizéru – jen dokud hraje hlášení. */
export function Equalizer() {
  return (
    <span className="gg-loop inline-flex h-3.5 items-end gap-[3px] align-middle" aria-hidden="true">
      <span className="gg-eq block h-3.5 w-[3px] rounded-[2px] bg-current" />
      <span className="gg-eq block h-3.5 w-[3px] rounded-[2px] bg-current" />
      <span className="gg-eq block h-3.5 w-[3px] rounded-[2px] bg-current" />
    </span>
  );
}

/** Jak často se v aplikaci ověřuje, jestli je okno aktivní (událost o zaměření se při startu může ztratit). */
const FOCUS_POLL_MS = 1000;

/** Smyčky stojí, když okno aplikace není aktivní (vytabnuto do hry) – atribut data-away na <html>.
 *  V aplikaci podle zaměření okna z Tauri: WebView2 po Alt+Tab zpět nemusí poslat „focus“, dokud se do něj neklikne,
 *  a při startu se okno aktivuje dřív, než se stihne zaregistrovat posluchač – proto i pravidelná kontrola
 *  a klik nebo klávesa v okně (to je jistě aktivní). */
export function useAwayPause() {
  useEffect(() => {
    const root = document.documentElement;
    const tauri = isTauri();
    let focused = tauri ? true : document.hasFocus();
    // v aplikaci rozhoduje jen zaměření okna (minimalizace ho také ruší); document.hidden se ve WebView2 nedá věřit
    const apply = () => root.toggleAttribute("data-away", tauri ? !focused : document.hidden || !focused);
    const set = (f: boolean) => {
      focused = f;
      apply();
    };
    const onDom = () => (tauri ? apply() : set(document.hasFocus()));
    const onInput = () => set(true);
    let unlisten: (() => void) | undefined;
    let poll: ReturnType<typeof setInterval> | undefined;
    let dead = false;
    if (tauri) {
      const w = getCurrentWindow();
      // kontrola jen probouzí: ztrátu zaměření hlásí spolehlivě událost, zmeškat se dá jen to první zaměření
      const check = () =>
        w
          .isFocused()
          .then((f) => !dead && f && !focused && set(true))
          .catch(() => undefined);
      void check();
      poll = setInterval(check, FOCUS_POLL_MS);
      w.onFocusChanged(({ payload }) => set(payload))
        .then((u) => (dead ? u() : (unlisten = u)))
        .catch(() => undefined);
    }
    apply();
    window.addEventListener("focus", onDom);
    window.addEventListener("blur", onDom);
    document.addEventListener("visibilitychange", onDom);
    window.addEventListener("pointerdown", onInput, true);
    window.addEventListener("keydown", onInput, true);
    return () => {
      dead = true;
      unlisten?.();
      clearInterval(poll);
      window.removeEventListener("focus", onDom);
      window.removeEventListener("blur", onDom);
      document.removeEventListener("visibilitychange", onDom);
      window.removeEventListener("pointerdown", onInput, true);
      window.removeEventListener("keydown", onInput, true);
      root.removeAttribute("data-away");
    };
  }, []);
}
