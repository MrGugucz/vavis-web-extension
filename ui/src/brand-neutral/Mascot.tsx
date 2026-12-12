// Neutrální náhrada za ui/src/brand (Gugu Studios). Použije se sama, když složka brand chybí – viz BRAND.md.
import { CircleAlert, Eye, Hand, Moon } from "lucide-react";

export type MascotKind = "watch" | "oops" | "you" | "sleep";

const ICON = { watch: Eye, oops: CircleAlert, you: Hand, sleep: Moon };
const LABELS: Record<MascotKind, string> = { watch: "Hlídám", oops: "Jejda", you: "Čeká na tebe", sleep: "Nic se neděje" };

export function Mascot({ kind, size = 96 }: { kind: MascotKind; size?: number }) {
  const Icon = ICON[kind];
  return (
    <span
      role="img"
      aria-label={LABELS[kind]}
      className="inline-grid place-items-center rounded-full bg-c-raised text-c-muted"
      style={{ width: size, height: size }}
    >
      <Icon size={size * 0.5} strokeWidth={1.75} />
    </span>
  );
}

export function SignatureMascot(_: { size?: number }) {
  return null;
}
