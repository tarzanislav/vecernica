# Večernica

Televízny program, v ktorom sa vyberá bežnou vetou. Napíšeš „krimi po 20:00, nevidené“ alebo „rozprávky v nedeľu ráno“ a prehľad sa hneď prekreslí.

Program je na začiatku vývoja. Hotové vydania na stiahnutie zatiaľ nie sú.

## Čo vie

- šesť zobrazení: Teraz, Prehľad, Stĺpce, Témy, Zoznam a Jedálniček
- požiadavky po slovensky a česky vrátane dní, častí dňa, žánrov, krajiny výroby a hodnotenia
- TV jedálniček: program na večer, deň alebo týždeň poskladaný z viacerých staníc
- posledný mesiac programu a odkazy do archívov staníc
- vlastný program staníc zo súboru XMLTV (`.xml`, `.xml.gz`)
- ovládanie myšou, dotykom, klávesnicou aj diaľkovým ovládačom

Program staníc nie je súčasťou. Ukážka má vymyslené stanice a časy, vlastný súbor si otvoríš v programe.

## Súkromie

Súbor s programom, zoznamy videného a nastavenia ostávajú v tvojom zariadení.

- **Súbor otvorený z disku** nič neposiela, zakazuje mu to pravidlo priamo v stránke.
- **Pri spustení cez mostík** sa program Histry pýta iba na tvoje ťuknutie: keď otváraš titul v Histre alebo načítavaš svoje zoznamy.
- **Odkazy do databáz titulov** pošlú názov titulu až po kliknutí.

Priečinok `sukromne` git ignoruje. Po `npm install` navyše strážca pred každým commitom hľadá program staníc, zoznamy a prístupy. Zachytí známe tvary, zaručiť všetko sa nedá (`09-nastroje/README.md`).

## Šetrnosť k serverom

Program sa na pozadí nikoho nepýta. Písma aj všetko ostatné má v sebe a nič nemeria ani nehlási.

| Server | Kedy sa program pýta |
| --- | --- |
| Histra | iba po ťuknutí; zoznamy sa dajú úplne vypnúť; najviac 40 požiadaviek denne |
| TMDB, IMDb, ČSFD, archívy staníc | nikdy, iba sa otvorí ich stránka, keď na ňu ťukneš |
| program staníc | nikdy, súbor si otvoríš sám |

Mostík si odpovede pamätá pre celú domácnosť. Podrobnosti sú v `07-server/README.md`.

## Spustenie

Treba [Node.js](https://nodejs.org) 22.6 alebo novší.

```
npm install
npm test
npm run zostav
```

Potom otvor `10-vydania/vecernica.html` v prehliadači. Funguje aj bez internetu.

Ak chceš aj databázy titulov, na Windows spusti `spusti.cmd`, inde `node 07-server/most.mjs`. Postup je v `07-server/README.md`.

## Priečinky

| Priečinok | Čo v ňom je |
| --- | --- |
| `02-dizajn` | farby, veľkosti a odstupy |
| `03-data` | dátový model, vymyslená ukážka, skúšobné vzory |
| `04-jadro` | spoločná logika bez obrazovky |
| `05-rozhranie` | obrazovky a ovládanie |
| `06-aplikacie` | obaly pre zariadenia |
| `07-server` | miestny mostík k databázam titulov |
| `09-nastroje` | zostavenie, testy, strážca súkromia |
| `10-vydania` | výsledok zostavenia, neukladá sa do histórie |

Závislosti idú jedným smerom: `03-data`, `04-jadro`, `05-rozhranie`, `06-aplikacie`. Ako pripojiť jadro k inému programu, opisuje `03-data/ROZHRANIE.md`.

## Licencia

Kód je pod licenciou [Apache-2.0](LICENSE). Cudzie súčasti sú v súbore [LICENCIE-TRETICH-STRAN.md](LICENCIE-TRETICH-STRAN.md), názov a znak opisuje [ZNACKA.md](ZNACKA.md).
