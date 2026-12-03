// Okno aplikace – rozložení B: lišta pohledů vlevo, náhled uprostřed, obsah pohledu vpravo, dok s klávesami dole.
import { useEffect, useState, type ReactNode } from "react";
import { Gauge, MessageSquare, QrCode, Settings as SettingsIcon, TrainFront } from "lucide-react";
import { VavisPanel } from "@/display/VavisPanel";
import { connectVavis } from "@/lib/vavis/socket";
import { StatusBar } from "@/control/StatusBar";
import { RideControls } from "@/control/RideControls";
import { RideView } from "@/control/RideView";
import { MessagesView } from "@/control/MessagesView";
import { ShareView } from "@/control/ShareView";
import { RailDriverView } from "@/control/RailDriverView";
import { SettingsView } from "@/control/SettingsView";
import { Dock } from "@/control/Dock";
import { Splash } from "@/control/Splash";
import { UpdateBanner } from "@/control/Updates";
import { SetupWizard } from "@/control/SetupWizard";
import { getSettings } from "@/lib/vavis/actions";
import { cx } from "@/control/ui";

type View = "ride" | "messages" | "share" | "raildriver" | "settings";

const VIEWS: { id: View; label: string; icon: ReactNode }[] = [
  { id: "ride", label: "Jízda", icon: <TrainFront /> },
  { id: "messages", label: "Zprávy", icon: <MessageSquare /> },
  { id: "share", label: "Sdílení", icon: <QrCode /> },
  { id: "raildriver", label: "RailDriver", icon: <Gauge /> },
];

function NavButton({ v, active, onClick }: { v: { id: View; label: string; icon: ReactNode }; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      title={v.label}
      aria-label={v.label}
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      className={cx(
        "flex w-14 flex-col items-center gap-1 rounded-[10px] py-2 text-[11px] transition-colors duration-150 cursor-pointer [&_svg]:size-5",
        active ? "bg-c-raised text-c-accent" : "text-c-muted hover:text-c-text",
      )}
    >
      {v.icon}
      {v.label}
    </button>
  );
}

export function AppPage() {
  const [view, setView] = useState<View>("ride");
  const [splash, setSplash] = useState(true);
  const [wizard, setWizard] = useState(false);
  const [wizardRuns, setWizardRuns] = useState(0); // po průvodci znovu načíst Nastavení

  // po úvodní animaci: první spuštění → průvodce
  useEffect(() => {
    if (splash) return;
    getSettings()
      .then((s) => !s.setupDone && setWizard(true))
      .catch(() => undefined);
  }, [splash]);
  useEffect(() => connectVavis(), []);

  const settings = { id: "settings" as View, label: "Nastavení", icon: <SettingsIcon /> };

  return (
    <div className="ctl grid h-full select-none grid-cols-[72px_minmax(0,1fr)] grid-rows-[1fr_auto] overflow-hidden">
      <nav className="row-span-2 flex flex-col items-center gap-1.5 border-r border-c-line bg-c-panel py-3">
        {VIEWS.map((v) => (
          <NavButton key={v.id} v={v} active={view === v.id} onClick={() => setView(v.id)} />
        ))}
        <span className="flex-1" />
        <NavButton v={settings} active={view === "settings"} onClick={() => setView("settings")} />
      </nav>

      <main className="grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)_380px] gap-4 p-4 compact:grid-cols-[minmax(0,1fr)_300px] compact:gap-3 compact:p-3">
        <section className="flex min-h-0 min-w-0 flex-col gap-3 compact:gap-2">
          <UpdateBanner />
          <StatusBar />
          <div className="min-h-0 flex-1 flex items-start justify-center">
            <div className="aspect-video h-full max-w-full overflow-hidden rounded-[10px] border border-c-line bg-black">
              <VavisPanel fit="contain" />
            </div>
          </div>
          <RideControls />
        </section>
        <aside className="min-h-0 overflow-auto rounded-[10px] border border-c-line bg-c-panel">
          {view === "ride" && <RideView />}
          {view === "messages" && <MessagesView />}
          {view === "share" && <ShareView />}
          {view === "raildriver" && <RailDriverView />}
          {view === "settings" && <SettingsView key={wizardRuns} onOpenWizard={() => setWizard(true)} />}
        </aside>
      </main>

      <footer className="min-w-0 border-t border-c-line bg-c-panel px-4 pt-3 pb-4 compact:px-3 compact:pt-2 compact:pb-2">
        <Dock onOpenMessages={() => setView("messages")} />
      </footer>
      {wizard && (
        <SetupWizard
          onClose={() => {
            setWizard(false);
            setWizardRuns((n) => n + 1);
          }}
        />
      )}
      {splash && <Splash onDone={() => setSplash(false)} />}
    </div>
  );
}
