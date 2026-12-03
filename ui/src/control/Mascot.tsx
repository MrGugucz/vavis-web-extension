// Wlšek – maskot Gugu – jako inline SVG, aby šly animovat jeho části (oči, zorničky, „z“).
// Smyčky mají třídu gg-loop – stojí, když okno aplikace není aktivní (viz useAwayPause).
import { useEffect } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { isTauri } from "@/lib/vavis/actions";
import { cx } from "./ui";

export type MascotKind = "watch" | "oops" | "you" | "sleep";

const HEAD = "M60 28 C80 28 92 38 96 51 L107 62 L96 66 Q92 88 60 102 Q28 88 24 66 L13 62 L24 51 C28 38 40 28 60 28 Z";

/** Hlava, uši, maska, čumák a vousky – stejné pro všechny nálady. */
function Body() {
  return (
    <>
      <g fill="#F4F2EE" stroke="#F4F2EE" strokeWidth={6} strokeLinejoin="round">
        <path d="M27 54 L30 9 L55 32 Z" />
        <path d="M93 54 L90 9 L65 32 Z" />
        <path d={HEAD} />
      </g>
      <path d="M27 54 L30 9 L55 32 Z" fill="#161616" />
      <path d="M93 54 L90 9 L65 32 Z" fill="#161616" />
      <path d="M33 42 L34.5 21 L46 32 Z" fill="#D9D4CC" />
      <path d="M87 42 L85.5 21 L74 32 Z" fill="#D9D4CC" />
      <path d={HEAD} fill="#161616" />
      <path d="M28 64 C36 58 46 60 52 66 L60 74 L68 66 C74 60 84 58 92 64 C90 80 76 94 60 99 C44 94 30 80 28 64 Z" fill="#FFFFFF" />
      <path d="M82 33 C72 24 54 22 42 30 C48 29 53 30 56 32 C46 33 38 40 33 52 C41 43 50 39 59 38 C56 42 54 47 54 52 C60 44 68 39 78 37 C80 36 81 35 82 33 Z" fill="#22C3E6" />
      <path d="M52 77 Q60 73 68 77 Q66 85 60 86 Q54 85 52 77 Z" fill="#161616" />
      <circle cx="72" cy="83" r="1.6" fill="#161616" />
      <circle cx="76" cy="87" r="1.6" fill="#161616" />
      <circle cx="71.5" cy="89.5" r="1.6" fill="#161616" />
    </>
  );
}

const SMILE = <path d="M53 91 Q60 96 67 91" fill="none" stroke="#161616" strokeWidth={2.6} strokeLinecap="round" />;

function Face({ kind }: { kind: MascotKind }) {
  switch (kind) {
    case "watch":
      return (
        <>
          <circle cx="44" cy="57" r="6.5" fill="#22C3E6" />
          <circle cx="76" cy="57" r="6.5" fill="#F26B1D" />
          <g className="gg-look">
            <circle cx="44.6" cy="57.6" r="2.8" fill="#161616" />
            <circle cx="75.4" cy="57.6" r="2.8" fill="#161616" />
          </g>
          {SMILE}
        </>
      );
    case "oops":
      return (
        <>
          <path d="M39 53 L48 57.5 L39 62" fill="none" stroke="#F4F2EE" strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" />
          <path d="M81 53 L72 57.5 L81 62" fill="none" stroke="#F4F2EE" strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" />
          <path d="M53 93 Q56.5 89 60 93 Q63.5 97 67 93" fill="none" stroke="#161616" strokeWidth={2.6} strokeLinecap="round" />
        </>
      );
    case "you":
      return (
        <>
          <g className="gg-blink">
            <circle cx="44" cy="57" r="6.5" fill="#22C3E6" />
            <g className="gg-you">
              <circle cx="76" cy="57" r="7.5" fill="#F26B1D" />
              <circle cx="78.2" cy="58.8" r="3" fill="#161616" />
            </g>
            <circle cx="46.4" cy="58.6" r="2.8" fill="#161616" />
            <circle className="gg-spark" cx="80" cy="54.5" r="1.3" fill="#FFFFFF" />
          </g>
          {SMILE}
        </>
      );
    case "sleep":
      return (
        <>
          <path d="M38 58 Q44 62 50 58" fill="none" stroke="#F4F2EE" strokeWidth={2.6} strokeLinecap="round" />
          <path d="M70 58 Q76 62 82 58" fill="none" stroke="#F4F2EE" strokeWidth={2.6} strokeLinecap="round" />
          <path className="gg-z" d="M96 22 h8 l-8 9 h8" fill="none" stroke="#22C3E6" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
          <path className="gg-z late" d="M106 10 h6 l-6 7 h6" fill="none" stroke="#22C3E6" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
          <path d="M56 92 Q60 94 64 92" fill="none" stroke="#161616" strokeWidth={2.6} strokeLinecap="round" />
        </>
      );
  }
}

const LABELS: Record<MascotKind, string> = { watch: "Wlšek hlídá", oops: "Wlšek: jejda", you: "Wlšek kouká na tebe", sleep: "Wlšek spí" };

/** Maskot s klidnou smyčkou podle nálady. */
export function Mascot({ kind, size = 96 }: { kind: MascotKind; size?: number }) {
  const inner = (
    <>
      <Body />
      <Face kind={kind} />
    </>
  );
  return (
    // nástup „jejda“ je jednorázový a mimo gg-loop – i při neaktivním okně (druhý monitor) se ukáže
    <svg viewBox="0 0 120 120" width={size} height={size} role="img" aria-label={LABELS[kind]} className={cx("overflow-visible", kind !== "oops" && "gg-loop")}>
      {kind === "oops" ? (
        <g className="gg-oops-in">
          <g className="gg-loop gg-wiggle">{inner}</g>
        </g>
      ) : kind === "sleep" ? (
        <g className="gg-breathe">{inner}</g>
      ) : kind === "you" ? (
        <g className="gg-tilt">{inner}</g>
      ) : (
        inner
      )}
    </svg>
  );
}

/** Maskot pro podpis v úvodu: oči se otevřou (mrknutí), jednou. */
export function SignatureMascot({ size = 76 }: { size?: number }) {
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden="true" className="gg-sig-mascot">
      <Body />
      <path className="gg-sig-lid" d="M39 58 Q44 61 49 58" fill="none" stroke="#F4F2EE" strokeWidth={2.4} strokeLinecap="round" />
      <path className="gg-sig-lid r" d="M71 58 Q76 61 81 58" fill="none" stroke="#F4F2EE" strokeWidth={2.4} strokeLinecap="round" />
      <g className="gg-sig-eye">
        <circle cx="44" cy="57" r="6.5" fill="#22C3E6" />
        <circle cx="44.6" cy="57.6" r="2.8" fill="#161616" />
      </g>
      <g className="gg-sig-eye r">
        <circle cx="76" cy="57" r="6.5" fill="#F26B1D" />
        <circle cx="75.4" cy="57.6" r="2.8" fill="#161616" />
      </g>
      {SMILE}
    </svg>
  );
}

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
