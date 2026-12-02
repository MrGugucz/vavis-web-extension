# VAVIS Web Extension – plán implementace

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Samostatná Windows aplikace (Rust + Tauri 2), která převezme logiku vavis2.3, čte VAVIS.exe + RailDriver64.dll, servíruje panel pro OBS a zařízení v síti (QR) a má nové profesionální ovládání.

**Architecture:** Celý stav jízdy počítá jedno Rust jádro (port `vavis2.3/src/lib/vavis/*.ts`) a po každé změně rozešle JSON snímek přes WebSocket. Stránky `/obs`, `/panel` i okno aplikace jen zobrazují snímek; okno navíc posílá akce přes Tauri příkazy. Displejové React komponenty se převezmou z vavis2.3 a čtou snímek přes „zrcadlový“ Zustand store se stejnými názvy polí.

**Tech Stack:** Rust stable, Tauri 2, tokio, axum (+ws), tokio-tungstenite, quick-xml, serde/serde_json, libloading, rodio, qrcode, local-ip-address, rust-embed; UI: Vite + React 19 + TypeScript + Tailwind 4 + shadcn/ui (+ Magic UI / Aceternity / React Bits jen jako akcent), zustand, lucide-react.

**Spec:** `docs/superpowers/specs/2026-12-02-vavis-web-extension-design.md`

**Referenční zdroj chování (port 1:1):** `../vavis2.3/src/lib/vavis/{types,format,feed,sim,store}.ts`, `../vavis2.3/src/lib/vavis/server/data.ts`, `../vavis2.3/src/components/vavis/useVavisEngine.ts`, `../vavis2.3/src/app/api/vavis/live/route.ts`, `../vavis2.3/raildriver.ps1`. Kde plán neříká jinak, Rust funkce dělá **přesně** to, co TS funkce stejného jména (snake_case), včetně konstant.

## Global Constraints

- Windows 10/11 64bit; aplikace 64bitová (RailDriver64.dll).
- VAVIS.exe WebSocket výchozí `ws://localhost:5000/ws`, znovupřipojení 5 s; záložní `traindata.xml` ve `<VAVIS>\WebPanel\wwwroot\data\traindata.xml`.
- Konstanty: `FEED_HOLD_MS = 10000`, `GPS_HOLD_MS = 5000`, `SCREEN_ROTATE_MS = 9000`, `MESSAGE_DEFAULT_S = 20`, tick jádra 250 ms, telemetrie z DLL každých 1000 ms, `CONNECTIONS_PAGE_SIZE = 4`, a všechny konstanty z `sim.ts`.
- Data se čtou ze složky VAVIS: `Data\Stations.xml`, `Data\TimeTable.xml`, `Data\Parameters.json`, `WebPanel\wwwroot\xml\StationNames.xml`, `Data\Config.xml`, `RawBank\<lang>\…`. **Soubory VAVIS se nikdy nezapisují.**
- HTTP server `0.0.0.0`, výchozí port **8080**. Stránky `/obs` a `/panel` jsou jen ke čtení.
- `/obs`: plocha 1920×1080, průhledné pozadí mimo panel, bez kurzoru a ovládacích prvků.
- Vzhled informačního panelu beze změny oproti vavis2.3 (komponenty `src/components/vavis/display/*`, fonty `src/app/fonts/*`).
- JSON mezi Rustem a UI: **camelCase**, názvy polí shodné s TS typy/`VavisStore` ve vavis2.3.
- Jen bezplatné komponenty UI knihoven; žádné trvale běžící WebGL/částicové animace v ovládání.
- Texty UI česky.
- Commit po každém úkolu; repozitář `vaviswebextension`, na GitHub jen na pokyn uživatele.

## Review Focus

1. **VAVIS.exe vypne WebSocket při hlášení** → panel drží stav 10 s a záložní `traindata.xml` nesmí podstrčit jiný vlak (test v Task 8).
2. **DLL chybí / hra neběží / hodnoty −99 / 0,0** → aplikace běží dál, stav DLL je vidět, žádný pád ani falešná GPS (testy v Task 7).
3. **Chybí mp3 stanice nebo zvukové zařízení** → hlášení se nepřehraje, ukáže se upozornění, nic nespadne (test v Task 9).
4. **Port 8080 obsazený** → server vezme další volný (8081…8099) a GUI i QR ukazují skutečný port (test v Task 10).
5. **Víc síťových adaptérů (VPN, Hyper-V, VirtualBox)** → QR nikdy neukazuje 127.0.0.1 ani link-local; výchozí je privátní IPv4 fyzického adaptéru, ostatní jdou vybrat (test v Task 10).

