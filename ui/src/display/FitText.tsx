"use client";
// Text, který se sám zmenší, aby se vešel na jeden řádek (pevné měřítko plátna 1280×720).
import { useLayoutEffect, useRef, type CSSProperties } from "react";

export function FitText({
  text,
  maxFontSize,
  minFontSize = 18,
  maxWidth,
  weight = 700,
  color,
  style,
  italic = false,
}: {
  text: string;
  maxFontSize: number;
  minFontSize?: number;
  maxWidth: number;
  weight?: number;
  color?: string;
  style?: CSSProperties;
  italic?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  // Měření a úprava velikosti přímo v DOM – plátno má pevné rozměry, takže stačí přeměřit při změně textu.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.fontSize = `${maxFontSize}px`;
    const w = el.scrollWidth;
    if (w > maxWidth) el.style.fontSize = `${Math.max(minFontSize, Math.floor(maxFontSize * (maxWidth / w)))}px`;
  }, [text, maxFontSize, maxWidth, minFontSize, weight, italic]);

  return (
    <span
      ref={ref}
      style={{
        display: "inline-block",
        whiteSpace: "nowrap",
        fontSize: maxFontSize,
        fontWeight: weight,
        lineHeight: 1.1,
        color,
        fontStyle: italic ? "italic" : "normal",
        ...style,
      }}
    >
      {text}
    </span>
  );
}
