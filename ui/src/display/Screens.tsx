"use client";
// Obsahová oblast panelu – jednotlivé obrazovky podle reálného ČD VAVIS.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import {
  SCREEN_ROTATE_MS,
  TIMETABLE_VISIBLE_ROWS,
  timetableScrollDuration,
  useVavis,
  connectionStationIndex,
  CONNECTIONS_PAGE_SIZE,
} from "@/lib/vavis/store";
import { formatSec, lineLabel } from "@/lib/vavis/format";
import type { ScreenKind } from "@/lib/vavis/types";
import { FitText } from "./FitText";
import { BellIcon, Dot, InfoMark, PiktoIcon, PiktoTrain, TrainPictogram } from "./icons";
import { COLORS, FONT_FEDRA, L } from "./layout";

const DARK = COLORS.dark;
/** Rozestup řádků tabulky a výška řádku (px) – shodné s návrhem layoutu */
const ROW_STEP = 45;
/** Začátek scrollu od příchodu na obrazovku – nejdřív 9 s statický pohled na začátek seznamu */
const SCROLL_START_MS = SCREEN_ROTATE_MS;

/*
 * Svislá linka v obsahu zůstává (jako na reálném panelu) u obrazovek, které nejsou „celoplošné“
 * (Příští stanice, Právě přijíždíme, Přípoje ji nemají – viz VavisPanel). Obsah těchto obrazovek
 * se vždy vycentruje vpravo od linky; piktogramy (zvonek, Info) stojí ve sloupci vlevo od ní.
 */
const CONTENT_LEFT = L.lineX + L.lineW;
/** Svislý rozsah centrovaného obsahu uvnitř obrazovky (výška oblasti = 340 px) */
const CENTER: CSSProperties = { top: 48, bottom: 24 };

/** Indexy stanic, které patří do tabulky „Další stanice“ (limit = max počet zobrazených, Infinity = všechny) */
function upcomingIndices(s: ReturnType<typeof useVavis.getState>, limit = 5): number[] {
  if (!s.route) return [];
  const from = s.phase === "enRoute" ? s.current : s.current + 1;
  const out: number[] = [];
  for (let i = from; i < s.route.stops.length && out.length < limit; i++) out.push(i);
  return out;
}

export function Screen({ kind, page, activeSince }: { kind: ScreenKind; page: number; activeSince: number }) {
  const s = useVavis();
  const route = s.route;
  if (!route) return <IdleScreen />;

  let content: React.ReactNode = null;
  switch (kind) {
    case "originList":
      content = <OriginListScreen />;
      break;
    case "nextTable":
      content = <NextTableScreen activeSince={activeSince} />;
      break;
    case "nextBig":
      content = <NextBigScreen />;
      break;
    case "arriving":
      content = <ArrivingScreen />;
      break;
    case "speed":
      content = <SpeedScreen />;
      break;
    case "connections":
      content = <ConnectionsScreen page={page} />;
      break;
    case "final":
      content = <FinalScreen />;
      break;
    case "requestInfo":
      content = <RequestStopScreen />;
      break;
    case "requestPressed":
      content = <CenteredText text="Zastavíme!" size={60} maxWidth={1000} />;
      break;
    case "message":
      content = <MessageScreen />;
      break;
  }
  return (
    <div className="absolute inset-0" style={{ color: DARK }}>
      {content}
    </div>
  );
}

function IdleScreen() {
  return (
    <div className="absolute inset-0 flex items-center justify-center" style={{ gap: 36, color: COLORS.dark }}>
      {/* logo ČD – piktogram Ĺ z fontu Pikto CD jako v původním CD.html, jinak SVG */}
      <PiktoIcon
        glyph="Ĺ"
        size={330}
        color={COLORS.dark}
        label="České dráhy"
        fallback={<TrainPictogram width={300} height={284} />}
      />
      <div className="flex flex-col" style={{ fontFamily: FONT_FEDRA }}>
        <FitText text="České dráhy" maxFontSize={112} maxWidth={760} weight={700} />
        <FitText text="Národní dopravce" maxFontSize={54} maxWidth={760} weight={400} style={{ marginTop: 6 }} />
      </div>
    </div>
  );
}

