# Zmeny rozhrania jadra

Pre programy, ktoré jadro používajú cez `04-jadro/index.ts`. Číslo je v kóde ako `ROZHRANIE_JADRA`.

- `verzia` stúpne, keď niečo zmizne alebo zmení význam. Vlastný program treba upraviť.
- `doplnok` stúpne, keď niečo pribudne a doterajšie platí. Pri novej verzii začína od nuly.

Stráži to skúška `04-jadro/test/rozhranie.test.ts`: zoznam mien je v `04-jadro/rozhranie.json` a bez nového čísla sa zmeniť nedá.

## 1.1

- `rozober` vracia aj `nevyuzite`: slová, ktoré niečo znamenajú, ale použiť sa nedali, s miestom v texte.
- `rozober` pozná ďalšie názvy staníc z katalógu. Stanica ich dostane podľa `idStanice`. Vlastný katalóg sa dá podať ako `pomoc.katalog`.
- `dalsieNazvy(id)` vráti ďalšie názvy stanice. `Katalog` má pole `dalsieNazvy`.
- `Relacia.povodneZnenie` a príznak `povodne` vo filtri: vysiela sa v pôvodnom znení.
- `Filter.beziO` môže byť záporné: čo bežalo pred toľkými minútami.
- `citajStavRelacii`, `klucStavu` a `popisStavu`: formát `stav-relacii`, čo s odovzdaným výberom urobil program, ktorý relácie sťahuje.
- `zapisMojeStanice`, `citajMojeStanice`, `ktoreStanicePlatia`, `priradMojeStanice`, `rovnakeStanice`, `spojMojeStanice`, `casZmeny` a `preusporiadaj`: formát `moje-stanice`, ten istý výber staníc vo viacerých programoch.
- `citajStavTitulov`, `zapisStavTitulov`, `spojTituly`, `indexStavov`, `najdiStav`, `titulRelacie` a `jeZariadenie`: formát `stav-titulov`, čo človek videl, rozpozeral, stiahol a chce vidieť, spoločné pre viac programov.
- `citajOdporucania`, `zapisOdporucania` a `dovodOdporucania`: formát `odporucania`.
- `zapisVyber` a `zapisMojeStanice` vedia zapísať nepovinné `zariadenie`. `citajMojeStanice` s druhým parametrom `teraz` odmietne zmenu z budúcnosti.
- `stanicaPreWeb`, `mojeStanicePreWeb`, `prevzatyZoznam`, `zosuladStanice`, `davkyTitulov` a `chybajuceStavy`: čo smie odísť na iný počítač toho istého človeka a ako sa prijaté spojí s vlastným.
- `ROZHRANIE_JADRA`: číslo tohto rozhrania.

## 1.0

Prvý stav, vetva `skuska/0.1.0`, zápis 68b842d.
