# Licencie tretích strán

## V hotovom programe

| Súčasť | Autor | Licencia |
| --- | --- | --- |
| písmo Sofia Sans a Sofia Sans Condensed 6.0.0 (balíky `@fontsource-variable`) | Copyright 2019 The Sofia Sans Project Authors | SIL OFL 1.1, text v `licencie/OFL-1.1-Sofia-Sans.txt` |
| písma vizáží Grenze Gotisch, Cinzel a EB Garamond 6.0.x (balíky `@fontsource-variable`) | Copyright 2020 The Grenze Gotisch Project Authors, Copyright 2020 The Cinzel Project Authors, Copyright 2017 The EB Garamond Project Authors | SIL OFL 1.1, rovnaký text ako vyššie |
| meniny a sviatky, `03-data/meniny.json` | autori slovenskej a českej Wikipédie, články jednotlivých dní roka od [1. január](https://sk.wikipedia.org/wiki/1._január) po [31. december](https://sk.wikipedia.org/wiki/31._december) a od [1. leden](https://cs.wikipedia.org/wiki/1._leden) po [31. prosinec](https://cs.wikipedia.org/wiki/31._prosinec), prevzaté v decembri 2026; mená a sviatky vybrané z textu a zapísané do JSON | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.sk); súbor ostáva pod touto licenciou |
| obce Slovenska a Česka, `03-data/obce.tsv` | prispievatelia Wikidata | CC0 1.0 |
| ikony počasia `02-dizajn/obrazy/pocasie.webp` a rozdelenie kódov počasia v `04-jadro/src/cas/pocasie.ts` | Copyright 2026 tarzanislav, prevzaté z iného projektu autora; 29 ikon zmenšených a spojených do jedného obrazu, tabuľka prepísaná | Apache-2.0 |

Predpoveď počasia program neobsahuje. Keď si divák zvolí obec, číta ju zo služby [Open-Meteo](https://open-meteo.com/), údaje sú pod licenciou CC BY 4.0 a program pri nich zdroj uvádza. Služba je zadarmo iba na nekomerčné použitie.

Písma nie sú uložené v tomto repozitári. Pri zostavení sa vložia do programu aj s textom licencie. Okrem neho sú v programe iba krátke pomocné funkcie, ktoré pri zostavení pridáva esbuild (MIT).

## Kresby

Kresby a ikony v `02-dizajn/kresby`, obrazy v `02-dizajn/obrazy`, maľby vizáží v `02-dizajn/malby`, ikona programu a obraz inštalátora v `06-aplikacie/pocitac/okno` vznikli podľa zadania autora s pomocou nástroja umelej inteligencie a boli upravené pre program. Šíria sa spolu s ním pod Apache-2.0. Ikony, obrazy a rámy vizáží v `02-dizajn/vizaze` vznikli rovnako, priamo pre tento program a podľa žiadnej konkrétnej predlohy.

## Navyše v programe pre počítač

| Súčasť | Autor | Licencia |
| --- | --- | --- |
| dvojitý podpis vydaní, `06-aplikacie/pocitac/podpis/src` | Copyright 2026 tarzanislav, prevzaté z iného projektu autora; skrátené na P-384 a SLH-DSA, upravené testy, kontext a názvy | Apache-2.0 |
| prenos medzi počítačmi, `06-aplikacie/pocitac/zdroj/src/vymena` (kód domácnosti, šifrovaný obal, zosúladenie so službou, skúšky) a vzory `zdroj/testy/vymena-sifrovanie.json` | Copyright 2026 tarzanislav, prevzaté z iného projektu autora; prepísané na JSON knižnice serde a šifry systému Windows, skrátené vzory, upravené skúšky a názvy | Apache-2.0 |
| Tauri a knižnice jazyka Rust, na ktorých stojí okno programu | jednotliví autori | najmä MIT a Apache-2.0, niektoré MPL-2.0 |
| zavádzač WebView2 | Copyright Microsoft Corporation | BSD, text v `licencie/BSD-WebView2-SDK.txt` |

Úplný zoznam knižníc s verziami, adresami zdrojového kódu a textami licencií vytvorí `09-nastroje/licencie-kniznic.mjs`. Inštalátor ho uloží vedľa programu do priečinka `licencie`. Knižnica s inou než dovolenou licenciou zostavenie zastaví.

Samotné zobrazovanie stránok (WebView2 Runtime) je súčasťou Windows. Ak v počítači chýba, inštalátor ho stiahne od Microsoftu.

## Iba na vývoj

Do programu sa nevkladajú, stiahne ich `npm install`.

| Súčasť | Licencia |
| --- | --- |
| esbuild | MIT |
| TypeScript | Apache-2.0 |
| Tauri CLI | MIT alebo Apache-2.0 |
