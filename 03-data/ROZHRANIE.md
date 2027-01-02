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

### Stav odovzdaných relácií

Program, ktorý si výber prevzal, môže do toho istého priečinka písať súbor `stav-relacii.json` a Večernica pri relácii ukáže, čo sa s ňou deje. Kým súbor nie je, neukáže nič. **Súbor píše iba ten program, Večernica ho nikdy nemení, nevytvára ani nemaže.**

```json
{
  "format": "stav-relacii",
  "verzia": 1,
  "kedy": 1798456000,
  "relacie": [{
    "stanica": "a", "idStanice": "sk.javor", "od": 1798312500, "do": 1798316100,
    "nazov": "Doktor Hrach", "stav": "stahuje", "podiel": 0.42
  }]
}
```

- `stanica`, `idStanice`, `od`, `do` a `nazov` sú presne také, aké prišli vo výbere. Stav sa k relácii páruje podľa stanice a začiatku, času v sekundách UTC. Povinné sú všetky okrem `idStanice`.
- `kedy` je čas zápisu, Večernica ho ukáže ako „naposledy hlásené“.

| `stav` | Význam | Čo ukáže Večernica |
| --- | --- | --- |
| `caka` | relácia ešte neskončila | čaká na stiahnutie |
| `pripravene` | je vo fronte, spustí ju človek | pripravené na stiahnutie |
| `stahuje` | sťahuje sa, `podiel` je 0 až 1 | sťahuje sa 42 % |
| `hotove` | je stiahnutá | stiahnuté |
| `nejde` | nedá sa, `dovod` je hotová veta pre človeka | nedá sa stiahnuť a dôvod |

- Záznam s neznámym stavom sa berie, ako keby chýbal. Keď je relácia v súbore dvakrát, platí posledný záznam. Dôvod dlhší než 200 znakov sa skráti.
- Zapisuje sa vždy celý súbor, najprv pod menom s príponou `.nove`. Číta sa raz za minútu, najviac 1 MB. Záznam má zmiznúť 30 dní po skončení relácie.
- Cesty k súborom, adresy ani mená poskytovateľov v súbore nesmú byť.

## Moje stanice vo viacerých programoch

Vlastný výber staníc v poradí diváka, rovnaký vo všetkých programoch na počítači. Programy si ho odovzdajú v tom istom priečinku ako označené relácie. Každý píše iba svoj súbor `moje-stanice-<program>.json`, Večernica `moje-stanice-vecernica.json`. **Cudzí súbor nikto nemení ani nemaže.**

```json
{
  "format": "moje-stanice",
  "verzia": 1,
  "zmenene": 1798460000,
  "stanice": [{ "stanica": "a", "idStanice": "sk.javor", "nazovStanice": "Javor" }]
}
```

- Poradie v poli je poradie staníc. Povinné sú `zmenene`, `stanice` a v každom zázname `stanica` a `nazovStanice`. `idStanice` je tam, keď je známe.
- `stanica` je označenie v programe, ktorý súbor zapísal. Inde neplatí a stanica sa podľa neho nehľadá.
- `zmenene` je čas poslednej zmeny, ktorú urobil človek, sekundy UTC. Kým zoznam nemenil, je 0. Pri novej zmene sa zapíše väčšie z dvoch čísel: terajší čas, alebo doterajšie `zmenene` plus jedna. Zmena je tak vždy novšia, aj keď sa hodiny líšia.

Ktorý zoznam platí (`ktoreStanicePlatia`):

1. Platí ten s väčším `zmenene`, aj keď je prázdny. Program ho prevezme celý a zapamätá si to isté `zmenene`. Prevzatie nie je zmena človeka, preto sa programy neprepisujú dookola.
2. Pri rovnakom `zmenene` prevezme prázdny zoznam neprázdny. Inak ostane všetko tak.
3. Zoznam, ktorý človek zostavil skôr, než sa programy spojili, má `zmenene` 0. Taký sa neprepíše, zoznamy sa spoja (`spojMojeStanice`): najprv stanice z Večernice v jej poradí, za nimi tie, ktoré boli len v druhom programe. Keď je výsledok iný než zoznam druhého programu, `zmenene` je väčšie z oboch plus jedna, inak platí čas druhého programu.

Čo k tomu treba dodržať:

- Stanica sa hľadá podľa `idStanice`, potom podľa názvu. Jedna sa použije raz. Druhý záznam tej istej stanice, napríklad HD a SD, a stanica, ktorú program nemá, čakajú na svojom mieste a v jeho súbore sa vrátia bez zmeny.
- Poškodený súbor nie je prázdny zoznam. Keď chýba pole `stanice`, zlé je `zmenene` alebo sa nedá prečítať ani jeden záznam, súbor sa preskočí.
- Pred prevzatím si program doterajší zoznam odloží, aby sa dal vrátiť.
- Zapisuje sa celý súbor, najprv s príponou `.nove`, najviac 1 MB. Zmenu ukáže čas a veľkosť samotného súboru, stačí ich pozrieť raz za sekundu. Čas priečinka sa na niektorých diskoch nemení.
- Adresy, účty, heslá ani mená poskytovateľov v súbore nesmú byť.

Večernica zoznamy zosúlaďuje, až keď divák priečinok potvrdil, a dá sa to vypnúť v Nastaveniach.

## Stav titulov vo viacerých programoch

Čo človek videl, rozpozeral, stiahol a čo chce vidieť. Každý program píše v tom istom priečinku iba svoj súbor `stav-titulov-<program>.json`, najviac 5 000 titulov. Vymyslené príklady sú v `vektory/stav-titulov.json`.

```json
{
  "format": "stav-titulov", "verzia": 1, "zariadenie": "k7m2q9xd", "program": "vecernica",
  "tituly": [{
    "druh": "film", "tmdb": "movie/990000001", "klucTitulu": "lipovy med|2012", "nazov": "Lipový med", "rok": 2012,
    "stiahnute": { "ano": true, "zmenene": 1798390800 }, "pozrete": { "ano": true, "zmenene": 1798477200 }
  }]
}
```

- `zariadenie` je osem náhodných znakov `a-z0-9`, jeden program na jednom počítači. Vznikne raz a nikdy to nie je názov počítača. Nepovinne môže byť aj v ostatných súboroch v priečinku.
- Titul má aspoň jedno z polí `tmdb` (`movie/603`, `tv/1396`), `imdb` a `klucTitulu`. `klucTitulu` je pôvodný názov, inak `nazov`, malými písmenami bez diakritiky a interpunkcie, a za `|` rok. Píše sa vždy, keď je známy názov, aj pri známom čísle. Pri jednej časti seriálu je aj `klucCasti`, napríklad `dolina vetrov|2019#1x2`.
- `druh` (`film` alebo `serial`), `nazov`, `povodny`, `rok`, `seria` a `cast` sa píšu, keď sú známe.
- `stiahnute`, `pozrete` a `chcem` majú `ano` a `zmenene`. `rozpozerane` má `podiel` od 0 do 1, `zmenene` a nepovinne `dlzka` v sekundách.
- Zrušenie je `"ano": false` alebo `"podiel": 0` s novým časom a časom sa nemaže. Až nad strop sa vynechajú najstaršie zrušené, ktoré nie sú v zozname z databázy titulov.
- `zmenene` 1 znamená, že titul bol označený skôr, než sa čas začal zapisovať. Každá neskoršia zmena ho prebije a dátum sa neukazuje.

Ktoré záznamy sú ten istý titul (`spojTituly`). Séria a časť musia byť vždy rovnaké:

1. Rovnaké `tmdb`.
2. Záznamy bez `tmdb` sa spoja medzi sebou podľa `imdb` a pridajú k titulu s tým istým `imdb`.
3. Záznamy bez oboch čísel sa spoja medzi sebou podľa názvu, roku a druhu a pridajú k titulu s číslom. Stačí spoločný `nazov`, `povodny` alebo názov z `klucTitulu`, aj cez tretí záznam. Bez roku sa podľa názvu nespája.
4. Záznamy bez známeho druhu idú rovnako, ale až nakoniec. Druh je podľa `tmdb`, záznam s číslom časti je seriál, inak platí `druh`.

Skupina sa k inému titulu pridá, iba keď sedí práve jeden. Výsledok nezávisí od poradia súborov.

Ktorý stav platí: väčšie `zmenene`, pri každom stave zvlášť. Pri rovnakom čase abecedne väčšie `zariadenie`, pri rovnakom zariadení `"ano": true` a väčší `podiel`. `stiahnute` sa nespája, platí pre zariadenie, ktoré ho zapísalo. Čo je v priečinku, je v tomto počítači.

