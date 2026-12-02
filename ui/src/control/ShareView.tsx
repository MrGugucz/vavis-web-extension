// Pohled Sdílení: adresa pro OBS, QR kód a adresa pro zařízení v síti, výběr síťového rozhraní.
import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { useVavis } from "@/lib/vavis/store";
import { getSettings, networkInfo, saveSettings, type NetworkInfo } from "@/lib/vavis/actions";
import { Btn, Field, Section } from "./ui";

function CopyRow({ url }: { url: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="flex gap-2">
      <input readOnly value={url} className="flex-1 tnum" onFocus={(e) => e.currentTarget.select()} aria-label="Adresa" />
      <Btn
        title="Kopírovat adresu"
        onClick={async () => {
          await navigator.clipboard.writeText(url);
          setDone(true);
          window.setTimeout(() => setDone(false), 1500);
        }}
      >
        {done ? <Check /> : <Copy />}
        {done ? "Zkopírováno" : "Kopírovat"}
      </Btn>
    </div>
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

  if (error) return <p className="m-0 p-4 text-[13px] text-c-bad">{error}</p>;
  if (!net) return <p className="m-0 p-4 text-[13px] text-c-muted">Zjišťuji adresy…</p>;

  return (
    <div className="flex flex-col gap-6 p-4">
      <Section title="OBS – Zdroj prohlížeče">
        <CopyRow url={net.obsUrl} />
        <p className="m-0 text-[12px] text-c-muted leading-relaxed">
          V OBS přidejte zdroj <b className="text-c-text font-normal">Prohlížeč</b>, vložte adresu a nastavte šířku 1920 a výšku 1080. Pozadí je průhledné.
        </p>
      </Section>

      <Section title={`Zařízení v síti · připojeno ${clients}`}>
        {net.addresses.length === 0 ? (
          <p className="m-0 text-[13px] text-c-warn">Počítač není připojený k žádné místní síti – zařízení se nepřipojí.</p>
        ) : (
          <>
            <div className="self-center rounded-[10px] bg-white p-3 [&_svg]:block [&_svg]:size-52" dangerouslySetInnerHTML={{ __html: net.qrSvg }} aria-label="QR kód s adresou panelu" />
            <p className="m-0 text-center text-[12px] text-c-muted">Naskenujte telefonem nebo tabletem ve stejné Wi-Fi.</p>
            <CopyRow url={net.panelUrl} />
            {net.addresses.length > 1 ? (
              <Field label="Síťové rozhraní (když má počítač víc adres)">
                <select value={net.selected ?? ""} onChange={(e) => void pickAdapter(e.target.value)}>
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
    </div>
  );
}
