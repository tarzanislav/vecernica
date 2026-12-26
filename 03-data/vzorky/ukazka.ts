// SPDX-License-Identifier: Apache-2.0
import type { Druh, Program, Relacia, Stanica } from '../schema/program.ts';

/**
 * Ukážkový program. Stanice a časy sú vymyslené, tituly skutočné, aby sa
 * dali vyskúšať odkazy do databáz. Hodnotenia sú vymyslené.
 */
type T = Partial<Relacia> & { nazov: string; druh: Druh };
const f = (nazov: string, povodny: string, rok: number, dlzkaFilmu: number, hodnotenie: number, zanre: string, ludia: string, tmdb?: number, imdb?: string, opis?: string): T =>
  ({ nazov, povodny, rok, dlzkaFilmu, hodnotenie, zanre: zanre.split(' '), ludia: ludia.split(', '), druh: 'film', tmdb: tmdb ? `movie/${tmdb}` : undefined, imdb, opis });
const s = (nazov: string, povodny: string, rok: number, hodnotenie: number, zanre: string, ludia: string, tmdb: number, imdb: string, opis?: string): T =>
  ({ nazov, povodny, rok, hodnotenie, zanre: zanre.split(' '), ludia: ludia ? ludia.split(', ') : undefined, druh: 'serial', tmdb: tmdb ? `tv/${tmdb}` : undefined, imdb: imdb || undefined, opis });
const x = (nazov: string, druh: Druh, opis: string, viac: Partial<Relacia> = {}): T => ({ nazov, druh, opis, ...viac });

