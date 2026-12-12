# DESIGN – ovládání VAVIS Web Extension

Okno aplikace používá rozhraní **Gugu Studios „Dvě oči“**, motiv Noc. Pravidla a tokeny jsou v design systému Gugu;
tady jsou jen jejich převod do aplikace a výjimky VAVIS.
**Informační panel (`src/display/`) má vlastní vzhled ČD VAVIS a nemění se.**

## Rozložení (kostra Gugu „Okno aplikace“)

Streamer v šeru u druhého monitoru, hra a OBS běží souběžně. Ovládá se rychle a často naslepo.

- **Záhlaví 44 px:** ikona VAVIS 24 px, název aplikace, vpravo **Oči** se slovem (souhrnný stav).
- **Navigace 200 px vlevo:** ikona 18 px + slovo (Jízda, Zprávy, Sdílení, RailDriver, dole Nastavení).
  Aktivní položka má `c-panel`, obrys `c-line` a ikonu v `c-warn`. Úplně dole textový podpis „gugu• studios“.
  V malém okně (`compact`) se sbalí na ikony (64 px).
- **Obsah = stránka** (`Page` v `control/Page.tsx`): titulek Nunito 800 22 px, vpravo vedlejší akce (Nastavení: „Uložit“),
  pod ním pruh aktualizace a obsah stránky. Skupiny (`Section` = gg-group) jsou plocha `c-panel`, rádius 14 px,
  nadpis 15 px a řádky oddělené čarou. Žádné karty v kartách.
  - **Jízda:** titulek = vlak, podtitulek fáze · zpoždění · rychlost · km, vpravo v titulku přepínač VAVIS.exe / Simulace.
    Vlevo náhled 16:9 a jedna lišta (Jet/Pauza, Další stanice, Konečná, Znovu, Zrychlení; s VAVIS.exe jen Odjezd).
    Vpravo skupiny Vlak (jen simulace), Trasa a Ovládání (řízení nebo hodiny, přepínače, zpoždění). Detail připojení je v nápovědě Očí.
  - **Zprávy:** formulář operativní zprávy a vedle živý náhled panelu.
  - **Opravy:** zatím **bez designu** (funkční kostra, viz `docs/opravy.md`) – čeká na převod do Gugu.
  - **Sdílení, RailDriver, Nastavení:** skupiny ve dvou sloupcích (`Columns`), v úzkém okně v jednom.
- **Dole dok F1–F5:** Na znamení, Čekání na přípoj, WC mimo provoz, Operativní zpráva, Připnout obrazovku.
  Klávesy jdou změnit v Nastavení, každá může být globální.

Prvky podle ukázek komponent Gugu: tlačítko 36 px (`Btn`), pole 36 px s popiskem nahoře a nápovědou pod ním (`Field`),
přepínač 40 × 24 bez rámečku v řádku (`Switch`), pruh (`Banner`), prázdný stav s maskotem 96 px (`Empty`), zkratka (`Kbd`).

## Barvy

Názvy tokenů `c-*` zůstaly, hodnoty jsou z Gugu (Noc). Definice je v `src/index.css` (`@theme`).

| token | Gugu | hodnota | použití |
|---|---|---|---|
| `c-bg` | bg | #1d1c1a | pozadí okna (teplý grafit) |
| `c-panel` | panel | #252321 | lišty, sloupce, dialogy |
| `c-raised` | control | #2e2c29 | tlačítka, pole |
| `c-raised-hover` | control-hover | #38352f | najetí myší |
| `c-line` | line | #3a3836 | oddělovače a okraje ploch |
| `c-hover` | line-strong | #7a756f | obrys ovládacích prvků |
| `c-text` / `c-muted` | text / text-muted | #edeae5 / #a8a29c | text, popisky |
| `c-accent` | watch | #22c3e6 | **modré oko – hlídá**: zapnutý přepínač, průběh, tečka „připojeno“ |
| `c-accent-ink` | on-watch | #0b2f38 | kolečko přepínače na `c-accent` |
| `c-on` | watch-soft | #17343a | vybraná volba, zapnutá klávesa doku, pruh aktualizace |
| `c-ok` | watch-text | #5bd3ee | modrý text („Uloženo“, vybraná volba) |
| `c-act` | act | #f26b1d | **oranžové oko – ty**: F1 Na znamení, aktuální stanice na trase |
| `c-act-ink` | on-act | #161616 | text na `c-act` (nikdy bílá) |
| `c-act-soft` | act-soft | #3a2416 | pruh „čeká na tebe“ |
| `c-warn` | act-text | #ff8a47 | oranžový text: zpoždění, „na znamení“, „čeká na hru“, fokus, aktivní pohled |
| `c-bad` / `c-alarm` | alarm-text / alarm | #ff7a70 / #ff5a4f | jen chyby a nevratné akce |
| `c-eye-off` | eye-off | #4a4743 | zhasnuté oko, projetá stanice, vypnuté připojení |

Pravidla:

- **Jedno oranžové tlačítko na obrazovku.** V okně je to F1 v doku. Ostatní hlavní akce (Hledat, Vysílat zprávu,
  Uložit, Aktualizovat, Jet) jsou tichá tlačítka. Výjimkou je prohlídka s Wlškem: „Dál“ / „Jedeme“ je oranžové.
