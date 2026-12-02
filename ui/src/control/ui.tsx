// Základní prvky ovládání (tlačítko, přepínač, pole, segmenty). Barvy viz ui/DESIGN.md.
import type { ButtonHTMLAttributes, ReactNode } from "react";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

type Variant = "default" | "primary" | "ghost" | "danger";

const VARIANTS: Record<Variant, string> = {
  default: "bg-c-raised border-c-line hover:border-c-hover",
  primary: "bg-c-accent border-c-accent text-c-accent-ink font-semibold hover:brightness-110",
  ghost: "bg-transparent border-transparent text-c-muted hover:text-c-text hover:bg-c-raised",
  danger: "bg-c-raised border-c-line text-c-bad hover:border-c-bad",
};

export function Btn({ variant = "default", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      {...p}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-[7px] border px-3 py-[7px] text-[14px] transition-[border-color,background-color,filter] duration-150 ease-out",
        "disabled:opacity-40 disabled:pointer-events-none cursor-pointer [&_svg]:size-4 [&_svg]:shrink-0",
        VARIANTS[variant],
        className,
      )}
    />
  );
}

/** Přepínač s popiskem (zapnuto = akcent). */
export function Switch({ checked, onChange, label, hint, disabled, title }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode; disabled?: boolean; title?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      title={title}
      onClick={() => onChange(!checked)}
      className={cx(
        "flex items-center justify-between gap-3 rounded-[7px] border px-3 py-2 text-left transition-colors duration-150 cursor-pointer",
        "disabled:opacity-40 disabled:cursor-not-allowed",
        checked ? "bg-c-on border-c-accent" : "bg-c-raised border-c-line hover:border-c-hover",
      )}
    >
      <span className="flex flex-col min-w-0">
        <span className="text-[13.5px] leading-tight">{label}</span>
        {hint ? <span className="text-[12px] text-c-muted leading-tight">{hint}</span> : null}
      </span>
      <span className={cx("relative h-5 w-9 shrink-0 rounded-full transition-colors duration-150", checked ? "bg-c-accent" : "bg-c-line")}>
        <span className={cx("absolute top-0.5 size-4 rounded-full bg-white transition-[left] duration-150 ease-out", checked ? "left-[18px]" : "left-0.5")} />
      </span>
    </button>
  );
}

export function Field({ label, children, className }: { label: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx("flex flex-col gap-1.5 min-w-0", className)}>
      <span className="text-[12px] text-c-muted">{label}</span>
      {children}
    </label>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange, disabled, label }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; disabled?: boolean; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={cx("inline-flex rounded-[8px] border border-c-line bg-c-raised p-0.5", disabled && "opacity-40 pointer-events-none")}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cx(
            "rounded-[6px] px-3 py-[5px] text-[13.5px] transition-colors duration-150 cursor-pointer whitespace-nowrap",
            o.value === value ? "bg-c-accent text-c-accent-ink font-semibold" : "text-c-muted hover:text-c-text",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Section({ title, children, actions }: { title: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="m-0 text-[13px] font-semibold text-c-muted">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function Dot({ tone }: { tone: "ok" | "warn" | "bad" | "off" }) {
  const c = { ok: "bg-c-ok", warn: "bg-c-warn", bad: "bg-c-bad", off: "bg-c-line" }[tone];
  return <span aria-hidden className={cx("inline-block size-2 rounded-full shrink-0", c)} />;
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded-[4px] border border-current px-1.5 py-0.5 font-[Cascadia_Mono,Consolas,monospace] text-[11.5px] leading-none opacity-70">{children}</kbd>;
}
