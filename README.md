# VAVIS Web Extension

Informační panel ČD VAVIS pro **Train Simulator Classic** – samostatná aplikace pro Windows.
Ukazuje stejný panel jako ve vlaku a posílá ho:

- do **OBS** (Zdroj prohlížeče, průhledné pozadí),
- na **mobil nebo tablet** v domácí síti (přes QR kód),
- do vlastního okna aplikace, odkud vše ovládáš během streamu.

Hlavním „mozkem“ zůstává **VAVIS.exe** – aplikace si od něj bere data o vlaku a z `RailDriver64.dll`
rychlost a polohu GPS. Do souborů VAVIS nic nezapisuje.

## Instalace

1. Spusť `VAVIS Web Extension_0.1.0_x64-setup.exe` a projdi průvodce.
   Instaluje se jen pro tvého uživatele, není potřeba Node.js ani nic dalšího.
2. Při prvním spuštění aplikace najde složku `VAVIS` sama, pokud leží vedle ní.
   Jinak ji vyber v **Nastavení → Složka VAVIS**.

## První spuštění

1. Spusť **VAVIS.exe** a **Train Simulator Classic** (nebo jen aplikaci – umí i režim Simulace).
2. V aplikaci v pohledu **Jízda** vyhledej vlak (např. `879`) a načti ho.
3. Spodní dok má zkratky **F1–F6** (fungují, když je okno aplikace aktivní).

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

## Řešení problémů

| Co se děje | Co zkusit |
|---|---|
| Rychlost a GPS se neukazují | Pohled **RailDriver**: je DLL nalezena? Běží hra s vlakem? Případně vyber `RailDriver64.dll` ručně. |
| Panel neukazuje vlak z VAVIS | Běží VAVIS.exe? V **Nastavení** zkontroluj adresu WebSocketu (výchozí `ws://localhost:5000/ws`). |
| Hlášení nehraje | V **Nastavení** vyber správný zvukový výstup. Chybí-li mp3 pro stanici, aplikace to ukáže v liště. |
| Port 8080 je obsazený | Aplikace sama vezme další volný (8081–8099). Skutečnou adresu ukazuje pohled **Sdílení**. |
| Mobil se nepřipojí | Stejná Wi-Fi, povolený firewall, správně vybraný adaptér v **Sdílení**. |

Nastavení se ukládá do `%APPDATA%\VavisWebExtension\settings.json`.

## Ověřeno

- Automatické testy: `cargo test` (60 testů) a `npm run build` – zelené.
- Sestavená aplikace (bez Node.js) odpovídá na `/obs` i `/panel`.
- Vyzkoušeno uživatelem ve vývojové verzi: panel, ovládání a hlášení „zastavíme“ (po opravě kvality zvuku zní čistě).
- **Zatím neověřeno:** samotná instalace z instalátoru na čistém počítači, zachycení v OBS a připojení mobilu přes firewall.

## Pro vývojáře

```powershell
npm install; npm --prefix ui install
npm run tauri dev      # vývojová verze
npm run tauri build    # instalátor v src-tauri\target\release\bundle\nsis\
cd src-tauri; cargo test
```
