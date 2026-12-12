# VAVIS Web Extension

Informační panel ČD VAVIS pro **Train Simulator Classic** – samostatná aplikace pro Windows.
Ukazuje stejný panel jako ve vlaku a posílá ho:

- do **OBS** (Zdroj prohlížeče, průhledné pozadí),
- na **mobil nebo tablet** v domácí síti (přes QR kód),
- do vlastního okna aplikace, odkud vše ovládáš během streamu.

Původní **VAVIS** vytvořil **Tatar** (@tatar). Stáhneš ho na Discordu
[OFP Mafia Community](https://discord.com/servers/ofpmafia-community-312537229799063555). Tohle je neoficiální rozšíření a VAVIS.exe potřebuješ mít nainstalovaný.

Hlavním „mozkem“ zůstává **VAVIS.exe** – aplikace si od něj bere data o vlaku a z `RailDriver64.dll`
rychlost a polohu GPS. Do souborů VAVIS nic nezapisuje – kromě záložky **Nastavení → Opravy**, a to jen na kliknutí a se zálohou.

## Instalace

1. Stáhni nejnovější instalátor `VAVIS.Web.Extension_…_x64-setup.exe` z [Releases](https://github.com/MrGugucz/vavis-web-extension/releases/latest), spusť ho a projdi průvodce.
   Instaluje se jen pro tvého uživatele, není potřeba Node.js ani nic dalšího.
2. Při prvním spuštění aplikace najde složku `VAVIS` sama, pokud leží vedle ní.
   Jinak ji vyber v **Nastavení → Složka VAVIS**.

## První spuštění

1. Spusť **VAVIS.exe** a **Train Simulator Classic** (nebo jen aplikaci – umí i režim Simulace).
2. V aplikaci v pohledu **Jízda** vyhledej vlak (např. `879`) a načti ho.
3. Spodní dok má zkratky **F1–F5** (F1 = Na znamení). V **Nastavení → Zkratky** jdou změnit a každá může být globální – pak funguje i ve hře.

## OBS

1. V OBS přidej **Zdroj prohlížeče**.
2. Adresa: `http://127.0.0.1:8080/obs` (přesnou adresu najdeš v pohledu **Sdílení**).
3. Šířka **1920**, výška **1080**. Pozadí je průhledné.
4. Hlášení „Příští stanice …, zastavíme“ hraje aplikace do zvukového výstupu vybraného v **Nastavení** –
   OBS ho zachytí stejně jako ostatní zvuk z počítače.

## Mobil a tablet

1. Telefon musí být ve **stejné Wi-Fi** jako počítač.
2. Otevři pohled **Sdílení** a naskenuj QR kód – otevře se stránka `/panel`.
3. Pokud se stránka nenačte, povol aplikaci ve **Windows Firewall** (Windows se zeptá při prvním spuštění –
   zaškrtni „Soukromé sítě“). Máš-li víc síťových adaptérů (VPN, virtuální karty), vyber v **Sdílení** ten správný.

## Aktualizace

Od verze 0.1.2 aplikace při spuštění zkontroluje, jestli je na GitHubu novější verze. Když ano, ukáže nahoře lištu
**„Je dostupná verze … – Aktualizovat“**. Nic se neinstaluje samo – až po kliknutí se nová verze stáhne, nainstaluje
a aplikace se znovu spustí. Kontrolu jde vypnout v **Nastavení → Aktualizace**, kde je i tlačítko **Zkontrolovat teď**.

## Opravy souborů VAVIS

Záložka **Nastavení → Opravy** umí nahradit `Data\TimeTable.xml` nebo `Data\Config.xml` ve složce VAVIS opravenou verzí.
Původní soubor se vždy nejdřív zazálohuje do `%APPDATA%\VavisWebExtension\zalohy\` a jde ho tam vrátit.
Nahoře jde u hlášení přepnout znělku (nový / starý gong), hlas (Kačena / Andula) a hlášení jména vlaku.
Je to jediná funkce, která do složky VAVIS zapisuje, a jen po kliknutí. Ideálně při tom mít zavřený VAVIS.exe.
Podrobnosti v [docs/opravy.md](docs/opravy.md).

## Řešení problémů

| Co se děje | Co zkusit |
|---|---|
| Rychlost a GPS se neukazují | Pohled **RailDriver**: je DLL nalezena? Běží hra s vlakem? Případně vyber `RailDriver64.dll` ručně. |
| Panel neukazuje vlak z VAVIS | Běží VAVIS.exe? V **Nastavení** zkontroluj adresu WebSocketu (výchozí `ws://localhost:5000/ws`). |
| Hlášení nehraje | V **Nastavení** vyber správný zvukový výstup. Chybí-li mp3 pro stanici, aplikace to ukáže v liště. |
| Port 8080 je obsazený | Aplikace sama vezme další volný (8081–8099). Skutečnou adresu ukazuje pohled **Sdílení**. |
| Mobil se nepřipojí | Stejná Wi-Fi, povolený firewall, správně vybraný adaptér v **Sdílení**. |

Nastavení se ukládá do `%APPDATA%\VavisWebExtension\settings.json`.

## O projektu

Projekt je ze 100 % vytvořený s pomocí AI (Claude od Anthropicu): kód, design, texty i dokumentace.

## Licence

Kód smíš upravovat a šířit, ale **nekomerčně a zdarma**. Aplikaci ani její úpravu nesmíš prodávat ani šířit
za poplatek. Kdo šíří upravenou verzi, musí zveřejnit i její zdrojový kód pod stejnou licencí a uvést původ.
Používat ji smí kdokoli, i na streamu, na kterém vydělává.
Licence je [CC BY-NC-SA 4.0 s doplňujícími podmínkami](LICENSE).

**Wlšek, úvodní animace, logo Gugu Studios a ikona aplikace pod licenci nespadají**, všechna práva jsou vyhrazená.
Upravená verze je nesmí obsahovat a musí vypadat jinak. Stačí smazat složku `ui/src/brand` a aplikace se postaví
s neutrálním vzhledem. Podrobnosti jsou v [BRAND.md](BRAND.md).

VAVIS a jeho soubory patří autorovi Tatar (@tatar) a pod tuto licenci nespadají.

## Pro vývojáře

Potřeba: Rust (MSVC), Node.js a WebView2.

```powershell
npm install; npm --prefix ui install
npm run tauri dev      # vývojová verze
npm run tauri build    # instalátor v src-tauri\target\release\bundle\nsis\
cd src-tauri; cargo test
```

### Vydání nové verze

Co se mezi verzemi změnilo, je v [CHANGELOG.md](CHANGELOG.md).

1. Zvýšit verzi v `src-tauri\tauri.conf.json`, `src-tauri\Cargo.toml` a `package.json`.
2. Spustit `.\scripts\release.ps1 -Notes "Co je nového"` – sestaví podepsaný instalátor, vytvoří `latest.json`
   a vydá je na GitHubu.

Aktualizace se podepisují soukromým klíčem updateru, který není součástí repozitáře.
