// Pohled RailDriver: stav RailDriver64.dll, cesta, rychloměr (i ruční výběr), živé hodnoty a seznam řadičů.
import { useEffect, useState } from "react";
import { FolderOpen } from "lucide-react";
import { useVavis } from "@/lib/vavis/store";
import {
  getSettings,
  pickDllPath,
  pickRailworksDir,
  saveSettings,
  type SpeedUnit,
} from "@/lib/vavis/actions";
import { Btn, Eyes, Field, Section, Segmented, cx } from "./ui";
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

  const [pickErr, setPickErr] = useState<string | null>(null);
  const choose = async (pick: () => Promise<string | null>) => {
    setPickErr(null);
    try {
      const p = await pick();
      if (!p) return;
      const cur = await getSettings();
      await saveSettings({ ...cur, dllPath: p });
    } catch (e) {
      setPickErr(String(e));
    }
  };
  const auto = async () => {
    const cur = await getSettings();
    await saveSettings({ ...cur, dllPath: null });
  };

  // ruční rychloměr: ukládá se hned, platí pro lokomotivy, které řadič s tím názvem mají
  const [choice, setChoice] = useState<{
    name: string | null;
    unit: SpeedUnit;
  }>({ name: null, unit: "auto" });
  useEffect(() => {
    getSettings()
      .then((x) =>
        setChoice({
          name: x.speedController ?? null,
          unit: x.speedUnit ?? "auto",
        }),
      )
      .catch(() => undefined);
  }, []);
  const saveChoice = async (next: { name: string | null; unit: SpeedUnit }) => {
    setChoice(next);
    const cur = await getSettings();
    await saveSettings({
      ...cur,
      speedController: next.name,
      speedUnit: next.unit,
    });
  };
  const values = rd.controllerValues ?? [];
  const fmt = (x: number | undefined) =>
    x == null || !Number.isFinite(x)
      ? "–"
      : Math.abs(x) >= 100
        ? x.toFixed(0)
        : x.toFixed(1).replace(".", ",");
  const missing =
    choice.name != null &&
    rd.controllers.length > 0 &&
    !rd.controllers.includes(choice.name);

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
                  : "Nenačtena – vyber složku RailWorks"
              }
            />
            {pickErr || rd.error ? (
              <span className="text-[12px] text-c-bad">{pickErr ?? rd.error}</span>
            ) : null}
            <span className="break-all text-[12px] text-c-muted">
              {rd.dllPath ?? "Cesta nenalezena"}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Btn onClick={() => void choose(pickRailworksDir)}>
              <FolderOpen /> Vybrat složku RailWorks…
            </Btn>
            <Btn variant="ghost" onClick={() => void choose(pickDllPath)}>
              Vybrat přímo DLL…
            </Btn>
            <Btn variant="ghost" onClick={() => void auto()}>
              Hledat automaticky
            </Btn>
          </div>
          <p className="m-0 text-[12px] text-c-muted">
            Stačí složka hry (…\steamapps\common\RailWorks), RailDriver64.dll v ní najdu sám. Automaticky prohledám i knihovny
            Steamu.
          </p>
        </Section>

        <Section title="Rychloměr">
          <Field
            label="Řadič rychloměru"
            hint={
              missing
                ? `Tahle lokomotiva řadič „${choice.name}“ nemá – rychloměr se vybral automaticky.`
                : "Když ukazuje špatnou rychlost, vyber jiný řadič – pomůže hodnota vpravo, která se mění s rychlostí. Lokomotivy bez tohoto řadiče jedou automaticky."
            }
          >
            <select
              value={choice.name ?? ""}
              onChange={(e) =>
                void saveChoice({ ...choice, name: e.target.value || null })
              }
            >
              <option value="">Automaticky (podle názvu)</option>
              {missing && choice.name ? (
                <option value={choice.name}>{choice.name} (tady není)</option>
              ) : null}
              {rd.controllers.map((c, i) => (
                <option key={c + i} value={c}>
                  {c} · {fmt(values[i])}
                </option>
              ))}
            </select>
          </Field>
          <div className="flex items-center gap-3">
            <span className="min-w-0 flex-1">Jednotka</span>
            <Segmented
              label="Jednotka rychloměru"
              value={choice.unit}
              disabled={choice.name == null}
              onChange={(v) => void saveChoice({ ...choice, unit: v })}
              options={[
                { value: "auto", label: "Podle názvu" },
                { value: "kmh", label: "km/h" },
                { value: "mph", label: "mph" },
              ]}
            />
          </div>
        </Section>

        <Section title="Živé hodnoty">
          <Row label="Rychloměr">
            {rd.speedController
              ? `${rd.speedController} (${rd.speedKph ? "km/h" : "mph"}${rd.speedManual ? ", ručně" : ""})`
              : "nenalezen"}
          </Row>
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
                <li key={c + i}>
                  <button
                    type="button"
                    title="Použít jako rychloměr"
                    onClick={() => void saveChoice({ ...choice, name: c })}
                    className={cx(
                      "flex w-full cursor-pointer gap-3 rounded-[6px] py-0.5 text-left hover:bg-c-raised",
                      c === rd.speedController && "text-c-ok",
                    )}
                  >
                    <span className="w-8 shrink-0 text-right text-c-muted tnum">
                      {i}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{c}</span>
                    <span className="w-16 shrink-0 pr-2 text-right text-c-muted tnum">
                      {fmt(values[i])}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </Section>
      </Columns>
    </Page>
  );
}
