// /panel – zobrazení na zařízeních v síti (tablet, telefon, TV): černé pozadí, celá obrazovka.
import { useEffect, useState } from "react";
import { VavisPanel } from "@/display/VavisPanel";
import { connectVavis } from "@/lib/vavis/socket";
import { useVavis } from "@/lib/vavis/store";

const IDLE_MS = 3000;

export function PanelPage() {
  const link = useVavis((s) => s.link);
  const hasSnapshot = useVavis((s) => s.hasSnapshot);
  const [idle, setIdle] = useState(false);

  useEffect(() => {
    document.body.style.background = "black";
    document.body.style.overflow = "hidden";
    return connectVavis();
  }, []);

  useEffect(() => {
    let t = window.setTimeout(() => setIdle(true), IDLE_MS);
    const wake = () => {
      setIdle(false);
      window.clearTimeout(t);
      t = window.setTimeout(() => setIdle(true), IDLE_MS);
    };
    window.addEventListener("pointermove", wake);
    window.addEventListener("pointerdown", wake);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("pointermove", wake);
      window.removeEventListener("pointerdown", wake);
    };
  }, []);

  const fullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.();
  };

  return (
    <div style={{ position: "fixed", inset: 0, background: "black", cursor: idle ? "none" : "default" }}>
      <VavisPanel fit="contain" />
      {link !== "open" && (
        <div
          title={hasSnapshot ? "Spojení přerušeno – zobrazuji poslední stav" : "Připojuji…"}
          style={{ position: "fixed", top: 12, left: 12, width: 12, height: 12, borderRadius: 6, background: "#e8a33d", boxShadow: "0 0 0 3px rgba(0,0,0,.5)" }}
        />
      )}
      <button
        onClick={fullscreen}
        aria-label="Celá obrazovka"
        style={{
          position: "fixed",
          right: 16,
          bottom: 16,
          padding: "10px 14px",
          borderRadius: 10,
          border: "1px solid rgba(255,255,255,.25)",
          background: "rgba(0,0,0,.6)",
          color: "white",
          font: "500 15px system-ui, sans-serif",
          opacity: idle ? 0 : 1,
          transition: "opacity .4s",
          pointerEvents: idle ? "none" : "auto",
        }}
      >
        Celá obrazovka
      </button>
    </div>
  );
}