const K: Record<string, T> = {
  matrix: f('Matrix', 'The Matrix', 1999, 136, 8.5, 'scifi akcny', 'Keanu Reeves, Laurence Fishburne, Carrie-Anne Moss', 603, 'tt0133093', 'Programátor zistí, že svet okolo neho je iba simulácia, a pridá sa k tým, ktorí proti nej bojujú.'),
  pociatok: f('Počiatok', 'Inception', 2010, 148, 9, 'scifi triler', 'Leonardo DiCaprio, Joseph Gordon-Levitt, Elliot Page', 27205, 'tt1375666', 'Zlodej, ktorý kradne tajomstvá zo snov, má tentoraz myšlienku do cudzej hlavy vložiť.'),
  interstellar: f('Interstellar', 'Interstellar', 2014, 169, 8.5, 'scifi drama', 'Matthew McConaughey, Anne Hathaway, Jessica Chastain', 157336, 'tt0816692', 'Posádka letí cez červiu dieru hľadať ľudstvu nový domov.'),
  gump: f('Forrest Gump', 'Forrest Gump', 1994, 142, 9, 'drama romanticky', 'Tom Hanks, Robin Wright, Gary Sinise', 13, 'tt0109830', 'Prostý muž s dobrým srdcom prejde polstoročím amerických dejín.'),
  pulp: f('Pulp Fiction', 'Pulp Fiction', 1994, 154, 9, 'krimi', 'John Travolta, Uma Thurman, Samuel L. Jackson', 680, 'tt0110912', 'Niekoľko príbehov z podsvetia Los Angeles sa prepletie v nečakanom poradí.'),
  klub: f('Klub bitkárov', 'Fight Club', 1999, 139, 9, 'drama', 'Brad Pitt, Edward Norton, Helena Bonham Carter', 550, 'tt0137523', 'Unavený úradník spozná predavača mydla a spolu založia tajný klub.'),
  shawshank: f('Vykúpenie z väznice Shawshank', 'The Shawshank Redemption', 1994, 142, 9.5, 'drama', 'Tim Robbins, Morgan Freeman', 278, 'tt0111161', 'Nevinne odsúdený bankár si vo väzení uchová nádej aj plán.'),
  otec: f('Krstný otec', 'The Godfather', 1972, 175, 9, 'krimi drama', 'Marlon Brando, Al Pacino, James Caan', 238, 'tt0068646', 'Najmladší syn mafiánskej rodiny sa proti svojej vôli stáva jej hlavou.'),
  jursky: f('Jurský park', 'Jurassic Park', 1993, 127, 8, 'dobrodruzny scifi', 'Sam Neill, Laura Dern, Jeff Goldblum', 329, 'tt0107290', 'Park so živými dinosaurami sa počas búrky vymkne spod kontroly.'),
  titanic: f('Titanic', 'Titanic', 1997, 194, 8, 'romanticky drama', 'Leonardo DiCaprio, Kate Winslet', 597, 'tt0120338', 'Láska dvoch ľudí z odlišných svetov na palube lode, ktorá nedopláva.'),
  rytier: f('Temný rytier', 'The Dark Knight', 2008, 152, 9, 'akcny krimi', 'Christian Bale, Heath Ledger, Gary Oldman', 155, 'tt0468569', 'Batman čelí protivníkovi, ktorému nejde o peniaze, ale o chaos.'),
  buducnost: f('Návrat do budúcnosti', 'Back to the Future', 1985, 116, 8.5, 'scifi komedia', 'Michael J. Fox, Christopher Lloyd', 105, 'tt0088763', 'Tínedžer sa ocitne v roku 1955 a musí zoznámiť vlastných rodičov.'),
  votrelec: f('Votrelec', 'Alien', 1979, 117, 8.5, 'horor scifi', 'Sigourney Weaver, Tom Skerritt, John Hurt', 348, 'tt0078748', 'Posádka nákladnej lode si na palubu prinesie niečo, čo tam nemalo byť.'),
  prsten: f('Pán prsteňov: Spoločenstvo prsteňa', 'The Lord of the Rings: The Fellowship of the Ring', 2001, 179, 9, 'fantasy dobrodruzny', 'Elijah Wood, Ian McKellen, Viggo Mortensen', 120, 'tt0120737', 'Malý hobit sa vydá zničiť prsteň, ktorý chce ovládnuť svet.'),
  fantazia: f('Cesta do fantázie', 'Sen to Chihiro no Kamikakushi', 2001, 125, 8.5, 'animovany fantasy rodinny', 'Rumi Hiiragi, Miyu Irino', 129, 'tt0245429', 'Dievča zablúdi do sveta duchov a musí zachrániť svojich rodičov.'),
  parazit: f('Parazit', 'Gisaengchung', 2019, 133, 8.5, 'triler drama', 'Song Kang-ho, Choi Woo-shik, Park So-dam', 496243, 'tt6751668', 'Chudobná rodina sa postupne zamestná u bohatej. Potom zazvoní zvonček.'),
  amelia: f('Amélia z Montmartru', 'Le Fabuleux Destin d’Amélie Poulain', 2001, 122, 8.5, 'komedia romanticky', 'Audrey Tautou, Mathieu Kassovitz', 194, 'tt0211915', 'Plachá čašníčka začne potajomky opravovať životy ľudí okolo seba.'),
  gladiator: f('Gladiátor', 'Gladiator', 2000, 155, 8.5, 'akcny historicky', 'Russell Crowe, Joaquin Phoenix', 98, 'tt0172495', 'Zradený generál sa vracia do Ríma ako gladiátor.'),
  samdoma: f('Sám doma', 'Home Alone', 1990, 103, 7.5, 'komedia rodinny', 'Macaulay Culkin, Joe Pesci', 771, 'tt0099785', 'Osemročný chlapec bráni dom, na ktorý jeho rodina zabudla. Presnejšie, zabudla naňho.'),
  korza: f('Obchod na korze', 'Obchod na korze', 1965, 0, 8, 'drama vojnovy', 'Ida Kamińska, Jozef Kroner', undefined, undefined, 'Tesár dostane za vojny obchod starej pani, ktorá netuší, čo sa deje.'),
  pelisky: f('Pelíšky', 'Pelíšky', 1999, 0, 8.5, 'komedia drama', 'Miroslav Donutil, Jiří Kodet, Eva Holubová', undefined, undefined, 'Susedia, Vianoce a leto, ktoré všetko zmení.'),
  popoluska: f('Tri oriešky pre Popolušku', 'Tři oříšky pro Popelku', 1973, 0, 8, 'rozpravka romanticky rodinny', 'Libuše Šafránková, Pavel Trávníček', undefined, undefined, 'Popoluška má tri oriešky, luk a vlastnú hlavu.'),
  perinbaba: f('Perinbaba', 'Perinbaba', 1985, 0, 8, 'rozpravka fantasy rodinny', 'Giulietta Masina, Petra Vančíková', undefined, undefined, 'Chlapec, ktorý sa nebojí smrti, nájde domov v oblakoch.'),
  princezna: f('Pyšná princezná', 'Pyšná princezna', 1952, 0, 8, 'rozpravka rodinny', 'Alena Vránová, Vladimír Ráž', undefined, undefined, 'Kráľ v prestrojení učí princeznú, že nikto nie je sluha.'),
  vesnicko: f('Vesničko má středisková', 'Vesničko má středisková', 1985, 0, 8.5, 'komedia', 'János Bán, Marián Labuda, Rudolf Hrušínský', undefined, undefined, 'Vodič nákladiaka už nechce voziť závozníka, ktorý mu nikdy nerozumie.'),
  leto: f('Rozmarné léto', 'Rozmarné léto', 1967, 0, 7.5, 'komedia umenie', 'Rudolf Hrušínský, Vlastimil Brodský', undefined, undefined, 'Traja páni pri rieke a kúzelník, ktorý prinesie rozruch.'),
  kolja: f('Kolja', 'Kolja', 1996, 0, 8, 'drama komedia', 'Zdeněk Svěrák, Andrej Chalimon', undefined, undefined, 'Starnúci violončelista dostane do opatery malého chlapca.'),
  masaryk: f('Masaryk', 'Masaryk', 2016, 0, 7, 'drama biografia historicky', 'Karel Roden, Hanns Zischler', undefined, undefined, 'Diplomat, ktorý sa po Mníchove snaží zachrániť aspoň česť.'),
  amadeus: f('Amadeus', 'Amadeus', 1984, 0, 8.5, 'biografia drama hudobny', 'F. Murray Abraham, Tom Hulce', undefined, undefined, 'Dvorný skladateľ zisťuje, že genialita si vybrala niekoho iného.'),
  frida: f('Frida', 'Frida', 2002, 0, 7.5, 'biografia drama umenie', 'Salma Hayek, Alfred Molina', undefined, undefined, 'Maliarka, ktorá z bolesti urobila farby.'),
  ciara: f('Čiara', 'Čiara', 2017, 0, 7.5, 'krimi drama', 'Tomáš Maštalír, Emília Vášáryová', undefined, undefined, 'Pašerák na východnej hranici stráca pevnú pôdu tesne pred Schengenom.'),
  unos: f('Únos', 'Únos', 2017, 0, 6.5, 'triler', 'Maroš Kramár, Dano Heriban', undefined, undefined, 'Novinárka v divokých deväťdesiatych rokoch kladie nepohodlné otázky.'),
  nemocnica: s('Nemocnica na okraji mesta', 'Nemocnice na kraji města', 1978, 8.5, 'drama', 'Ladislav Chudík, Miloš Kopecký', 0, '', 'Primár, jeho syn a jedno ortopedické oddelenie.'),
  panelak: s('Panelák', 'Panelák', 2008, 5, 'komedia drama', '', 0, '', 'Jeden vchod, veľa susedov a tenké steny.'),
  oddeleni: s('Případy 1. oddělení', 'Případy 1. oddělení', 2014, 8.5, 'krimi', 'Ondřej Vetchý, Miroslav Krobot', 0, '', 'Pražskí kriminalisti a prípady podľa skutočných spisov.'),
  bb: s('Perníkový tatko', 'Breaking Bad', 2008, 9.5, 'krimi drama', 'Bryan Cranston, Aaron Paul', 1396, 'tt0903747', 'Učiteľ chémie začne vyrábať niečo, čo v osnovách nie je.'),
  got: s('Hra o tróny', 'Game of Thrones', 2011, 9, 'fantasy drama', 'Peter Dinklage, Emilia Clarke, Kit Harington', 1399, 'tt0944947', 'Boj rodov o jediný trón, kým sa zo severu blíži zima.'),
  priatelia: s('Priatelia', 'Friends', 1994, 9, 'komedia', 'Jennifer Aniston, Matthew Perry, Lisa Kudrow', 1668, 'tt0108778'),
  simpsonovci: s('Simpsonovci', 'The Simpsons', 1989, 8.5, 'komedia animovany', 'Dan Castellaneta, Julie Kavner', 456, 'tt0096697'),
  cernobyl: s('Černobyľ', 'Chernobyl', 2019, 9.5, 'drama historicky', 'Jared Harris, Stellan Skarsgård, Emily Watson', 87108, 'tt7366338', 'Čo sa stalo v noci na 26. apríla 1986 a kto za to zaplatil.'),
  sherlock: s('Sherlock', 'Sherlock', 2010, 9, 'krimi drama', 'Benedict Cumberbatch, Martin Freeman', 19885, 'tt1475582', 'Slávny detektív rieši prípady v dnešnom Londýne.'),
  tresk: s('Teória veľkého tresku', 'The Big Bang Theory', 2007, 8, 'komedia', 'Jim Parsons, Johnny Galecki, Kaley Cuoco', 1418, 'tt0898266'),
  dexter: s('Dexter', 'Dexter', 2006, 8.5, 'krimi triler', 'Michael C. Hall, Jennifer Carpenter', 1405, 'tt0773262', 'Policajný odborník na krv má po práci vlastnú spravodlivosť.'),
  house: s('Dr. House', 'House', 2004, 8.5, 'drama', 'Hugh Laurie, Omar Epps', 1408, 'tt0412142'),
  spravy: x('Správy', 'spravy', 'Udalosti dňa z domova aj zo sveta.', { nazivo: true, titulky: true }),
  pocasie: x('Počasie', 'spravy', 'Predpoveď na najbližšie dni.', { nazivo: true }),
  rano: x('Dobré ráno', 'zabava', 'Ranné vysielanie s hosťami, hudbou a prehľadom dňa.', { nazivo: true }),
  varenie: x('Čo dnes navariť', 'zabava', 'Rýchle recepty z toho, čo je doma.'),
  kviz: x('Veľký kvíz', 'zabava', 'Dve rodiny, dvadsať otázok a jedno finále.', { premiera: true }),
  talk: x('Neskorá linka', 'zabava', 'Rozhovory o tom, na čo cez deň nie je čas.', { zanre: ['komedia'] }),
  karpaty: x('Tajomstvá Karpát', 'dokument', 'Rok v lese očami rysa, medveďa a horára.', { zanre: ['priroda'], hodnotenie: 8.1, audiokomentar: true }),
  oceany: x('Pod hladinou', 'dokument', 'Výprava k podmorským horám, ktoré ešte nikto nefilmoval.', { zanre: ['priroda'], hodnotenie: 8.4, premiera: true }),
  rim: x('Ako sa staval Rím', 'dokument', 'Inžinierske triky, vďaka ktorým akvadukty stoja dodnes.', { zanre: ['historicky'], hodnotenie: 7.8 }),
  vesmir: x('Hranice vesmíru', 'dokument', 'Čo vidia najnovšie ďalekohľady a čo si s tým nevieme vysvetliť.', { zanre: ['veda'], hodnotenie: 8.0 }),
  hokej: x('Hokej: zápas kola', 'sport', 'Priamy prenos so štúdiom pred zápasom aj cez prestávky.', { nazivo: true }),
  futbal: x('Futbal: večer góľov', 'sport', 'Dva zápasy a zostrihy z ostatných.', { nazivo: true }),
  biatlon: x('Biatlon: stíhacie preteky', 'sport', 'Preteky žien aj mužov.', { nazivo: true }),
  sportspravy: x('Športové správy', 'sport', 'Výsledky a rozhovory.'),
  medvedik: x('Medvedík Brumko', 'deti', 'Krátke príbehy pre najmenších.', { zanre: ['animovany'] }),
  rozpravka: x('Rozprávka na dobrú noc', 'deti', 'Každý večer jedna.', { zanre: ['animovany', 'rozpravka'] }),
  dielna: x('Detská dielňa', 'deti', 'Čo sa dá vyrobiť z krabice a špagátu.'),
  cesta: x('Vlakom po Karpatoch', 'dokument', 'Päť krajín, jedna trať a nekonečné okno.', { zanre: ['cestopis'], hodnotenie: 7.9 }),
  malba: x('Svetlo na plátne', 'dokument', 'Čo v obrazoch vidia reštaurátori a čo my nie.', { zanre: ['umenie'], hodnotenie: 7.7 }),
  koncert: x('Koncert z filharmónie', 'kultura', 'Dvořák, Suchoň a jeden prídavok.', { nazivo: true }),
  galeria: x('Obraz mesiaca', 'kultura', 'Pätnásť minút pri jednom obraze.', { audiokomentar: true }),
  divadlo: x('Divadelný pondelok', 'kultura', 'Záznam inscenácie z komornej scény.', { zanre: ['komedia'] }),
};

