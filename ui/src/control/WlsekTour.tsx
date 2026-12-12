// Prohlídka s Wlškem – místo tutoriálu. Při prvním spuštění Wlšek pozdraví (jako na skice „Ahoj, já jsem Wlšek.“),
// pak projde aplikaci: tlapkou ukazuje na skutečná místa (data-tour="…"), vysvětluje jednoduše, ale technicky správně,
// a cestou se nastaví složka VAVIS, RailDriver, OBS a zvuk (každá volba se ukládá hned). Spustí se znovu z Nastavení.
// Když něco řekne: „pop“; když přemýšlí sám nad sebou: „hmmm“ (sfx.ts, potichu).
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ArrowLeft, ArrowRight, Check, Copy, FolderOpen, Volume2 } from "lucide-react";
import { useVavis } from "@/lib/vavis/store";
import { audioDevices, getSettings, networkInfo, pickRailworksDir, pickVavisDir, repairApply, repairStatus, type RepairStatus, saveSettings, type NetworkInfo, type Settings } from "@/lib/vavis/actions";
import { Mascot, type MascotKind } from "@brand/Mascot";
import { MASCOT } from "@brand/names";
import { Paw, type PawKind } from "@brand/Paw";
import { wlsekHush, wlsekSay } from "./sfx";
import { Btn, Dot, Kbd, cx } from "./ui";

/** „repair“ = Nastavení, záložka Opravy. */
export type TourView = "ride" | "messages" | "share" | "raildriver" | "settings" | "repair";

type VavisState = ReturnType<typeof useVavis.getState>;

interface Ctx {
  s: VavisState;
  settings: Settings | null;
  net: NetworkInfo | null;
  devices: string[];
  update: (patch: Partial<Settings>) => Promise<void>;
  say: (ok: boolean, text: string) => void;
  copied: boolean;
  setCopied: (v: boolean) => void;
  repairs: RepairStatus[] | null;
  repairBusy: boolean;
  applyRepairs: () => Promise<void>;
}

type Val<T> = T | ((c: Ctx) => T);
const val = <T,>(v: Val<T>, c: Ctx): T => (typeof v === "function" ? (v as (c: Ctx) => T)(c) : v);

interface Step {
  /** Pohled, na který se přepne, než Wlšek ukáže. */
  view?: TourView;
  /** Místo, na které ukazuje tlapka (data-tour); bez něj mluví Wlšek uprostřed s gestem. */
  target?: string;
  head: Val<MascotKind>;
  /** Gesto u hlavy (jen kroky uprostřed). */
  gesture?: Val<PawKind>;
  title: Val<string>;
  body: (c: Ctx) => ReactNode;
  /** Wlšek přemýšlí sám nad sebou → „hmmm“ místo „pop“. */
  think?: boolean;
  /** Trdlo: nejdřív ukáže vedle, pak se opraví. */
  fumble?: boolean;
}

const KEYS: [string, string][] = [
  ["F1", "Na znamení – rozsvítí signalizaci a zahraje „Příští stanice…, zastavíme“"],
  ["F2", "Čekání na přípoj – zobrazit / skrýt"],
  ["F3", "WC mimo provoz – zobrazit / skrýt"],
  ["F4", "Operativní zpráva – otevře Zprávy"],
  ["F5", "Připne obrazovku panelu, ať se nepřepíná"],
];

