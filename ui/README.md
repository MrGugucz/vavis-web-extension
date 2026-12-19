# VAVIS Web Extension – uživatelské rozhraní

Frontend aplikace (React, TypeScript, Vite). Sestavuje se automaticky přes Tauri
z kořene repozitáře – návod je v [hlavním README](../README.md#pro-vývojáře).

| Cesta | Popis |
|-------|-------|
| `src/display/` | informační panel (sdílený pro okno aplikace, OBS i mobil) |
| `src/control/` | ovládací okno: jízda, zprávy, sdílení, RailDriver, nastavení |
| `src/pages/` | vstupní stránky `AppPage`, `ObsPage` (`/obs`) a `PanelPage` (`/panel`) |
| `src/brand/` | grafika Gugu Studios – všechna práva vyhrazena, viz [BRAND.md](../BRAND.md) |
| `src/brand-neutral/` | neutrální náhrada, použije se, když `src/brand` chybí |

Zásady vzhledu jsou v [DESIGN.md](DESIGN.md).