---

## Struktura souborů

```
vaviswebextension/
  .gitignore                      target/, node_modules/, ui/dist/
  package.json                    skripty: dev, build, tauri (devDep @tauri-apps/cli)
  ui/                             Vite projekt (index.html, vite.config.ts, src/…)
    src/lib/vavis/types.ts        kopie z vavis2.3
    src/lib/vavis/format.ts       kopie z vavis2.3
    src/lib/vavis/store.ts        ZRCADLO: zustand se snímkem + selektory čtoucí snímek
    src/lib/vavis/socket.ts       WebSocket klient snímků (reconnect 2 s)
    src/lib/vavis/actions.ts      invoke() obálky Tauri příkazů
    src/display/*                 kopie vavis2.3/src/components/vavis/display/*
    src/fonts/*                   kopie vavis2.3/src/app/fonts/*
    src/pages/ObsPage.tsx, PanelPage.tsx, AppPage.tsx
    src/control/*                 nové ovládání (Task 12)
    src/components/ui/*           shadcn komponenty (jen použité)
  src-tauri/
    Cargo.toml, tauri.conf.json, build.rs, capabilities/default.json
    resources/priority-stations.json   kopie z vavis2.3/data/vavis
    tests/fixtures/traindata.xml       kopie z vavis2.3/public/data/traindata.xml
    src/main.rs                   jen volá vavis_web_extension::run()
    src/lib.rs                    sestavení aplikace, Tauri příkazy
    src/model.rs                  typy (RouteStop, TrainRoute, Connection, SimPhase, ScreenKind, LiveTelemetry, …)
    src/format.rs                 port format.ts
    src/data/mod.rs               VavisData + dotazy (port data.ts)
    src/data/parse.rs             parsery XML/JSON
    src/feed.rs                   port feed.ts
    src/sim.rs                    port sim.ts
    src/engine/state.rs           VavisState (pole VavisStore) + akce (port store.ts)
    src/engine/screens.rs         getScreens/activeScreen/headerTimes/…
    src/engine/snapshot.rs        Snapshot (serde) z VavisState
    src/engine/runtime.rs         smyčka 250 ms, přípoje, rozesílání (tokio::sync::watch)
    src/raildriver.rs             DLL + výběr řadičů + normalizace telemetrie
    src/vavis_feed.rs             WS klient + záložní soubor + ochrana proti cizímu vlaku
    src/announce.rs               skladba hlášení „zastavíme“ + přehrávání + auto pravidlo
    src/settings.rs               nastavení v %APPDATA%\VavisWebExtension\settings.json
    src/server.rs                 axum: statické UI, /ws, výběr portu
    src/network.rs                seznam adaptérů, výběr IP, QR SVG
```

**Čas v jádře:** žádná funkce jádra nečte hodiny sama. Vše bere `now: Now { epoch_ms: i64, day_sec: f64 }` (day_sec = sekundy od půlnoci místního času, jako `nowSec()`); `Date.now()` → `now.epoch_ms`. Jen `runtime.rs` čte skutečné hodiny. Díky tomu jdou scénáře testovat.

---

### Task 0: Repozitář, nástroje, prázdná Tauri aplikace

**Files:**
- Create: `.gitignore`, `package.json`, `ui/*` (Vite React TS šablona), `src-tauri/*` (Tauri 2 šablona)

**Interfaces:**
- Produces: `cargo test` v `src-tauri` běží; `npm run tauri dev` otevře okno s titulkem „VAVIS Web Extension“.

- [ ] **Step 1: Git** – `git init` ve `vaviswebextension`, `.gitignore`, commit `docs: návrh a plán` (spec + plán).
- [ ] **Step 2: Nástroje** – `winget install --id Rustlang.Rustup -e`; `winget install --id Microsoft.VisualStudio.2022.BuildTools -e --override "--quiet --wait --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"` (uživatel potvrdí UAC). Ověřit: `cargo --version`, `rustc --version` (nový terminál / PATH `%USERPROFILE%\.cargo\bin`).
- [ ] **Step 3: Šablona** – Vite `react-ts` do `ui/`, Tauri 2 do `src-tauri/` (`frontendDist: ../ui/dist`, `devUrl: http://localhost:5173`, identifier `cz.vavis.webextension`, productName `VAVIS Web Extension`, okno 1600×960, min 1200×760). Crate `vavis_web_extension` (lib + bin).
- [ ] **Step 4: Ověření** – `npm run tauri dev` otevře okno; `cargo test` (0 testů) projde.
- [ ] **Step 5: Commit** `chore: Tauri 2 + Vite kostra`