function Status({ tone, children }: { tone: "ok" | "warn" | "bad" | "off"; children: ReactNode }) {
  return (
    <p className="m-0 flex items-start gap-2 rounded-[10px] border border-c-line bg-c-raised px-3 py-2 text-[13px]">
      <span className="mt-1.5">
        <Dot tone={tone} />
      </span>
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}

const B = ({ children }: { children: ReactNode }) => <b className="font-semibold text-c-text">{children}</b>;

const STEPS: Step[] = [
  {
    head: "watch",
    gesture: "wave",
    title: `Ahoj, já jsem ${MASCOT.name}.`,
    body: () => (
      <>
        <p className="m-0 text-[15px] text-c-muted">Pohlídám, ať ti všechno běží.</p>
        <p className="m-0">
          Projdeme spolu aplikaci a rovnou ji nastavíme. Zabere to asi dvě minuty – a slibuju, že se nebudu moc vytahovat.
        </p>
      </>
    ),
  },
  {
    head: (c) => (c.s.dataLoaded ? "you" : "oops"),
    gesture: (c) => (c.s.dataLoaded ? "thumb" : "idea"),
    title: "Nejdřív data",
    think: true,
    body: (c) => (
      <>
        {c.s.dataLoaded && c.s.dataStats ? (
          <Status tone="ok">
            Hmm… našel jsem tvoje VAVIS: {c.s.dataStats.trains.toLocaleString("cs-CZ")} vlaků a {c.s.dataStats.stations.toLocaleString("cs-CZ")} stanic.
            <br />
            <span className="text-c-muted">{c.net?.vavisDir ?? c.settings?.vavisDir}</span>
          </Status>
        ) : (
          <Status tone="warn">Hmm… složku VAVIS nevidím. Ukaž mi tu, ve které je VAVIS.exe a podsložka Data.</Status>
        )}
        <p className="m-0 text-c-muted">
          Jízdní řády, trasy a hlášení čtu ze složky <B>VAVIS</B> (z podsložky Data). Jen čtu – nic v ní neměním.
        </p>
        <div>
          <Btn
            onClick={async () => {
              const p = await pickVavisDir();
              if (p) await c.update({ vavisDir: p });
            }}
          >
            <FolderOpen /> {c.s.dataLoaded ? "Vybrat jinou složku…" : "Vybrat složku VAVIS…"}
          </Btn>
        </div>
      </>
    ),
  },
  {
    view: "ride",
    target: "source",
    head: "you",
    title: "Kdo řídí jízdu",
    body: () => (
      <>
        <p className="m-0">Tady přepínáš, odkud beru vlak.</p>
        <p className="m-0 text-c-muted">
          <B>VAVIS.exe</B> – vlak vybereš v původním VAVIS.exe, já se k němu připojím a polohu beru ze hry.
        </p>
        <p className="m-0 text-c-muted">
          <B>Simulace</B> – jedu sám podle jízdního řádu, hra ani VAVIS.exe nejsou potřeba. Na zkoušku ideální.
        </p>
      </>
    ),
  },
  {
    view: "ride",
    target: "preview",
    head: "watch",
    title: "Tohle uvidí diváci",
    body: () => (
      <p className="m-0">
        Náhled panelu ČD. Přesně tohle posílám do OBS i na mobil a obrazovky se přepínají samy podle toho, kde vlak zrovna je. Já u
        toho jen důležitě přikyvuju.
      </p>
    ),
  },
  {
    view: "ride",
    target: "route",
    head: "you",
    title: "Trasa vlaku",
    body: () => (
      <p className="m-0">
        Všechny zastávky s časem podle plánu a skutečným časem – zpoždění tu uvidíš hned. V Simulaci klikneš na stanici a vlak se
        tam přenese. Teleport. Fakt.
      </p>
    ),
  },
  {
    view: "ride",
    target: "toolbar",
    head: "you",
    title: "Ovládání jízdy",
    body: () => (
      <>
        <p className="m-0">V Simulaci tu vlak rozjedeš, pauzneš nebo přeskočíš na další stanici.</p>
        <p className="m-0 text-c-muted">
          S VAVIS.exe tu jsou hodiny a ruční odjezd – ten se hodí, jen když hra zrovna neposílá polohu.
        </p>
      </>
    ),
  },
  {
    view: "ride",
    target: "dock",
    head: "you",
    title: "Klávesy pro stream",
    body: () => (
      <>
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[13px]">
          {KEYS.map(([k, t]) => (
            <li key={k} className="flex items-baseline gap-2.5">
              <Kbd>{k}</Kbd>
              <span>{t}</span>
            </li>
          ))}
        </ul>
        <p className="m-0 text-[13px] text-c-muted">
          V Nastavení → Zkratky je změníš a zapneš jako globální, aby fungovaly i ve hře.
        </p>
      </>
    ),
  },
  {
    view: "raildriver",
    target: "nav-raildriver",
    head: (c) => (c.s.raildriver.loaded ? "you" : "oops"),
    title: "RailDriver",
    think: true,
    body: (c) => {
      const rd = c.s.raildriver;
      return (
        <>
          <p className="m-0">
            RailDriver64.dll je kousek Train Simulatoru, přes který hra posílá data ovladačům. Čtu z ní rychlost a polohu GPS – tak vím,
            jak rychle jedeš a jestli nabíráš zpoždění.
          </p>
          {rd.loaded ? (
            <Status tone="ok">
              Mám ji{rd.speedController ? ` – rychloměr „${rd.speedController}“` : " – rychloměr najdu, až ve hře pojedeš"}.
            </Status>
          ) : (
            <Status tone="warn">
              Hmm… zatím ji nemám. Ukaž mi složku hry RailWorks a DLL v ní najdu sám. Bez ní jedu dál, jen bez rychlosti a GPS.
            </Status>
          )}
          <div>
            <Btn
              onClick={async () => {
                try {
                  const p = await pickRailworksDir();
                  if (p) await c.update({ dllPath: p });
                } catch (e) {
                  c.say(false, String(e));
                }
              }}
            >
              <FolderOpen /> Vybrat složku RailWorks…
            </Btn>
          </div>
        </>
      );
    },
  },
  {
    view: "share",
    target: "nav-share",
    head: "you",
    title: "Panel do OBS a na mobil",
    body: (c) =>
      c.net ? (
        <>
          <p className="m-0">V OBS přidej Zdroj prohlížeče 1920 × 1080 a vlož tuhle adresu:</p>
          <div className="flex gap-2">
            <input readOnly value={c.net.obsUrl} className="min-w-0 flex-1" aria-label="Adresa pro OBS" />
            <Btn
              onClick={() => {
                void navigator.clipboard.writeText(c.net!.obsUrl);
                c.setCopied(true);
              }}
            >
              {c.copied ? <Check /> : <Copy />} {c.copied ? "Mám" : "Kopírovat"}
            </Btn>
          </div>
          <p className="m-0 text-[13px] text-c-muted">
            Mobil nebo tablet ve stejné Wi-Fi: naskenuj QR kód tady ve Sdílení. Kdyby se stránka nenačetla, povol aplikaci ve Windows
            Firewall (soukromé sítě).
          </p>
          {c.net.serverError ? <Status tone="bad">{c.net.serverError}</Status> : null}
        </>
      ) : (
        <p className="m-0 text-c-muted">Moment, hledám adresu…</p>
      ),
  },
  {
    view: "settings",
    target: "nav-settings",
    head: "you",
    title: "Hlášení",
    body: (c) => (
      <>
        <p className="m-0">Hlášení hraju do zvukového výstupu, který vybereš – OBS ho pak zachytí jako zvuk počítače.</p>
        <select value={c.settings?.audioDevice ?? ""} aria-label="Zvukový výstup pro hlášení" onChange={(e) => void c.update({ audioDevice: e.target.value || null })}>
          <option value="">Výchozí zařízení Windows</option>
          {c.devices.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
        <div>
          <Btn
            onClick={() =>
              invoke("test_announcement")
                .then(() => c.say(true, "Hraju zkušební hlášení…"))
                .catch((e) => c.say(false, String(e)))
            }
          >
            <Volume2 /> Přehrát zkušební hlášení
          </Btn>
        </div>
        <p className="m-0 text-[12px] text-c-muted">
          Jiný výstup se použije po restartu aplikace. A kdybych tě svým „pop“ otravoval, vypneš mě tady v Nastavení. Neurazím se. Moc.
        </p>
      </>
    ),
  },
  {
    view: "repair",
    target: "tab-repair",
    head: "you",
    title: "Opravy",
    think: true,
    body: (c) => {
      const ready = (c.repairs ?? []).filter((r) => r.bundledFix && !r.applied);
      const done = (c.repairs ?? []).filter((r) => r.bundledFix && r.applied);
      return (
        <>
          <p className="m-0">
            Hmm, VAVIS má v pár souborech chyby. S aplikací nosím opravený jízdní řád (<B>TimeTable.xml</B>) a{" "}
            <B>Config.xml</B> – tady je nahraju do tvé složky VAVIS. Původní soubor vždycky nejdřív zazálohuju, takže jde
            kdykoli vrátit.
          </p>
          <p className="m-0 text-c-muted">
            U hlášení tu taky přepneš znělku, hlas (Kačena, nebo Andula) a jestli hlásit jméno vlaku.
          </p>
          {c.repairs === null ? null : ready.length > 0 ? (
            <>
              <Status tone="warn">Připravené k nahrání: {ready.map((r) => r.label).join(", ")}.</Status>
              <div>
                <Btn disabled={c.repairBusy} onClick={() => void c.applyRepairs()}>
                  {c.repairBusy ? "Zálohuju a zapisuju…" : "Nahrát opravy"}
                </Btn>
              </div>
              <p className="m-0 text-[12px] text-c-muted">Ideálně se zavřeným VAVIS.exe. Klidně to nech na později, nikam neutečou.</p>
            </>
          ) : done.length > 0 ? (
            <Status tone="ok">Opravy už máš nahrané. Dobrá práce – teda moje.</Status>
          ) : null}
        </>
      );
    },
  },
  {
    view: "ride",
    target: "eyes",
    head: "you",
    title: "A tohle jsou moje oči",
    fumble: true,
    body: () => (
      <p className="m-0">
        Hlídám jimi spojení s VAVIS.exe, hrou i panelem. Mrkají – hlídám. Pravé tepe – data živě tečou. Když se něco pokazí, poznáš to
        tady jako první. Najeď na ně myší a řeknu ti podrobnosti.
      </p>
    ),
  },
  {
    head: "you",
    gesture: "victory",
    title: "Hotovo!",
    body: () => (
      <p className="m-0">
        Kdyby sis něco nepamatoval, nevadí – já taky ne. Prohlídku pustíš znovu v Nastavení. Šťastnou cestu!
      </p>
    ),
  },
];

/* ── rozmístění: bublina vedle cíle, tlapka mezi nimi míří na cíl ── */

type Dir = "left" | "right" | "up" | "down";
interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}
const MARGIN = 12;
const SPOT_PAD = 6;
const CARD_W = 380;
const CENTER_W = 540;
/** Špička ukazováčku v tlapce „point“ (míří doprava) vůči středu, v násobcích velikosti. */
const TIP = { x: 0.39, y: -0.07 };

function tipOffset(dir: Dir, size: number) {
  const x = TIP.x * size;
  const y = TIP.y * size;
  switch (dir) {
    case "right":
      return { x, y };
    case "left":
      return { x: -x, y };
    case "up":
      return { x: y, y: -x };
    case "down":
      return { x: -y, y: x };
  }
}

const PAW_TRANSFORM: Record<Dir, string> = { right: "none", left: "scaleX(-1)", up: "rotate(-90deg)", down: "rotate(90deg)" };

function layout(t: Box, card: { w: number; h: number }, vw: number, vh: number, paw: number) {
  const r = { l: t.left - SPOT_PAD, t: t.top - SPOT_PAD, r: t.left + t.width + SPOT_PAD, b: t.top + t.height + SPOT_PAD };
  const gap = paw * 0.7 + 8;
  const space = { right: vw - r.r, left: r.l, bottom: vh - r.b, top: r.t };
  const need = { right: card.w + gap + MARGIN, left: card.w + gap + MARGIN, bottom: card.h + gap + MARGIN, top: card.h + gap + MARGIN };
  const sides = ["right", "bottom", "left", "top"] as const;
  const fit = sides.find((k) => space[k] >= need[k]);
  const cx = (r.l + r.r) / 2;
  const cy = (r.t + r.b) / 2;
  // velký cíl (náhled panelu) a vedle se nevejde: bublina dovnitř dolů, tlapka nad ní ukazuje nahoru do cíle
  if (!fit && r.r - r.l >= card.w + 2 * MARGIN && r.b - r.t >= card.h + paw + 3 * MARGIN) {
    const x = Math.min(Math.max(MARGIN, cx - card.w / 2), vw - card.w - MARGIN);
    const y = Math.min(r.b, vh) - card.h - 2 * MARGIN;
    return { x, y, tip: { x: cx, y: y - paw * 0.89 + 8 }, dir: "up" as Dir, spot: r };
  }
  const side = fit ?? sides.reduce((a, k) => (space[k] - need[k] > space[a] - need[a] ? k : a));
  let x: number;
  let y: number;
  let tip: { x: number; y: number };
  let dir: Dir;
  if (side === "right") {
    x = r.r + gap;
    y = cy - card.h / 2;
    tip = { x: r.r + 2, y: cy };
    dir = "left";
  } else if (side === "left") {
    x = r.l - gap - card.w;
    y = cy - card.h / 2;
    tip = { x: r.l - 2, y: cy };
    dir = "right";
  } else if (side === "bottom") {
    x = cx - card.w / 2;
    y = r.b + gap;
    tip = { x: cx, y: r.b + 2 };
    dir = "up";
  } else {
    x = cx - card.w / 2;
    y = r.t - gap - card.h;
    tip = { x: cx, y: r.t - 2 };
    dir = "down";
  }
  x = Math.min(Math.max(MARGIN, x), Math.max(MARGIN, vw - card.w - MARGIN));
  y = Math.min(Math.max(MARGIN, y), Math.max(MARGIN, vh - card.h - MARGIN));
  return { x, y, tip, dir, spot: r };
}

function measure(target: string | undefined): Box | null {
  if (!target) return null;
  const el = document.querySelector(`[data-tour="${target}"]`);
  if (!el) return null;
  const b = el.getBoundingClientRect();
  if (b.width === 0 && b.height === 0) return null;
  return { left: b.left, top: b.top, width: b.width, height: b.height };
}

const sameBox = (a: Box | null, b: Box | null) =>
  a === b || (!!a && !!b && Math.abs(a.left - b.left) < 0.5 && Math.abs(a.top - b.top) < 0.5 && Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5);

const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

export function WlsekTour({ onClose, onView }: { onClose: () => void; onView: (v: TourView) => void }) {
  const s = useVavis();
  const [step, setStep] = useState(0);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [net, setNet] = useState<NetworkInfo | null>(null);
  const [devices, setDevices] = useState<string[]>([]);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [repairs, setRepairs] = useState<RepairStatus[] | null>(null);
  const [repairBusy, setRepairBusy] = useState(false);
  const [box, setBox] = useState<Box | null>(null);
  const [vp, setVp] = useState({ w: window.innerWidth, h: window.innerHeight });
  const [card, setCard] = useState({ w: CARD_W, h: 260 });
  const [fumbling, setFumbling] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);

  const st = STEPS[step];
  const last = step === STEPS.length - 1;

  useEffect(() => {
    getSettings().then(setSettings).catch(() => undefined);
    networkInfo().then(setNet).catch(() => undefined);
    repairStatus().then(setRepairs).catch(() => setRepairs([]));
    audioDevices().then(setDevices).catch(() => setDevices([]));
  }, []);

  // nový krok: přepnout pohled, Wlšek promluví (pop / hmmm), trdlo nejdřív ukáže vedle
  useEffect(() => {
    setNote(null);
    if (st.view) onView(st.view);
    wlsekSay(st.think ? "hmm" : "pop");
    nextRef.current?.focus({ preventScroll: true });
    if (!st.fumble || reducedMotion()) {
      setFumbling(false);
      return;
    }
    setFumbling(true);
    const t = setTimeout(() => {
      setFumbling(false);
      wlsekSay("pop");
    }, 1300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  useEffect(() => () => wlsekHush(), []);

  // poloha cíle: hned po přepnutí pohledu a pak průběžně (okno se mění, obsah se dopočítává)
  useLayoutEffect(() => {
    let alive = true;
    const tick = () => {
      if (!alive) return;
      const b = measure(st.target);
      setBox((old) => (sameBox(old, b) ? old : b));
      setVp((o) => (o.w === window.innerWidth && o.h === window.innerHeight ? o : { w: window.innerWidth, h: window.innerHeight }));
    };
    tick();
    const raf = requestAnimationFrame(tick);
    const iv = setInterval(tick, 200);
    window.addEventListener("resize", tick);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      clearInterval(iv);
      window.removeEventListener("resize", tick);
    };
  }, [st.target]);

  // velikost bubliny pro rozmístění
  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const read = () => setCard((o) => (Math.abs(o.w - el.offsetWidth) < 1 && Math.abs(o.h - el.offsetHeight) < 1 ? o : { w: el.offsetWidth, h: el.offsetHeight }));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [step]);

  const update = async (patch: Partial<Settings>) => {
    if (!settings) return;
    const next = { ...settings, ...patch };
    try {
      await saveSettings(next);
      setSettings(next);
      networkInfo().then(setNet).catch(() => undefined);
    } catch (e) {
      setNote({ ok: false, text: String(e) });
    }
  };

  const finish = async () => {
    wlsekHush();
    await update({ setupDone: true });
    onClose();
  };
  const go = (n: number) => setStep(Math.min(STEPS.length - 1, Math.max(0, n)));

  // klávesy: Esc = konec, šipky = dál / zpět
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        void finish();
      } else if (e.key === "ArrowRight" && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)) {
        e.preventDefault();
        if (last) void finish();
        else go(step + 1);
      } else if (e.key === "ArrowLeft" && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)) {
        e.preventDefault();
        go(step - 1);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  const applyRepairs = async () => {
    setRepairBusy(true);
    try {
      for (const r of (repairs ?? []).filter((x) => x.bundledFix && !x.applied)) await repairApply(r.id, null);
      setNote({ ok: true, text: "Nahráno. Zálohy najdeš v Nastavení → Opravy." });
      wlsekSay("pop");
    } catch (e) {
      setNote({ ok: false, text: String(e) });
    } finally {
      setRepairBusy(false);
      repairStatus().then(setRepairs).catch(() => undefined);
    }
  };
  const ctx: Ctx = { s, settings, net, devices, update, say: (ok, text) => setNote({ ok, text }), copied, setCopied, repairs, repairBusy, applyRepairs };
  const head = val(st.head, ctx);
  const title = val(st.title, ctx);
  const centered = !st.target || !box;

  // tlapka: u malých cílů schválně komicky větší
  const small = box ? Math.min(box.width, box.height) < 48 : false;
  const pawSize = small ? 124 : 92;
  const L = box && !centered ? layout(box, card, vp.w, vp.h, pawSize) : null;
  let tip = L?.tip;
  if (L && tip && fumbling) {
    // trdlo: ukáže kousek vedle (na něco úplně jiného)
    tip = L.dir === "left" || L.dir === "right" ? { x: tip.x, y: Math.min(vp.h - 40, tip.y + 110) } : { x: Math.max(40, tip.x - 150), y: tip.y };
  }
  const off = L ? tipOffset(L.dir, pawSize) : null;

  const nav = (
    <div className="flex items-center gap-2 pt-1">
      {step === 0 ? (
        <Btn variant="ghost" onClick={() => void finish()}>
          Teď ne
        </Btn>
      ) : (
        <Btn variant="ghost" onClick={() => go(step - 1)} aria-label="Zpět">
          <ArrowLeft />
        </Btn>
      )}
      <span className="flex-1 text-center text-[12px] text-c-muted tnum" aria-label={`Krok ${step + 1} z ${STEPS.length}`}>
        {step + 1} / {STEPS.length}
      </span>
      {step > 0 && !last ? (
        <Btn variant="ghost" onClick={() => void finish()}>
          Přeskočit
        </Btn>
      ) : null}
      <Btn ref={nextRef} variant="act" onClick={() => (last ? void finish() : go(step + 1))}>
        {step === 0 ? (
          <>
            Ukaž mi to <ArrowRight />
          </>
        ) : last ? (
          <>
            <Check /> Jedeme
          </>
        ) : (
          <>
            Dál <ArrowRight />
          </>
        )}
      </Btn>
    </div>
  );

  const words = (
    <div key={step} className="gg-say flex min-w-0 flex-1 flex-col gap-2.5 text-[14px] leading-[1.45]">
      <h2 id="tour-title" className={cx("m-0 font-[family-name:var(--font-display)] leading-[1.05] font-black tracking-[-0.02em]", centered ? "text-[28px]" : "text-[20px]")}>
        {title}
      </h2>
      {st.body(ctx)}
      {st.fumble && !fumbling && L ? <p className="m-0 text-[13px] text-c-muted italic">…ehm, tady. Tlapka je ještě trochu nová.</p> : null}
      {note ? <p className={cx("m-0 text-[13px]", note.ok ? "text-c-ok" : "text-c-bad")}>{note.text}</p> : null}
    </div>
  );

  const gesture = st.gesture ? val(st.gesture, ctx) : null;
  const headSize = centered ? 120 : 64;

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      {/* ztmavení s výřezem na cíl */}
      {L ? (
        <div
          aria-hidden
          className={cx(
            "gg-loop pointer-events-none fixed rounded-[12px] transition-[left,top,width,height] duration-300 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none",
            st.target === "tab-repair" ? "gg-spot-in" : "gg-spot",
          )}
          style={{
            left: L.spot.l,
            top: L.spot.t,
            width: L.spot.r - L.spot.l,
            height: L.spot.b - L.spot.t,
            boxShadow: "0 0 0 9999px rgba(0,0,0,.6)",
            outline: "2px solid var(--color-c-accent)",
          }}
        />
      ) : (
        <div aria-hidden className="fixed inset-0 bg-black/60" />
      )}

      {/* ukazující tlapka */}
      {L && tip && off ? (
        <div
          aria-hidden
          className="pointer-events-none fixed transition-[left,top] duration-500 ease-[cubic-bezier(.3,1.45,.5,1)] motion-reduce:transition-none"
          style={{ left: tip.x - off.x - pawSize / 2, top: tip.y - off.y - pawSize / 2, width: pawSize, height: pawSize, transform: PAW_TRANSFORM[L.dir] }}
        >
          <div key={`${step}-${L.dir}`} className="gg-paw-in">
            <Paw kind="point" size={pawSize} decorative />
          </div>
        </div>
      ) : null}

      {/* Wlšek a jeho bublina */}
      <div
        ref={cardRef}
        className={cx(
          "fixed flex max-h-[calc(100vh-24px)] flex-col gap-3 overflow-auto rounded-[14px] border border-c-line bg-c-panel p-5 shadow-[0_18px_48px_rgba(0,0,0,.45)]",
          L ? "transition-[left,top] duration-300 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none" : "",
        )}
        style={
          L
            ? { left: L.x, top: L.y, width: CARD_W }
            : { left: "50%", top: "50%", width: `min(${CENTER_W}px, calc(100vw - 24px))`, transform: "translate(-50%, -50%)" }
        }
      >
        <div className={cx("flex items-start", centered ? "gap-6" : "gap-3.5")}>
          <div className="relative shrink-0" style={{ width: gesture ? headSize * 1.45 : headSize, height: headSize * (gesture ? 1.05 : 1) }}>
            <Mascot kind={head} size={headSize} />
            {gesture ? (
              <div className="absolute" style={{ left: headSize * 0.69, top: headSize * 0.05 }}>
                <Paw kind={gesture} size={headSize * 0.8} />
              </div>
            ) : null}
          </div>
          {words}
        </div>
        {nav}
      </div>
    </div>
  );
}
