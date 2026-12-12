// Neutrální náhrada za ui/src/brand (Gugu Studios). Použije se sama, když složka brand chybí – viz BRAND.md.
import { useEffect } from "react";

/** Bez úvodní animace: aplikace se ukáže hned. */
export function Splash({ onDone }: { onDone: () => void }) {
  useEffect(() => onDone(), [onDone]);
  return null;
}
