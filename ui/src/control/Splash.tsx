// Úvodní animace po spuštění aplikace se znělkou (gong G–E–C).
// Choreografie převzata z vavis-splash.html: tahy písmene V na 1. a 2. tón, náraz na 3. tón.
import { useEffect, useRef } from "react";
import gongUrl from "@/assets/splash-gong.wav";
import "./splash.css";

const EASE = "cubic-bezier(0.16, 1, 0.3, 1)";
const SWEEP = "cubic-bezier(0.65, 0, 0.35, 1)";
const FADE = "cubic-bezier(0.4, 0, 0.2, 1)";

// Pevné časy v ms od t = 0 – sedí na tóny ve znělce (0,05 / 0,55 / 1,05 s).
const T = { stroke1: 50, stroke2: 550, impact: 1050, subtitle: 1170, settle: 1500, exit: 2350, end: 3000 } as const;
const STROKE = 450;

type Frame = Keyframe & { at: number };

export function Splash({ onDone }: { onDone: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    const el = root.current!;
    const q = <E extends Element>(s: string) => el.querySelector<E>(s)!;
    const anims: Animation[] = [];
    let cancelled = false;
    let finished = false; // animace doběhla → znělka smí dohrát i po zavření úvodu
    const audio = new Audio(gongUrl);
    audio.preload = "auto";
    audio.volume = 0.3; // znělka je nahraná nahlas – jen jemné podbarvení startu

    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      doneRef.current();
      return;
    }

    const start = (t0: number) => {
      if (cancelled) return;
      const track = (target: Element, from: number, to: number, frames: Frame[], opts: KeyframeAnimationOptions = {}) => {
        const dur = to - from;
        const kf = frames.map(({ at, ...p }) => ({ ...p, offset: (at - from) / dur }));
        const a = target.animate(kf, { duration: dur, delay: from, fill: "both", ...opts });
        a.startTime = t0; // všechny stopy na jedné časové ose → žádný posun mezi nimi
        anims.push(a);
        return a;
      };
      const stack = q<HTMLElement>(".stack"), mark = q<HTMLElement>(".mark");
      const s = stack.getBoundingClientRect(), m = mark.getBoundingClientRect();
      const offset = Math.round((s.top + s.height / 2 - (m.top + m.height / 2)) * 10) / 10;

      const s1 = T.stroke1, s2 = T.stroke2;
      const draw: Frame[] = [
        { at: s1, strokeDashoffset: "200", easing: EASE },
        { at: s1 + STROKE, strokeDashoffset: "100" },
        { at: s2, strokeDashoffset: "100", easing: EASE },
        { at: s2 + STROKE, strokeDashoffset: "0" },
      ];
      track(q(".v-path"), s1, s2 + STROKE, draw);
      track(q(".v-glow"), s1, s2 + STROKE, draw);
      track(q(".v-glow"), s1, 1800, [
        { at: s1, opacity: 0, easing: EASE },
        { at: 350, opacity: 0.5 },
        { at: s2, opacity: 0.5, easing: EASE },
        { at: 700, opacity: 1, easing: EASE },
        { at: T.impact, opacity: 0.55, easing: EASE },
        { at: 1150, opacity: 0.9, easing: EASE },
        { at: 1800, opacity: 0.35 },
      ]);
      track(q(".halo"), s2, 1900, [
        { at: s2, opacity: 0, transform: "scale(.7)", easing: EASE },
        { at: 720, opacity: 0.8, transform: "scale(1)", easing: EASE },
        { at: T.impact, opacity: 0.35, transform: "scale(1)", easing: EASE },
        { at: 1170, opacity: 0.85, transform: "scale(1.12)", easing: EASE },
        { at: 1900, opacity: 0.3, transform: "scale(1.06)" },
      ]);
      track(q(".ring"), T.impact, 1950, [{ at: T.impact, transform: "scale(.32)" }, { at: 1950, transform: "scale(1)" }], { easing: EASE });
      track(q(".ring"), T.impact, 1950, [
        { at: T.impact, opacity: 0 },
        { at: 1090, opacity: 0.7, easing: "cubic-bezier(.3,0,.2,1)" },
        { at: 1950, opacity: 0 },
      ]);
      track(mark, T.impact, 1750, [
        { at: T.impact, transform: `translate3d(0, ${offset}px, 0) scale(.96)` },
        { at: 1750, transform: "translate3d(0, 0, 0) scale(1)" },
      ], { easing: EASE });
      track(q(".word"), T.impact, T.impact + 700, [
        { at: T.impact, opacity: 0, transform: "translate3d(0, 14px, 0)" },
        { at: T.impact + 700, opacity: 1, transform: "translate3d(0, 0, 0)" },
      ], { easing: EASE });
      track(q(".sub"), T.subtitle, T.subtitle + 700, [
        { at: T.subtitle, opacity: 0, transform: "translate3d(0, 8px, 0)" },
        { at: T.subtitle + 700, opacity: 1, transform: "translate3d(0, 0, 0)" },
      ], { easing: EASE });
      track(q(".bar"), T.settle, T.settle + 250, [{ at: T.settle, opacity: 0 }, { at: T.settle + 250, opacity: 1 }], { easing: EASE });
      track(q(".bar i"), T.settle, T.exit, [{ at: T.settle, transform: "scaleX(0)" }, { at: T.exit, transform: "scaleX(1)" }], { easing: SWEEP });
      track(el, T.exit, T.end, [{ at: T.exit, transform: "scale(1)" }, { at: T.end, transform: "scale(1.03)" }], { easing: EASE });
      const fade = track(el, T.exit, T.end, [{ at: T.exit, opacity: 1 }, { at: T.end, opacity: 0 }], { easing: FADE });
      fade.finished.then(() => {
        if (cancelled) return;
        finished = true;
        doneRef.current();
      }, () => {});
    };

    // Animace startuje ve chvíli, kdy začne hrát zvuk (nebo hned, když zvuk nejde).
    const ready = new Promise<void>((res) => {
      if (audio.readyState >= 3) return res();
      audio.addEventListener("canplaythrough", () => res(), { once: true });
      audio.addEventListener("error", () => res(), { once: true });
      setTimeout(res, 800);
    });
    ready.then(() =>
      audio.play().then(
        () => start(performance.now() - audio.currentTime * 1000),
        () => start(performance.now()),
      ),
    );

    return () => {
      cancelled = true;
      anims.forEach((a) => a.cancel());
      if (!finished) audio.pause();
    };
  }, []);

  return (
    <div className="vsplash" ref={root} aria-hidden="true">
      <div className="stack">
        <div className="mark">
          <div className="halo" />
          <div className="ring" />
          <svg viewBox="0 0 120 100">
            <defs>
              <linearGradient id="vsGrad" x1="8" y1="0" x2="112" y2="0" gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor="#22D3EE" />
                <stop offset=".38" stopColor="#22D3EE" />
                <stop offset="1" stopColor="#6366F1" />
              </linearGradient>
              <filter id="vsBlur" x="-40%" y="-40%" width="180%" height="180%">
                <feGaussianBlur stdDeviation="4" />
              </filter>
              <clipPath id="vsClip">
                <rect x="-20" y="14" width="160" height="100" />
              </clipPath>
            </defs>
            <path className="v-stroke v-glow" d="M14 14 L60 86 L106 14" pathLength={200} stroke="url(#vsGrad)" strokeWidth={9} strokeLinejoin="miter" strokeMiterlimit={10} filter="url(#vsBlur)" />
            <path className="v-stroke v-path" d="M8.89 6 L60 86 L111.11 6" pathLength={200} clipPath="url(#vsClip)" stroke="url(#vsGrad)" strokeWidth={8} strokeLinejoin="miter" strokeMiterlimit={10} />
          </svg>
        </div>
        <div className="word">VAVIS</div>
        <div className="sub">WEB EXTENSION</div>
        <div className="bar">
          <i />
        </div>
      </div>
    </div>
  );
}
