# Univerzálne rozhranie

Jadro nepozná žiadny konkrétny projekt, zariadenie ani dodávateľa programu. S okolím sa stretáva iba cez prípojky.

```
zdroje programu  ->  jadro  ->  odberatelia
XMLTV, .gz          model       obrazovky Večernice
anténa (EIT)        spojenie    XMLTV pre iné prehrávače
služba IPTV         hľadanie    neutrálny JSON
miestna sieť        tituly      kalendár, pozvánka
iný program         večer       pevný súbor pre malé zariadenia
```

## Štyri druhy prípojok

| Prípojka | Čo robí | Kde je tvar |
| --- | --- | --- |
| `ZdrojProgramu` | dodá stanice a relácie za zvolené dni | `04-jadro/src/pripojky.ts` |
| `KatalogTitulov` | nájde titul v databáze a dá naň odkaz | tamže |
| `OdberatelProgramu` | premení program na to, čo potrebuje iný program | tamže |
| `Filter` | požiadavka bez jazyka; naplní ho veta, tlačidlá alebo iný program | `04-jadro/src/hladanie/filter.ts` |

Nový projekt pridá vlastnú prípojku. V jadre sa nič nemení a žiadny projekt nemá v jadre vlastnú výnimku.

## Tri spôsoby použitia

1. **Zdieľaný kód.** Web, telefóny, televízory a počítače používajú `04-jadro/index.ts`. Čo tam nie je, môže sa zmeniť.
2. **Súbor.** Program v inom jazyku číta neutrálny JSON alebo XMLTV.
3. **Vlastný kód podľa vzorov.** V `03-data/vektory` sú vstupy a presné výsledky jadra. Kto napíše jadro v inom jazyku, overí si ním, že sa správa rovnako.

## Neutrálny JSON

```json
{
  "format": "program-stanic",
  "verzia": 1,
  "stanice": [{ "id": "a", "nazov": "Javor", "krajina": "SK", "poradie": 1 }],
  "relacie": [{ "id": "1", "stanica": "a", "od": 1798308900, "do": 1798319100, "nazov": "Oceľové nebo", "druh": "film", "zanre": ["akcny"] }]
}
```

- Časy sú celé sekundy od roku 1970 (UTC).
- Povinné sú `stanica`, `od`, `do` a `nazov`. Ostatné polia opisuje `03-data/schema/program.ts`.
- `id` stanice platí iba v tomto súbore. Trvalé označenie je v `idStanice` a chýba, keď stanicu nepoznáme (`STANICE.md`).

## Označené relácie

Čo divák označil a chce odovzdať inému programu, napríklad na nahrávanie alebo pripomenutie. Príjemca nepotrebuje celý program.

```json
{
  "format": "vyber-relacii",
  "verzia": 1,
  "relacie": [{
    "stanica": "a", "idStanice": "sk.javor", "nazovStanice": "Javor", "od": 1798312500, "do": 1798316100,
    "nazov": "Doktor Hrach", "epizoda": { "seria": 2, "cast": 5, "nazov": "Nový začiatok" }, "druh": "serial"
  }]
}
```

- Povinné sú `stanica`, `od`, `do` a `nazov`. Môžu pribudnúť `idStanice`, `nazovStanice`, `epizoda`, `povodny`, `rok`, `druh`, `tmdb` a `imdb`.
- Relácie sú podľa začiatku. Rovnaká stanica a začiatok sú vo výbere raz.
- Stanicu hľadaj podľa `idStanice`, až potom podľa názvu. Relácie sa môžu prekrývať, koľko ich ide naraz, spočíta `najviacNaraz`.
- Medzi označením a potvrdením môže prejsť aj týždeň a stanica zatiaľ program posunie. `dohladaj(oznacena, stanica)` ju nájde v novšom programe: film do štyroch hodín, časť seriálu bez čísla do štyridsiatich minút. Vráti novú reláciu, `null`, keď v programe už nie je, alebo `undefined`, keď program na ten čas chýba. Zmiznutú nevyvážaj, ukáž ju divákovi.
- `zmenyProgramu(stary, novy, odkedy)` povie, ktoré filmy a seriály stanica presunula alebo vyradila. Oba programy musia byť z toho istého zdroja. `strety(vyber, inokedy, odkedy)` nájde vo výbere dvojice, ktoré idú naraz, a navrhne iné vysielanie.

Program pre počítač ukladá výber do priečinka, ktorý si divák potvrdil alebo zvolil:

- Ponúkne `Videá\Večernica\Na stiahnutie`. Keď je vo Videách práve jeden cudzí podpriečinok, v ktorom je priečinok `Na stiahnutie`, ponúkne ten. Program, ktorý relácie sťahuje, si ho teda stačí vopred vytvoriť.
- Každé uloženie je nový súbor `vyber-relacii-20261227T110501Z.json`, čas je UTC. Druhý v tej istej sekunde má na konci `-2`. Uložené súbory Večernica nemení ani nemaže.
- Súbor sa najprv píše pod menom s príponou `.nove` a premenuje sa, až keď je celý. Čítaj iba `*.json`.
- Tá istá relácia môže byť vo viacerých súboroch, spoznáš ju podľa stanice a začiatku.

