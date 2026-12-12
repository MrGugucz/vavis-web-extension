// Základní prvky ovládání podle Gugu „Dvě oči“ (tlačítko, přepínač, pole, segmenty, oči). Barvy viz ui/DESIGN.md.
import { useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode, type Ref } from "react";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

/** `act` = oranžové tlačítko, nejvýš jedno na obrazovku (v okně je to F1 v doku). */
type Variant = "default" | "act" | "ghost" | "danger";

const VARIANTS: Record<Variant, string> = {
  default: "bg-c-raised border-c-hover hover:bg-c-raised-hover",
  act: "bg-c-act border-c-act text-c-act-ink hover:brightness-105",
  ghost: "bg-transparent border-transparent text-c-muted hover:text-c-text hover:bg-c-raised",
  danger: "bg-c-alarm border-c-alarm text-[#1d0b09] hover:brightness-105",
};

export function Btn({ variant = "default", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; ref?: Ref<HTMLButtonElement> }) {
  return (
    <button
      type="button"
      {...p}
      className={cx(
        "inline-flex h-9 items-center justify-center gap-2 rounded-[10px] border px-4 text-[14px] font-semibold whitespace-nowrap transition-[border-color,background-color,filter,transform] duration-[120ms] ease-out active:translate-y-px",
        "disabled:opacity-40 disabled:pointer-events-none cursor-pointer [&_svg]:size-[18px] [&_svg]:shrink-0",
        VARIANTS[variant],
        className,
      )}
    />
  );
}

/** Přepínač s popiskem (gg-toggle): zapnuto = modré oko, aplikace to bude hlídat. Bez rámečku – patří do řádku skupiny. */
export function Switch({ checked, onChange, label, hint, disabled, title }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode; disabled?: boolean; title?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      title={title}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 text-left cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
    >
      <span className="flex min-w-0 flex-col">
        <span className="text-[14px] leading-snug">{label}</span>
        {hint ? <span className="text-[12px] leading-snug text-c-muted">{hint}</span> : null}
      </span>
      <span className={cx("relative h-6 w-10 shrink-0 rounded-full border-2 transition-colors duration-[180ms] ease-out", checked ? "border-c-accent bg-c-accent" : "border-c-hover bg-transparent")}>
        <span className={cx("absolute top-[3px] left-[3px] size-3.5 rounded-full transition-[transform,background-color] duration-[180ms] ease-out", checked ? "translate-x-4 bg-c-accent-ink" : "bg-c-hover")} />
      </span>
    </button>
  );
}

export function Field({ label, hint, error, children, className }: { label: ReactNode; hint?: ReactNode; error?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx("flex flex-col min-w-0", className)}>
      <span className="mb-1.5 text-[14px] font-semibold">{label}</span>
      {children}
      {error ? <span className="mt-1.5 text-[12px] text-c-bad">{error}</span> : hint ? <span className="mt-1.5 text-[12px] text-c-muted">{hint}</span> : null}
    </label>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange, disabled, label }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; disabled?: boolean; label: string }) {
  // jezdec (gg-seg-thumb) dojede pod vybranou volbu – poloha a šířka z vybraného tlačítka
  const box = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const read = () => {
      const el = box.current?.querySelector<HTMLElement>('[aria-checked="true"]');
      setThumb(el ? { x: el.offsetLeft, w: el.offsetWidth } : null);
    };
    read();
    const ro = new ResizeObserver(read);
    if (box.current) ro.observe(box.current);
    return () => ro.disconnect();
  }, [value, options.length]);
  return (
    <div ref={box} role="radiogroup" aria-label={label} className={cx("gg-seg inline-flex h-9 items-stretch rounded-[10px] border border-c-hover bg-c-raised p-0.5", disabled && "opacity-40 pointer-events-none")}>
      {thumb ? <span aria-hidden className="gg-seg-thumb" style={{ "--gg-x": `${thumb.x}px`, "--gg-w": `${thumb.w}px` } as CSSProperties} /> : null}
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cx(
            "rounded-[8px] px-3 text-[14px] transition-colors duration-150 cursor-pointer whitespace-nowrap",
            o.value === value ? cx("text-c-ok font-semibold", !thumb && "bg-c-on") : "text-c-muted hover:text-c-text",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Skupina (gg-group): plocha s nadpisem, každý přímý potomek je řádek s oddělovačem. `flush` = potomci si odsazení řeší sami. */
export function Section({ title, children, actions, flush }: { title: ReactNode; children: ReactNode; actions?: ReactNode; flush?: boolean }) {
  return (
    <section className="overflow-hidden rounded-[14px] border border-c-line bg-c-panel">
      <div className="flex items-center justify-between gap-2 px-4 pt-3">
        <h3 className="m-0 text-[15px] font-semibold">{title}</h3>
        {actions}
      </div>
      <div className={cx("flex flex-col [&>*+*]:border-t [&>*+*]:border-c-line", !flush && "[&>*]:px-4 [&>*]:py-3")}>{children}</div>
    </section>
  );
}

/** Pruh (gg-banner): watch = informace, you = čeká na tebe, alarm = chyba. */
export function Banner({ tone, icon, title, children, action }: { tone: "watch" | "you" | "alarm"; icon?: ReactNode; title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  const box = { watch: "bg-c-on border-transparent", you: "bg-c-act-soft border-transparent", alarm: "bg-c-panel border-c-alarm" }[tone];
  const head = { watch: "text-c-ok", you: "text-c-warn", alarm: "text-c-bad" }[tone];
  return (
    <div role="status" className={cx("flex items-start gap-3 rounded-[14px] border px-4 py-3 text-[14px]", box)}>
      {icon ? <span className={cx("mt-0.5 shrink-0 [&_svg]:size-5", head)}>{icon}</span> : null}
      <div className="min-w-0 flex-1">
        <b className={cx("block font-semibold", head)}>{title}</b>
        {children}
      </div>
      {action}
    </div>
  );
}

/** Záložky pod titulkem (Nastavení / Opravy): podtržení aktivní záložky dojede pod vybranou. */
export function Tabs<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: ReactNode; tour?: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-1 border-b border-c-line">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={on}
            data-tour={o.tour}
            onClick={() => onChange(o.value)}
            className={cx(
              "relative -mb-px cursor-pointer px-3 pt-1 pb-2 text-[14px] font-semibold transition-colors duration-[120ms]",
              on ? "text-c-text" : "text-c-muted hover:text-c-text",
            )}
          >
            {o.label}
            <span
              aria-hidden
              className={cx(
                "gg-tab-line absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-c-accent",
                on ? "scale-x-100" : "scale-x-0",
              )}
            />
          </button>
        );
      })}
    </div>
  );
}

