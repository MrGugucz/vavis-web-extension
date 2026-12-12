// © Gugu Studios – všechna práva vyhrazena, viz BRAND.md. Upravené verze aplikace tlapky nesmí použít.
// Wlškova tlapka – komiksová gesta z návrhu „Wlškovy tlapky“. Patří tam, kam Wlšek (úvod, prohlídka,
// prázdné a čekací stavy), nikdy do ovládacích prvků. Jemná smyčka podle gesta (gg-loop: stojí mimo okno).
import { PAW_SVG, type PawKind } from "./pawShapes";
import { cx } from "@/control/ui";

export type { PawKind };

const LABELS: Record<PawKind, string> = {
  thumb: "Wlškova tlapka, palec nahoru",
  wave: "Wlškova tlapka mává",
  point: "Wlškova tlapka ukazuje",
  idea: "Wlškova tlapka se zdviženým ukazováčkem",
  stop: "Wlškova tlapka ukazuje stop",
  victory: "Wlškova tlapka ukazuje vé",
  ok: "Wlškova tlapka ukazuje OK",
  fingers: "Wlškova tlapka se zkříženými prsty",
};

/** Smyčka podle gesta: mávání, šťouchání prstem, pohupování, nervózní třes u držení palců. */
const MOTION: Record<PawKind, string> = {
  thumb: "gg-paw-bob",
  wave: "gg-paw-wave",
  point: "gg-paw-poke",
  idea: "gg-paw-bob",
  stop: "gg-paw-bob",
  victory: "gg-paw-bob",
  ok: "gg-paw-bob",
  fingers: "gg-paw-jitter",
};

export function Paw({ kind, size = 120, className, decorative }: { kind: PawKind; size?: number; className?: string; decorative?: boolean }) {
  return (
    <svg
      viewBox="0 0 200 200"
      width={size}
      height={size}
      className={cx("gg-loop overflow-visible", MOTION[kind], className)}
      role={decorative ? undefined : "img"}
      aria-hidden={decorative ? true : undefined}
      aria-label={decorative ? undefined : LABELS[kind]}
      // statický obsah z návrhu (pawShapes.ts), žádný vstup od uživatele
      dangerouslySetInnerHTML={{ __html: PAW_SVG[kind] }}
    />
  );
}
