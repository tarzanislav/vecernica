# 04 Jadro

Spoločná logika v TypeScripte. Nemá obrazovku, sieť ani súbory, nemá cudzie knižnice a nepozná žiadny konkrétny projekt. Beží rovnako na každom zariadení.

Iné projekty používajú iba `index.ts`. Ako sa pripojiť, opisuje `../03-data/ROZHRANIE.md`.

- `src/pripojky.ts`: zdroje, odberatelia, spojenie viacerých zdrojov, neutrálny JSON
- `src/program`: XMLTV, stanice a ich skupiny, párovanie titulov, odhad reklám, odkazy
- `src/program/temy.ts`, `krajiny.ts`, `archiv.ts`: témy, krajina výroby, mesiac dozadu
- `src/vecer/jedalnicek.ts`: TV jedálniček na deň alebo týždeň
- `src/program/pokrytie.ts`: koľko relácií má krajinu, rok, žáner a hodnotenie
- `src/hladanie`: neutrálny filter, slovenská a česká veta, slovník žánrov
- `src/program/m3u.ts`: ktoré stanice divák má, bez adries a hesiel
- `src/zdroje/stranky.ts`: program z verejných stránok staníc
- `src/zdroje`: Histra a TMDB (sieť dodá okolie)
- `src/vecer`: skladanie večera, pozvánka, kalendár
- `src/cas`: časová os
- `test`: testy vrátane kontroly, že jadro ostalo nezávislé