### Task 1: Model a formátování

**Files:**
- Create: `src-tauri/src/model.rs`, `src-tauri/src/format.rs`

**Interfaces:**
- Produces (`model.rs`, vše `#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]`, `#[serde(rename_all = "camelCase")]`): `RouteStop`, `TrainRoute`, `TrainVariantSummary`, `TrainSummary`, `Connection`, `LiveTelemetry` (pole přesně jako `types.ts`, volitelná pole `Option<…>` se `skip_serializing_if`), `enum SimPhase { Idle, AtOrigin, EnRoute, AtStation, AtFinal }` serializovaný jako `"idle"|"atOrigin"|…`, `enum ScreenKind` (`"originList"…"message"`), `struct Now { epoch_ms: i64, day_sec: f64 }`.
- Produces (`format.rs`): `parse_time_to_sec(&str) -> Option<f64>`, `format_sec(Option<f64>) -> String`, `clamp`, `move_toward`, `haversine_km`, `brake_distance_km`, `shorten_station_name(name, overrides: Option<&HashMap<String,String>>, sr70: Option<&str>) -> String`, `line_label`, `interpolate_gps` – chování jako `format.ts`.

- [ ] **Step 1: Testy** (`format.rs` `#[cfg(test)]`): `parse_time_to_sec("21:07") == Some(76020.0)`, `parse_time_to_sec("--:--") == None`, `format_sec(Some(76020.0)) == "21:07"`, `haversine_km(50.0,14.0,50.0,14.0) == 0.0`, Praha hl.n.→Brno hl.n. (50.0833,14.4353 → 49.1906,16.6127) v rozmezí 184–187 km; serde: `serde_json::to_string(&SimPhase::AtOrigin) == "\"atOrigin\""`, `RouteStop` serializuje `shortName`, `arrSec`, `cumKm`.
- [ ] **Step 2:** `cargo test` → FAIL (nedefinováno).
- [ ] **Step 3:** Implementovat podle `types.ts` a `format.ts`.
- [ ] **Step 4:** `cargo test` → PASS.
- [ ] **Step 5: Commit** `feat(core): model a formátování`

### Task 2: Data VAVIS (stanice, jízdní řád, přípoje)

**Files:**
- Create: `src-tauri/src/data/mod.rs`, `src-tauri/src/data/parse.rs`, `src-tauri/resources/priority-stations.json`

**Interfaces:**
- Consumes: `model::*`, `format::*`.
- Produces: `VavisData::load(vavis_dir: &Path) -> anyhow::Result<VavisData>`; metody `search_trains(&self, query: &str, limit: usize) -> Vec<TrainSummary>`, `build_route(&self, number: &str, variant_id: Option<&str>) -> Option<TrainRoute>`, `get_connections(&self, sr70: &str, arr_sec: f64, exclude_train: Option<&str>) -> Vec<Connection>`, `stations_meta(&self, sr70s: &[String]) -> HashMap<String, StationMeta>`, `reasons(&self) -> Vec<String>`, `stats(&self) -> DataStats { trains, stations, loaded_ms }`. `StationMeta { name, short_name, lat, lon, radius, priority }` (camelCase).
- Prioritní stanice: při načtení nastavit `priority = true` u zastávek ve stanicích z `priority-stations.json` (logika `scripts/vavis-fix-priority.mjs`), v paměti.

- [ ] **Step 1: Testy** (integrační `src-tauri/tests/data.rs`, data z `env VAVIS_DIR` nebo `../../VAVIS`; když složka chybí, test se přeskočí s výpisem): načtení < 5 s; `search_trains("879", 15)` obsahuje číslo `879`; `build_route("879", None)` má ≥ 2 zastávky, `stops[0].cum_km == 0.0`, `cum_km` neklesá; `get_connections` pro Praha hl.n. (`5457076`) v 08:00 vrací spoje s `dep_sec` v okně 0–45 min a `guaranteed == (transfer_min >= 5)`; aspoň jedna zastávka Praha hl.n. má `priority == true`; `reasons()` neprázdné.
- [ ] **Step 2:** `cargo test --test data` → FAIL.
- [ ] **Step 3:** Implementovat parsery (quick-xml, streamově pro TimeTable.xml) a dotazy podle `data.ts`.
- [ ] **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(core): načítání dat VAVIS`

### Task 3: Parser feedu VAVIS.exe

**Files:**
- Create: `src-tauri/src/feed.rs`, `src-tauri/tests/fixtures/traindata.xml`

**Interfaces:**
- Produces: `parse_train_info_xml(xml: &str) -> Option<ParsedFeed>`; `build_route_from_feed(feed: &ParsedFeed, meta: &HashMap<String, StationMeta>) -> BuiltRoute { route: TrainRoute, key: String, phase: SimPhase, current_index: usize }`; `ParsedFeed { status, number, category, name, current_sr70, route: Vec<FeedStation>, request: Option<bool>, request_pressed: bool, … }` – pole jako `feed.ts`.

- [ ] **Step 1: Testy:** fixture → `number == "879"`, `category == "R"`, `current_sr70 == "5457176"`, stav `AtStation` → `phase == AtStation`, `current_index` = index Praha-Libeň; `<TrainInfo><Status>NoTrainSelected</Status></TrainInfo>` (formát podle `feed.ts`) → `status == "NoTrainSelected"`; nevalidní XML → `None`; `key == "879|<sr70 oddělené čárkou>"`.
- [ ] **Step 2:** FAIL. **Step 3:** port `feed.ts`. **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(core): parser feedu VAVIS.exe`

