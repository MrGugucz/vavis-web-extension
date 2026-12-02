// Pohled RailDriver: stav RailDriver64.dll, cesta, rychloměr, živé hodnoty a seznam řadičů.
import { FolderOpen } from "lucide-react";
import { useVavis } from "@/lib/vavis/store";
import { getSettings, pickDllPath, saveSettings } from "@/lib/vavis/actions";
import { Btn, Dot, Section } from "./ui";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-c-line/50 py-1.5 text-[13.5px]">
      <span className="text-c-muted">{label}</span>
      <span className="min-w-0 truncate text-right tnum">{children}</span>
    </div>
  );
}

export function RailDriverView() {
  const s = useVavis();
  const rd = s.raildriver;
  const v = rd.lastValue;

  const choose = async () => {
    const p = await pickDllPath();
    if (!p) return;
    const cur = await getSettings();
    await saveSettings({ ...cur, dllPath: p });
  };
  const auto = async () => {
    const cur = await getSettings();
    await saveSettings({ ...cur, dllPath: null });
  };

  return (
    <div className="flex flex-col gap-6 p-4">
      <Section title="RailDriver64.dll">
        <div className="flex items-center gap-2 text-[14px]">
          <Dot tone={rd.loaded ? (v && !s.liveStale ? "ok" : "warn") : "bad"} />
          {rd.loaded ? (v && !s.liveStale ? "Načtena, data přicházejí" : "Načtena – spusťte scénář a nastupte do lokomotivy") : "Nenačtena"}
        </div>
        {rd.error ? <p className="m-0 text-[13px] text-c-bad">{rd.error}</p> : null}
        <p className="m-0 break-all text-[12px] text-c-muted">{rd.dllPath ?? "Cesta nenalezena"}</p>
        <div className="flex gap-2">
          <Btn onClick={() => void choose()}>
            <FolderOpen /> Vybrat DLL…
          </Btn>
          <Btn variant="ghost" onClick={() => void auto()}>
            Hledat automaticky
          </Btn>
        </div>
      </Section>

      <Section title="Živé hodnoty">
        <div>
          <Row label="Rychloměr">{rd.speedController ?? "nenalezen"}</Row>
          <Row label="Rychlost">{v?.speedKmh != null ? `${Math.round(v.speedKmh)} km/h` : "–"}</Row>
          <Row label="GPS">{v?.lat != null && v?.lon != null ? `${v.lat.toFixed(5)}, ${v.lon.toFixed(5)}` : "–"}</Row>
          <Row label="Poslední data">{v ? new Date(v.ts).toLocaleTimeString("cs-CZ") : "–"}</Row>
        </div>
      </Section>

      <Section title={`Řadiče lokomotivy (${rd.controllers.length})`}>
        {rd.controllers.length === 0 ? (
          <p className="m-0 text-[13px] text-c-muted">Seznam je prázdný, dokud hra nesdílí data.</p>
        ) : (
          <ol className="m-0 max-h-64 overflow-auto rounded-[7px] border border-c-line p-0 list-none text-[12.5px]">
            {rd.controllers.map((c, i) => (
              <li key={c + i} className={`flex gap-3 border-b border-c-line/40 px-3 py-1 ${c === rd.speedController ? "text-c-accent" : ""}`}>
                <span className="w-8 text-right text-c-muted tnum">{i}</span>
                {c}
              </li>
            ))}
          </ol>
        )}
      </Section>
    </div>
  );
}
