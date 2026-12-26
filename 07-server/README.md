# 07 Server

`most.mjs` je malý mostík, ktorý beží iba na tomto počítači (127.0.0.1). Prehliadač nesmie volať databázy titulov priamo a tokeny doň nepatria, preto to robí mostík.

## Zapnutie

1. V priečinku projektu vytvor `sukromne/pristupy.json`:

   ```json
   { "histra": "tvoj token" }
   ```

   Token Histry získaš v jej nastaveniach v časti API. Mostík pozná aj kľúč TMDB (`"tmdb"`), program ho však zatiaľ nepoužíva.
2. Svoje súbory EPG (`.xml` alebo `.xml.gz`) daj do `sukromne/epg`.
3. Spusti `spusti.cmd` a otvor `http://127.0.0.1:4710`.

## Zoznamy z Histry bez tokenu

V okne Histra sa dajú otvoriť aj zoznamy uložené v súbore JSON:

```json
[{ "Info": { "Id": 1, "Name": "Na pozretie" },
   "Items": [{ "Kind": "Movie", "Title": "Oceľové nebo", "Year": 2020, "Ids": { "Histra": 10 } }] }]
```

`Kind` je `Movie` alebo `Series`. Nepovinné sú `OriginalTitle`, `Overview`, `Rating`, `Runtime` a v `Ids` aj `Tmdb` a `Imdb`.

## Koľko sa pýta cudzích serverov

| Kedy | Požiadaviek na Histru |
| --- | --- |
| otvorenie programu, prezeranie, detaily | 0 |
| zoznamy vypnuté v Nastaveniach (predvolené) | 0 |
| zoznamy zapnuté, po ťuknutí na Načítať | 1 za prehľad a 1 za každý zmenený zoznam |
| prvé otvorenie titulu v Histre | 1, najviac 2; potom si číslo pamätá |

- Zapamätané odpovede sú v `sukromne/pamat`: zoznamy platia deň, nájdený titul 30 dní. Platia pre všetky zariadenia, ktoré používajú tento mostík.
- Ani na výslovné želanie sa tá istá vec nepýta častejšie než raz za hodinu.
- Najviac jedna požiadavka za sekundu a 40 za deň. Počítadlo prežije reštart.
- Ak server odmieta alebo nefunguje, mostík ho nechá na pokoji: tak dlho, ako si vypýta, inak 10 minút až hodinu.
- Čo sa od minula nezmenilo, to sa znova nesťahuje, ak to server podporuje.
- Mostík sa serveru predstaví názvom a adresou projektu.

## Čo mostík smie

- Iba čítať, a len vymenované cesty dvoch databáz titulov.
- Tokeny neposiela prehliadaču ani nezapisuje do záznamu.
- Odmietne požiadavky z iných stránok a počítačov.
