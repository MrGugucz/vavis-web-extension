// Neutrální náhrada za ui/src/brand (Gugu Studios). Použije se sama, když složka brand chybí – viz BRAND.md.
import { ArrowRight, Check, Hand, Lightbulb, ThumbsUp } from "lucide-react";
import type { PawKind } from "./pawShapes";

export type { PawKind };

const ICON = { thumb: ThumbsUp, wave: Hand, point: ArrowRight, idea: Lightbulb, stop: Hand, victory: ThumbsUp, ok: Check, fingers: ThumbsUp };

export function Paw({ kind, size = 120, className, decorative }: { kind: PawKind; size?: number; className?: string; decorative?: boolean }) {
  const Icon = ICON[kind];
  return (
    <span className={className} style={{ display: "inline-grid", placeItems: "center", width: size, height: size }} aria-hidden={decorative ? true : undefined}>
      <Icon size={size * 0.6} strokeWidth={1.75} className="text-c-accent" />
    </span>
  );
}
