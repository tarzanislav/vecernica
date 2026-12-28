#Requires -Version 5.1
# SPDX-License-Identifier: Apache-2.0
# Overí, že kľúč z vytvor-kluce.ps1 vie prečítať aj nástroj, ktorý na GitHube podpisuje vydanie.
# Kľúč vznikne iba v pamäti a po skúške zmizne. Zo skriptu sa berie iba funkcia, okná sa neotvoria.
Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Core
$strom = [Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'vytvor-kluce.ps1'), [ref] $null, [ref] $null)
$funkcia = $strom.Find({ param($x) $x -is [Management.Automation.Language.FunctionDefinitionAst] -and $x.Name -eq 'NovyKluc' }, $true)
. ([ScriptBlock]::Create($funkcia.Extent.Text))
$kluc = NovyKluc
$env:PODPISOVY_KLUC = $kluc.Tajny
$env:VEREJNY = $kluc.Verejny
node -e "import('./09-nastroje/podpis-vydania.mjs').then((m) => { const k = m.sukromnyKluc(process.env.PODPISOVY_KLUC); if (m.verejnyKluc(k) !== process.env.VEREJNY) throw new Error('Verejna cast nesedi.'); m.podpis(k, 'skuska'); console.log('Kluc z Windows podpisuje spravne.'); })"
if ($LASTEXITCODE -ne 0) { throw 'Podpisovy nastroj kluc neprecital.' }
