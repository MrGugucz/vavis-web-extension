// Úvodní animace po spuštění aplikace se znělkou (gong G–E–C).
// Obraz: 3D animace z motionclaude/vavis-loading (three.js, splash3d.js), tóny sedí na 0,05 / 0,55 / 1,05 s.
import { useEffect, useRef, useState } from "react";
import "@fontsource/barlow/500.css";
import "@fontsource/barlow/700.css";
import gongUrl from "@/assets/splash-gong.wav";

export function Splash({ onDone }: { onDone: () => void }) {
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  // Tmavé pozadí, než se načte three.js a vykreslí první snímek – ať neprobliknou ovládací prvky.
  const [cover, setCover] = useState(true);

  useEffect(() => {
    const ctrl = new AbortController();
    let finished = false; // animace doběhla → znělka smí dohrát i po zavření úvodu
    const audio = new Audio(gongUrl);
    audio.preload = "auto";
    audio.volume = 0.3; // znělka je nahraná nahlas – jen jemné podbarvení startu

    const module = import("./splash3d.js");
    const ready = new Promise<void>((res) => {
      if (audio.readyState >= 3) return res();
      audio.addEventListener("canplaythrough", () => res(), { once: true });
      audio.addEventListener("error", () => res(), { once: true });
      setTimeout(res, 800);
    });

    // Animace startuje ve chvíli, kdy začne hrát zvuk (nebo hned, když zvuk nejde).
    Promise.all([module, ready])
      .then(async ([{ playSplash }]) => {
        if (ctrl.signal.aborted) return;
        await audio.play().catch(() => undefined);
        if (ctrl.signal.aborted) return;
        await playSplash({ sound: false, signal: ctrl.signal, onLive: () => setCover(false) });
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

  return cover ? <div className="fixed inset-0 z-[2147483001] bg-[#070E20]" aria-hidden="true" /> : null;
}
