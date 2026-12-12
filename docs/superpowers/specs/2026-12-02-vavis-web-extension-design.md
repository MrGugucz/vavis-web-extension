# VAVIS Web Extension – návrh

Datum: 2026-12-02 · Stav: návrh ke schválení

## 1. Záměr a proč

Dnešní **vavis2.3** (Next.js) je doplněk k VAVIS.exe pro Train Simulator Classic: informační panel ve stylu ČD,
který bere polohu vlaku z VAVIS.exe a rychlost + GPS z `RailDriver64.dll`. Chceme z něj udělat **samostatnou
aplikaci pro Windows** (Rust + Tauri), která:

1. má vlastní okno s ovládáním (GUI),
2. dává panel pro **OBS jako Zdroj prohlížeče** (URL), ne snímání okna,
3. dává panel pro **další zařízení v místní síti** (mobil, tablet, druhé PC) a ukazuje na něj **QR kód**.

**Hlavní mozek zůstává VAVIS.exe** (ten, co se používá i na železnici). Nová aplikace přebírá chování vavis2.3
skoro 1:1 – jen ho přesouvá z prohlížeče do jednoho programu.

### Klíčová změna oproti vavis2.3
Ve vavis2.3 běží celá logika (stav jízdy, kotvy GPS, zpoždění, rotace obrazovek) **uvnitř karty prohlížeče**
(`src/lib/vavis/store.ts` – Zustand, `useVavisEngine.ts`). Každá otevřená stránka by si tak počítala vlastní stav.
V nové aplikaci běží logika **jednou, v Rustu**, a všechny stránky (OBS, mobil, okno aplikace) jen zobrazují
stav, který jim aplikace pošle. Proto ukazují vždy totéž ve stejnou chvíli.

## 2. Cíle, ne-cíle, anti-cíle

**Cíle**
- Jeden `vavis-web-extension.exe` (+ instalátor), spuštění dvojklikem. Žádný Node.js, žádné `.bat`/PowerShell okno.
- Stejné chování jako vavis2.3: režimy **VAVIS.exe + GPS (DLL)** a **Simulace**, kotvy GPS, předvídání odjezdu/příjezdu,
  zpoždění, přípoje v prioritních stanicích, zastávka na znamení, operativní zprávy, WC mimo provoz, čekání na přípoj,
  připnutí obrazovky.
- Stejný vzhled panelu (ČD fonty Fedra Pro a Pikto, rozměry 16:9).
- Stránka `/obs` pro OBS a `/panel` pro zařízení v síti; QR kód s adresou v okně aplikace.

**Ne-cíle (teď ne)**
- Nahrazovat VAVIS.exe nebo jeho hlášení.
- Panel ZSSK (`ZSSK.html`) – jen ČD.
- Přístup z internetu mimo domácí síť, přihlašování/hesla.
- macOS/Linux.

**Anti-cíle (selhání, i kdyby to „fungovalo“)**
- Zařízení ukazují různé obrazovky nebo různé zpoždění.
- Vlak na panelu skáče mezi stanicemi (porušená logika kotev).
- Uživatel musí kromě aplikace spouštět další okno/skript.

## 3. Omezení

- Windows 10/11 64bit; `RailDriver64.dll` je 64bitová → aplikace je 64bitová.
- VAVIS.exe posílá XML přes WebSocket `ws://localhost:5000/ws` a ukládá `WebPanel\wwwroot\data\traindata.xml`;
  při hlášení WebSocket na chvíli vypíná (proto 10 s držení stavu – `FEED_HOLD_MS`).
- Data: `TimeTable.xml` má ~15 MB, `Stations.xml` ~0,4 MB – načíst jednou při startu.
- WebView2 je ve Windows 11 už nainstalovaný (ověřeno). Na počítači zatím **chybí Rust** a **C++ Build Tools**
  (linker MSVC); Node.js 24 je k dispozici (potřeba jen pro sestavení vzhledu, ne pro běh).
- Windows Firewall se při prvním spuštění zeptá na povolení sítě – bez povolení se mobil nepřipojí.

## 4. Zvažované přístupy

