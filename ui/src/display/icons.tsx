// Piktogramy panelu VAVIS. Primárně piktogramový font „Pikto CD beta19 Vlaky“ jako v původním CD.html
// (Ĺ = logo ČD, Ø = zvonek signalizace, M = vlak, Ñ = WC odznak, ¯ = Wi-Fi odznak, Û = Info);
// pokud by font nebyl k dispozici, použije se SVG fallback.
import type { CSSProperties, ReactNode, SVGProps } from "react";
import { COLORS, FONT_PIKTO } from "./layout";

type P = SVGProps<SVGSVGElement>;

/** Glyph z fontu Pikto CD beta19 Vlaky (zabalený v projektu, jako v původním HTML). */
export function PiktoIcon({
  glyph,
  fallback,
  size,
  color,
  weight,
  style,
  label,
}: {
  glyph: string;
  fallback?: ReactNode;
  size: number;
  color?: string;
  weight?: number;
  style?: CSSProperties;
  label?: string;
}) {
  if (!glyph) return <>{fallback ?? null}</>;
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{ fontFamily: FONT_PIKTO, fontSize: size, lineHeight: 1, color, fontWeight: weight, display: "inline-block", ...style }}
    >
      {glyph}
    </span>
  );
}

/** Piktogram vlaku (Pikto „M“) – hlavička panelu i řádky přípojů; SVG fallback. */
export function PiktoTrain({ size, color, label }: { size: number; color?: string; label?: string }) {
  return (
    <PiktoIcon
      glyph="M"
      size={size}
      color={color}
      label={label ?? "Vlak"}
      fallback={<TrainPictogram width={size} height={size} style={{ color }} />}
    />
  );
}

/** Zvonek signalizace (fallback k piktogramu Ø). */
export function BellIcon(props: P) {
  return (
    <svg viewBox="0 0 80 80" width="80" height="80" fill="none" {...props}>
      <path d="M40 12c-12 0-20 9-20 22v14l-7 10h54l-7-10V34c0-13-8-22-20-22z" fill="currentColor" />
      <path d="M32 60a8 8 0 0 0 16 0" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
      <rect x="36" y="6" width="8" height="8" rx="2" fill="currentColor" />
    </svg>
  );
}

/** Bílý obdélník s piktogramem vlaku (ČD) – pravá část hlavičky. */
export function TrainPictogram(props: P) {
  return (
    <svg viewBox="0 0 77 73" width="77" height="73" fill="none" {...props}>
      <rect x="2" y="2" width="73" height="69" rx="6" stroke="currentColor" strokeWidth="3.5" />
      {/* čelo vlaku */}
      <path
        d="M22 17h33c3.3 0 6 2.7 6 6v27c0 3.3-2.7 6-6 6H22c-3.3 0-6-2.7-6-6V23c0-3.3 2.7-6 6-6z"
        fill="currentColor"
      />
      <path d="M22 23h33c1.1 0 2 .9 2 2v9H20v-9c0-1.1.9-2 2-2z" fill="#009FDA" />
      <circle cx="27" cy="46" r="3.2" fill="#009FDA" />
      <circle cx="50" cy="46" r="3.2" fill="#009FDA" />
      <path d="M19 62l-4 7M59 62l4 7" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  );
}

/** Piktogram vlaku před linkou v tabulce přípojů (plný, tmavě modrý). */
export function SmallTrainIcon(props: P) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" {...props}>
      <rect x="4" y="3" width="16" height="15" rx="3" fill="currentColor" />
      <rect x="6.5" y="6" width="11" height="4.5" rx="0.5" fill="white" />
      <circle cx="8.5" cy="14" r="1.4" fill="white" />
      <circle cx="15.5" cy="14" r="1.4" fill="white" />
      <path d="M7 19.5l-1.8 2.5M17 19.5l1.8 2.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** Wi-Fi odznak – piktogram z fontu Pikto CD (znak ¯ U+00AF); glyf má ink jen 0,53 em, proto větší velikost a doladění svislé pozice. */
export function WifiMark({ color, style }: { color?: string; style?: CSSProperties }) {
  return (
    <PiktoIcon
      glyph={"\u00AF"}
      size={83}
      color={color}
      label="Wi-Fi ve vlaku"
      style={{ transform: "translateY(4px)", ...style }}
      fallback={<WifiPill style={{ color, ...style }} />}
    />
  );
}

