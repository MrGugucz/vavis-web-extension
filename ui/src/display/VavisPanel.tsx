
// Rámec informačního panelu ČD VAVIS – plátno 1280×720 měřítkované do rodiče.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { formatHeaderDateTime, formatSec } from "@/lib/vavis/format";
import { activeScreen, headerTimes, messageActive, perfAtServerTime, useVavis } from "@/lib/vavis/store";
import { ITALIC_CATEGORIES } from "@/lib/vavis/format";
import { Screen } from "./Screens";
import { FitText } from "./FitText";
import { CdLogo, PiktoIcon, PiktoTrain, WcMark, WifiMark } from "./icons";
import { COLORS, FONT, L, PANEL_H, PANEL_W } from "./layout";

export function VavisPanel({ fit = "width" }: { fit?: "width" | "contain" }) {
  const outerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  useLayoutEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      if (fit === "contain") {
        const s = Math.min(r.width / PANEL_W, r.height / PANEL_H) || 1;
        setScale(s);
        setOffset({ x: (r.width - PANEL_W * s) / 2, y: (r.height - PANEL_H * s) / 2 });
      } else {
        setScale(r.width / PANEL_W || 1);
        setOffset({ x: 0, y: 0 });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit]);

  return (
    <div
      ref={outerRef}
      className="relative w-full overflow-hidden bg-black"
      style={fit === "contain" ? { width: "100%", height: "100%" } : { aspectRatio: "16 / 9" }}
      role="img"
      aria-label="Informační panel vlaku"
    >
      <div
        style={{
          position: "absolute",
          left: offset.x,
          top: offset.y,
          width: PANEL_W,
          height: PANEL_H,
          transform: `scale(${scale})`,
          transformOrigin: "top left",
          background: "white",
          fontFamily: FONT,
          userSelect: "none",
        }}
      >
        <PanelCanvas />
      </div>
    </div>
  );
}