/** Titulek obrazovky (styl `title`: Nunito 800). */
export function Title({ children, subtitle, actions }: { children: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-4">
      <div className="min-w-0 flex-1">
        <h1 className="m-0 truncate font-[family-name:var(--font-display)] text-[22px] font-extrabold leading-tight">{children}</h1>
        {subtitle ? <div className="mt-0.5 truncate text-[13px] text-c-muted tnum">{subtitle}</div> : null}
      </div>
      {actions}
    </div>
  );
}

/** Tečka stavu jednoho připojení: hlídá (modrá) / čeká na tebe (oranžová) / chyba / vypnuto. */
export function Dot({ tone }: { tone: "ok" | "warn" | "bad" | "off" }) {
  const c = { ok: "bg-c-accent", warn: "bg-c-act", bad: "bg-c-alarm", off: "bg-c-eye-off" }[tone];
  return <span aria-hidden className={cx("inline-block size-2 rounded-full shrink-0", c)} />;
}

export type EyesState = "off" | "watch" | "you" | "live" | "error";

/** Oči Gugu: souhrnný stav aplikace, vždy se slovem vedle. Při změně stavu jednou mrknou. */
export function Eyes({ state, label, title, pulse }: { state: EyesState; label: ReactNode; title?: string; pulse?: boolean }) {
  const [blink, setBlink] = useState(false);
  const prev = useRef(state);
  useEffect(() => {
    if (prev.current === state) return;
    prev.current = state;
    setBlink(true);
    const t = setTimeout(() => setBlink(false), 260);
    return () => clearTimeout(t);
  }, [state]);
  const tone = { off: "text-c-muted", watch: "text-c-ok", you: "text-c-warn", live: "text-c-warn", error: "text-c-bad" }[state];
  return (
    <span className={cx("inline-flex items-center gap-2 whitespace-nowrap", tone)} title={title} role="status">
      {/* hlídá / čeká: mrknou jednou za 2,5 s; živě: oranžové oko pomalu pulzuje (Gugu Mikroanimace) */}
      <span aria-hidden className={cx("eyes gg-loop", blink && "blink", (state === "watch" || state === "you") && !pulse && "idle")} data-state={state}>
        <span className="eye l" />
        <span className={cx("eye r", (pulse || state === "live") && "gg-pulse")} />
      </span>
      {label}
    </span>
  );
}

/** Prázdný nebo chybový stav s maskotem Gugu: věta Nunito, vysvětlení a nejvýš jedna akce. */
export function Empty({ mascot, title, children, action }: { mascot: ReactNode; title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-6 text-center">
      {mascot}
      <h2 className="m-0 mt-2 font-[family-name:var(--font-display)] text-[26px] font-black leading-[1.1] tracking-[-0.01em]">{title}</h2>
      {children ? <p className="m-0 max-w-[36ch] text-[13px] text-c-muted">{children}</p> : null}
      {action}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded-[6px] border border-c-hover px-1.5 py-0.5 font-[Cascadia_Mono,Consolas,monospace] text-[12px] leading-none text-c-muted">{children}</kbd>;
}