## Verzie

Platí pre každý náš JSON: `program-stanic`, `vyber-relacii`, `katalog-stanic`, `dizajnove-tokeny`, `rozlozenie`, `ovladanie`, `nastavenia`.

1. Každý súbor má `format` a `verzia`. Verzia je celé číslo.
2. **Nové nepovinné pole alebo nová hodnota v zozname verziu nemení.** Čitateľ neznáme polia preskočí a neznámu hodnotu berie, ako keby chýbala.
3. **Verzia stúpne o jednu,** keď sa zmení význam, typ alebo miera poľa, keď pole zmizne alebo keď sa z nepovinného stane povinné.
4. Čitateľ odmietne súbor s vyššou verziou, než pozná, a povie to. Nižšiu verziu číta ďalej.
5. Novú verziu nejaký čas zapisujeme popri starej, aby sa iné programy stihli prispôsobiť. Každá zmena je v `ZMENY.md`.

**Skúšobné vzory** majú vlastnú verziu v `vektory/zoznam.json`:

- `verzia` stúpne, keď sa zmení alebo zmizne doterajší výsledok. Vlastné jadro treba upraviť.
- `doplnok` stúpne, keď pribudnú nové príklady a staré platia. Pri novej verzii začína od nuly.
- Stanice, dodávatelia aj relácie vo vzoroch sú vymyslené, meno skutočnej stanice v nich nie je. Skutočné mená má iba katalóg `stanice.json`.
- Pri každom súbore je odtlačok SHA-256. Podľa neho zistíš, čo sa od tvojej kópie zmenilo.

## Viac zdrojov naraz

`spojProgramy` ich spojí do jedného. Prvý zdroj má prednosť, ďalšie doplnia chýbajúce údaje, medzery a stanice.

## Mesiac dozadu

`pripojStarsie` pridá k novému programu to, čo nový nepokrýva. Archív sa delí na televízne dni od piatej do piatej (`klucDna`, `rozdelNaDni`), kam sa uloží, rozhoduje aplikácia. Zdroje mávajú minulosť najviac niekoľko dní, preto sa archív plní postupne.

## Témy a krajina výroby

- `temyRelacie` zaradí reláciu do jednej alebo viacerých tém, `forma` povie, či je to film, seriál alebo iné vysielanie.
- `krajiny` je zoznam kódov, prvý je hlavná krajina. `CS` je Československo.
- `jeProdukcia(r, 'CS', 1992)` berie aj slovenské a české diela do daného roku. Ak program krajinu neuvádza, relácia nevyhovie a aplikácia to má povedať.

## Filter

- `dni` sú posuny od dneška (0 dnes, −1 včera), `dniTyzdna` najbližšie dni v týždni; stačí jeden.
- `zacatOd` a `zacatDo` je časť dňa v minútach od polnoci, `okna` sú ďalšie časti dňa. Minúty znamenajú čas na hodinách, aj keď sa mení letný čas.
- `sito(filter, kontext)` pripraví filter raz a vráti skúšku pre relácie. `vyhovuje` je to isté pre jednu reláciu.
- Videné môže byť celý titul (`klucTitulu`) alebo jedna časť seriálu (`klucCasti`).

## Skúšobné vzory

| Súbor | Čo overuje |
| --- | --- |
| `program.json`, `poziadavky.json` | malý program s kontextom, vety, štítky a vyhovujúce relácie |
| `velky-program.json`, `velky-vysledky.json` | 539 relácií cez víkend so zmenou letného času: 89 viet, témy, krajiny, večer a jedálniček pre 255 skladieb staníc |
| `texty.json` | krajina a rok z opisu, druh a žánre z kategórií |
| `parovanie-stanic.json` | trvalé označenie staníc zo zoznamov vymyslených dodávateľov |
| `vyber.json` | označené relácie a presný súbor z nich |
| `vahy.json`, `plagaty.json`, `pohyb.json` | čo v prehľade vynikne, výber na večer, pohyb šípkami |
| `parovanie.json`, `reklamy.json`, `casova-os.json`, `temy.json`, `vecer.json`, `jedalnicek.json` | jednotlivé funkcie |

Kto si obrazovky kreslí sám, nájde farby, miery, ovládanie a nastavenia v `zobrazenie`.

Desatinné výsledky porovnávaj na štyri miesta. Vzory vyrobí `09-nastroje/vektory.mjs`; test stráži, aby sedeli s jadrom.

## Iný jazyk

Slovenčinu a češtinu rozumie `veta.ts`. Ďalší jazyk je ďalší modul, ktorý naplní ten istý `Filter`.

## Súkromie platí pre všetkých

Adresy, mená služieb, prihlásenia ani súkromné EPG sa do výstupov nezapisujú. Zdroj sa označuje písmenom.

## Odberatelia

| Odberateľ | Spôsob | Stav |
| --- | --- | --- |
| Večernica (všetky zariadenia) | zdieľaný kód | používa sa |
| Prehrávače, ktoré čítajú XMLTV | súbor | hotové |
| Malé zariadenia | vlastný kód podľa vzorov, pevný denný súbor | pripravuje sa |