function PanelCanvas() {
  const s = useVavis();
  const route = s.route;
  const times = headerTimes(s);
  const screen = activeScreen(s);
  // svislá čára v obsahu nesmí být u velkých obrazovek (Příští stanice, Právě přijíždíme, Přípoje)
  const hideContentLine = screen?.kind === "nextBig" || screen?.kind === "arriving" || screen?.kind === "connections";
  const today = new Date();
  // bez vlaku běží hodiny z PC, posunuté podle zdroje času (vlastní čas / čas ze hry)
  const clock = s.source === "hybrid" && s.phase === "idle" ? (((nowSeconds() + s.clockOffsetS) % 86400) + 86400) % 86400 : s.clock;
  const lineIDS = route ? (route.stops[Math.max(0, s.current)]?.lineIDS ?? route.lineIDS) || route.lineIDS : "";
  const premium = route ? ITALIC_CATEGORIES.has(route.category) : false;

  // epocha obrazovky – mění se jen při změně obrazovky nebo vlaku; příjezd/odjezd ji nechá běžet
  // (stejná obrazovka neprobliká a tabulka stanic nescrolluje znovu od začátku)
  const screenKey = screen ? `${screen.kind}:${screen.page}:${s.routeKey ?? ""}` : "";
  // začátek obrazovky podle času serveru → scroll tabulky běží na všech zařízeních současně
  const screenSinceRef = useRef<{ key: string; at: number }>({ key: screenKey, at: 0 });
  if (screenSinceRef.current.key !== screenKey) {
    const started = screen?.startedAt ?? 0;
    screenSinceRef.current = { key: screenKey, at: started > 0 ? perfAtServerTime(s, started) : performance.now() };
  }
  const activeSince = screenSinceRef.current.at;

  const delayRounded = Math.round(s.delayMin);
  const msgActive = messageActive(s);
  const atStationLike = s.phase === "atStation" || s.phase === "atOrigin";
  const bottomLeft = msgActive && s.message
    ? s.message.category
    : delayRounded >= 1
      ? `Zpoždění: ${delayRounded} min`
      : "";
  const bottomRight = msgActive && s.message
    ? s.message.detail ?? ""
    : s.waiting
      ? atStationLike && route
        ? `Čekání na přípoj ve stanici ${route.stops[s.current]?.shortName ?? ""}`
        : "Čekání na přípoj"
      : "";

  const timeDiffers = times && times.actual !== null && times.planned !== null && Math.round(times.actual) !== Math.round(times.planned);

  return (
    <div className="absolute inset-0" style={{ color: COLORS.dark }}>
      {/* HLAVIČKA */}
      <div className="absolute" style={{ left: 0, top: 0, width: PANEL_W, height: L.headerH, background: COLORS.headerBlue, color: "white" }}>
        {route ? (
          <>
            <div className="absolute flex flex-col justify-center" style={{ left: L.padX, top: 0, bottom: 0, maxWidth: 900, gap: 18 }}>
              <div className="flex items-baseline" style={{ fontSize: 42, fontWeight: 700, gap: 14, whiteSpace: "nowrap" }}>
                <span style={{ fontStyle: premium ? "italic" : "normal" }}>{route.category}</span>
                <span>{route.number}</span>
                {route.name ? (
                  <>
                    <span>-</span>
                    <FitText text={route.name.toUpperCase()} maxFontSize={42} maxWidth={640} color="white" />
                  </>
                ) : null}
              </div>
              <FitText
                text={`${route.stops[0]?.shortName ?? ""}  –  ${route.stops[route.stops.length - 1]?.shortName ?? ""}`}
                maxFontSize={38}
                maxWidth={880}
                color="white"
              />
            </div>
            <div className="absolute flex flex-col items-end" style={{ right: L.padRight, top: 12, gap: 2 }}>
              <div className="flex items-center" style={{ gap: 14 }}>
                <PiktoTrain size={73} color="white" label="Vlak" />
                <FitText text={lineIDS || "\u00a0"} maxFontSize={56} minFontSize={30} maxWidth={300} color="white" />
              </div>
              <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4 }}>{formatHeaderDateTime(clock, today)}</div>
            </div>
          </>
        ) : (
          <div className="absolute flex items-center" style={{ right: L.padRight, top: 12 }}>
            <div style={{ fontSize: 26, fontWeight: 700 }}>{formatHeaderDateTime(nowSeconds(), today)}</div>
          </div>
        )}
      </div>

      {/* MODRÝ PRUH */}
      <div className="absolute" style={{ left: 0, top: L.headerH, width: PANEL_W, height: L.sepH, background: COLORS.dark }} />

      {/* SVISLÁ LINKA – horní část (Plán/Akt) vždy, v obsahu jen když obrazovka nemá vlastní rozložení (Příští stanice) */}
      <div
        className="absolute"
        style={{ left: L.lineX, top: L.headerH + L.sepH + 5, width: L.lineW, height: L.contentTop - (L.headerH + L.sepH + 5) - L.ruleH, background: COLORS.dark }}
      />
      {hideContentLine ? null : (
        <div
          className="absolute"
          style={{ left: L.lineX, top: L.contentTop, width: L.lineW, height: L.contentBottom - L.contentTop, background: COLORS.dark }}
        />
      )}

      {/* HORNÍ BLOK: Plán / Akt / stanice */}
      {times && route ? (
        <div className="absolute" style={{ left: 0, top: L.headerH + L.sepH, width: PANEL_W, height: L.topH }}>
          <div className="absolute text-center" style={{ left: L.padX, width: 140, top: 10, fontSize: 25, fontWeight: 700 }}>Plán</div>
          <div className="absolute text-center" style={{ left: L.padX, width: 140, top: 44, fontSize: L.timeFont, fontWeight: 700 }}>{formatSec(times.planned)}</div>
          <div className="absolute text-center" style={{ left: L.aktColLeft, width: L.aktColW, top: 10, fontSize: 25, fontWeight: 700, color: COLORS.red }}>Akt.</div>
          <div
            className="absolute text-center"
            style={{ left: L.aktColLeft, width: L.aktColW, top: 44, fontSize: L.timeFont, fontWeight: 700, color: timeDiffers ? COLORS.red : COLORS.dark }}
          >
            {formatSec(times.actual)}
          </div>
          <div className="absolute" style={{ left: L.stationX, top: 10, fontSize: 25, fontWeight: 700 }}>{times.label}</div>
          <div className="absolute" style={{ left: L.stationX, top: 44 }}>
            <FitText text={route.stops[times.stationIndex]?.shortName ?? "--"} maxFontSize={L.timeFont} maxWidth={PANEL_W - L.stationX - L.padRight} />
          </div>
          <span
            aria-hidden
            className="absolute rounded-full"
            style={{ left: L.lineX + L.lineW / 2 - 11, top: 68, width: 22, height: 22, background: COLORS.dark }}
          />
        </div>
      ) : null}

      {/* VODOROVNÁ LINKA – přes celou šířku panelu */}
      {times ? <div className="absolute" style={{ left: 0, top: L.headerH + L.sepH + L.topH, width: PANEL_W, height: L.ruleH, background: COLORS.dark }} /> : null}

      {/* OBSAH – rotující obrazovky (klíč i s fází/stanicí: po odjezdu/příjezdu se obsah čistě vymění) */}
      <div data-screen={screen ? `${screen.kind}:${screen.page}` : undefined} className="absolute overflow-hidden" style={{ left: 0, top: L.contentTop, width: PANEL_W, height: L.contentBottom - L.contentTop }}>
        {s.panelFade ? (
          <ScreenFade swapKey={screenKey} watchText={screen?.kind !== "speed"}>
            {screen ? <Screen key={screenKey} kind={screen.kind} page={screen.page} activeSince={activeSince} /> : null}
          </ScreenFade>
        ) : screen ? (
          <div key={screenKey} className="absolute inset-0 animate-in fade-in duration-300">
            <Screen kind={screen.kind} page={screen.page} activeSince={activeSince} />
          </div>
        ) : null}
      </div>

      {/* SPODNÍ LIŠTA */}
      <div
        className="absolute flex items-center"
        style={{ left: 0, top: L.contentBottom, width: PANEL_W, height: L.bottomH, background: COLORS.dark, color: "white", paddingLeft: L.padRight, paddingRight: L.padRight }}
      >
        <span style={{ width: 315, fontSize: 31, fontWeight: 700, color: COLORS.bottomRed, whiteSpace: "nowrap" }}>{bottomLeft}</span>
        <span className="flex-1 min-w-0 flex items-center" style={{ height: "100%" }}>
          <FitText text={bottomRight} maxFontSize={31} minFontSize={22} maxWidth={560} color={COLORS.bottomRed} />
        </span>
        <WcMark broken={s.wcBroken} style={{ color: "white", marginRight: 30 }} />
        <WifiMark style={{ color: "white", marginRight: 30 }} />
        {/* logo ČD vpravo – piktogram Ĺ (Pikto CD) jako .separator-text v původním CD.html, jinak SVG */}
        <PiktoIcon glyph="Ĺ" size={84} color="white" label="ČD" fallback={<CdLogo style={{ color: "white" }} />} />
      </div>
    </div>
  );
}

