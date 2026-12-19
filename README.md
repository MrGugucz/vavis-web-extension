<div align="center">

# VAVIS Web Extension

**Informační panel ČD VAVIS z Train Simulator Classic v OBS, na mobilu i v samostatném okně.**

[![Nejnovější verze](https://img.shields.io/github/v/release/MrGugucz/vavis-web-extension?label=verze)](https://github.com/MrGugucz/vavis-web-extension/releases/latest)
[![Licence: CC BY-NC-SA 4.0](https://img.shields.io/badge/licence-CC%20BY--NC--SA%204.0-lightgrey.svg)](LICENSE)
![Platforma: Windows](https://img.shields.io/badge/platforma-Windows-0078D6?logo=windows)
![Tauri](https://img.shields.io/badge/Tauri-24C8DB?logo=tauri&logoColor=white)
![Rust](https://img.shields.io/badge/Rust-000000?logo=rust)

[Stáhnout](https://github.com/MrGugucz/vavis-web-extension/releases/latest) ·
[OBS](#obs) ·
[Mobil a tablet](#mobil-a-tablet) ·
[Řešení problémů](#řešení-problémů) ·
[Změny](CHANGELOG.md)

</div>

---

VAVIS Web Extension je samostatná aplikace pro Windows, která zobrazuje stejný informační panel
jako ve vlaku a posílá ho tam, kde ho potřebujete:

- do **OBS** jako zdroj prohlížeče s průhledným pozadím,
- na **mobil nebo tablet** v domácí síti (stačí naskenovat QR kód),
- do **vlastního okna aplikace**, odkud během jízdy či streamu vše ovládáte.

> [!IMPORTANT]
> Jde o **neoficiální rozšíření** programu **VAVIS**, který vytvořil **Tatar** (@tatar).
> VAVIS.exe musíte mít nainstalovaný – stáhnete ho na Discordu
> [OFP Mafia Community](https://discord.com/servers/ofpmafia-community-312537229799063555).

## Obsah

- [Funkce](#funkce)
- [Požadavky](#požadavky)
- [Instalace](#instalace)
- [První spuštění](#první-spuštění)
- [OBS](#obs)
- [Mobil a tablet](#mobil-a-tablet)
- [Aktualizace](#aktualizace)
- [Opravy souborů VAVIS](#opravy-souborů-vavis)
- [Řešení problémů](#řešení-problémů)
- [Pro vývojáře](#pro-vývojáře)
- [Licence](#licence)

## Funkce

- **Věrný panel VAVIS** – výchozí stanice, příští zastávky, příjezd, rychlost, přípoje, konečná,
  zastávky na znamení a operativní zprávy.
- **Výstup pro OBS** v rozlišení 1920 × 1080 s průhledným pozadím.
- **Panel na mobilu a tabletu** přes místní síť, připojení naskenováním QR kódu.
- **Hlášení ve stanicích** („Příští stanice …, zastavíme“) do zvoleného zvukového výstupu.
- **Klávesové zkratky F1–F5**, volitelně globální – fungují i ve hře.
- **Rychlost a poloha GPS** přímo z Train Simulator Classic přes `RailDriver64.dll`.
- **Režim Simulace** – panel lze vyzkoušet i bez spuštěné hry.
- **Opravy souborů VAVIS** – nahrání opraveného jízdního řádu a konfigurace se zálohou.
- **Automatické aktualizace** na kliknutí, ověřené digitálním podpisem.

## Požadavky

- Windows 10 nebo 11 (64bit)
- [VAVIS](https://discord.com/servers/ofpmafia-community-312537229799063555) (VAVIS.exe)
- Train Simulator Classic (pro rychlost a GPS; bez hry funguje režim Simulace)

Hlavním zdrojem dat zůstává **VAVIS.exe** – aplikace od něj přebírá údaje o vlaku a z hry čte
rychlost a polohu. Do souborů VAVIS nic nezapisuje, s jedinou výjimkou:
[Opravy](#opravy-souborů-vavis), a to jen na vaše kliknutí a se zálohou.

## Instalace

1. Stáhněte instalátor `VAVIS.Web.Extension_<verze>_x64-setup.exe` z
   [nejnovějšího vydání](https://github.com/MrGugucz/vavis-web-extension/releases/latest) a projděte průvodce.
   Instaluje se jen pro aktuálního uživatele a nic dalšího (např. Node.js) není potřeba.
2. Pokud složka `VAVIS` leží vedle aplikace, najde se automaticky.
   Jinak ji vyberte v **Nastavení → Složka VAVIS**.

## První spuštění

1. Spusťte **VAVIS.exe** a **Train Simulator Classic** – nebo jen aplikaci v režimu Simulace.
2. V pohledu **Jízda** vyhledejte vlak (např. `879`) a načtěte ho.
3. Spodní dok nabízí zkratky **F1–F5** (F1 = Na znamení). V **Nastavení → Zkratky** je můžete
   změnit a nastavit jako globální, aby fungovaly i ve hře.

## OBS

1. V OBS přidejte **Zdroj prohlížeče**.
2. Jako adresu zadejte `http://127.0.0.1:8080/obs` (přesnou adresu najdete v pohledu **Sdílení**).
3. Nastavte šířku **1920** a výšku **1080**. Pozadí je průhledné.
4. Hlášení přehrává aplikace do zvukového výstupu vybraného v **Nastavení** – OBS je zachytí
   stejně jako ostatní zvuk z počítače.

## Mobil a tablet

1. Telefon musí být ve **stejné Wi-Fi** jako počítač.
2. Otevřete pohled **Sdílení** a naskenujte QR kód – otevře se stránka `/panel`.
3. Pokud se stránka nenačte, povolte aplikaci ve **Windows Firewallu** (Windows se zeptá při prvním
   spuštění – zaškrtněte *Soukromé sítě*). Máte-li více síťových adaptérů (VPN, virtuální karty),
   vyberte v pohledu **Sdílení** ten správný.

## Aktualizace

Aplikace při spuštění zkontroluje, zda je na GitHubu novější verze, a případně zobrazí lištu
**„Je dostupná verze … – Aktualizovat“**. Nic se neinstaluje samo: nová verze se stáhne,
ověří, nainstaluje a aplikace se restartuje až po kliknutí. Kontrolu lze vypnout
v **Nastavení → Aktualizace**, kde je také tlačítko **Zkontrolovat teď**.

## Opravy souborů VAVIS

Záložka **Nastavení → Opravy** umí nahradit `Data\TimeTable.xml` nebo `Data\Config.xml` ve složce
VAVIS opravenou verzí – dodanou s aplikací, nebo vlastním souborem.

- Soubor se před zápisem **zkontroluje**; vadný soubor se odmítne a ve VAVIS se nic nezmění.
- Původní soubor se vždy **zazálohuje** do `%APPDATA%\VavisWebExtension\zalohy\` a lze ho kdykoli vrátit.
- Pro hlášení lze přepnout znělku (nový / starý gong), hlas (Kačena / Andula) a hlášení jména vlaku.

Doporučujeme mít při úpravách VAVIS.exe zavřený. Podrobnosti najdete v [docs/opravy.md](docs/opravy.md).

## Řešení problémů

| Problém | Řešení |
|---------|--------|
| Rychlost a GPS se nezobrazují | V pohledu **RailDriver** ověřte, že je DLL nalezena a že běží hra s vlakem. Případně vyberte `RailDriver64.dll` ručně. |
| Panel neukazuje vlak z VAVIS | Ověřte, že běží VAVIS.exe, a v **Nastavení** zkontrolujte adresu WebSocketu (výchozí `ws://localhost:5000/ws`). |
| Hlášení nehraje | V **Nastavení** vyberte správný zvukový výstup. Chybí-li zvuk pro stanici, aplikace to ukáže ve stavové liště. |
| Port 8080 je obsazený | Aplikace automaticky použije další volný port (8081–8099). Skutečnou adresu ukazuje pohled **Sdílení**. |
| Mobil se nepřipojí | Zkontrolujte stejnou Wi-Fi, povolení ve firewallu a vybraný adaptér v pohledu **Sdílení**. |

Nastavení se ukládá do `%APPDATA%\VavisWebExtension\settings.json`.

## Pro vývojáře

Potřebujete Rust (toolchain MSVC), Node.js a WebView2.

```powershell
npm install; npm --prefix ui install
npm run tauri dev      # vývojová verze
npm run tauri build    # instalátor v src-tauri\target\release\bundle\nsis\
cd src-tauri; cargo test
```

### Struktura projektu

| Cesta | Popis |
|-------|-------|
| `src-tauri/src/engine/` | stav panelu, výběr obrazovek a jejich střídání |
| `src-tauri/src/vavis_feed.rs`, `feed.rs` | napojení na VAVIS.exe přes WebSocket |
| `src-tauri/src/raildriver.rs` | čtení rychlosti a polohy z `RailDriver64.dll` |
| `src-tauri/src/server.rs` | místní HTTP/WebSocket server pro OBS a mobil (`/obs`, `/panel`) |
| `src-tauri/src/announce.rs` | hlášení ve stanicích |
| `src-tauri/src/repair.rs` | opravy souborů VAVIS se zálohou |
| `src-tauri/tests/` | integrační testy |
| `ui/src/display/` | samotný panel (React) |
| `ui/src/control/` | ovládací okno aplikace |
| `ui/src/brand/`, `brand-neutral/` | grafika Gugu Studios a její neutrální náhrada |

### Vydání nové verze

Přehled změn mezi verzemi je v [CHANGELOG.md](CHANGELOG.md).

1. Zvyšte verzi v `src-tauri\tauri.conf.json`, `src-tauri\Cargo.toml` a `package.json`.
2. Spusťte `.\scripts\release.ps1 -Notes "Co je nového"` – skript sestaví podepsaný instalátor,
   vytvoří `latest.json` a zveřejní vydání na GitHubu.

Aktualizace se podepisují soukromým klíčem updateru, který není součástí repozitáře.

## Licence

Kód a dokumentace jsou pod licencí [CC BY-NC-SA 4.0 s doplňujícími podmínkami](LICENSE):

- aplikaci smíte **používat zdarma**, i na streamu, na kterém vyděláváte;
- smíte ji **upravovat a šířit**, ale jen **nekomerčně a bez poplatku**;
- kdo šíří upravenou verzi, musí **zveřejnit její zdrojový kód** pod stejnou licencí a **uvést původ**.

**Maskot Wlšek, úvodní animace, logo Gugu Studios a ikona aplikace pod licenci nespadají** –
všechna práva jsou vyhrazena. Upravená verze je nesmí obsahovat a musí vypadat jinak; stačí
smazat složku `ui/src/brand` a aplikace se sestaví s neutrálním vzhledem. Podrobnosti jsou
v [BRAND.md](BRAND.md).

VAVIS a jeho soubory patří autorovi Tatar (@tatar) a pod tuto licenci nespadají.

## O projektu

Projekt je ze 100 % vytvořený s pomocí AI (Claude od Anthropicu): kód, design, texty i dokumentace.

*Train Simulator Classic je ochranná známka Dovetail Games. Tento projekt není spojen
s Dovetail Games ani s Českými drahami.*

© 2026 Gugu Studios (MrGugucz)