/** Krajina výroby; pri vlastných reláciách staníc rozhoduje krajina stanice. */
const VYROBA: Record<string, string> = {
  CS: 'korza popoluska perinbaba princezna vesnicko leto nemocnica', CZ: 'pelisky kolja masaryk oddeleni', SK: 'ciara unos panelak', KR: 'parazit', JP: 'fantazia', FR: 'amelia',
  GB: 'sherlock votrelec', US: 'matrix pociatok interstellar gump pulp klub shawshank otec jursky titanic rytier buducnost prsten gladiator samdoma bb got priatelia simpsonovci cernobyl tresk dexter house amadeus frida',
};
for (const [kod, zoznam] of Object.entries(VYROBA)) for (const k of zoznam.split(' ')) K[k].krajiny = [kod];

/** [stanica, dopoludnie a popoludnie dookola, začiatok večera, večery podľa dňa] */
type Riadok = [Stanica, string, string, string[]];
const st = (id: string, nazov: string, krajina: string, poradie: 1 | 2 | 3): Stanica => ({ id, nazov, krajina, poradie, ukazka: true });
const PLAN: Riadok[] = [
  [st('javor', 'Javor', 'SK', 1), 'rano:120 varenie:30 house:60 kviz:55 spravy:20 priatelia:30 priatelia:30 karpaty:55', '19:00', ['spravy:35 pocasie:10 gump:175 talk:50 sherlock:105', 'spravy:35 pocasie:10 samdoma:130 kviz:60 pulp:185', 'spravy:35 pocasie:10 titanic:235 talk:50']],
  [st('tatra', 'Tatra TV', 'SK', 1), 'tresk:30 tresk:30 varenie:30 house:60 simpsonovci:30 rim:50 dielna:25', '19:30', ['tresk:30 tresk:30 rytier:190 dexter:60 dexter:60', 'simpsonovci:30 simpsonovci:30 matrix:170 bb:60', 'tresk:30 tresk:30 buducnost:145 dexter:60 dexter:60']],
  [st('vltava', 'Vltava', 'CZ', 1), 'rano:90 galeria:15 karpaty:55 divadlo:110 varenie:30 rim:50', '18:30', ['pelisky:125 spravy:30 cernobyl:65 cernobyl:65 galeria:15', 'korza:135 koncert:100 parazit:140', 'fantazia:130 spravy:30 pelisky:125 divadlo:110']],
  [st('kinosal', 'Kinosál', 'CZ', 1), 'jursky:135 samdoma:110 buducnost:125 amelia:130 gladiator:165', '18:10', ['amelia:125 shawshank:145 votrelec:120 klub:145', 'buducnost:120 interstellar:175 pulp:160', 'gladiator:160 pociatok:155 votrelec:120']],
  [st('arena', 'Aréna', 'SK', 1), 'sportspravy:20 biatlon:110 futbal:120 sportspravy:20 hokej:150', '17:30', ['hokej:165 sportspravy:20 futbal:165 biatlon:110', 'biatlon:110 hokej:165 sportspravy:20 futbal:130', 'futbal:120 hokej:165 sportspravy:20']],
  [st('lienka', 'Lienka', 'SK', 1), 'medvedik:15 medvedik:15 dielna:25 rozpravka:15 karpaty:50 simpsonovci:30', '18:45', ['rozpravka:15 fantazia:130 dielna:25 medvedik:15', 'rozpravka:15 samdoma:110 dielna:25', 'rozpravka:15 jursky:135 medvedik:15']],
  [st('planeta', 'Planéta', 'CZ', 1), 'oceany:55 karpaty:55 rim:50 vesmir:55 galeria:15', '20:00', ['oceany:60 vesmir:55 karpaty:55 rim:50', 'vesmir:55 oceany:60 rim:50 karpaty:55', 'rim:50 karpaty:55 oceany:60 vesmir:55']],
  [st('nocne', 'Nočné kino', 'CZ', 1), 'bb:55 dexter:55 sherlock:95 house:50 got:65', '20:15', ['parazit:145 bb:55 bb:55 pulp:160', 'otec:185 got:65 got:65', 'klub:150 sherlock:95 votrelec:125']],
  [st('zlata', 'Zlatá', 'SK', 1), 'panelak:55 nemocnica:60 rozpravka:15 varenie:30 popoluska:95 panelak:55', '19:15', ['princezna:95 vesnicko:110 ciara:125', 'perinbaba:100 kolja:120 unos:110', 'popoluska:85 korza:135 nemocnica:60', 'panelak:55 vesnicko:110 nemocnica:60']],
  [st('klubart', 'Klub Art', 'CZ', 1), 'malba:55 galeria:15 cesta:55 koncert:90 nemocnica:60', '20:00', ['amadeus:170 malba:55', 'leto:80 frida:130 galeria:15', 'masaryk:115 koncert:90', 'korza:130 oddeleni:60 oddeleni:60']],
  [st('wisla', 'Wisła TV', 'PL', 2), 'rano:120 house:55 kviz:50 rim:50 priatelia:30 spravy:25', '20:00', ['gladiator:205 spravy:20 got:65', 'jursky:165 talk:45 dexter:60', 'prsten:235 spravy:20']],
  [st('balaton', 'Balaton', 'HU', 2), 'spravy:20 varenie:35 karpaty:55 tresk:30 sportspravy:20 house:55', '19:45', ['kviz:60 matrix:180 talk:45', 'pociatok:195 talk:45 bb:55', 'kviz:60 rytier:200']],
  [st('albion', 'Albion', 'GB', 3), 'spravy:30 vesmir:55 rim:55 varenie:30 oceany:55', '20:30', ['sherlock:95 spravy:30 cernobyl:65', 'cernobyl:65 cernobyl:65 spravy:30', 'sherlock:95 sherlock:95 spravy:30']],
];

