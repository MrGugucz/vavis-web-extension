# Opravy souborů VAVIS (TimeTable.xml, Config.xml)

Stav: **kostra, zatím bez designu** (2026-12-09). Funkčně hotové jádro v Rustu s testy a jednoduchý pohled
**Opravy** v okně aplikace. Design podle Gugu a konkrétní opravené soubory se doplní později.

## Co to dělá

Aplikace umí nahradit `<VAVIS>\Data\TimeTable.xml` nebo `<VAVIS>\Data\Config.xml` opravenou verzí.
Co přesně je „opravené“, určuje dodaný soubor – aplikace sama v XML nic neupravuje, jen:

1. **ověří** nový soubor (TimeTable.xml musí obsahovat aspoň jeden vlak podle stejného parseru, jakým ho čte aplikace;
   Config.xml musí být platné XML, které umí přečíst hlášení),
2. **zazálohuje** současný soubor do `%APPDATA%\VavisWebExtension\zalohy\` (název `TimeTable-YYYYMMDD-HHMMSS.xml`),
3. soubor **nahradí** (zapíše vedle jako `*.xml.vwe-tmp` a přejmenuje, VAVIS tak nikdy neuvidí napůl zapsaný soubor),
4. po opravě TimeTable.xml **znovu načte data** (jízdní řád se jinak čte jen při startu). Config.xml se čte při každém
   hlášení, takže se projeví hned.

Zálohu jde v pohledu vrátit. Vrácení samo taky nejdřív zazálohuje současný stav, takže jde vrátit i vrácení.
Při jakékoli chybě (neplatný soubor, VAVIS.exe drží soubor) zůstane soubor ve VAVIS beze změny.

> Pozor: tohle je **jediné místo, kde aplikace zapisuje do složky VAVIS**. Původní pravidlo ze specifikace
> („soubory VAVIS se nikdy nezapisují“) proto platí s touto výjimkou – jen na kliknutí, s potvrzením a se zálohou.

## Hlas soupravy Bee238 (Config.xml)

Dodaný Config.xml má vždy vybranou soupravu **Bee238**. Nahoře v záložce Nastavení → Opravy jdou u jejího vozu
(`<vehicle type="Bee238" …>` v `<vehicles>`) přepnout tři věci:

| Přepínač | Volby | Atribut v Config.xml |
|---|---|---|
| Znělka | Nový gong / Starý gong | `gongType="gong1"` / `gongType="gong"` |
| Hlas | Kačena / Andula | v `langFolders` se česká složka vymění na `CZ3` / `CZ4` (ostatní, např. `GB2`, zůstanou) |
| Jméno vlaku | Ano / Ne | `announceTrainName="true"` / `"false"` |

Mění se jen tenhle jeden tag. Řazení v `<trainCompositions>`, ostatní vozy, komentáře, odsazení a případný BOM zůstanou.
Chybějící atribut se doplní. Před zápisem se ukládá záloha jako u ostatních oprav. Když se nic nemění, nic se
nezapíše. Pokud vybraná souprava není Bee238, pohled na to upozorní. Hodnotu, kterou přepínač nezná (např. `CZ5`),
pohled ukáže jako „teď: …“. Naše hlášení čtou Config.xml pokaždé znovu. Kdy si ho znovu načte VAVIS.exe, není ověřené.

Kód: `repair.rs` (sekce „hlas soupravy Bee238“): `read_voice`, `edit_voice`, `voice_status`, `set_voice`.
Příkazy `voice_status`, `voice_save` v `app.rs`.

## Odkud se berou opravené soubory

- **Dodané s aplikací:** složka `src-tauri/resources/opravy/`. Soubor se musí jmenovat přesně `TimeTable.xml`
  nebo `Config.xml`. Při sestavení se přibalí do instalace jako `opravy\` (`bundle.resources` v `tauri.conf.json`)
  a v záložce Nastavení → Opravy pak funguje tlačítko **Nahrát opravu**. Stav ukazuje, jestli je oprava už nahraná
  (soubor ve VAVIS je bajt po bajtu stejný).
- **Ručně:** tlačítko **Vybrat soubor…** vezme libovolný XML soubor z disku.

Pozor na velikost: TimeTable.xml má ~15 MB a o tolik naroste instalátor, když se přibalí.

**Dodané teď (2026-12-09):** `TimeTable.xml` (10 468 vlaků) a `Config.xml` (souprava Bee238) od uživatele.
Test `shipped_fixes_pass_validation` hlídá, že projdou kontrolou. `.gitattributes` (`-text`) zajišťuje, že git u nich
nemění konce řádků, takže do instalace jdou bajt po bajtu stejné.

## Co se změnilo v kódu

| Soubor | Změna |
|---|---|
| `src-tauri/src/repair.rs` | **nový** – seznam opravitelných souborů (`TARGETS`), `status`, `validate`, `apply`, `restore`, `list_backups`; hlas Bee238 (`Gong`, `Voice`, `VoiceSettings`, `VoiceState`, `read_voice`, `edit_voice`, `voice_status`, `set_voice`) |
| `src-tauri/src/lib.rs` | `pub mod repair;` a registrace sedmi nových příkazů |
| `src-tauri/src/app.rs` | příkazy `repair_status`, `repair_apply`, `repair_restore`, `repair_pick_file`, `repair_open_backups`, `voice_status`, `voice_save` (sekce „opravy souborů VAVIS“) |
| `src-tauri/tauri.conf.json` | `bundle.resources`: `resources/opravy/` → `opravy/` |
| `src-tauri/resources/opravy/` | **nový** – `README.md` a dodané `TimeTable.xml`, `Config.xml` |
| `src-tauri/tests/repair.rs` | **nový** – testy záloh, kontroly, vrácení, ochrany proti cestám mimo složku záloh, dodaných souborů a přepínačů Bee238 |
| `src-tauri/Cargo.lock` | verze balíčku 0.1.17 → 0.1.18 (při vydání 0.1.18 se nezvedla, `cargo build --locked` kvůli tomu padal) |
| `ui/src/lib/vavis/actions.ts` | typy `RepairStatus`, `VoiceSettings`, `VoiceState` a volání `repairStatus`, `repairApply`, `repairRestore`, `repairPickFile`, `repairOpenBackups`, `voiceStatus`, `voiceSave` |
| `ui/src/control/RepairView.tsx` | **nový** – záložka Opravy v Nastavení (od 0.1.20 s designem Gugu): hlas Bee238, opravy souborů a zálohy |
| `ui/src/pages/AppPage.tsx` | od 0.1.20 záložky Nastavení / Opravy (`Tabs`), Opravy už nejsou v levém menu |
| `ui/src/control/SettingsView.tsx` | nápověda u složky VAVIS: „…zapisuje do nich jen Nastavení → Opravy“ |

## Jak pokračovat

- **Přidat další soubor:** nový záznam v `TARGETS` v `repair.rs` (id, popisek, cesta uvnitř VAVIS, jestli po opravě
  znovu načíst data) a případně větev v `validate`. UI ho ukáže samo.
- **Přibalit opravy:** dát `TimeTable.xml` / `Config.xml` do `src-tauri/resources/opravy/`.
- **Design:** `RepairView.tsx` používá jen `Page`, `Section`, `Btn` a `window.confirm`. Pro Gugu: potvrzení jako vlastní
  dialog, výsledek jako `Banner`, prázdný stav s Wlškem, „Nahrát“ jako tiché tlačítko (oranžové je jen F1). Texty tykají.
- **Nápady (nedělané):** zobrazit rozdíl (kolik vlaků/stanic se změní) před nahráním; upozornit, když běží VAVIS.exe;
  při startu nabídnout opravu, když dodaná verze není nahraná; mazání starých záloh; krok v prohlídce s Wlškem.

## Ověření

`cd src-tauri; cargo test --test repair` (12 testů, 2026-12-09 všechny prošly, stejně jako celé `cargo test`).
**V běžící aplikaci zatím neověřeno.** Ručně: Nastavení → Opravy → Vybrat soubor… → soubor se nahradí,
v `%APPDATA%\VavisWebExtension\zalohy\` je záloha, Vrátit ji vrátí.