### Task 4: Simulace a GPS kotvy

**Files:**
- Create: `src-tauri/src/sim.rs`

**Interfaces:**
- Produces: `SimState` (pole jako `sim.ts`: route, phase, clock, position_km, speed_kmh, current, depart_at, delay_min, akt: `BTreeMap<usize, AktTimes>`, mode: `SimMode { Auto, Manual }`, catch_up, manual_speed, request_override: `Option<bool>`, request_pressed), `initial_sim_state()`, `start_journey(route, delay_min, prev: Option<SimPrefs>)`, `is_request_stop`, `will_stop_at`, `step_sim(&SimState, dt) -> SimState`, `skip_to_next`, `set_delay`, `GpsAnchor`, `anchor_next_idx`, `make_gps_anchor(key, km, next_idx, live: Option<&LiveTelemetry>)`, `anchor_progress`, `moved_from_anchor_km`, `step_live(&SimState, &LiveTelemetry, real_clock_sec, Option<&GpsAnchor>) -> SimState`, `current_gps`, konstanty `A_ACC…GPS_ARRIVE_STOP_D_KM`.

- [ ] **Step 1: Testy** na trase sestavené ručně (3 stanice, 10 km od sebe, časy 08:00/08:10/08:20, GPS na přímce): `start_journey(route, 5)` → `AtOrigin`, `depart_at == dep + 300`; opakované `step_sim(1.0)` do `AtFinal` projde fázemi `AtOrigin→EnRoute→AtStation→EnRoute→AtFinal` a `position_km` nikdy neklesá; `skip_to_next` z `AtOrigin` → `EnRoute`, current 1; `step_live` s GPS 30 m od kotvy nemění polohu (mrtvá zóna); ve stanici: rychlost 0 (stopped) → pak 2 měření > 10 km/h s odstupem ≥ 1500 ms → `EnRoute`; v úseku 150 m od stanice a zbytek ≤ 0,1 km → `AtStation`.
- [ ] **Step 2:** FAIL. **Step 3:** port `sim.ts`. **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(core): simulace a GPS kotvy`

### Task 5: Stav jádra, akce, obrazovky, snímek

**Files:**
- Create: `src-tauri/src/engine/{mod,state,screens,snapshot}.rs`

**Interfaces:**
- Consumes: Task 1–4.
- Produces:
  - `VavisState` = všechna datová pole `VavisStore` (bez funkcí) + `active_since_ms: i64` (začátek aktuální obrazovky) + `announce: AnnounceStatus` (Task 9 doplní).
  - `enum Action` (`#[serde(tag = "type", rename_all = "camelCase")]`): `LoadRoute{number, variantId}`, `Restart{delayMin}`, `SetRunning{value}`, `SetTimeScale{value}`, `SetMode{value}`, `SetCatchUp{value}`, `SetManualSpeed{value}`, `SetInitialDelay{value}`, `ApplyDelay{min}`, `SetRequestOverride{value: Option<bool>}`, `SetRequestPressed{value}`, `SetWaiting{value}`, `SetWcBroken{value}`, `SetMessage{category, text, seconds, detail}`, `ClearMessage`, `SetPinnedScreen{value: Option<ScreenKind>}`, `SetSource{value: "sim"|"hybrid"}`, `SetGpsPredict{value}`, `SetWsUrl{value}`, `Skip`, `JumpToStation{index}`, `ForceDepart`, `PlayZastavime`.
  - `VavisState::apply(&mut self, action: Action, data: &VavisData, now: Now) -> Effects` (Effects = seznam vedlejších úkolů pro runtime: `FetchConnections{index}`, `Announce(AnnounceRequest)`, `ReconnectFeed`).
  - `apply_feed(&mut self, feed: &ParsedFeed, meta: &HashMap<…>, now: Now)`, `apply_telemetry(&mut self, t: LiveTelemetry, stale: bool)`, `tick(&mut self, dt_real_s: f64, now: Now)`, `tick_hybrid(&mut self, dt_real_s: f64, now: Now)`, `rotate(&mut self, now: Now)`, `set_connections(&mut self, index, list, delay_min)` – port `store.ts` 1:1.
  - `screens.rs`: `message_active`, `connection_station_index`, `connection_arrival_sec`, `get_screens`, `active_screen -> Option<ActiveScreen{kind,page,pages,duration}>`, `header_times`, `timetable_scroll_info`, `timetable_speed_kmh`, `screen_duration`.
  - `Snapshot::from_state(&VavisState, now) -> Snapshot` = všechna datová pole stavu + odvozené `activeScreen` (+ `startedAt` = `active_since_ms`), `headerTimes`, `messageActive`, `gps`, `timetableScroll`, `serverTime` (epoch ms), `raildriver`, `feed`, `announce`, `clients`.
