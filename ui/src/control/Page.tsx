// Stránka podle kostry Gugu: titulek s vedlejšími akcemi, pod ním pruhy, pak obsah.
import type { CSSProperties, ReactNode } from "react";
import { VavisPanel } from "@/display/VavisPanel";
import { UpdateBanner } from "./Updates";
import { Title, cx } from "./ui";

export function Page({
  title,
  subtitle,
  actions,
  tabs,
  tabDir,
  children,
  scroll = true,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  /** Záložky pod titulkem (Tabs). */
  tabs?: ReactNode;
  /** Obsah záložky přijede ze strany výběru: 1 = zprava, -1 = zleva. */
  tabDir?: 1 | -1;
  children: ReactNode;
  scroll?: boolean;
}) {
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 compact:gap-3">
      <Title subtitle={subtitle} actions={actions}>
        {title}
      </Title>
      {tabs}
      <UpdateBanner />
      <div
        className={cx(
          "min-h-0 min-w-0 flex-1",
          scroll ? "-mr-3 overflow-auto pr-3" : "flex flex-col",
          tabDir && "gg-tab-in",
        )}
        style={tabDir ? ({ "--gg-dir": tabDir } as CSSProperties) : undefined}
      >
        {children}
      </div>
    </div>
  );
}

/** Skupiny ve dvou sloupcích (na úzkém okně v jednom). */
export function Columns({ children }: { children: ReactNode }) {
  return (
    <div className="columns-1 gap-4 pb-2 min-[1100px]:columns-2 [&>*]:mb-4 [&>*]:break-inside-avoid">
      {children}
    </div>
  );
}

/** Živý náhled panelu ČD 16:9. */
export function PanelPreview({ className, tour }: { className?: string; tour?: string }) {
  return (
    <div
      data-tour={tour}
      className={cx(
        "aspect-video max-w-full overflow-hidden rounded-[14px] border border-c-line bg-black",
        className,
      )}
    >
      <VavisPanel fit="contain" />
    </div>
  );
}