- Zmena človeka má prednosť pred zoznamom z databázy titulov.
- Chybný stav alebo titul sa preskočí, zvyšok súboru platí. Pri vyššej verzii alebo poškodenom súbore platí posledný dobrý stav toho zariadenia.
- Keď cudzí súbor zmizne, program si jeho `pozrete`, `rozpozerane` a `chcem` nechá a zapíše ich do svojho súboru s pôvodným časom.

## Odporúčania

Čo program navrhuje pozrieť, aby to vedel ukázať aj iný program. Každá zostava má jeden súbor `odporucania-<zostava>-<program>.json`. **Odporúčanie nikdy nie je povel na stiahnutie,** preto pred použitím vždy over `format`.

| Pole | Význam |
| --- | --- |
| `vytvorene` | sekundy UTC; pri tej istej zostave platí novší súbor |
| `platiDo` | nepovinné; keď chýba, platí do konca poslednej relácie |
| `zostava` | `plagaty`, `jedalnicek` alebo `tyzden`; neznáma sa neukáže |
| `relacie` | najviac 200, tvar ako vo výbere; prázdne pole zruší doterajšie odporúčania tej istej zostavy |

Relácia môže mať navyše `poradie` (1 je najdôležitejšia, bez poradia ide nakoniec), `chod` v jedálničku a `preco`: `chcem`, `pripnute`, `hodnotenie`, `premiera`, `nazivo`, `prehlad` (správy v obvyklom čase) alebo `cas` (hodí sa časom a druhom). Pri neznámom kóde relácia ostane. Opis, obrázok ani hodnotenie sa neposielajú.

Večernica píše `stav-titulov-vecernica.json` (pozreté a chcem) a tri súbory `odporucania-<zostava>-vecernica.json`. Stav titulov aj číta, cudzie odporúčania zatiaľ neukazuje. Keď pri časti seriálu nepozná sériu, pole `seria` vynechá.

Vo všetkých spoločných súboroch je `zmenene`, `vytvorene` alebo `kedy` viac ako deň v budúcnosti chyba. Časov `od`, `do` a `platiDo` sa to netýka.

## Na iný počítač toho istého človeka

Tie isté tri formáty (`stav-titulov`, `moje-stanice`, `odporucania`) môžu ísť aj na iný počítač. Ako sa zašifrujú a prenesú, je vecou programu. Jadro strážia tieto pravidlá (`04-jadro/src/program/preWeb.ts`):

- Každý záznam má povinné `zariadenie`. Stanica má `idStanice`, `stanica` je tá istá hodnota a `nazovStanice` je názov z verejného katalógu. Stanica bez trvalého označenia sa neposiela.
- `davkyTitulov`: v jednom zázname je najviac 250 titulov a 92 KiB. Zmena titulu zmení iba jeho dávku.
- `mojeStanicePreWeb`: každá stanica raz. Program zoznam pošle, až keď prečítal, čo je na iných počítačoch. Prázdny pošle, iba keď v spoločnom zozname už nejaká stanica bola; inak by druhému počítaču stanice vymazal.
- `zosuladStanice`: platí väčšie `zmenene`, pri rovnakom menšie `zariadenie`. Kým spoločný zoznam nebol (`prvyRaz`), zoznamy sa spoja, aj keď majú čas, a nič sa nestratí. Stanice, ktoré sa poslať nedajú, si príjemca nechá na ich mieste. Zoznamy zostavené pred prvým spojením (`zmenene` 0) sa spoja a výsledok má `zmenene` aspoň 1, aby sa pri ďalšej zmene nespájali znova. Prázdny zoznam so `zmenene` 0 nikdy nič nevymaže.
- `chybajuceStavy`: keď záznam zmizne, pozreté, rozpozerané a chcem si program nechá a píše ich za zaniknuté zariadenie ďalej s pôvodným časom. Stiahnuté sa nepreberá.
- `zariadenie` je jeden program na jednom počítači. Keď ho po skopírovaní disku používajú dva, program si dá nové.

### Testovací režim

Program v testovacom režime pracuje iba s vymyslenými údajmi a skutočné ani nečíta. Aby sa dva programy dali porovnať pohľadom a testovacie údaje sa nikdy nedostali medzi skutočné, platí v oboch to isté:

- **Program je daný dňom.** Stanice `s` = 0 až 5: `sk.jednotka`, `sk.dvojka`, `sk.joj`, `sk.ta3`, `cz.ct1`, `cz.ct2`, názvy sa berú z katalógu. Filmy `t` = 0 až 11: Zlatá lipa 1999, Strážca majáka 1987, Modrá záhrada 2005, Tichý prístav 2001, Kalná voda 2008, Lipový med 2012, Papierová loď 1994, Sneh na moste 1978, Siedmy výťah 2016, Hodinár z Dolnej 1965, Vlak do Nikam 2021, Dva dáždniky 1983. Deň `d` je počet dní od 1. 1. 1970 podľa miestneho dátumu, ktorým sa o 5:00 začal televízny deň. Má 12 úsekov `k` = 0 až 11 po dve hodiny miestneho času, prvý o 5:00; úseky o 1:00 a 3:00 patria k predošlému dátumu a pri zmene času má jeden úsek hodinu alebo tri. Na stanici `s` beží film `t = (k + 2·s + d) mod 12`. Všetko je `film` bez opisu, obrázka a čísla v databáze. Kontrola: 29. 12. 2026 o 21:00 je na `sk.jednotka` Kalná voda. Zápis: `03-data/vzorky/testovacie.ts`.
- **Testovacia domácnosť má znak.** Každý program v nej píše záznam s vnútorným názvom `testovaci-rezim` a obsahom `{"format":"testovaci-rezim","verzia":1,"zariadenie":"…"}`. Zapíše ho ako prvý a s ostatnými čaká, kým ho server potvrdí. Rozhoduje názov formátu, nie číslo verzie.
- **Kontrola je pri každom čítaní**, po načítaní všetkých strán a skôr, než sa z neho niečo použije. Obyčajný program, ktorý znak nájde, a testovací, ktorý ho nenájde, hoci sú tam cudzie záznamy, sa odpojí, nič nezapíše a povie to človeku.
- Pozvánka pre iný program v tom istom počítači má pri testovacej domácnosti názov `vymena/v1/domacnost-skuska`.

## Verzie

Platí pre každý náš JSON: `program-stanic`, `vyber-relacii`, `stav-relacii`, `moje-stanice`, `stav-titulov`, `odporucania`, `katalog-stanic`, `dizajnove-tokeny`, `rozlozenie`, `ovladanie`, `nastavenia`.

1. Každý súbor má `format` a `verzia`. Verzia je celé číslo.
2. **Nové nepovinné pole alebo nová hodnota v zozname verziu nemení.** Čitateľ neznáme polia preskočí a neznámu hodnotu berie, ako keby chýbala.
3. **Verzia stúpne o jednu,** keď sa zmení význam, typ alebo miera poľa, keď pole zmizne alebo keď sa z nepovinného stane povinné.
4. Čitateľ odmietne súbor s vyššou verziou, než pozná, a povie to. Nižšiu verziu číta ďalej.
5. Novú verziu nejaký čas zapisujeme popri starej, aby sa iné programy stihli prispôsobiť. Každá zmena je v `ZMENY.md`.

**Jadro v TypeScripte** má číslo `ROZHRANIE_JADRA` a zoznam zmien v `04-jadro/ZMENY.md`.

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
| `stav-relacii.json` | súbor so stavom sťahovania, jeho prečítanie a párovanie s reláciami |
| `moje-stanice.json` | ten istý výber staníc v dvoch programoch: prečítanie, hľadanie staníc a ktorý zoznam platí |
| `stav-titulov.json` | súbory z viacerých programov, ich prečítanie a spojenie rovnakých titulov |
| `pre-web.json` | Moje stanice z iného počítača: čo sa preberie, čo ostane a ktorý zoznam platí |
| `testovaci-rezim.json` | čo v testovacom režime beží na každej stanici, aj po polnoci, na prelome roka a pri zmene času (čas Európa/Bratislava) |
| `odporucania.json` | odporúčania: úplný súbor, chýbajúce polia a vyššia verzia |
| `vety.json` | ďalšie vety: zápor, dĺžka, čas slovom, ďalšie názvy staníc, slová, ktoré sa použiť nedali |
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