/** Sloupec vlevo od svislé linky – piktogram vycentrovaný na střed (zvonek / Info). */
function IconColumn({ children }: { children: React.ReactNode }) {
  return (
    <div className="absolute flex items-center justify-center" style={{ left: 0, width: L.lineX, ...CENTER }}>
      {children}
    </div>
  );
}

/**
 * Zastávka na znamení – zvonek (piktogram Ø) ve sloupci vlevo od svislé linky,
 * text vycentrovaný vpravo od ní (jako na reálném panelu).
 */
function RequestStopScreen() {
  return (
    <>
      <IconColumn>
        <PiktoIcon
          glyph="Ø"
          size={150}
          weight={300}
          color={COLORS.dark}
          label="Zvonek signalizace"
          fallback={<BellIcon width={120} height={120} style={{ color: COLORS.dark }} />}
        />
      </IconColumn>
      <div
        className="absolute flex items-center justify-center text-center"
        style={{ left: CONTENT_LEFT, right: 0, ...CENTER, paddingLeft: 36, paddingRight: L.padRight }}
      >
        <div style={{ fontSize: 45, fontWeight: 700, lineHeight: 1.45, maxWidth: 920 }}>
          <FitText text="Zastávka na znamení," maxFontSize={45} maxWidth={920} style={{ display: "block" }} />
          <FitText text="pro výstup stiskněte tlačítko signalizace!" maxFontSize={45} maxWidth={920} style={{ display: "block" }} />
        </div>
      </div>
    </>
  );
}

/** Výchozí stanice – „Další stanice“ jako souvislý seznam */
function OriginListScreen() {
  const s = useVavis();
  const idx = upcomingIndices(s).map((i) => s.route!.stops[i].shortName);
  return (
    <div className="absolute" style={{ left: L.stationX, right: 30, top: 62 }}>
      <div style={{ fontSize: 31, fontWeight: 700, marginBottom: 14 }}>Další stanice</div>
      <div style={{ fontSize: 31, lineHeight: 1.4, maxWidth: 900 }}>{idx.join("  –  ")}</div>
    </div>
  );
}

/**
 * Tabulka dalších stanic s Plán / Akt.
 * Když se seznam nevejde na panel, zůstane 9 s nahoře, pak se plynule scrolne na konec,
 * ten se chvíli drží a potom rotace přepne na další obrazovku (délku slotu počítá store).
 */
