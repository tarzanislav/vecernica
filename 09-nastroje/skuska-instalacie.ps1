# SPDX-License-Identifier: Apache-2.0
# Vyskúša hotový inštalátor na čistom počítači: nainštaluje, spustí, odfotí obrazovku, preinštaluje
# cestou aktualizácie a odinštaluje. Určené pre GitHub, doma by odstránilo tvoju Večernicu.
param([Parameter(Mandatory = $true)] [string] $Instalator)
$ErrorActionPreference = 'Stop'
if (-not $env:GITHUB_ACTIONS) { throw 'Tento skript patrí iba na GitHub.' }

$priecinok = Join-Path $env:LOCALAPPDATA 'Večernica'
$program = Join-Path $priecinok 'Vecernica.exe'

function CakajNaOkno([string] $kedy) {
    for ($i = 0; $i -lt 40; $i++) {
        $p = Get-Process Vecernica -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -eq 'Večernica' }
        if ($p) { return $p }
        Start-Sleep 1
    }
    throw "Okno Večernice sa neobjavilo ($kedy)."
}

function Spusti([string[]] $parametre, [string] $co) {
    $p = Start-Process $Instalator $parametre -PassThru
    if (-not $p.WaitForExit(120000)) { $p.Kill(); throw "$co trvá pridlho." }
    if ($p.ExitCode -ne 0) { throw "$co sa skončila kódom $($p.ExitCode)." }
}

Spusti @('/S') 'Inštalácia'
if (-not (Test-Path $program)) { throw 'Po inštalácii chýba program.' }
foreach ($l in 'LICENSE.txt', 'NOTICE.txt', 'LICENCIE-TRETICH-STRAN.md', 'LICENCIE-KNIZNIC.txt') {
    if (-not (Test-Path (Join-Path $priecinok "licencie\$l"))) { throw "Chýba licencia $l." }
}

# Skúška nemá zaťažovať stránky staníc, preto program na internet nepustí.
New-NetFirewallRule -DisplayName 'Vecernica skuska' -Direction Outbound -Program $program -Action Block | Out-Null

Start-Process $program
$prve = CakajNaOkno 'prvé spustenie'
Start-Sleep 8
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$b = [Windows.Forms.Screen]::PrimaryScreen.Bounds
$o = New-Object Drawing.Bitmap $b.Width, $b.Height
[Drawing.Graphics]::FromImage($o).CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size)
$o.Save((Join-Path $PWD 'obrazovka.png'))

# Druhé spustenie iba ukáže otvorené okno.
Start-Process $program
Start-Sleep 3
if (@(Get-Process Vecernica).Count -ne 1) { throw 'Večernica beží dvakrát.' }

# Tak ju spúšťa samotný program pri aktualizácii.
Spusti @('/P', '/UPDATE', '/R') 'Aktualizácia'
$druhe = CakajNaOkno 'po aktualizácii'
if ($druhe.Id -eq $prve.Id) { throw 'Po aktualizácii beží ešte stará verzia.' }

$druhe | Stop-Process
Start-Sleep 2
Start-Process (Join-Path $priecinok 'uninstall.exe') '/S' -Wait
for ($i = 0; $i -lt 20 -and (Test-Path $program); $i++) { Start-Sleep 1 }
if (Test-Path $program) { throw 'Po odinštalovaní ostal program v počítači.' }
'Inštalácia, spustenie, aktualizácia aj odinštalovanie fungujú.'
