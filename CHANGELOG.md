# Změny

## 0.1.20 – připravená k vyzkoušení (větev `vyvoj`, zatím nevydaná)

Obsahuje všechno z 0.1.19 a navíc:

- **Opravy jsou záložka v Nastavení** (Nastavení / Opravy), v levém menu už nejsou.
- **Design Oprav podle Gugu:**
  - stav každé opravy s tečkou (nahraná / připravená / bez dodané opravy),
  - vlastní potvrzovací dialog s Wlškem a tlapkou „počkej“ místo `window.confirm`,
  - během zápisu čárový loader („Zálohuju, kontroluju a zapisuju…“),
  - výsledek jako pruh (palec nahoru / Wlšek jejda),
  - zálohy s čitelným datem, nová záloha přijede do seznamu,
  - hlas Bee238 přepínači (Nový/Starý gong, Kačena/Andula, Jméno vlaku Ano/Ne), Uložit jen při změně,
  - bez složky VAVIS prázdný stav se spícím Wlškem.
- **Opravy v prohlídce s Wlškem:** nový krok ukazuje na záložku Opravy, vysvětlí je a nabídne „Nahrát opravy“ rovnou z prohlídky.
- Animace nových prvků podle návrhu `gugu-intro/project/VAVIS-opravy-animace.dc.html`: podtržení záložky přeběhne a obsah
  přijede ze strany, kroky Záloha → Kontrola → Zápis s pruhem, karta blikne obrysem po nahrání, palec v pruhu Hotovo naskočí,
  chybový pruh zavrtí, dialog přijede i odejde a tlapka „počkej“ vyskočí, nová záloha rozevře místo, jezdec přepínačů
  (všechny Segmented v aplikaci) dojede pod volbu, tečka u neuloženého hlasu, v prohlídce světlo dosedne na záložku Opravy.
  Smyčky stojí mimo okno, při omezeném pohybu nic.
- Zvuky Wlška: pop po úspěšném nahrání, hmmm při chybě.

Ověřeno v náhledu se simulovaným jádrem (záložky, nahrání, dialog, krok prohlídky). V běžící aplikaci ještě ne.

## 0.1.19 – nevydaná (jen ve větvi `vyvoj`)

> **Tahle verze se nestaví ani nevydává.** Instalátor ani release na GitHubu pro 0.1.19 nebude.
> Změny vyjdou až s verzí **0.1.20**.

### Nové: pohled Opravy (zatím bez designu)

- Nová položka **Opravy** v levé navigaci (ikona klíče).
- **Nahrání opravených souborů VAVIS:** `Data\TimeTable.xml` a `Data\Config.xml` ve složce VAVIS jde nahradit
  opravenou verzí, buď dodanou s aplikací (tlačítko „Nahrát dodanou opravu“), nebo libovolným souborem z disku
  („Vybrat soubor…“). Přepisují se přímo originální soubory ve složce VAVIS, kterou má aplikace nastavenou.
  - Před zápisem se soubor zkontroluje (TimeTable.xml musí obsahovat aspoň jeden vlak, Config.xml musí být platné XML).
    Vadný soubor se odmítne a ve VAVIS se nic nezmění.
  - Původní soubor se vždy zazálohuje do `%APPDATA%\VavisWebExtension\zalohy\`. Zálohu jde v pohledu vrátit
    a vrácení se zálohuje taky.
  - Po nahrání TimeTable.xml se jízdní řád hned znovu načte.
- **Hlas soupravy Bee238** (v Config.xml, mění se jen vůz Bee238):
  - Znělka: **nový gong** = `gongType="gong1"`, **starý gong** = `gongType="gong"`.
  - Hlas: **Kačena** = `CZ3`, **Andula** = `CZ4` v `langFolders` (ostatní jazyky, např. `GB2`, zůstanou).
  - Jméno vlaku: **Ano / Ne** = `announceTrainName="true"` / `"false"`.
- S aplikací se dodává opravený **TimeTable.xml** (10 468 vlaků) a **Config.xml** (vybraná souprava Bee238).
  Instalátor tím naroste asi o 15 MB.
- Do složky VAVIS teď aplikace zapisuje, ale jen tady a jen po kliknutí. Jinde se soubory VAVIS dál jen čtou.

### Změněné soubory

| Soubor | Změna |
|---|---|
| `src-tauri/src/repair.rs` | nový – opravy souborů (kontrola, záloha, nahrání, vrácení) a hlas Bee238 |
| `src-tauri/src/app.rs` | nové příkazy `repair_status`, `repair_apply`, `repair_restore`, `repair_pick_file`, `repair_open_backups`, `voice_status`, `voice_save` |
| `src-tauri/src/lib.rs` | modul `repair` a registrace příkazů |
| `src-tauri/tauri.conf.json` | `bundle.resources`: složka `resources/opravy/` se přibalí do instalace jako `opravy\` |
| `src-tauri/resources/opravy/` | nový – `TimeTable.xml`, `Config.xml`, `README.md` |
| `src-tauri/tests/repair.rs` | nový – 12 testů |
| `ui/src/control/RepairView.tsx` | nový – pohled Opravy |
| `ui/src/pages/AppPage.tsx` | položka navigace Opravy |
| `ui/src/lib/vavis/actions.ts` | typy a volání pro Opravy a hlas Bee238 |
| `ui/src/control/SettingsView.tsx` | nápověda u složky VAVIS zmiňuje pohled Opravy |
| `.gitattributes` | nový – git nemění konce řádků u dodaných oprav (jdou do instalace bajt po bajtu) |
| `README.md`, `ui/DESIGN.md`, `docs/opravy.md`, specifikace | popis Oprav; podrobnosti a jak pokračovat v `docs/opravy.md` |
| `package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json` | verze 0.1.19 |
| `src-tauri/Cargo.lock` | verze balíčku 0.1.17 → 0.1.19 (při 0.1.18 se zapomněla, `cargo build --locked` kvůli tomu padal) |

### Ověření

- `cargo test` (celá sada včetně 12 nových testů) a sestavení UI prošly.
- **V běžící aplikaci zatím neověřeno.**

### Před vydáním 0.1.20

- Zvednout verzi na 0.1.20 v `package.json`, `src-tauri/Cargo.toml` a `src-tauri/tauri.conf.json`
  (`Cargo.lock` se srovná při `cargo build`).
- Vyzkoušet pohled Opravy v běžící aplikaci.
- Dodělat design podle Gugu (návrhy v `docs/opravy.md`).
- Vydat `.\scripts\release.ps1` na PC s klíčem pro podpis aktualizací.
