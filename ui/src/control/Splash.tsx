// Úvodní animace po spuštění aplikace: podpis Gugu (1,5 s), pak 3D V se znělkou (gong G–E–C).
// Obraz V: 3D animace z motionclaude/vavis-loading (three.js, splash3d.js), tóny sedí na 0,05 / 0,55 / 1,05 s.
import { useEffect, useRef, useState } from "react";
import "@fontsource/barlow/500.css";
import "@fontsource/barlow/700.css";
import gongUrl from "@/assets/splash-gong.wav";
import { SignatureMascot } from "./Mascot";

/** Podpis Gugu před 3D V (maskot, mrknutí, „gugu.“, dopad tečky). Klik nebo klávesa ho přeskočí. */
const SIG_MS = 1500;

export function Splash({ onDone }: { onDone: () => void }) {
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  // Tmavé pozadí, než se načte three.js a vykreslí první snímek – ať neprobliknou ovládací prvky.
  const [phase, setPhase] = useState<"sig" | "v" | "live">("sig");

  useEffect(() => {
    const ctrl = new AbortController();
    let finished = false; // animace doběhla → znělka smí dohrát i po zavření úvodu
    const audio = new Audio(gongUrl);
    audio.preload = "auto";
    audio.volume = 0.3; // znělka je nahraná nahlas – jen jemné podbarvení startu

    const module = import("./splash3d.js");
    const sigDone = new Promise<void>((res) => {
      const done = () => {
        clearTimeout(t);
        window.removeEventListener("pointerdown", done, true);
        window.removeEventListener("keydown", done, true);
        res();
      };
      const t = setTimeout(done, SIG_MS);
      window.addEventListener("pointerdown", done, true);
      window.addEventListener("keydown", done, true);
      ctrl.signal.addEventListener("abort", done);
    }).then(() => {
      if (!ctrl.signal.aborted) setPhase("v");
    });
    const ready = new Promise<void>((res) => {
      if (audio.readyState >= 3) return res();
      audio.addEventListener("canplaythrough", () => res(), { once: true });
      audio.addEventListener("error", () => res(), { once: true });
      setTimeout(res, 800);
    });

    // Animace startuje ve chvíli, kdy začne hrát zvuk (nebo hned, když zvuk nejde).
    Promise.all([module, ready, sigDone])
      .then(async ([{ playSplash }]) => {
        if (ctrl.signal.aborted) return;
        await audio.play().catch(() => undefined);
        if (ctrl.signal.aborted) return;
        await playSplash({ sound: false, signal: ctrl.signal, onLive: () => setPhase("live") });
        if (ctrl.signal.aborted) return;
        finished = true;
        doneRef.current();
      })
      .catch(() => {
        // bez WebGL apod. – úvod přeskočíme, aplikace jede dál
        if (!ctrl.signal.aborted) {
          finished = true;
          doneRef.current();
        }
      });

    return () => {
      ctrl.abort();
      if (!finished) audio.pause();
    };
  }, []);

  if (phase === "live") return null;
  if (phase === "v") return <div className="gg-handoff fixed inset-0 z-[2147483001] bg-[#070E20]" aria-hidden="true" />;
  return (
    <div className="fixed inset-0 z-[2147483001] flex items-center justify-center gap-3.5 bg-c-bg" role="img" aria-label="gugu. studios">
      <SignatureMascot size={76} />
      <svg viewBox="0 0 248 118" width={136} height={65} aria-hidden="true" className="overflow-visible">
        <g transform="translate(8 8)" fill="none" stroke="#F4F2EE" strokeWidth={14} strokeLinecap="round" strokeLinejoin="round">
          <circle className="gg-sig-draw" cx="17" cy="22" r="17" pathLength={100} />
          <path className="gg-sig-draw" d="M34 5 V50 A17 17 0 0 1 2.3 58.5" pathLength={100} />
          <path className="gg-sig-draw" d="M56 5 V22 A17 17 0 0 0 90 22 V5" pathLength={100} />
          <circle className="gg-sig-draw" cx="129" cy="22" r="17" pathLength={100} />
          <path className="gg-sig-draw" d="M146 5 V50 A17 17 0 0 1 114.3 58.5" pathLength={100} />
          <path className="gg-sig-draw" d="M168 5 V22 A17 17 0 0 0 202 22 V5" pathLength={100} />
        </g>
        <circle className="gg-sig-dot" cx="230" cy="38.5" r="8.5" fill="#F26B1D" />
      </svg>
    </div>
  );
}
