// Pohled Sdílení: adresa pro OBS, QR kód a adresa pro zařízení v síti, výběr síťového rozhraní.
import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { useVavis } from "@/lib/vavis/store";
import {
  getSettings,
  networkInfo,
  saveSettings,
  type NetworkInfo,
} from "@/lib/vavis/actions";
import { Btn, Field, Section } from "./ui";
import { Columns, Page } from "./Page";

function CopyRow({ url }: { url: string }) {
  const [done, setDone] = useState(false);
  return (
    <span className="flex gap-2">
      <input
        readOnly
        value={url}
        className="flex-1 tnum"
        onFocus={(e) => e.currentTarget.select()}
        aria-label="Adresa"
      />
      <Btn
        title="Kopírovat adresu"
        onClick={async (e) => {
          e.preventDefault();
          await navigator.clipboard.writeText(url);
          setDone(true);
          window.setTimeout(() => setDone(false), 1500);
        }}
      >
        {done ? <Check /> : <Copy />}
        {done ? "Zkopírováno" : "Kopírovat"}
      </Btn>
    </span>
  );
}

export function ShareView() {
  const clients = useVavis((s) => s.clients);
  const [net, setNet] = useState<NetworkInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () =>
    networkInfo()
      .then((n) => {
        setNet(n);
        setError(null);
      })
      .catch((e) => setError(String(e)));

  useEffect(() => {
    void load();
  }, []);

  const pickAdapter = async (ip: string) => {
    const s = await getSettings();
    await saveSettings({ ...s, lanIp: ip || null });
    await load();
  };

  if (error)
    return (
      <Page title="Sdílení">
        <p className="m-0 text-[13px] text-c-bad">{error}</p>
      </Page>
    );
  if (!net)
    return (
      <Page title="Sdílení">
        <p className="m-0 text-[13px] text-c-muted">Zjišťuji adresy…</p>
      </Page>
    );

  return (
    <Page title="Sdílení">
      <Columns>
        <Section title="OBS – Zdroj prohlížeče">
          <Field
            label="Adresa pro OBS"
            hint={
              <>
                V OBS přidej zdroj{" "}
                <b className="font-normal text-c-text">Prohlížeč</b>, vlož
                adresu a nastav šířku 1920 a výšku 1080. Pozadí je průhledné.
              </>
            }
          >
            <CopyRow url={net.obsUrl} />
          </Field>
        </Section>

        <Section title={`Zařízení v síti · připojeno ${clients}`}>
          {net.addresses.length === 0 ? (
            <p className="m-0 text-[13px] text-c-warn">
              Počítač není připojený k žádné místní síti, zařízení se nepřipojí.
              Připoj ho k Wi-Fi nebo kabelu.
            </p>
          ) : (
            <>
              <div className="flex flex-col items-center gap-2">
                <div
                  className="rounded-[10px] bg-white p-3 [&_svg]:block [&_svg]:size-52"
                  dangerouslySetInnerHTML={{ __html: net.qrSvg }}
                  aria-label="QR kód s adresou panelu"
                />
                <span className="text-[12px] text-c-muted">
                  Naskenuj telefonem nebo tabletem ve stejné Wi-Fi.
                </span>
              </div>
              <Field label="Adresa panelu">
                <CopyRow url={net.panelUrl} />
              </Field>
              {net.addresses.length > 1 ? (
                <Field
                  label="Síťové rozhraní"
                  hint="Když má počítač víc adres."
                >
                  <select
                    value={net.selected ?? ""}
                    onChange={(e) => void pickAdapter(e.target.value)}
                  >
                    {net.addresses.map((a) => (
                      <option key={a.ip} value={a.ip}>
                        {a.ip} · {a.adapter}
                        {a.preferred ? " (doporučeno)" : ""}
                      </option>
                    ))}
                  </select>
                </Field>
              ) : null}
            </>
          )}
        </Section>
      </Columns>
    </Page>
  );
}