- Rotace se počítá v jádře: `tick_screens(&mut self, dt_ms, now)` – logika smyčky v `useVavisEngine.ts` (klíč obrazovky, reset akumulátoru při změně, `rotate` po `duration`), nastavuje `active_since_ms`.

- [ ] **Step 1: Testy (scénáře):**
  - feed `AtStation` → pak feed s další stanicí `EnRoute` → `akt[p].dep == now.day_sec`, `delay_min` = (now − dep)/60, nová kotva.
  - feed čerstvý → `tick_hybrid` mění jen hodiny/rychlost; feed starší než 10 000 ms + DLL čerstvá → řídí `step_live`; obojí staré → autopilot podle jízdního řádu.
  - `gps_predict = false` + DLL čerstvá → fáze se nemění.
  - `get_screens` v `AtOrigin` = `[originList, speed, nextTable]` (+ stránky přípojů); v `EnRoute` u zastávky na znamení začíná `requestInfo`, po `SetRequestPressed{true}` `requestPressed`; aktivní zpráva → jen `[message]`; `AtFinal` → `[final]`.
  - `tick_screens` po 9 000 ms přepne obrazovku a `active_since_ms` = now; připnutá obrazovka se nemění.
  - feed `NoTrainSelected` → `phase == Idle`, `route == None`.
  - `Snapshot` JSON obsahuje klíče `phase`, `activeScreen`, `headerTimes`, `requestPressed`, `connections` (camelCase).