/** Wi-Fi pilulka (SVG fallback piktogramu ¯). */
export function WifiPill(props: P) {
  return (
    <svg viewBox="0 0 108 42" width="108" height="42" fill="none" {...props}>
      <rect x="2" y="2" width="104" height="38" rx="19" stroke="currentColor" strokeWidth="3.5" />
      <path d="M17 18.5c4.2-4 11-4 15.2 0M20.5 22.5c2.3-2.2 6-2.2 8.3 0" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="24.6" cy="27" r="2" fill="currentColor" />
      <text x="38" y="28" fill="currentColor" fontSize="18" fontWeight="800" fontFamily="inherit">
        Wi-Fi
      </text>
    </svg>
  );
}

/** Logo ČD (stylizované, bílé) – SVG fallback k piktogramu Ĺ. */
export function CdLogo(props: P) {
  return (
    <svg viewBox="0 0 84 52" width="84" height="52" fill="none" {...props}>
      <g transform="skewX(-14) translate(8 0)" fill="currentColor">
        <text x="4" y="40" fontSize="40" fontWeight="900" fontFamily="inherit" letterSpacing="-2">
          ČD
        </text>
      </g>
      <path d="M4 47h76" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/**
 * WC ve spodní liště – piktogram z fontu Pikto CD (znak Ñ U+00D1).
 * Při „mimo provoz“ se přes piktogram položí červený šikmý přehled (jako v originálním panelu).
 */
export function WcMark({ broken, color, style }: { broken?: boolean; color?: string; style?: CSSProperties }) {
  return (
    <span className="relative inline-flex" style={style}>
      <PiktoIcon
        glyph={"\u00D1"}
        size={44}
        color={color}
        label={broken ? "WC mimo provoz" : "WC"}
        fallback={<WcSvg broken={broken} style={{ color }} />}
      />
      {broken ? (
        <span
          aria-hidden
          className="absolute"
          style={{
            left: "-8%",
            right: "-8%",
            top: "50%",
            height: 5,
            marginTop: -3,
            background: COLORS.bottomRed,
            transform: "rotate(-38deg)",
            borderRadius: 3,
          }}
        />
      ) : null}
    </span>
  );
}

/** WC s textem a červeným přehledem (SVG fallback piktogramu Ñ). */
export function WcSvg({ broken, ...props }: P & { broken?: boolean }) {
  return (
    <svg viewBox="0 0 60 40" width="60" height="40" fill="none" {...props}>
      <text x="30" y="31" textAnchor="middle" fill="currentColor" fontSize="32" fontWeight="900" fontFamily="Verdana, 'DejaVu Sans', sans-serif">
        WC
      </text>
      {broken ? <path d="M6 4l48 33" stroke="#ff4d4d" strokeWidth="5" strokeLinecap="round" /> : null}
    </svg>
  );
}

/**
 * Piktogram „Info“ (znak Û U+00DB z fontu Pikto CD) – operativní zprávy; SVG fallback.
 * Glyf má čtverec 1 em v advance 1,186 em (boční mezery 0,093 em) a posun 0,045 em nahoru,
 * proto se obtisk vyrovná negativním okrajem a posunem, aby přesně seděl na střed sloupce.
 */
export function InfoMark({ size = 150, color, style }: { size?: number; color?: string; style?: CSSProperties }) {
  return (
    <PiktoIcon
      glyph={"\u00DB"}
      size={size}
      color={color}
      label="Informace"
      style={{ margin: "0 -0.093em", transform: "translateY(0.045em)", ...style }}
      fallback={<InfoBox width={size} height={size} style={{ color, ...style }} />}
    />
  );
}

/** Informační piktogram „i“ v rámečku (SVG fallback piktogramu Û). */
export function InfoBox(props: P) {
  return (
    <svg viewBox="0 0 112 112" width="112" height="112" fill="none" {...props}>
      <rect x="4" y="4" width="104" height="104" fill="white" stroke="currentColor" strokeWidth="7" />
      <circle cx="56" cy="30" r="9" fill="currentColor" />
      <rect x="44" y="46" width="24" height="42" fill="currentColor" />
      <rect x="38" y="90" width="36" height="8" fill="currentColor" />
    </svg>
  );
}

/** Plná kolečka pro legendu přípojů. */
export function Dot({ color, size = 18, className, style }: { color: string; size?: number; className?: string; style?: React.CSSProperties }) {
  return (
    <span
      aria-hidden
      className={className}
      style={{ display: "inline-block", width: size, height: size, borderRadius: "50%", background: color, flexShrink: 0, ...style }}
    />
  );
}
