# Vydání nové verze na GitHub i s podepsanou aktualizací.
# Použití (z kořene projektu):  .\scripts\release.ps1 -Notes "Co je nového"
# Verzi předem nastav v src-tauri\tauri.conf.json, src-tauri\Cargo.toml a package.json.
param(
  [Parameter(Mandatory = $true)][string]$Notes,
  [string]$KeyPath = "$env:USERPROFILE\.tauri\vavis-updater.key",
  [string]$Repo = "MrGugucz/vavis-web-extension"
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$conf = Get-Content "src-tauri\tauri.conf.json" -Raw -Encoding utf8 | ConvertFrom-Json
$ver = $conf.version
$tag = "v$ver"
if (-not (Test-Path $KeyPath)) { throw "Chybí podpisový klíč $KeyPath – bez něj aplikace aktualizaci nepřijme." }

# 1) sestavení s podpisem
$env:TAURI_SIGNING_PRIVATE_KEY = Get-Content $KeyPath -Raw
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = ""
cmd /c "npm run tauri build 2>&1"  # přes cmd: PowerShell 5.1 by výpisy na stderr bral jako chybu
if ($LASTEXITCODE -ne 0) { throw "Sestavení selhalo." }

# 2) soubory (GitHub mění mezery v názvu na tečky – rovnou pojmenujeme s tečkami)
$nsis = "src-tauri\target\release\bundle\nsis"
$src = Join-Path $nsis "VAVIS Web Extension_${ver}_x64-setup.exe"
$asset = "VAVIS.Web.Extension_${ver}_x64-setup.exe"
$out = Join-Path $nsis "upload"
New-Item -ItemType Directory -Force $out | Out-Null
Copy-Item $src (Join-Path $out $asset) -Force
$sig = (Get-Content "$src.sig" -Raw).Trim()

# 3) latest.json – podle něj aplikace pozná novou verzi
$latest = [ordered]@{
  version   = $ver
  notes     = $Notes
  pub_date  = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
  platforms = [ordered]@{
    "windows-x86_64" = [ordered]@{
      signature = $sig
      url       = "https://github.com/$Repo/releases/download/$tag/$asset"
    }
  }
}
$latestPath = Join-Path $out "latest.json"
[IO.File]::WriteAllText((Resolve-Path $out).Path + "\latest.json", ($latest | ConvertTo-Json -Depth 5), [Text.UTF8Encoding]::new($false))

# 4) vydání na GitHubu
$gh = "C:\Program Files\GitHub CLI\gh.exe"
$body = "$Notes`n`n**Stažení:** ``$asset`` níže. Kdo má verzi 0.1.2 nebo novější, dostane nabídku aktualizace přímo v aplikaci."
$ErrorActionPreference = "Continue"
& $gh release create $tag (Join-Path $out $asset) $latestPath --repo $Repo --target main --title "VAVIS Web Extension $ver" --notes $body --latest
if ($LASTEXITCODE -ne 0) { throw "Vydání na GitHubu selhalo." }
Write-Host "Hotovo: https://github.com/$Repo/releases/tag/$tag"