| Přístup | Výhody | Nevýhody |
|---|---|---|
| **A) Tauri: logika v Rustu, okno = webové UI (zvoleno)** | převezme se hotový ovládací panel i vzhled panelu z vavis2.3; jeden exe; logika na jednom místě | část kódu zůstane v TypeScriptu (jen vzhled) |
| B) Čistý Rust (egui) | jeden jazyk | ovládání od nuly, jednodušší vzhled; panel pro OBS/mobil by stejně musel být webový |
| C) Rust jen jako server, logika dál v prohlížeči | nejméně práce | musí být otevřená „hlavní“ karta; zařízení se rozjedou |

**Uživatel zvolil A.**

## 5. Návrh

### 5.1 Celkový obraz

```
 VAVIS.exe ──WebSocket XML──┐
 traindata.xml (soubor) ────┤
 RailDriver64.dll ──FFI─────┤
                            ▼
              ┌──────────────────────────┐
              │  Rust jádro (engine)     │  tick 250 ms, rotace obrazovek
              │  stav = 1 zdroj pravdy   │
              └─────┬──────────────┬─────┘
       Tauri příkazy│              │ WebSocket /ws (snímek stavu)
                    ▼              ▼
         Okno aplikace (GUI)   HTTP server 0.0.0.0:<port>
         ovládání + náhled      ├─ /obs    → OBS Zdroj prohlížeče
         + QR kód               └─ /panel  → mobil / tablet / PC
```

### 5.2 Složka a struktura

Nový projekt ve složce `claudeheaven/vaviswebextension` (vavis2.3 zůstává beze změny jako vzor).

```
vaviswebextension/
  src-tauri/            Rust (Tauri 2)
    src/data/           načtení Stations.xml, StationNames.xml, TimeTable.xml, Parameters.json;
                        vyhledání vlaků, trasa, přípoje (port src/lib/vavis/server/data.ts)
    src/engine/         stav jízdy, simulace, kotvy GPS, rotace obrazovek
                        (port sim.ts, store.ts, feed.ts, format.ts)
    src/raildriver.rs   načtení RailDriver64.dll a čtení rychlosti/GPS (port raildriver.ps1)
    src/vavis_feed.rs   klient WebSocketu VAVIS.exe + záložní čtení traindata.xml
    src/server.rs       HTTP + WebSocket server pro /obs a /panel
    src/settings.rs     nastavení (JSON v %APPDATA%)
  ui/                   React + Vite (místo Next.js – server už není potřeba)
    src/display/        komponenty panelu převzaté z vavis2.3 (VavisPanel, Screens, icons, FitText, fonty)
    src/control/        nové ovládání (funkce z ControlPanel.tsx, nový design)
    src/pages/          app (okno), obs, panel
  docs/
```

### 5.3 Rust jádro (engine)

- Převod logiky 1:1 z TypeScriptu: `startJourney`, `stepSim`, `stepLive`, `skipToNext`, `setDelay`, kotvy
  (`makeGpsAnchor`, `anchorProgress`), `applyFeed`, `applyTelemetry`, `tickHybrid`, `tick`, `rotate`,
  `getScreens`/`activeScreen`, `headerTimes`, `connectionStationIndex`, konstanty (`FEED_HOLD_MS` 10 s,
  `GPS_HOLD_MS` 5 s, `SCREEN_ROTATE_MS` 9 s, prahy rychlosti…).
- Jedna smyčka každých 250 ms (jako `useVavisEngine`): tick podle zdroje, kontrola konce zprávy, rotace obrazovek.
- Přípoje se počítají přímo v jádře (dnes `fetch /api/vavis/connections`), se stejným pravidlem
  přepočtu při změně zpoždění o ≥ 3 min.
- Po každé změně stavu se rozešle **snímek stavu** (JSON) všem připojeným stránkám. Snímek obsahuje vše, co
  dnes čtou displejové komponenty ze Zustand store (trasa, fáze, current, hodiny, rychlost, zpoždění, akt,
  zpráva, příznaky, přípoje, aktivní obrazovka + **čas jejího začátku**).
- Plynulé animace (scroll tabulky „Další stanice“) běží v prohlížeči podle času začátku obrazovky –
  všechna zařízení tak scrollují stejně.

### 5.4 RailDriver64.dll (místo raildriver.ps1)

- Načtení DLL za běhu (`libloading`), funkce `SetRailDriverConnected`, `GetControllerList`, `GetControllerValue`.
- Stejná pravidla jako skript: rychloměr `SpeedometerMPH` → `SpeedometerKPH` → `Speedometer*`; GPS přes virtuální
  ID 400/401; −99 = nedostupné; 0/0 neplatné; opakované hledání seznamu řadičů (po 3/10 cyklech); interval 1 s.
