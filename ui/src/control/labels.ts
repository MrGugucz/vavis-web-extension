import type { ScreenKind, SimPhase } from "@/lib/vavis/types";

export const SCREEN_LABELS: Record<ScreenKind, string> = {
  originList: "Výchozí stanice – seznam",
  nextTable: "Tabulka dalších stanic",
  nextBig: "Příští stanice",
  arriving: "Právě přijíždíme",
  speed: "Rychlost",
  connections: "Přípoje",
  final: "Konečná – Vystupte prosím",
  requestInfo: "Zastávka na znamení",
  requestPressed: "Zastavíme!",
  message: "Operativní zpráva",
};

export const MESSAGE_KINDS: { id: string; text: string }[] = [
  { id: "Zpoždění", text: "Vážení cestující, omlouváme se za zpoždění vlaku z důvodu {reason}." },
  {
    id: "Nehoda",
    text: "Vážení cestující, náš vlak zastavil z důvodu mimořádné události na trati. Nevystupujte prosím z vlaku a vyčkejte pokynů vlakového personálu.",
  },
  { id: "Porucha", text: "Vážení cestující, došlo k technické poruše vlaku. Požádáme vás o trpělivost." },
  { id: "Výluka", text: "Vážení cestující, v úseku probíhají výlukové práce. Omlouváme se za případné komplikace." },
];

export function phaseLabel(p: SimPhase): string {
  switch (p) {
    case "atOrigin":
      return "Výchozí stanice";
    case "enRoute":
      return "Na trati";
    case "atStation":
      return "Ve stanici";
    case "atFinal":
      return "Konečná stanice";
    default:
      return "Bez vlaku";
  }
}

export function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