const MIN = 60_000;

export function ukazka(teraz: number, dopredu = 9, dozadu = 31): Program {
  const relacie: Relacia[] = [];
  const casti = new Map<string, number>();
  const zvysok = (a: number, b: number) => ((a % b) + b) % b;
  for (const [stanica, denne, vecer, vecery] of PLAN) {
    const den0 = new Date(teraz);
    den0.setHours(5, 0, 0, 0);
    den0.setDate(den0.getDate() - dozadu);
    for (let d = 0; d < dozadu + dopredu; d++) {
      const poradie = d - dozadu + 1; // včerajšok má poradie 0
      const rano = new Date(den0); rano.setDate(rano.getDate() + d);
      const zajtra = new Date(rano); zajtra.setDate(zajtra.getDate() + 1);
      const [h, m] = vecer.split(':').map(Number);
      const zlom = new Date(rano); zlom.setHours(h, m);
      const pridaj = (kluc: string, od: number, doo: number) => {
        const t = K[kluc];
        const r: Relacia = { zanre: [], krajiny: [stanica.krajina!], ...t, id: `${stanica.id}@${od}`, stanica: stanica.id, od, do: doo };
        if (t.druh === 'serial') {
          const n = (casti.get(kluc) ?? 3) + 1; casti.set(kluc, n);
          r.seria = 1 + Math.floor(n / 10); r.cast = 1 + (n % 10);
        }
        if (!t.dlzkaFilmu) delete r.dlzkaFilmu;
        relacie.push(r);
      };
      const napln = (zoznam: string[], od: number, doo: number, posun: number) => {
        for (let i = posun; od < doo; i++) {
          const [k, dl] = zoznam[zvysok(i, zoznam.length)].split(':');
          let koniec = od + Number(dl) * MIN;
          if (doo - koniec < 12 * MIN) koniec = doo;
          pridaj(k, od, Math.min(koniec, doo));
          od = koniec;
        }
      };
      const cezDen = denne.split(' ');
      napln(cezDen, rano.getTime(), zlom.getTime(), poradie);
      let t = zlom.getTime();
      for (const p of vecery[zvysok(poradie, vecery.length)].split(' ')) {
        const [k, dl] = p.split(':');
        const koniec = Math.min(t + Number(dl) * MIN, zajtra.getTime());
        if (koniec <= t) break;
        pridaj(k, t, koniec); t = koniec;
      }
      napln(cezDen, t, zajtra.getTime(), poradie + 2);
    }
  }
  return { stanice: PLAN.map((p) => p[0]), relacie };
}