- [ ] **Step 2:** FAIL. **Step 3:** port `store.ts` + `useVavisEngine.ts` (rotace). **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(core): stav jádra, akce a obrazovky`

### Task 6: Běh jádra (runtime)

**Files:**
- Create: `src-tauri/src/engine/runtime.rs`

**Interfaces:**
- Produces: `Engine::spawn(data: Arc<VavisData>) -> EngineHandle`; `EngineHandle { snapshots: watch::Receiver<Arc<String>> /* JSON */, fn send(&self, msg: EngineMsg) }`; `enum EngineMsg { Action(Action), Feed(ParsedFeed), FeedStatus(WsStatus), Telemetry(LiveTelemetry), RailDriverStatus(RailDriverStatus), ClientCount(usize) }`. Smyčka: každých 250 ms `tick`/`tick_hybrid` podle zdroje + `tick_screens`; zprávy zpracovat ihned; přípoje dopočítat při změně `connection_station_index` nebo zpoždění o ≥ 3 min (pravidlo z `useVavisEngine.ts`); snímek odeslat jen když se JSON změnil.
- Metadata stanic pro feed bere přímo z `VavisData::stations_meta` (žádné HTTP).

- [ ] **Step 1: Test** (`#[tokio::test(start_paused = true)]`): spawn s malými daty, `send(Action(SetSource sim))` + `LoadRoute` → do 1 s přijde snímek s `phase == "atOrigin"`; po `advance(10 s)` se změní `activeScreen.kind`.
- [ ] **Step 2:** FAIL. **Step 3:** implementace. **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(core): běh jádra`

### Task 7: RailDriver64.dll

**Files:**
- Create: `src-tauri/src/raildriver.rs`

**Interfaces:**
- Produces: `find_dll_candidates() -> Vec<PathBuf>` (disky C–N × `SteamLibrary\steamapps\common\RailWorks\plugins\RailDriver64.dll`, `Steam\steamapps\common\…`, `Program Files (x86)\Steam\steamapps\common\…`); `pick_speed_controller(names: &[String]) -> Option<(usize, bool /*kph*/)>` (pořadí `SpeedometerMPH` → `SpeedometerKPH` → první `speedometer*`, kph podle `kph|km[\/_ ]?h|km$`); `parse_controller_list(raw: &str) -> Vec<String>` (dělení `::`, trim, bez prázdných); `normalize_telemetry(lat: f32, lon: f32, speed_raw: Option<(f32, bool)>, ts: i64) -> Option<LiveTelemetry>` (pravidla `live/route.ts` + `raildriver.ps1`: −99/mimo rozsah/0,0 = bez GPS, záporná rychlost = žádná); `RailDriver::spawn(path: Option<PathBuf>, engine: EngineHandle)` – vlákno, 1 s smyčka, `SetRailDriverConnected(1)` každý průchod, GPS ID 400/401, přehledání seznamu po 3 (bez rychloměru) / 10 průchodech; posílá `Telemetry` a `RailDriverStatus { dll_path, loaded, controllers: Vec<String>, speed_controller: Option<String>, last_value: Option<LiveTelemetry>, error: Option<String> }`.

- [ ] **Step 1: Testy:** `parse_controller_list("A::B:: ::C")==["A","B","C"]`; `pick_speed_controller(["Throttle","SpeedometerKPH"]) == Some((1,true))`; MPH má přednost před KPH; `["Speedometer_km/h"]` → kph true; `normalize_telemetry(-99.0,-99.0,None,…) == None`; `(0.0,0.0,Some((50.0,false)))` → bez lat/lon, `speed_kmh ≈ 80.47`; `(50.08,14.43,Some((-99.0,false)))` → GPS ano, rychlost None; neexistující cesta DLL → `RailDriverStatus.loaded == false` a `error` vyplněný, žádný panic.
- [ ] **Step 2:** FAIL. **Step 3:** implementace (`libloading`, `extern "C"`). **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat: čtení RailDriver64.dll`

### Task 8: Feed z VAVIS.exe

**Files:**
- Create: `src-tauri/src/vavis_feed.rs`

**Interfaces:**
- Produces: `VavisFeed::spawn(ws_url: String, traindata_path: Option<PathBuf>, engine: EngineHandle) -> FeedHandle { fn set_url(&self, url: String) }`; WS klient (tokio-tungstenite), reconnect 5 s, stav `connecting/connected/disconnected/error` → `FeedStatus`; každá zpráva → `parse_train_info_xml` → `Feed`. Každých 5 s, když WS není otevřený, čte soubor. Čistá funkce `accept_fallback(ws_got_train: bool, current_route_key: Option<&str>, feed: &ParsedFeed) -> bool` (pravidlo z `useVavisEngine.ts` `loadFallback`).

- [ ] **Step 1: Testy:** `accept_fallback(false, None, &f) == true`; `accept_fallback(true, Some("879|a,b"), &jiny_vlak) == false`; stejný klíč → true; `status != ok` při `ws_got_train` → false; integrační: lokální tokio WS server pošle fixture → engine dostane `Feed` s číslem 879; server spadne → status `disconnected` a do 5,5 s nový pokus.
- [ ] **Step 2:** FAIL. **Step 3:** implementace. **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat: feed z VAVIS.exe`

### Task 9: Hlášení „Příští stanice …, zastavíme.“

**Files:**
- Create: `src-tauri/src/announce.rs`

**Interfaces:**
- Produces: `VavisConfig::load(vavis_dir) -> VavisConfig { selected_composition, compositions, vehicles }` (z `Data\Config.xml`); `compose_zastavime(cfg: &VavisConfig, rawbank: &Path, sr70: &str, category: &str) -> Result<Vec<PathBuf>, AnnounceError>` – první jazyk z `langFolders` vybrané soupravy začínající `CZ`; znělka `Znelky/humoreska` když souprava má `Humoreska="true"` a kategorie ∈ {EC, IC, R, Ex, EIP, ECE, MPE}, jinak `Znelky/<gongType>`; pak `Slova/prististanice`, `R4/<sr70>`, `Slova/zastavime` (vše `.mp3`); `AnnounceError::MissingFile(PathBuf)` když soubor chybí. `should_auto_announce(prev_pressed: bool, now_pressed: bool, station_key: &str, already: &HashSet<String>) -> bool` (jen hrana false→true, jednou na stanici; klíč = `routeKey|index`). `Announcer::spawn(output_device: Option<String>) -> AnnouncerHandle { fn play(&self, files: Vec<PathBuf>) }` (rodio, sekvenčně; chyba zařízení → stav `error`, žádný panic). `AnnounceStatus { playing, last_error: Option<String>, last_station: Option<String> }` je ve snímku.
- Napojení v jádře: `PlayZastavime` (aktivní jen když `is_request_stop(current)` a `phase == EnRoute`) a automaticky při změně `request_pressed` podle `should_auto_announce`; zároveň `request_pressed = true` → obrazovka „Zastavíme!“.

- [ ] **Step 1: Testy** (dočasná složka s prázdnými mp3 + `Config.xml` výřez z VAVIS): souprava `Bee238` (gong, Humoreska=true, `CZ3,GB2`), kategorie `R`, sr70 `5100007` → `[CZ3/Znelky/humoreska, CZ3/Slova/prististanice, CZ3/R4/5100007, CZ3/Slova/zastavime]`; kategorie `Os` → `Znelky/gong`; chybějící `R4/999.mp3` → `MissingFile`; `should_auto_announce(false,true,"k",{})==true`, druhé volání s `k` v `already` → false, `true→true` → false; `Announcer` bez výstupního zařízení → stav s chybou, test nepanikaří.
- [ ] **Step 2:** FAIL. **Step 3:** implementace. **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat: hlášení zastavíme z RawBank`

