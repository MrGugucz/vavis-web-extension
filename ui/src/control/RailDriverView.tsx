// Pohled RailDriver: stav RailDriver64.dll, cesta, rychloměr, živé hodnoty a seznam řadičů.
import { FolderOpen } from "lucide-react";
import { useVavis } from "@/lib/vavis/store";
import { getSettings, pickDllPath, saveSettings } from "@/lib/vavis/actions";
import { Btn, Eyes, Section } from "./ui";
import { Columns, Page } from "./Page";

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-[14px]">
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
    <Page title="RailDriver">
      <Columns>
        <Section title="RailDriver64.dll">
          <div className="flex flex-col gap-0.5">
            <Eyes
              state={rd.loaded ? (v && !s.liveStale ? "live" : "you") : "error"}
              label={
                rd.loaded
                  ? v && !s.liveStale
                    ? "Živě – data přicházejí"
                    : "Čeká na tebe – spusť scénář a nastup do lokomotivy"
                  : "Nenačtena – vyber DLL ručně"
              }
            />
            {rd.error ? (
              <span className="text-[12px] text-c-bad">{rd.error}</span>
            ) : null}
            <span className="break-all text-[12px] text-c-muted">
              {rd.dllPath ?? "Cesta nenalezena"}
            </span>
          </div>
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
          <Row label="Rychloměr">{rd.speedController ?? "nenalezen"}</Row>
          <Row label="Rychlost">
            {v?.speedKmh != null ? `${Math.round(v.speedKmh)} km/h` : "–"}
          </Row>
          <Row label="GPS">
            {v?.lat != null && v?.lon != null
              ? `${v.lat.toFixed(5)}, ${v.lon.toFixed(5)}`
              : "–"}
          </Row>
          <Row label="Poslední data">
            {v ? new Date(v.ts).toLocaleTimeString("cs-CZ") : "–"}
          </Row>
        </Section>

        <Section title={`Řadiče lokomotivy (${rd.controllers.length})`}>
          {rd.controllers.length === 0 ? (
            <p className="m-0 text-[13px] text-c-muted">
              Seznam je prázdný, dokud hra nesdílí data.
            </p>
          ) : (
            <ol className="m-0 max-h-64 overflow-auto p-0 list-none text-[12.5px] font-[Cascadia_Mono,Consolas,monospace]">
              {rd.controllers.map((c, i) => (
                <li
                  key={c + i}
                  className={`flex gap-3 py-0.5 ${c === rd.speedController ? "text-c-ok" : ""}`}
                >
                  <span className="w-8 text-right text-c-muted tnum">{i}</span>
                  {c}
                </li>
              ))}
            </ol>
          )}
        </Section>
      </Columns>
    </Page>
  );
}
