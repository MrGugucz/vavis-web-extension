// Okno aplikace podle kostry Gugu: záhlaví 44 px (ikona, název, Oči), navigace vlevo s podpisem, náhled uprostřed,
// obsah pohledu vpravo (titulek + skupiny), dok s klávesami dole.
import { useEffect, useState, type ReactNode } from "react";
import {
  Gauge,
  MessageSquare,
  QrCode,
  Settings as SettingsIcon,
  TrainFront,
} from "lucide-react";
import { connectVavis } from "@/lib/vavis/socket";
import { HeaderEyes, useRideHeading } from "@/control/StatusBar";
import { RideToolbar, SourceSwitch } from "@/control/RideControls";
import { RideView } from "@/control/RideView";
import { MessagesView } from "@/control/MessagesView";
import { ShareView } from "@/control/ShareView";
import { RailDriverView } from "@/control/RailDriverView";
import { SettingsView } from "@/control/SettingsView";
import { RepairView } from "@/control/RepairView";
import { Dock } from "@/control/Dock";
import { Splash } from "@/control/Splash";
import { useAwayPause } from "@/control/Mascot";
import { WlsekTour } from "@/control/WlsekTour";
import { getSettings } from "@/lib/vavis/actions";
import { Tabs, cx } from "@/control/ui";
import { Page, PanelPreview } from "@/control/Page";

type View = "ride" | "messages" | "share" | "raildriver" | "settings";
type SettingsTab = "main" | "repair";

const VIEWS: { id: View; label: string; icon: ReactNode }[] = [
  { id: "ride", label: "Jízda", icon: <TrainFront /> },
  { id: "messages", label: "Zprávy", icon: <MessageSquare /> },
  { id: "share", label: "Sdílení", icon: <QrCode /> },
  { id: "raildriver", label: "RailDriver", icon: <Gauge /> },
];

function NavButton({
  v,
  active,
  onClick,
}: {
  v: { id: View; label: string; icon: ReactNode };
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      data-tour={`nav-${v.id}`}
      title={v.label}
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      className={cx(
        "flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[14px] transition-colors duration-[120ms] cursor-pointer [&_svg]:size-[18px] [&_svg]:shrink-0",
        "compact:justify-center compact:px-0",
        active
          ? "bg-c-panel text-c-text shadow-[inset_0_0_0_1px_var(--color-c-line)] [&_svg]:text-c-warn"
          : "text-c-muted hover:text-c-text",
      )}
    >
      {v.icon}
      <span className="compact:sr-only">{v.label}</span>
    </button>
  );
}

/** Jízda: titulek = vlak, vlevo náhled a lišta, vpravo vlak, ovládání a trasa. */
function RidePage() {
  const h = useRideHeading();
  return (
    <Page title={h.title} subtitle={h.subtitle} actions={<div data-tour="source"><SourceSwitch /></div>} scroll={false}>
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_360px] gap-6 compact:grid-cols-[minmax(0,1fr)_300px] compact:gap-4">
        <section className="flex min-h-0 min-w-0 flex-col gap-3">
          <div className="flex min-h-0 flex-1 items-start justify-center">
            <PanelPreview className="h-full" tour="preview" />
          </div>
          <div data-tour="toolbar">
            <RideToolbar />
          </div>
        </section>
        <aside data-tour="route" className="-mr-3 min-h-0 overflow-auto pr-3">
          <RideView />
        </aside>
      </div>
    </Page>
  );
}

export function AppPage() {
  const [view, setView] = useState<View>("ride");
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("main");
  const [splash, setSplash] = useState(true);
  const [wizard, setWizard] = useState(false);
  const [wizardRuns, setWizardRuns] = useState(0); // po prohlídce znovu načíst Nastavení

  // po úvodní animaci: první spuštění → Wlšek pozdraví a provede aplikací
  useEffect(() => {
    if (splash) return;
    getSettings()
      .then((s) => !s.setupDone && setWizard(true))
      .catch(() => undefined);
  }, [splash]);
  useEffect(() => connectVavis(), []);
  useAwayPause();

  const settingsTabs = (
    <Tabs
      label="Nastavení"
      value={settingsTab}
      onChange={setSettingsTab}
      options={[
        { value: "main", label: "Nastavení" },
        { value: "repair", label: "Opravy", tour: "tab-repair" },
      ]}
    />
  );

  const settings = {
    id: "settings" as View,
    label: "Nastavení",
    icon: <SettingsIcon />,
  };

  return (
    <div className="ctl grid h-full select-none grid-cols-[200px_minmax(0,1fr)] grid-rows-[44px_minmax(0,1fr)_auto] overflow-hidden compact:grid-cols-[64px_minmax(0,1fr)]">
      <header className="col-span-2 flex min-w-0 items-center gap-2.5 border-b border-c-line pr-4 pl-3.5">
        <img
          src="/favicon.svg"
          alt=""
          width={24}
          height={24}
          className="size-6 rounded-[7px]"
          draggable={false}
        />
        <b className="truncate font-semibold">VAVIS Web Extension</b>
        <span className="flex-1" />
        <div data-tour="eyes" className="flex">
          <HeaderEyes />
        </div>
      </header>

      <nav
        className="row-span-2 flex flex-col gap-0.5 border-r border-c-line px-2 py-3"
        aria-label="Pohledy"
      >
        {VIEWS.map((v) => (
          <NavButton
            key={v.id}
            v={v}
            active={view === v.id}
            onClick={() => setView(v.id)}
          />
        ))}
        <span className="flex-1" />
        <NavButton
          v={settings}
          active={view === "settings"}
          onClick={() => setView("settings")}
        />
        <span
          className="px-2.5 pt-2 pb-1 text-[12px] text-c-muted compact:hidden"
          aria-label="gugu studios"
        >
          gugu
          <i className="ml-px inline-block size-[5px] rounded-full bg-c-act align-baseline" />{" "}
          studios
        </span>
      </nav>

      <main className="flex min-h-0 min-w-0 flex-col px-6 pt-5 pb-4 compact:px-4 compact:pt-3 compact:pb-2">
        {view === "ride" && <RidePage />}
        {view === "messages" && <MessagesView />}
        {view === "share" && <ShareView />}
        {view === "raildriver" && <RailDriverView />}
        {view === "settings" &&
          (settingsTab === "repair" ? (
            <RepairView tabs={settingsTabs} />
          ) : (
            <SettingsView key={wizardRuns} onOpenWizard={() => setWizard(true)} tabs={settingsTabs} />
          ))}
      </main>

      <footer data-tour="dock" className="min-w-0 border-t border-c-line px-6 pt-3 pb-4 compact:px-3 compact:pt-2 compact:pb-2">
        <Dock onOpenMessages={() => setView("messages")} />
      </footer>
      {wizard && (
        <WlsekTour
          onView={(v) => {
            // „repair“ = Nastavení, záložka Opravy
            setView(v === "repair" ? "settings" : v);
            setSettingsTab(v === "repair" ? "repair" : "main");
          }}
          onClose={() => {
            setWizard(false);
            setWizardRuns((n) => n + 1);
            setView("ride");
          }}
        />
      )}
      {splash && <Splash onDone={() => setSplash(false)} />}
    </div>
  );
}
