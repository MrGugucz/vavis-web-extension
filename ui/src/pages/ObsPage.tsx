// /obs – zdroj „Prohlížeč“ v OBS: průhledné pozadí, bez kurzoru, panel 1920×1080 přizpůsobený (contain).
import { useEffect } from "react";
import { VavisPanel } from "@/display/VavisPanel";
import { connectVavis } from "@/lib/vavis/socket";

export function ObsPage() {
  useEffect(() => {
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
    document.body.style.cursor = "none";
    document.body.style.overflow = "hidden";
    return connectVavis();
  }, []);
  return (
    <div style={{ position: "fixed", inset: 0 }}>
      <VavisPanel fit="contain" />
    </div>
  );
}