- Cestu k DLL najde sám (Steam knihovny na discích C–N jako dnes); v nastavení jde zadat ručně.
- Seznam řadičů je vidět v GUI (náhrada `raildriver-list.bat` / `raildriver-controllers.txt`).
- Data jdou rovnou do jádra – žádné HTTP `POST /api/vavis/live` mezi programy.

### 5.5 VAVIS.exe feed

- WebSocket klient na `ws://localhost:5000/ws` (adresa v nastavení), znovupřipojení každých 5 s.
- Záloha: aplikace čte `traindata.xml` **přímo ze složky VAVIS** (`WebPanel\wwwroot\data\traindata.xml`) –
  už se nic nekopíruje. Stejná ochrana proti probliknutí cizího vlaku jako dnes (`wsGotTrain` + `routeKey`).
- Parser XML odpovídá `feed.ts`.

### 5.6 Data VAVIS

- V nastavení se vybere **složka VAVIS** (dnes `claudeheaven/VAVIS`); aplikace čte `Data\Stations.xml`,
  `Data\TimeTable.xml`, `Data\Parameters.json` a `WebPanel\wwwroot\xml\StationNames.xml`.
- Doplnění prioritních stanic (dnes skript `vavis-fix-priority.mjs`) se provede **v paměti při načtení**
  podle vestavěného seznamu (`priority-stations.json`) – soubory VAVIS se nemění.
- **Výjimka (2026-12-09):** Nastavení → Opravy umí na kliknutí nahradit `TimeTable.xml` / `Config.xml` opravenou verzí
  se zálohou – viz `docs/opravy.md`.
- Načtení běží na pozadí; GUI mezitím ukazuje „Načítám data…“.

### 5.7 Stránky pro OBS a zařízení

- HTTP server (axum) poslouchá na `0.0.0.0:<port>` (výchozí **8080**, změnitelný), slouží sestavené UI vložené
  přímo v exe a WebSocket `/ws` se snímky stavu.
- **`/obs`**: jen panel, pevně 1920×1080 (16:9, škáluje se), bez kurzoru a ovládacích prvků.
  V OBS: Zdroj prohlížeče → URL `http://localhost:8080/obs`, šířka 1920, výška 1080.
- **`/panel`**: jen panel přes celou obrazovku (tlačítko pro celou obrazovku), pro mobil/tablet/PC v síti.
- Když spojení vypadne, stránka se sama znovu připojí a mezitím drží poslední obraz.
- Stránky jsou jen ke čtení – ovládat jde pouze z okna aplikace.

### 5.8 Okno aplikace (GUI)

- **Vzhled informačního panelu zůstává beze změny** (displejové komponenty se převezmou 1:1).
- **Ovládání se navrhne znovu, profesionálněji** (přání uživatele). Funkce zůstávají stejné jako v `ControlPanel.tsx`,
  mění se rozložení a vzhled. Podrobnosti doplníme po rozhovoru (co znamená „profi“) – *otevřené*.
- Výchozí bod: náhled panelu + ovládání (dnes vlevo náhled, vpravo dlouhý sloupec záložek).
- **Zdroje komponent** (všechny jsou kompatibilní s `shadcn` CLI, takže zapadnou do Vite + React + Tailwind):
  shadcn/ui (základ: tlačítka, formuláře, dialogy), **Magic UI** (`@magicui/…`), **Aceternity UI** (`@aceternity/…`),
  **React Bits** (`@react-bits/…-TS-TW`), **21st.dev** (komunitní katalog, plugin `21st`).
  Jen bezplatné komponenty (žádné Pro licence).
- **Pravidlo umírněnosti:** efekty a animace z Magic UI / Aceternity / React Bits jen jako akcent (přechody,
  zvýraznění stavu, úvodní obrazovka). Ovládání běží souběžně s hrou a OBS, proto žádné trvale běžící těžké
  animace na pozadí (WebGL, částice) – šetří výkon a působí profesionálně, ne „jako landing page“.
- **Vzhled informačního panelu se těmito knihovnami nemění.**
- Nová záložka **Sdílení**: adresy pro OBS a pro síť, **QR kód** s adresou `http://<IP-v-síti>:<port>/panel`,
  výběr síťového rozhraní (když má PC víc adres), počet připojených zařízení, tlačítko „Kopírovat adresu“.