### Task 10: Nastavení, síť, QR, HTTP server

**Files:**
- Create: `src-tauri/src/settings.rs`, `src-tauri/src/network.rs`, `src-tauri/src/server.rs`

**Interfaces:**
- Produces: `Settings { vavis_dir: Option<PathBuf>, port: u16 /*8080*/, ws_url: String, dll_path: Option<PathBuf>, gps_predict: bool, audio_device: Option<String>, lan_ip: Option<IpAddr> }` + `Settings::load()/save()` (`%APPDATA%\VavisWebExtension\settings.json`, poškozený soubor → výchozí hodnoty); `list_lan_addresses() -> Vec<LanAddr { ip, adapter, preferred: bool }>`; `pick_default_lan(addrs) -> Option<IpAddr>` (privátní IPv4 10/8, 172.16/12, 192.168/16; vynechat loopback, 169.254/16; adaptéry s názvem obsahujícím `vEthernet|VirtualBox|VMware|Hyper-V|TAP|WireGuard|Tailscale|ZeroTier` jen když nic jiného); `qr_svg(url: &str) -> String`; `bind_free_port(start: u16) -> (TcpListener, u16)` (start…start+19); `serve(listener, engine, assets)` – axum: `/` → přesměrování na `/panel`, `/obs`, `/panel` a assety z `rust-embed` (`ui/dist`), `/ws` → po připojení hned poslední snímek, pak každý nový; počet klientů → `ClientCount`.

