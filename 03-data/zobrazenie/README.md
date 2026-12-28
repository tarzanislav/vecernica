# Podklady na vlastné vykreslenie

Pre zariadenia a programy, ktoré si obrazovky kreslia samy. Všetko je vyčítané z hotovej aplikácie a testy strážia, aby to s ňou sedelo.

| Súbor | Obsah | Vyrobí ho |
| --- | --- | --- |
| `tokeny.json` | farby deviatich tém pre deň a noc, farby a značky druhov (vizáž má vlastné vo svojom poli `druhy`, inak platia spoločné), písmo, odstupy, zaoblenia, veľkosti | `09-nastroje/zobrazenie.mjs` |
| `rozlozenie.json` | namerané miery šiestich zobrazení a troch okien na 1280 × 720 a 1920 × 1080, stavy prvkov, obsah políčka podľa šírky | `09-nastroje/rozlozenie.mjs` |
| `ovladanie.json` | klávesy a tlačidlá ovládača, akcie a pravidlá pohybu | `09-nastroje/zobrazenie.mjs` |
| `nastavenia.json` | všetko, čo si divák môže zmeniť, s predvolenou hodnotou | `09-nastroje/zobrazenie.mjs` |

Kresby sú v `02-dizajn/kresby`, každá v jednom SVG so štyrmi úlohami farieb.

## Mierka

Základ je 1280 × 720. Na 1920 × 1080 je všetko presne 1,5-krát väčšie, iné rozloženie nie je. Voľba Veľkosť písma zväčší celú obrazovku ešte 1,14 alebo 1,3-krát. Okraj obrazovky je 32 bodov.

## Šesť zobrazení

Hore je vždy hlavička s kartami zobrazení a jedným riadkom na požiadavku. Pod ňou je riadok dní a riadok skupín staníc, potom obsah.

| Zobrazenie | Usporiadanie | Čo sa posúva |
| --- | --- | --- |
| Teraz (`teraz`) | plagáty večera, potom karty staníc po troch vedľa seba: čo beží a dve ďalšie relácie | stránka zvisle |
| Prehľad (`sosovka`) | plagáty večera, časová os, riadok na stanicu; naraz 2, 4, 6 hodín alebo celý deň | čas vodorovne, stanice zvisle |
| Stĺpce (`stlpce`) | stĺpec na stanicu, vľavo zvislý nápis časti dňa | tabuľka oboma smermi, hlavičky ostávajú |
| Témy (`temy`) | register tém, pod ním tri stĺpce tém, v každej najviac osem titulov | stránka zvisle |
| Zoznam (`zoznam`) | Práve beží a potom každá hodina, relácie v dvoch stĺpcoch, film iba raz s ďalšími časmi | stránka zvisle |
| Jedálniček (`vecer`) | chod vľavo, relácia, dôvod výberu, vpravo výmena | stránka zvisle |

Čo je v ktorom zobrazení výrazné, počíta jadro. Kto má vlastné jadro, overí si ho vzormi vo `vektory`: `vahy.json` (váha relácie), `plagaty.json` (výber na večer), `pohyb.json` (šípky), `casova-os.json`, `temy.json`, `jedalnicek.json`, `vecer.json`.

## Stavy prvku

| Stav | Ako vyzerá |
| --- | --- |
| zameraný | rám 4 body farbou `akcent`, od prvku 2 body; v hlavičke farbou `hviezda` |
| označený | rám 3 body dnu farbou `text` a fajka v krúžku vpravo hore |
| zameraný aj označený | oba rámy naraz |
| videný | prečiarknutý názov, váha o stupeň nižšia |
| chcený | ★ pred názvom v Prehľade, váha o stupeň vyššia |
| práve beží | pásik priebehu 4 body; v Prehľade čiara teraz cez riadky |
| skončený | priehľadnosť 0,78 |
| nevyhovuje požiadavke | priehľadnosť 0,56, v Prehľade bez plochy a tichým písmom |
| zvolené tlačidlo | plocha `zvolene`, text `naZvolenom` |

Žiadny stav nestojí iba na farbe. Presné hodnoty sú v `rozlozenie.json`.

## Označené relácie

Divák označí viac relácií a odovzdá ich inému programu ako súbor `vyber-relacii` (`03-data/ROZHRANIE.md`). Označuje sa cez všetky dni aj zobrazenia posuvníkmi hore, tam je aj tlačidlo na potvrdenie a počet označených. Označené prežije zatvorenie programu. Keď stanica reláciu posunie, nájde ju `dohladaj`. Okno upozorní, keď niektoré idú naraz alebo keď relácia z programu zmizla.