- Nová záložka/sekce **RailDriver**: stav DLL, cesta, nalezený rychloměr, živé hodnoty, seznam řadičů.
- Nastavení (složka VAVIS, port, WebSocket URL, cesta k DLL, předvídání GPS) se ukládá a pamatuje.

### 5.8a Hlášení „Příští stanice …, zastavíme.“ (zastávka na znamení)

**Zjištění:** VAVIS.exe hlášení umí – v `VAVIS/Data/Announcements.cs` (metoda `Odjezd`) je větev
`if (isRequestStop && variant == "zastavime") Zvuk("Slova/zastavime");` a soubory existují
(`RawBank/CZ3|CZ4/Slova/zastavime.mp3`, `prististanice.mp3`, `Znelky/gong*.mp3`, stanice `R4/<SR70>.mp3`).
V aplikaci VAVIS ale **není žádný způsob, jak variantu „zastavime“ spustit**.

**Řešení (navrženo):** hlášení přehraje naše aplikace sama z RawBank originálního VAVIS – nic se ve VAVIS nemění.
- Skladba podle `Announcements.cs`: znělka (`Znelky/<gongType>` dle zvolené soupravy v `Config.xml`, příp. humoreska)
  → `Slova/prististanice` → `R4/<SR70 příští stanice>` → `Slova/zastavime`.
- Jazyková složka a znělka se berou z `Config.xml` (vybraná souprava → `langFolders`, `gongType`).
- Přehrání přes výchozí zvukový výstup Windows (OBS ho zachytí jako Zvuk plochy); výstup jde změnit v nastavení.
- Spouštění (rozhodnuto uživatelem): **tlačítko „Zastavíme“** v ovládání (aktivní jen když příští stanice je
  zastávka na znamení) **+ automaticky**, jakmile VAVIS.exe pošle `RequestStopPressed` = true (nebo se v ovládání
  zapne „Signalizace stisknuta“). Pro jednu stanici se automaticky přehraje nejvýš jednou; tlačítko jde použít znovu.
- Panel současně přepne na obrazovku „Zastavíme!“ (jako dnes `requestPressed`).
- Chybějící soubor stanice → hlášení se nepřehraje a v ovládání se ukáže upozornění.

Alternativa zamítnutá: upravit `Announcements.cs` ve VAVIS – skript dostává parametry jen od VAVIS.exe a nemá jak
se spustit sám; navíc by se měnila instalace VAVIS sdílená s reálným provozem.

### 5.9 Ověřování

- Testy jádra v Rustu: převedené scénáře – start jízdy, odjezd/příjezd, kotva a posun GPS, výpadek feedu
  (10 s) → GPS → jízdní řád, předvídání vypnuto, rotace obrazovek a přípoje, simulace s časovou stupnicí.
- Testy parserů: `traindata.xml` (vzorek z vavis2.3 `public/data/traindata.xml`), Stations/TimeTable z VAVIS/Data.
- Ruční ověření: simulace bez hry; pak VAVIS.exe + Train Simulator; OBS Zdroj prohlížeče; mobil přes QR.

### 5.10 Instalace nástrojů (až po schválení)

Rust (`rustup`), Visual Studio Build Tools (C++ – potřebuje Rust na Windows, ~několik GB), Tauri CLI.
Node.js 24 už je.

## 6. Rozhodnutí, která jsem udělal já (ke kontrole)

- Název složky `vaviswebextension`, aplikace „VAVIS Web Extension“.
- UI na Vite + React místo Next.js (Next server už není potřeba).
- Režim **Simulace** zůstává (hodí se na zkoušení bez hry).
- Výchozí port 8080; data čtena přímo ze složky VAVIS bez kopírování.
- Rotace obrazovek řízená z Rustu (kvůli synchronizaci všech zařízení).
- Stránky pro OBS/mobil jen zobrazují, neovládají.
- Nový git repozitář ve `vaviswebextension`; na GitHub až na pokyn.

## 7. Co zbývá na stavitele

Konkrétní knihovny (axum, tokio-tungstenite, quick-xml, libloading, qrcode, local-ip-address), přesné rozdělení
modulů, tvar JSON snímku, pořadí převodu, vzhled záložky Sdílení v rámci stylu shadcn/ui.
