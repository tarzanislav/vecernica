// SPDX-License-Identifier: Apache-2.0
// Vzory formátov stav-titulov a odporucania, dohodnuté 28. 12. 2026 s programom, ktorý ich číta. Všetko v nich je vymyslené.
export const VZORY_TITULOV = [
{"format": "stav-titulov", "verzia": 1, "kedy": 1798480800, "program": "druhy", "zariadenie": "k7m2q9xd", "tituly": [
  {"druh": "film", "tmdb": "movie/990000001", "imdb": "tt99000001", "klucTitulu": "lipovy med|2012", "nazov": "Lipový med", "rok": 2012, "stiahnute": {"ano": true, "zmenene": 1798390800}, "pozrete": {"ano": true, "zmenene": 1798477200}},
  {"druh": "film", "klucTitulu": "strazca majaka|1987", "nazov": "Strážca majáka", "rok": 1987, "rozpozerane": {"podiel": 0.42, "dlzka": 5400, "zmenene": 1798479000}, "chcem": {"ano": true, "zmenene": 1798400800}},
  {"druh": "serial", "tmdb": "tv/990000002", "klucTitulu": "dolina vetrov|2019", "klucCasti": "dolina vetrov|2019#1x2", "nazov": "Dolina vetrov", "rok": 2019, "seria": 1, "cast": 2, "stiahnute": {"ano": true, "zmenene": 1798473600}, "rozpozerane": {"podiel": 0.1, "dlzka": 3120, "zmenene": 1798480200}},
  {"druh": "film", "tmdb": "movie/990000003", "klucTitulu": "the blue garden|2005", "nazov": "Modrá záhrada", "povodny": "The Blue Garden", "rok": 2005, "stiahnute": {"ano": false, "zmenene": 1798480300}, "pozrete": {"ano": false, "zmenene": 1798480400}}
]},
{"format": "stav-titulov", "verzia": 1, "zariadenie": "p3v8c1tz", "tituly": [
  {"klucTitulu": "lipovy med|2012", "pozrete": {"ano": true, "zmenene": 1798477200}},
  {"druh": "film", "nazov": "Film bez kľúča", "pozrete": {"ano": true, "zmenene": 1798477200}},
  {"druh": "opera", "tmdb": "movie/990000001", "stiahnute": {"ano": true}, "rozpozerane": {"podiel": 1.7, "zmenene": 1798480800}, "pozrete": {"ano": true, "zmenene": 1798480740}, "nieco": "nové pole"},
  {"druh": "film", "klucTitulu": "tichy pristav|", "nazov": "Tichý prístav", "rozpozerane": {"podiel": 0.5, "zmenene": 1798479900}},
  {"druh": "film", "klucTitulu": "modra zahrada|2005", "nazov": "Modrá záhrada", "rok": 2005, "pozrete": {"ano": true, "zmenene": 1798471800}}
]},
{"format": "stav-titulov", "verzia": 2, "kedy": 1798480800, "program": "druhy", "zariadenie": "k7m2q9xd", "tituly": [
  {"druh": "film", "tmdb": "movie/990000001", "pozrete": {"stav": "cele", "zmenene": 1798477200}}
]},
{"format": "stav-titulov", "verzia": 1, "zariadenie": "a1a1a1a1", "tituly": [
  {"druh": "film", "klucTitulu": "the blue garden|2005", "nazov": "Modrá záhrada", "povodny": "The Blue Garden", "rok": 2005, "chcem": {"ano": true, "zmenene": 1798475800}}
]},
{"format": "stav-titulov", "verzia": 1, "zariadenie": "b2b2b2b2", "tituly": [
  {"druh": "film", "klucTitulu": "modra zahrada|2005", "nazov": "Modrá záhrada", "rok": 2005, "pozrete": {"ano": true, "zmenene": 1798477800}}
]},
{"format": "stav-titulov", "verzia": 1, "zariadenie": "c3c3c3c3", "tituly": [
  {"druh": "film", "klucTitulu": "the blue garden|2005", "nazov": "The Blue Garden", "rok": 2005, "pozrete": {"ano": false, "zmenene": 1798479800}},
  {"druh": "serial", "klucTitulu": "modra zahrada|2005", "klucCasti": "modra zahrada|2005#1x1", "nazov": "Modrá záhrada", "rok": 2005, "seria": 1, "cast": 1, "pozrete": {"ano": true, "zmenene": 1798478800}}
]},
];
export const VZORY_ODPORUCANI = [
{"format": "odporucania", "verzia": 1, "vytvorene": 1798434600, "platiDo": 1798496100, "zostava": "plagaty", "relacie": [
  {"poradie": 1, "preco": "chcem", "stanica": "c", "idStanice": "cz.dolina", "nazovStanice": "Dolina", "od": 1798488000, "do": 1798493700, "nazov": "Smiech do tmy", "povodny": "Laughter in the Dark Valley", "rok": 2021, "druh": "film", "tmdb": "movie/900005", "imdb": "tt9000005"},
  {"poradie": 2, "preco": "hodnotenie", "stanica": "a", "idStanice": "sk.javor", "nazovStanice": "Javor", "od": 1798485300, "do": 1798488900, "nazov": "Doktor Hrach", "epizoda": {"seria": 2, "cast": 5, "nazov": "Nový začiatok"}, "rok": 2019, "druh": "serial", "tmdb": "tv/900001"},
  {"poradie": 3, "preco": "nazivo", "stanica": "k", "nazovStanice": "Lesná", "od": 1798482600, "do": 1798489800, "nazov": "Hokej: Horná Lúka – Dolná Lúka", "druh": "sport"},
  {"poradie": 4, "preco": "premiera", "stanica": "b", "idStanice": "sk.lipa", "nazovStanice": "Lipa", "od": 1798490400, "do": 1798496100, "nazov": "Tajomstvo starej veže", "rok": 2026, "druh": "film"}
]},
{"format": "odporucania", "verzia": 1, "vytvorene": 1798434600, "zostava": "jedalnicek", "relacie": [
  {"poradie": 1, "chod": "hlavny", "stanica": "a", "od": 1798485300, "do": 1798488900, "nazov": "Iba povinné polia"},
  {"poradie": 2, "preco": "dovod-z-buducnosti", "chod": "dezert", "stanica": "k", "nazovStanice": "Lesná", "od": 1798491300, "do": 1798494600, "nazov": "Neznámy kód dôvodu", "druh": "dokument", "novePole": true},
  {"preco": "hodnotenie", "stanica": "b", "idStanice": "sk.lipa", "od": 1798477200, "do": 1798479000, "nazov": "Bez poradia"},
  {"poradie": 4, "preco": "hodnotenie", "stanica": "b", "od": 1798479000, "nazov": "Bez konca"},
  {"poradie": 5, "preco": "hodnotenie", "stanica": "b", "od": 1798480800, "do": 1798482600}
]},
{"format": "odporucania", "verzia": 2, "vytvorene": 1798434600, "platiDo": 1798496100, "zostava": "plagaty", "relacie": [
  {"poradie": "prve", "stanica": "a", "od": "2026-12-28T20:15", "nazov": "Vo verzii 2 môže mať pole iný typ"}
]},
];
