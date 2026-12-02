# DESIGN – ovládání VAVIS Web Extension

Platí jen pro okno aplikace (ovládání). **Informační panel (`src/display/`) má vlastní vzhled ČD VAVIS a nemění se.**

## Scéna a směr (vybrán návrh B „Trasa a klávesy“)

Streamer v šeru u druhého monitoru, hra a OBS běží souběžně. Ovládá se rychle, často naslepo → tmavé,
klidné okno; živý náhled panelu je vždy vidět; nejčastější akce jsou velké klávesy F1–F6 v doku dole.

- Vlevo úzká lišta (64 px) s pohledy: Jízda, Zprávy, Sdílení, RailDriver, Nastavení.
- Uprostřed stavový řádek (vlak, zpoždění, VAVIS.exe, RailDriver, zařízení), pod ním náhled 16:9 a ovládání jízdy.
- Vpravo sloupec (380 px) s obsahem pohledu; u Jízdy výběr vlaku a trasa (klik na stanici = skok).
- Dole dok: F1 Zastavíme (největší, modrý, ukazuje stanici a chybu hlášení), F2 Signalizace, F3 Čekání na přípoj,
  F4 WC mimo provoz, F5 Operativní zpráva, F6 Připnout obrazovku. Klávesy platí, když je aktivní okno aplikace.

## Barvy (Restrained: tónované neutrální + jeden akcent)

| token | hodnota | použití |
|---|---|---|
| `c-bg` | #0b1220 | pozadí okna |
| `c-panel` | #111a2c | lišty, sloupce |
| `c-raised` | #17223a | tlačítka, pole |
| `c-line` | #24314d | okraje |
| `c-text` | #e6ecf7 | text |
| `c-muted` | #9aa8c3 | popisky (kontrast ≥ 4.5:1 na `c-panel`) |
| `c-accent` | #009fda | ČD modrá – hlavní akce, zapnuté stavy, fokus |
| `c-accent-ink` | #00243a | text na akcentu |
| `c-on` | #0f3550 | pozadí zapnutého přepínače |
| `c-ok` / `c-warn` / `c-bad` | #3fbf6a / #e8a33d / #ff5a5f | stav připojení, chyby |

Červená jen pro chyby a zpoždění, nikdy pro akce.

## Typografie a rozestupy

Systémové písmo Windows (`Segoe UI Variable`), čísla `tabular-nums`. Velikosti 12 / 14 / 16 / 20 px.
Rozestupy po 4 px; skupiny těsně (8 px), oddíly 16 px. Rádius 7 px (prvky) a 10 px (plochy).

## Komponenty a pravidla

- Ikony: `lucide-react`, tah 2.
- Tlačítka mají hover, fokus (2 px akcent), disabled (40 % průhlednost + důvod v `title`).
- Žádné karty v kartách, žádné boční pruhy na boxech, žádný přechodový text.
- **Umírněnost animací:** jen krátké přechody barvy/opacity (120–180 ms, ease-out). Žádné trvale běžící
  efekty (WebGL, částice) – okno běží vedle hry a OBS. Knihovny Magic UI / Aceternity / React Bits se zatím
  nepoužívají; přidat jen jako akcent, pokud něco konkrétně pomůže.
