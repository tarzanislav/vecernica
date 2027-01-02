# Večernica

Televízny program, v ktorom sa vyberá bežnou vetou. Napíšeš „krimi po 20:00, nevidené“ alebo „rozprávky v nedeľu ráno“ a prehľad sa hneď prekreslí.

## Inštalácia vo Windows

1. Na stránke [vydaní](https://github.com/tarzanislav/vecernica/releases/latest) stiahni súbor `Vecernica-…-windows-x64.exe` a spusti ho. Práva správcu netreba.
2. Program zatiaľ nemá platený podpis vydavateľa, preto Windows môže ukázať modré okno „Windows chránil váš počítač“. Klikni na „Ďalšie informácie“ a „Aj tak spustiť“.
3. Program staníc sa načíta sám. Nové verzie sa potom inštalujú samy, dá sa to vypnúť v Nastaveniach.

Vyskúšať sa dá aj bez inštalácie, pozri časť Spustenie zo zdrojového kódu.

## Čo vie

- domovská stránka: čo práve beží, večer, tvoj zoznam Chcem vidieť, meniny, počasie, program v číslach a zaujímavosti zo sveta filmu a televízie
- šesť zobrazení: Teraz, Prehľad, Stĺpce, Témy, Zoznam a Jedálniček
- požiadavky po slovensky a česky vrátane dní, častí dňa, žánrov, krajiny výroby a hodnotenia
- TV jedálniček: program na večer, deň alebo týždeň poskladaný z viacerých staníc
- Môj program: stanice, ktoré si vyberieš a zoradíš, sú hneď na prvej stránke
- program pre Windows si program staníc berie sám, raz za deň
- označovanie: prejdeš hoci celý týždeň, označíš, čo chceš stiahnuť alebo vidieť, a potvrdíš to naraz
- zmeny v programe, strety dvoch filmov a záloha nastavení do súboru
- archív: starý program sa nemaže, starší deň otvoríš z kalendára
- vlastný program zo súboru XMLTV (`.xml`, `.xml.gz`), zapnutie iba tých staníc, ktoré máš v zozname M3U
- vo verzii pre Windows aj vlastný program od poskytovateľa: adresa EPG, zoznam M3U alebo Xtream Codes; stiahne sa raz za deň, prístupové údaje zašifrujú Windows
- ovládanie myšou, dotykom, klávesnicou aj diaľkovým ovládačom

Program staníc nie je súčasťou tohto repozitára. Verzia pre Windows ho číta z verejných stránok samotných staníc priamo v tvojom počítači. Verzia v prehliadači má ukážku s vymyslenými stanicami a otvoríš v nej vlastný súbor.

## Súkromie

Súbor s programom, zoznamy videného a nastavenia ostávajú v tvojom zariadení.

- **Súbor otvorený z disku** nič neposiela, zakazuje mu to pravidlo priamo v stránke.
- **Verzia pre Windows** sa raz za deň opýta stránok staníc na program a stránky vydaní na novú verziu. O tebe pritom nič neposiela.
- **Počasie** je iba vo verzii pre Windows a kým si nezvolíš obec, na nič sa nepýta. Potom pošle službe Open-Meteo súradnice zaokrúhlené asi na 10 km, meno obce nie.
- **Histra** sa pýta iba na tvoje ťuknutie: keď v nej otváraš titul alebo načítavaš svoje zoznamy. Ak to povolíš, titul, ktorý si označíš na zhliadnutie, program pridá do súkromného zoznamu „Z TV programu – chcem vidieť“. Iné zoznamy nemení a nič neodoberá.
- **Označené na stiahnutie** uloží ako súbor do priečinka, ktorý si zvolíš. Nikam ho neposiela.
- **Viac počítačov** je predvolene vypnuté. Keď to zapneš, Môj program, Videné, Chcem vidieť a odporúčania idú na tvoj druhý počítač cez službu, ktorej adresu zadáš. Zašifrujú sa v počítači a prečítajú ich iba tvoje počítače. Služba vidí čas, veľkosť, počet záznamov a adresu IP. Program od poskytovateľa, zoznam jeho staníc, adresy ani prihlásenia sa neposielajú.
- **Odkazy do databáz titulov** pošlú názov titulu až po kliknutí.

Priečinok `sukromne` git ignoruje. Po `npm install` navyše strážca pred každým commitom hľadá program staníc, zoznamy a prístupy. Zachytí známe tvary, zaručiť všetko sa nedá (`09-nastroje/README.md`).

## Šetrnosť k serverom

Písma aj všetko ostatné má program v sebe a nič nemeria ani nehlási. Na pozadí sa pýta iba verzia pre Windows, a to iba toho, čo je v tabuľke.

| Server | Kedy sa program pýta |
| --- | --- |
| Histra | iba po ťuknutí; zoznamy sa dajú úplne vypnúť; najviac 150 požiadaviek denne |
| Open-Meteo (počasie) | iba verzia pre Windows a iba keď si zvolíš obec; najviac raz za tri hodiny, spolu najviac 12 požiadaviek denne |
| TMDB, IMDb, ČSFD, archívy staníc | nikdy, iba sa otvorí ich stránka, keď na ňu ťukneš |
| stránky staníc, ich zoznam je v okne O programe | iba verzia pre Windows; bežne do piatich požiadaviek denne na každú; pri prvom spustení doplní starší program, medzi starými dňami čaká 15 sekúnd; ktorá starý deň nedá, tej sa naň opýta najviac raz denne; najviac 45 denne |
| tvoj poskytovateľ programu | iba verzia pre Windows a iba ak mu nastavíš adresu; raz za deň, po neúspechu najskôr o tri hodiny |
| GitHub | iba verzia pre Windows, raz za deň, či vyšla nová verzia; dá sa vypnúť |

Zo stránok staníc sa čítajú iba tie, ktorým to pravidlá pre roboty ani podmienky nezakazujú. Starý deň sa sťahuje raz a ostáva uložený.

Mostík si odpovede pamätá pre celú domácnosť. Podrobnosti sú v `07-server/README.md`.

## Spustenie zo zdrojového kódu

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