- **Zpoždění je oranžové** (týká se tě), ne červené. Červená zůstává jen chybám.
- ČD modrá v okně není. Identitu VAVIS nese ikona (azurové V), úvodní 3D animace a panel ČD.

## Oči

`Eyes` v `control/ui.tsx`, souhrn ve `StatusBar.tsx`:

- **chyba** (obě červené): jádro neodpovídá; s VAVIS.exe také VAVIS.exe nedostupný nebo RailDriver nenalezen;
- **ty** (oranžové): připojuji VAVIS.exe, čeká na hru, v simulaci „Vyber vlak“;
- **živě** (obě): hra posílá data k načtenému vlaku, nebo běží simulace;
- **hlídá** (modré): VAVIS.exe připojen bez vlaku, simulace stojí.

Při změně stavu oči jednou mrknou (160 ms). S `prefers-reduced-motion` bez animace. Vedle je vždy slovo.

## Písmo, tvary, pohyb

- Rozhraní: Segoe UI Variable, čísla `tabular-nums`, zkratky Cascadia Mono.
- Hlas: Nunito 900 (`@fontsource/nunito`, `--font-display`) jen pro Wlškovy titulky v prohlídce a věty prázdných stavů.
- Rádius 10 px prvky, 14 px plochy. Žádné stíny, karty v kartách ani barevné pruhy na okraji.
- Ikony `lucide-react`, tah 2. Přechody 120–180 ms ease-out, stisk tlačítka posune o 1 px. Nic neběží ve smyčce.

## Maskot a podpis

- Wlšek, tlapky, intro, logo a zvuky jsou v `ui/src/brand` (všechna práva vyhrazena, BRAND.md); importuj je přes `@brand/…`,
  nikdy přímo – bez složky brand se použije `brand-neutral`.
- Maskot se jmenuje **Wlšek** (`brand/Mascot.tsx`, nálady hlídá / kouká na tebe / jejda / spí). Je v prázdných,
  čekacích a chybových stavech (`Empty` v `control/ui.tsx`) a v prohlídce. Nikdy v ovládacích prvcích.
- Tlapky (`brand/Paw.tsx`, tvary `pawShapes.ts` z návrhu „Wlškovy tlapky“): palec, mávání, ukazování, nápad, stop,
  vé, OK, držení palců. Ukazující tlapka míří vždy na akci, nikdy přes text; u malých cílů je schválně komicky větší.
- Prohlídka s Wlškem (`control/WlsekTour.tsx`) místo tutoriálu: při prvním spuštění „Ahoj, já jsem Wlšek.“ s mávající
  tlapkou, pak tlapkou ukazuje na místa označená `data-tour` a cestou se nastaví složka VAVIS, RailDriver, OBS a zvuk.
  Mluví lidsky a občas je trdlo (u očí nejdřív ukáže vedle), vysvětluje jednoduše, ale technicky správně.
- Zvuky (`control/sfx.ts`): potichu „pop“, když Wlšek něco řekne, „hmmm“, když přemýšlí sám nad sebou. Vypínají se
  v Nastavení → O aplikaci (Zvuky Wlška).
- Podpis „gugu. studios“ je dole v Nastavení vedle verze. Veřejné README zůstává neosobní.

## Tón

Česky, tykání, věcně. Začni slovesem, chyba říká, co s tím. Texty pro cestující (hlášení, operativní zprávy na panelu)
zůstávají ve vykání.

## Úvodní animace

Podpis Gugu (1,5 s: maskot otevře oči, „gugu.“ se dokreslí, dopadne tečka), prolnutí 450 ms, pak brána nad tratí v paletě Gugu (`brand/splash3d.js`, návrh `gugu-intro/project/VAVIS-intro-3D.dc.html`) se znělkou od prvního snímku (`control/Splash.tsx`). Klávesa úvod přeskočí, klik ne (bez tlačítka Přeskočit).

## Animace

Návrh: `gugu-intro/project/VAVIS-animace.dc.html`. Kód: `brand/Mascot.tsx` a `control/motion.tsx`, keyframes `gg-*` v `index.css`.

- Smyčky (třída `gg-loop`) hrají dokola, dokud je okno aplikace aktivní. Mimo okno (vytabnuto do hry) stojí – `useAwayPause` dává `<html data-away>` podle zaměření okna z Tauri (WebView2 samo „focus“ po Alt+Tab neposílá).
- Oči: hlídá a čeká mrknou jednou za 2,5 s, živě oranžové oko pomalu pulzuje.
- Maskoti v prázdných stavech Jízdy: hlídá (kouká + čárový loader), jejda (nástup jednou, pak zavrtění á 4 s), kouká na tebe (oko tepe), spí (dech a „z“).
- Jednorázové: „Uloženo“ (odskok), stisk F1 (pruží, oranžová kontrolka), štítek „Cestující zmáčkl“, Wlškova bublina (vyjede), tlapka přiletí a trochu přestřelí.
- Jen po dobu stavu: hlášení hraje (oči živě, ekvalizér), načítání dat (čára, prvních 20 s), stahování aktualizace (čára podle %).
- `prefers-reduced-motion` = bez animací. Panel ČD se nemění.