function NextTableScreen({ activeSince }: { activeSince: number }) {
  const s = useVavis();
  const indices = upcomingIndices(s, Infinity);
  const delay = s.delayMin * 60;
  const overflowRows = Math.max(0, indices.length - TIMETABLE_VISIBLE_ROWS);
  const scrollable = overflowRows > 0;
  const [offsetPx, setOffsetPx] = useState(0);

  // okamžik, kdy se obrazovka stala aktivní (0 = neznámý → od mountu)
  const sinceRef = useRef(performance.now());
  useEffect(() => {
    sinceRef.current = activeSince > 0 ? activeSince : performance.now();
  }, [activeSince]);

  useEffect(() => {
    if (!scrollable) {
      setOffsetPx(0);
      return;
    }
    const overflowPx = overflowRows * ROW_STEP;
    const scrollMs = timetableScrollDuration(overflowRows);
    let raf = 0;
    const loop = () => {
      const t = performance.now() - sinceRef.current;
      let p = t <= SCROLL_START_MS ? 0 : Math.min(1, (t - SCROLL_START_MS) / scrollMs);
      p = p * p * (3 - 2 * p); // smoothstep – plynulý rozjezd i zastavení
      setOffsetPx(p * overflowPx);
      raf = window.requestAnimationFrame(loop);
    };
    raf = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(raf);
  }, [scrollable, overflowRows]);

  return (
    <div className="absolute inset-0">
      <div className="absolute flex items-center" style={{ left: L.padX, right: 0, top: 33, height: 44, fontSize: 31, fontWeight: 700 }}>
        <span className="text-center" style={{ width: 140 }}>Plán</span>
        <span style={{ width: L.aktColLeft - L.padX - 140 }} />
        <span className="text-center" style={{ width: L.aktColW }}>Akt.</span>
        <span style={{ width: L.stationX - L.aktColLeft - L.aktColW }} />
        <span>Další stanice</span>
      </div>
      {/* scrollovací seznam – hlavička zůstává pevná */}
      <div className="absolute overflow-hidden" style={{ left: 0, right: 0, top: 77, bottom: 0 }}>
        <div className="absolute inset-x-0 top-0" style={{ height: 77 + (indices.length + 1) * ROW_STEP, transform: `translateY(${-offsetPx}px)` }}>
          {indices.map((i, row) => {
            const st = s.route!.stops[i];
            const planned = st.arrSec ?? st.depSec;
            const actual = planned !== null ? planned + delay : null;
            const delayed = delay >= 30 && actual !== null;
            return (
              <div key={st.sr70 + i} className="absolute" style={{ top: row * ROW_STEP, left: 0, right: 0, height: ROW_STEP }}>
                <span
                  aria-hidden
                  className="absolute rounded-full"
                  style={{ left: L.lineX + L.lineW / 2 - 8, top: 12, width: 16, height: 16, background: COLORS.dark }}
                />
                <div className="absolute flex items-center" style={{ left: L.padX, right: 0, top: 0, height: 40, fontSize: 31 }}>
                  <span className="text-center" style={{ width: 140 }}>{formatSec(planned)}</span>
                  <span style={{ width: L.aktColLeft - L.padX - 140 }} />
                  <span className="text-center" style={{ width: L.aktColW, color: delayed ? COLORS.red : COLORS.dark }}>{formatSec(actual)}</span>
                  <span style={{ width: L.stationX - L.aktColLeft - L.aktColW }} />
                  <span>{st.shortName}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** Příští stanice – velký název (zobrazuje se po odjezdu ze stanice, kde vlak stál) */
function NextBigScreen() {
  const st = useVavis((s) => s.route?.stops[s.current]);
  if (!st) return null;
  return (
    <>
      <div className="absolute" style={{ left: 16, top: 40, fontSize: 38, fontWeight: 700 }}>
        Příští stanice
      </div>
      <div className="absolute flex items-center justify-center" style={{ left: 20, right: 20, top: 90, bottom: 40 }}>
        <FitText text={st.shortName} maxFontSize={130} maxWidth={1200} weight={700} />
      </div>
    </>
  );
}

/** Právě přijíždíme do stanice – po ohlášení příjezdu (vlak stojí ve stanici / přijíždí) */
function ArrivingScreen() {
  const st = useVavis((s) => s.route?.stops[s.current]);
  if (!st) return null;
  return (
    <>
      <div className="absolute" style={{ left: 16, top: 40, fontSize: 38, fontWeight: 700 }}>
        Právě přijíždíme do stanice:
      </div>
      <div className="absolute flex items-center justify-center" style={{ left: 20, right: 20, top: 90, bottom: 40 }}>
        <FitText text={st.shortName} maxFontSize={130} maxWidth={1200} weight={700} />
      </div>
    </>
  );
}

/** Rychlost – v rotaci po celou jízdu (0 km/h ve stanici), jako na reálném VAVIS */
function SpeedScreen() {
  const speed = useVavis((s) => s.speedKmh);
  return (
    <div className="absolute flex items-center justify-center" style={{ left: CONTENT_LEFT, right: 0, ...CENTER }}>
      <FitText text={`${Math.round(speed)} km/h`} maxFontSize={105} maxWidth={1000} />
    </div>
  );
}

/** Konečná stanice – „Vystupte prosím“ */
function FinalScreen() {
  return (
    <div className="absolute flex items-center justify-center" style={{ left: CONTENT_LEFT, right: 0, ...CENTER }}>
      <FitText text="Vystupte prosím" maxFontSize={126} maxWidth={1040} />
    </div>
  );
}

/** Přípoje – tabulka se stránkováním a legendou */
function ConnectionsScreen({ page }: { page: number }) {
  const s = useVavis();
  const idx = connectionStationIndex(s);
  const list = idx !== null ? s.connections[idx] ?? [] : [];
  const pages = Math.max(1, Math.ceil(list.length / CONNECTIONS_PAGE_SIZE));
  const rows = list.slice(page * CONNECTIONS_PAGE_SIZE, (page + 1) * CONNECTIONS_PAGE_SIZE);
  const rowTop = 149;
  const rowH = 44;
  return (
    <div className="absolute inset-0">
      <div className="absolute flex items-center" style={{ left: L.padX + 6, right: L.padRight, top: 33, height: 44, fontSize: 27 }}>
        <span style={{ width: L.stationX - L.padX - 6, fontWeight: 700 }}>Přípoje</span>
        <span className="flex items-center" style={{ gap: 12 }}><Dot color={COLORS.green} size={18} /> Dosažitelné</span>
        <span className="flex items-center" style={{ gap: 12, marginLeft: 60 }}><Dot color={COLORS.red} size={18} /> Negarantované</span>
        <span className="ml-auto">{page + 1}/{pages}</span>
      </div>
      <div className="absolute flex items-center" style={{ left: 100, right: L.padRight, top: 90, height: 36, fontSize: 27, fontWeight: 700 }}>
        <span className="text-center" style={{ width: 80 }}>Plán</span>
        <span style={{ width: 26 }} />
        <span className="text-center" style={{ width: 140 }}>Akt.</span>
        <span style={{ width: 208 }}>Linka/spoj</span>
        <span>Cílová stanice</span>
      </div>
      {rows.map((c, i) => {
        const top = rowTop + i * rowH;
        return (
          <div key={`${c.trainNumber}-${c.depSec}`} className="absolute flex items-center" style={{ left: 100, right: L.padRight, top, height: rowH, fontSize: 27 }}>
            <span className="text-center" style={{ width: 80 }}>{c.dep}</span>
            <span className="flex items-center justify-center" style={{ width: 26 }}>
              <Dot color={c.guaranteed ? COLORS.green : COLORS.red} size={16} />
            </span>
            <span className="text-center" style={{ width: 140 }}>{c.dep}</span>
            <span className="flex items-center" style={{ width: 208, gap: 8 }}>
              <PiktoTrain size={26} color={COLORS.dark} label={`Vlak ${c.trainNumber}`} />
              <span>{lineLabel(c.category, c.trainNumber)}</span>
            </span>
            <span>{c.destShort}</span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Operativní zpráva – piktogram Info (Û z fontu Pikto CD) ve sloupci vlevo od svislé linky,
 * text vycentrovaný vpravo od ní (dlouhé zprávy se samy zmenší, aby se vešly na výšku).
 */
function MessageScreen() {
  const message = useVavis((s) => s.message);
  if (!message) return null;
  return (
    <>
      <IconColumn>
        <InfoMark size={150} color={COLORS.dark} />
      </IconColumn>
      <div
        className="absolute flex items-center justify-center text-center"
        style={{ left: CONTENT_LEFT, right: 0, ...CENTER, paddingLeft: 36, paddingRight: L.padRight }}
      >
        <FitParagraph text={message.text} maxFontSize={42} maxWidth={960} maxHeight={268} />
      </div>
    </>
  );
}

/** Centrovaný víceřádkový text (zastavíme!) – vpravo od svislé linky */
function CenteredText({ text, size, maxWidth }: { text: string; size: number; maxWidth: number }) {
  const lines = text.split("\n");
  return (
    <div className="absolute flex items-center justify-center text-center" style={{ left: CONTENT_LEFT, right: 0, ...CENTER, paddingLeft: 36, paddingRight: L.padRight }}>
      <div style={{ fontSize: size, fontWeight: 700, lineHeight: 1.45, maxWidth }}>
        {lines.map((l, i) => (
          <FitText key={i} text={l} maxFontSize={size} maxWidth={maxWidth} style={{ display: "block" }} />
        ))}
      </div>
    </div>
  );
}

/**
 * Víceřádkový odstavec, který se sám zmenší, aby se vešel na výšku obrazovky
 * (na rozdíl od FitText zalamuje řádky – pro dlouhé operativní zprávy).
 */
function FitParagraph({
  text,
  maxFontSize,
  maxWidth,
  maxHeight,
  minFontSize = 22,
  weight = 700,
}: {
  text: string;
  maxFontSize: number;
  maxWidth: number;
  maxHeight: number;
  minFontSize?: number;
  weight?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let size = maxFontSize;
    el.style.fontSize = `${size}px`;
    while (size > minFontSize && el.scrollHeight > maxHeight) {
      size -= 1;
      el.style.fontSize = `${size}px`;
    }
  }, [text, maxFontSize, maxWidth, maxHeight, minFontSize, weight]);
  return (
    <div
      ref={ref}
      style={{
        fontSize: maxFontSize,
        fontWeight: weight,
        lineHeight: 1.4,
        maxWidth,
        whiteSpace: "pre-wrap",
        overflowWrap: "anywhere",
      }}
    >
      {text}
    </div>
  );
}
