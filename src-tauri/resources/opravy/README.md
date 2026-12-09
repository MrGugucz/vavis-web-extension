# Opravené soubory VAVIS

Sem patří opravené soubory, které aplikace umí nahrát do složky VAVIS (pohled **Opravy**):

- `TimeTable.xml` – nahradí `<VAVIS>\Data\TimeTable.xml`
- `Config.xml` – nahradí `<VAVIS>\Data\Config.xml`

Název souboru musí přesně odpovídat. Složka se při sestavení přibalí do instalace jako `opravy\`
(`bundle.resources` v `tauri.conf.json`). Když tu soubor není, oprava jde pořád udělat ručně
tlačítkem „Vybrat soubor…“. Podrobnosti v `docs/opravy.md`.