/** Plynulé přepínání pro stream: starý obsah zmizí, pak se objeví nový (ne prolínání).
 *  Mizí jen to, co se opravdu mění: jiná obrazovka, nebo na stejné obrazovce jiný text (např. název stanice po příjezdu).
 *  Rychlost (watchText = false) se mění průběžně, ta se přepisuje bez mizení.
 *  Starý obsah se zamrazí jako kopie DOM, aby během mizení neprobliknul text nové obrazovky. */
const FADE_OUT_MS = 250;
const FADE_IN_MS = 250;

function ScreenFade({ swapKey, watchText, children }: { swapKey: string; watchText: boolean; children: ReactNode }) {
  const liveRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const last = useRef({ key: swapKey, html: "", text: "" });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // po každém vykreslení (před zobrazením): při změně obrazovky schovat nový obsah a nechat zmizet kopii starého
  useLayoutEffect(() => {
    const live = liveRef.current;
    const ghost = ghostRef.current;
    if (!live || !ghost) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const text = live.textContent ?? "";
    const changed = last.current.key !== swapKey || (watchText && text !== last.current.text);
    if (changed && last.current.html && !reduced) {
      clearTimeout(timer.current);
      ghost.innerHTML = last.current.html;
      ghost.style.transition = "none";
      ghost.style.opacity = "1";
      live.style.transition = "none";
      live.style.opacity = "0";
      void ghost.offsetWidth; // start přechodu až od plné viditelnosti
      ghost.style.transition = `opacity ${FADE_OUT_MS}ms cubic-bezier(.4,0,1,1)`;
      ghost.style.opacity = "0";
      timer.current = setTimeout(() => {
        ghost.innerHTML = "";
        live.style.transition = `opacity ${FADE_IN_MS}ms cubic-bezier(0,0,.2,1)`;
        live.style.opacity = "1";
      }, FADE_OUT_MS);
    }
    last.current = { key: swapKey, html: live.innerHTML, text };
  });
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <>
      <div ref={liveRef} className="absolute inset-0">
        {children}
      </div>
      <div ref={ghostRef} aria-hidden className="pointer-events-none absolute inset-0" />
    </>
  );
}

function nowSeconds(): number {
  const d = new Date();
  return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds();
}