- [ ] **Step 1: Testy:** `pick_default_lan` s [127.0.0.1, 169.254.3.4, 192.168.1.15 (Ethernet), 172.20.0.1 (vEthernet)] → 192.168.1.15; jen vEthernet → jeho IP; prázdné → None; `bind_free_port(8080)` při obsazeném 8080 vrátí 8081; `qr_svg` začíná `<svg`; axum test: `GET /obs` 200 `text/html`; WS `/ws` dostane JSON s klíčem `phase`; `Settings::load` z rozbitého JSON → výchozí s portem 8080.
- [ ] **Step 2:** FAIL. **Step 3:** implementace. **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat: server, síť a QR`

### Task 11: UI kostra, převzatý panel, stránky /obs a /panel

**Files:**
- Create: `ui/src/lib/vavis/{types,format,store,socket,actions}.ts`, `ui/src/display/*`, `ui/src/fonts/*`, `ui/src/pages/{ObsPage,PanelPage}.tsx`, router v `ui/src/main.tsx`
- Modify: `src-tauri/src/lib.rs` (spuštění jádra, DLL, feedu, serveru, Tauri příkazy)

**Interfaces:**
- Consumes: snímek z `/ws` (Task 10), příkazy (Task 5 `Action`).
- Produces: `store.ts` exportuje `useVavis` (zustand, stav = poslední snímek) a **všechny selektory, které importují soubory v `display/`** (`activeScreen`, `headerTimes`, `messageActive`, `timetableScrollInfo`, `gpsOf`, …) jako čtení z odpovídajících polí snímku. Tauri příkazy: `engine_action(action: Action)`, `search_trains(query) -> Vec<TrainSummary>`, `get_reasons() -> Vec<String>`, `get_settings()/save_settings(s)`, `network_info() -> { addresses, selected, port, obsUrl, panelUrl, qrSvg }`, `raildriver_status()`, `pick_vavis_dir()` (dialog).
- Plynulý scroll tabulky počítá prohlížeč z `activeScreen.startedAt` a `serverTime` (posun hodin klienta proti serveru).
- `/obs`: `html, body { background: transparent }`, `cursor: none`, panel 1920×1080 škálovaný `contain`. `/panel`: černé pozadí, tlačítko celé obrazovky schované po 3 s nečinnosti. Výpadek WS → drží poslední snímek, reconnect každé 2 s, malý indikátor jen na `/panel`.

- [ ] **Step 1:** Zkopírovat display komponenty + fonty, napsat zrcadlový store; `npm run build` bez chyb TypeScriptu.
- [ ] **Step 2: Ověření v prohlížeči:** `npm run tauri dev`, v okně akce `SetSource sim` + `LoadRoute 879`; ve vestavěném prohlížeči otevřít `http://localhost:8080/obs` a `/panel` ve dvou kartách → obě ukazují stejnou obrazovku, přepnou se ve stejnou chvíli (±0,5 s); screenshot porovnat s vavis2.3 (stejný vzhled).
- [ ] **Step 3: Commit** `feat(ui): panel pro OBS a zařízení`

### Task 12: Nové ovládání (design + implementace)

**Files:**
- Create: `ui/src/pages/AppPage.tsx`, `ui/src/control/*`, `ui/DESIGN.md`

**Interfaces:**
- Consumes: `useVavis`, `actions.ts`, příkazy z Task 11.
- Funkce = živý náhled panelu (stejné komponenty jako `/obs`) + všechny ovládací prvky z `vavis2.3/src/components/vavis/ControlPanel.tsx` + nové: záložka **Sdílení** (adresy OBS/síť, QR, výběr adaptéru, počet připojených, Kopírovat), **RailDriver** (cesta, stav, rychloměr, živé hodnoty, seznam řadičů), **Nastavení** (složka VAVIS, port, WebSocket URL, DLL, zvukový výstup, předvídání GPS), velké tlačítko **Zastavíme** (aktivní jen před zastávkou na znamení; ukazuje chybu hlášení).
- Kontext použití (od uživatele): ovládá se **během streamu** → rychlé akce (Zastavíme, signalizace, WC, čekání na přípoj, operativní zpráva, připnutí obrazovky) stále na očích; nastavení a sdílení schované v záložkách. Stav připojení (VAVIS.exe, DLL, zařízení) vždy viditelný v horní liště.

- [ ] **Step 1:** Použít skill `impeccable` (režim Operate) + `frontend-design`; připravit **2 náhledy rozložení** (statické HTML) a ukázat je uživateli ve vestavěném prohlížeči. **Počkat na výběr.**
- [ ] **Step 2:** Zapsat vybraný směr do `ui/DESIGN.md` (barvy, typografie, rozestupy, komponenty, pravidlo umírněnosti animací).
- [ ] **Step 3:** Implementovat ovládání (shadcn + vybrané komponenty Magic UI / Aceternity / React Bits přes `npx shadcn add`).
- [ ] **Step 4: Ověření:** v okně aplikace projít každou akci a zkontrolovat odezvu na `/obs`; `impeccable audit` a `critique` nad `AppPage`, opravit nálezy.
- [ ] **Step 5: Commit** `feat(ui): nové ovládání`

### Task 13: Sestavení, instalátor, návod, závěrečné ověření

**Files:**
- Create: `README.md` (česky: instalace, první spuštění, OBS, mobil, firewall, řešení problémů)
- Modify: `src-tauri/tauri.conf.json` (bundle NSIS, ikona)

- [ ] **Step 1:** `npm run tauri build` → vznikne `…\bundle\nsis\VAVIS Web Extension_*_x64-setup.exe` a `vavis-web-extension.exe`.
- [ ] **Step 2: Ověření** (checklist, výsledky zapsat do README → „Ověřeno“): instalace a spuštění bez Node.js; první spuštění se zeptá na složku VAVIS; Simulace 879 běží; OBS Zdroj prohlížeče `http://localhost:8080/obs` 1920×1080 ukazuje průhledné pozadí; mobil přes QR otevře `/panel` (po povolení ve Windows Firewall); s VAVIS.exe + TSC: rychlost a GPS z DLL, přepínání stanic, hlášení „zastavíme“ zazní (auto i tlačítkem) a OBS ho zachytí.
- [ ] **Step 3:** `cargo test` + `npm run build` zelené.
- [ ] **Step 4: Commit** `chore: sestavení a návod`
