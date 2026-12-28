#Requires -Version 5.1
# SPDX-License-Identifier: Apache-2.0
<#
Vytvorí dva podpisové kľúče Večernice, hlavný a záložný. Spúšťa sa iba raz.

  Hlavný   vložíš do nastavení GitHubu, tam ho už nikto neprečíta, ani ty. Podpisuje vydania.
  Záložný  uloží sa na USB kľúč. Použije sa, iba keby sa hlavný stratil.

Do repozitára patria iba dva verejné riadky, tie tajné nie sú. Skript nič neposiela ani nesťahuje.
Spustenie: pravým tlačidlom na súbor, Spustiť v programe PowerShell.
#>
Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Core, System.Windows.Forms

function NovyKluc {
    $p = New-Object Security.Cryptography.CngKeyCreationParameters
    $p.ExportPolicy = [Security.Cryptography.CngExportPolicies]::AllowPlaintextExport
    # Bez názvu: kľúč existuje iba v pamäti, Windows ho nikam neuložia.
    $k = [Security.Cryptography.CngKey]::Create([Security.Cryptography.CngAlgorithm]::ECDsaP256, $null, $p)
    try {
        # Pred súradnicami X a Y je osem bajtov hlavičky.
        $bod = $k.Export([Security.Cryptography.CngKeyBlobFormat]::EccPublicBlob) | Select-Object -Skip 8
        [pscustomobject]@{
            Verejny = ([BitConverter]::ToString([byte[]] $bod) -replace '-').ToLowerInvariant()
            Tajny   = [Convert]::ToBase64String($k.Export([Security.Cryptography.CngKeyBlobFormat]::Pkcs8PrivateBlob))
        }
    } finally { $k.Dispose() }
}

try {
    ''
    'VECERNICA: podpisove kluce'
    ''
    $okno = New-Object Windows.Forms.FolderBrowserDialog
    $okno.Description = 'Vyber USB kľúč, na ktorý sa uloží záložný kľúč'
    if ($okno.ShowDialog() -ne [Windows.Forms.DialogResult]::OK) { throw 'Nič sa nevytvorilo.' }
    $subor = Join-Path $okno.SelectedPath 'Vecernica-zalozny-kluc.txt'
    if (Test-Path -LiteralPath $subor) { throw "Na USB už záložný kľúč je ($subor). Nový by ten starý znehodnotil." }

    $hlavny = NovyKluc
    $zalozny = NovyKluc
    [IO.File]::WriteAllText($subor, $zalozny.Tajny)

    $verejne = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Vecernica-verejne-kluce.txt'
    [IO.File]::WriteAllText($verejne, "hlavny: $($hlavny.Verejny)`r`nzalozny: $($zalozny.Verejny)`r`n")

    [Windows.Forms.Clipboard]::SetText($hlavny.Tajny)
    '1. Hlavny kluc je teraz v schranke. Na GitHube ho vloz (Ctrl+V) ako hodnotu tajomstva PODPISOVY_KLUC.'
    $null = Read-Host '   Ked je ulozeny, stlac Enter a schranka sa vymaze'
    [Windows.Forms.Clipboard]::Clear()
    ''
    "2. Zalozny kluc je na USB: $subor"
    '   Odloz ho mimo pocitaca a nikomu ho neposielaj.'
    ''
    "3. Verejne kluce su na ploche: $verejne"
    '   Tieto dva riadky tajne nie su, posli ich do projektu.'
} catch {
    Write-Warning $_.Exception.Message
}
''
$null = Read-Host 'Hotovo. Okno zatvoris klavesom Enter'
