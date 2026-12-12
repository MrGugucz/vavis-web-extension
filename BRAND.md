# Značka Gugu Studios

Kód VAVIS Web Extension smíš upravovat a nekomerčně šířit podle souboru [LICENSE](LICENSE).
Grafika a značka Gugu Studios ale pod tuto licenci **nespadají**: všechna práva vyhrazena.

## Co patří Gugu Studios

| Co | Kde |
|---|---|
| Maskot **Wlšek**: hlava, nálady, tlapky a gesta, jeho jméno a zvuky („pop“, „hmmm“) | `ui/src/brand/Mascot.tsx`, `Paw.tsx`, `pawShapes.ts`, `names.ts`, `sounds.ts`, `assets/wlsek-*.mp3` |
| **Úvodní animace**: podpis „gugu.“ s Wlškem a 3D brána V nad tratí se znělkou | `ui/src/brand/Splash.tsx`, `splash3d.js`, `assets/splash-gong.wav` |
| Logo a jméno **gugu. studios** | `ui/src/brand/wordmark.ts`, `assets/gugu/` |
| **Ikona aplikace** (V z úvodní animace) | `src-tauri/icons/`, `ui/public/favicon.svg` |

## Co smíš

- Šířit **neupravenou** aplikaci zdarma, tak jak je (instalátor z GitHubu, odkaz na repozitář).
- Používat aplikaci, i při streamu, na kterém vyděláváš.
- Ukazovat ji ve videích, návodech a recenzích.

## Co upravená verze musí

Upravenou verzi smíš šířit, jen když:

1. **Neobsahuje nic z tabulky výše.** Nesmí v ní být Wlšek, jeho tlapky ani jméno, úvodní animace, logo ani ikona.
2. **Vypadá jinak.** Má vlastní ikonu a vlastní jméno a nebudí dojem, že ji vydalo Gugu Studios nebo že jde
   o oficiální verzi.
3. **Uvádí původ** podle LICENSE: „Založeno na VAVIS Web Extension od Gugu Studios“ s odkazem na repozitář.

## Jak na to v kódu

- **Smaž složku `ui/src/brand`.** Aplikace se sama postaví s neutrální náhradou z `ui/src/brand-neutral`:
  - místo Wlška jednoduché ikony,
  - bez úvodní animace,
  - bez zvuků a loga,
  - průvodce se jmenuje „Průvodce“.

  Volbu dělá `ui/vite.config.ts` a `ui/tsconfig.app.json`.
- **Vyměň ikonu:** `npx tauri icon tvoje-ikona.svg -o src-tauri/icons` a nahraď i `ui/public/favicon.svg`.
- **Změň jméno a identitu aplikace:**
  - `productName`, `identifier` a `plugins.updater` (adresu a veřejný klíč) v `src-tauri/tauri.conf.json`,
  - `<title>` v `ui/index.html`.

  Jinak by tvoje verze stahovala aktualizace z tohoto repozitáře.

Chceš něco z grafiky použít jinak? Napiš přes [Issues](https://github.com/MrGugucz/vavis-web-extension/issues).
