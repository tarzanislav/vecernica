// SPDX-License-Identifier: Apache-2.0
// Skúšobné vzory pre iné programy a jazyky: vstup a presný očakávaný výsledok jadra.
// Zápis: node --experimental-strip-types 09-nastroje/vektory.mjs
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VZORY_ODPORUCANI, VZORY_TITULOV } from './vzory-suborov.mjs';
import { CHODY, citajMojeStanice, spojMojeStanice, zosuladStanice, citajOdporucania, citajStavRelacii, citajStavTitulov, spojTituly, priradMojeStanice, ktoreStanicePlatia, jeProdukcia, klucCasti, klucDna, klucStavu, klucTitulu, najblizsi, najdiTitul, najviacNaraz, naPolohu, odhadReklam, plagatyVecera, popisStavu, posunDni, pripravKatalog, rozober, rozpoznajStanicu, sito, temyRelacie, vahyDna, vyhovuje, vytvorIndex, zapisVyber, zlozJedalnicek, zlozVecer } from '../04-jadro/index.ts';
import { najdiDruh, najdiZanre } from '../04-jadro/src/hladanie/slovnik.ts';
import { najdiKrajiny, vyrobaZOpisu } from '../04-jadro/src/program/krajiny.ts';
import { doplnZTextu } from '../04-jadro/src/program/temy.ts';
import { velkyProgram, VETY } from './velky-program.mjs';
import { testovacie } from '../03-data/vzorky/testovacie.ts';

process.env.TZ = 'Europe/Bratislava';
const MIN = 60_000, H = 60 * MIN;
const polnoc = new Date(2026, 11, 26).getTime(), teraz = polnoc + 18 * H;
const s = (t) => Math.round(t / 1000);
const stanice = [['a', 'Javor', 'SK'], ['b', 'Dolina', 'CZ'], ['c', 'Kinosál', 'CZ']].map(([id, nazov, krajina]) => ({ id, nazov, krajina, poradie: 1 }));
const r = (id, stanica, od, dlzka, nazov, druh, viac = {}) => ({ id, stanica, od: polnoc + od * MIN, do: polnoc + (od + dlzka) * MIN, nazov, druh, zanre: [], ...viac });
const relacie = [
  r('1', 'a', 1140, 30, 'Správy', 'spravy', { nazivo: true, titulky: true }),
  r('2', 'a', 1215, 170, 'Oceľové nebo', 'film', { rok: 1999, zanre: ['akcny', 'scifi'], hodnotenie: 8.4, dlzkaFilmu: 136, ludia: ['Ján Vymyslený'] }),
  r('3', 'b', 1200, 60, 'Doktor Hrach', 'serial', { rok: 2005, krajiny: ['GB'], zanre: ['drama'], hodnotenie: 7.9, seria: 2, cast: 5 }),
  r('4', 'b', 1260, 95, 'Smiech do tmy', 'film', { rok: 2021, krajiny: ['CZ', 'SK'], zanre: ['komedia'], hodnotenie: 6.2, premiera: true }),
  r('5', 'c', 1215, 120, 'Nočná hliadka', 'film', { rok: 1987, krajiny: ['CS'], zanre: ['krimi', 'horor'], hodnotenie: 7.1 }),
  r('6', 'c', 1340, 110, 'Dom na konci', 'film', { rok: 1991, krajiny: ['SK'], zanre: ['horor'], hodnotenie: 5.8 }),
  r('7', 'a', 1440 + 1215, 100, 'Zimná cesta', 'film', { rok: 2016, zanre: ['dobrodruzny'], hodnotenie: 7.7 }),
];
const kontext = { teraz, polnoc, videne: new Set([klucTitulu(relacie[2])]), chcem: new Set([klucTitulu(relacie[4])]), oblubeneStanice: new Set(['b']) };
const vety = ['film', 'film nad 7', 'film po 20:00 nad 8', 'film o 20:15', 'čo ide o 20:30', 'bez hororu a krimi', 'film bez hororu', 'krimi alebo komédia', 'na Doline', 'film okrem Javora', 'nevidené', 'chcem vidieť',
  'moje stanice', 'premiéra', 'bez titulkov', 'film do 22:30', 'film do 100 minút', 'film dlhší ako 2 hodiny', '90. roky', 'film starší ako 1990', 'zajtra film', 'v nedeľu film', 'večer sci-fi', 'Vymysleným', 'naživo', 'slovenský film', 'československá produkcia', 'iba seriály', 'včera film', ''];
const tituly = [
  { druh: 'movie', cislo: 1, nazov: 'Oceľové nebo', povodny: 'Steel Sky', rok: 1999, tmdb: 900001, dlzka: 136 },
  { druh: 'movie', cislo: 2, nazov: 'Púšť', povodny: 'Desert', rok: 1984, tmdb: 900002, dlzka: 137 },
  { druh: 'movie', cislo: 3, nazov: 'Púšť', povodny: 'Desert', rok: 2021, tmdb: 900003, dlzka: 155 },
  { druh: 'show', cislo: 4, nazov: 'Doktor Hrach', povodny: 'Doctor Pea', rok: 2004, tmdb: 900004 },
];
const index = vytvorIndex(tituly);
const hladane = [
  { nazov: 'Oceľové nebo', druh: 'film', rok: 1999, minuty: 170 }, { nazov: 'OCELOVE NEBO', druh: 'film', minuty: 170 }, { nazov: 'Oceľové nebo', druh: 'film', minuty: 50 },
  { nazov: 'Púšť', druh: 'film', rok: 2021, minuty: 190 }, { nazov: 'Púšť', druh: 'film', rok: 1985, minuty: 160 }, { nazov: 'Púšť', druh: 'film', minuty: 190 },
  { nazov: 'Doktor Hrach IV (12)', druh: 'serial', rok: 2007, minuty: 60 }, { nazov: 'Doktor Hrach', druh: 'film', rok: 2004, minuty: 60 }, { nazov: 'Čokoľvek', druh: 'film', tmdb: 'movie/900001', minuty: 60 },
];
const vecer = { od: polnoc + 1170 * MIN, do: polnoc + 1440 * MIN };
const os = { od: polnoc + 16 * H, do: polnoc + 29 * H, stred: polnoc + 20 * H, sila: 0.78 };

const OPISY = ['Československý film (1976)', 'Československý film z roku 1976 o láske.', 'Slovenský film, 1995.', 'ČR 2004. Komédia.', 'USA, 1999', '1999, USA', 'Film (ČSSR, 1968). Príbeh.', 'Britsko-americký triler (2011) o špiónoch.', 'Francúzska komédia (1974).', 'Príbeh z roku 1945 o vojakovi.', 'Český dokument o rieke.', 'Česká televízna rozprávka z roku 1983.', 'Francúzska kuchyňa v našich domácnostiach.', 'Slovenský seriál', 'Německý seriál (2019)', 'Hrajú: Ján Vymyslený.', 'Nič.', '', `${'x '.repeat(39)}(1999)`, `${'x '.repeat(41)}(1999)`, `${'dlhý úvod '.repeat(18)} Československý film (1976)`];
const KATEGORIE = [[['film'], 90, false], [['Pohádka', 'film'], 80, false], [['Detská'], 30, false], [['seriál', 'krimi'], 50, true], [['krimi'], 50, false], [['krimi'], 75, false], [['krimi'], 74, false], [['Dokument', 'příroda'], 50, false], [['Dokumentární film'], 90, false],
  [['Hudba'], 60, false], [['Umenie'], 60, false], [['Sci-Fi'], 100, false], [['Movie / Drama'], 100, false], [['Sorozat', 'vígjáték'], 40, false], [['Serial kryminalny'], 50, false], [['Zprávy'], 25, false], [['Zábava'], 60, true], [['Reality show'], 45, false], [['Životopisný'], 110, false], [[], 30, true], [[], 90, false]];
const UVODY = [['Popoluška', 'film', 'Klasická rozprávka o dievčine.'], ['Rozprávka na dobrú noc', 'deti', undefined], ['Skladateľ', 'film', 'Životopisný film o skladateľovi.'], ['Filmový klub: Tieň', 'film', 'Klubový film z festivalu.'], ['Večer', 'film', `${'a'.repeat(88)} biografia`], ['Večer', 'film', `${'a'.repeat(70)} biografia`], ['Kuchyňa', 'zabava', 'Pohádka o cibuli.']];

// Veľký vymyslený program cez víkend, keď sa mení letný čas; výsledky sú zapísané ako počet a odtlačok.
const velky = velkyProgram();
const poradie = new Map(velky.relacie.map((x, i) => [x.id, i]));
/** FNV-1a, 32 bitov, z poradových čísel relácií (každé 4 bajty, najnižší prvý). */
const odtlacok = (cisla) => { let h = 0x811c9dc5; for (const c of cisla) for (let k = 0; k < 4; k++) { h ^= (c >>> (8 * k)) & 255; h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); };
const zaznam = (z) => { const c = z.map((x) => poradie.get(x.id)); return { pocet: c.length, odtlacok: odtlacok(c), prve: c.slice(0, 5) }; };
const mnozina = (pole) => ({ ...velky.kontext, videne: new Set(velky.kontext.videne), chcem: new Set(velky.kontext.chcem), oblubeneStanice: new Set(velky.kontext.oblubeneStanice), ...pole });
const vecerVelky = (den, od, doo) => ({ od: new Date(posunDni(velky.kontext.polnoc, den)).setHours(0, od, 0, 0), do: new Date(posunDni(velky.kontext.polnoc, den)).setHours(0, doo, 0, 0) });
/** Každá podmnožina ôsmich staníc je iná úloha; pokazené číslo v hodnotení sa v niektorej prejaví. */
const podmnoziny = Array.from({ length: 255 }, (_, i) => { const m = i + 1, st = new Set(velky.stanice.filter((_, j) => m & (1 << j)).map((x) => x.id)); return velky.relacie.filter((x) => st.has(x.stanica)); });
const na4 = (n) => Math.round(n * 1e4) / 1e4;
const chodyVsetky = CHODY.map((c) => c.id), dniVelke = [-1, 0, 1].map((d) => posunDni(velky.kontext.polnoc, d));
const chcemVelke = new Set(velky.kontext.chcem);
const presne = ({ stanice: st, relacie: rel, kontext: kx }) => ({
  poznamka: 'Časy sú sekundy od 1970 UTC, pásmo Európa/Bratislava. V nedeľu 28. 3. 2027 sa mení letný čas. Poradové číslo relácie je jej miesto v zozname od nuly.',
  kontext: { ...kx, teraz: s(kx.teraz), polnoc: s(kx.polnoc) }, stanice: st, relacie: rel.map(({ id, ...x }) => ({ ...x, od: s(x.od), do: s(x.do) })),
});

// Vymyslený katalóg a vymyslení dodávatelia A, B, C: rovnaké stanice, iné čísla, názvy a id.
// Mená skutočných staníc sem nepatria, vzory si berú aj projekty, ktoré ich v repozitári mať nesmú.
const novaStanica = (id, nazov, viac = {}) => { const k = id.slice(0, 2).toUpperCase(); return { id, nazov, ...(k === 'CS' ? {} : { krajina: k }), poradie: { PL: 2, HU: 2, AT: 3 }[k] ?? 1, plati: k === 'CS' ? ['SK', 'CZ'] : [...new Set([k, 'SK', 'CZ'])], ...viac }; };
const SKUSOBNY_KATALOG = [
  novaStanica('sk.javor', 'Javor', { aliasy: ['JVR 1', 'Javor Jeden'], dvb: ['8442.12.501'] }),
  novaStanica('sk.javorplus', 'Javor Plus'), novaStanica('sk.javorsport', 'Javor Šport', { aliasyDoma: ['Šport'] }),
  novaStanica('cz.lipka1', 'Lipka1', { dvb: ['8395.2.701'] }), novaStanica('cz.lipka2', 'Lipka2'), novaStanica('cz.lipka24', 'Lipka24', { aliasy: ['LPK 24'] }), novaStanica('cz.lipka1sever', 'Lipka1 Sever'),
  novaStanica('cz.lipkadeti', 'Lipka :D', { aliasy: ['Lipka Deti', 'Lipka :D / Lipka Umenie'] }),
  novaStanica('sk.breza', 'Breza SK'), novaStanica('cz.breza', 'Breza'), novaStanica('cz.brezavir', 'Breza VIR', { aliasyDoma: ['Vir'] }), novaStanica('hu.vir', 'Vir'),
  novaStanica('cs.orol', 'Orol'), novaStanica('cs.orolgeografia', 'Orol Geografia'), novaStanica('cs.orolgeografiadivocina', 'Orol Geografia Divočina'), novaStanica('cs.orolkinematografia', 'Orol Kinematografia'),
  novaStanica('cs.sovaplus', 'Sova+', { tvgId: ['owl-one'] }), novaStanica('at.kamzik2', 'Kamzík 2'),
  { ...novaStanica('sk.lesna', 'Lesná', { dvb: ['8442.12.502'] }), plati: ['SK'] }, { ...novaStanica('cz.lesna', 'Lesná', { dvb: ['8395.2.702'] }), plati: ['CZ'] },
  novaStanica('sk.horska', 'Horská', { zaniknuta: true }), novaStanica('sk.horskanova', 'Horská', { aliasy: ['Horská TV'] }), novaStanica('sk.jazerna', 'Jazerná', { zaniknuta: true }),
];
const DODAVATELIA = [
  { dodavatel: 'A', popis: 'názvy s kvalitou a krajinou, tvg-id v tvare názov.krajina', stanice: [
    ['101', 'SK: Javor HD', 'Javor.sk'], ['102', 'SK: Javor SD', 'Javor.sk'], ['103', 'SK| Javor FHD', 'JAVOR.sk'], ['104', 'SK| Javor +1', 'Javor.sk'], ['105', 'CZ: Lipka24 HD', 'Lipka24.cz'], ['106', 'CZ: Breza 4K', 'Breza.cz'], ['107', 'PL: Orol HD', 'Orol.pl'], ['108', '[SK] Breza (SK) UHD', 'Breza.sk']] },
  { dodavatel: 'A', popis: 'ten istý dodávateľ po zmene: iné čísla, premenovaná, pridaná a odobratá stanica', stanice: [
    ['7', 'JVR 1 HD', 'Javor.sk'], ['8', 'Lipka 24', 'Lipka24.cz'], ['9', 'Breza', 'Breza.cz'], ['10', 'Breza VIR HD', 'BrezaVir.cz']] },
  { dodavatel: 'B', popis: 'tvg-id sú iba čísla, rozhoduje názov; bez krajiny nejasný názov označenie nedostane', stanice: [
    ['1', 'Javor Jeden', '4411'], ['2', 'lipka1 hd', '4412'], ['3', 'Lipka Deti', '4413'], ['4', 'Šport', '4414'], ['5', 'SK Šport', '4415'], ['6', 'Vir', '4416'], ['7', 'CZ | Vir', '4417'], ['8', 'Morská', '4418'], ['9', '', '4419'], ['10', 'Lesná', '4420'], ['11', 'TV Javor', '4421'], ['12', 'Lipka :D / Lipka Umenie HD', '4422']] },
  { dodavatel: 'B', popis: 'krajinu uvádza celý zoznam', krajina: 'CZ', stanice: [['1', 'Vir', '5501'], ['2', 'Breza', '5502'], ['3', 'Šport', '5503'], ['4', 'Lesná', '5504']] },
  { dodavatel: 'C', popis: 'tvg-id je pri niektorých staniciach nesprávne, pri iných je názov neznámy', stanice: [
    ['1', 'Javor Plus', 'Javor.sk'], ['2', 'Program 3', 'Lipka2.cz'], ['3', 'Breza', 'Breza.bg'], ['4', 'Breza', ''], ['5', 'Breza', 'Breza.sk'], ['6', 'Javor+1 HD', ''], ['7', 'Kamzík 2 +2h', 'Kamzik2.at'], ['8', 'Sova+', ''], ['9', 'SOVA+ HD', ''], ['10', 'Program 5', 'OWL-ONE'], ['11', 'Orol Kinematogr HD', ''], ['12', 'Orol Geogra', ''], ['13', 'Orol Kin', ''], ['14', 'Lipka1 Sever HD', 'Lipka1.cz']] },
  { dodavatel: 'C', popis: 'anténa a zaniknuté stanice', stanice: [
    ['1', 'Program 1', '', '8442.12.501'], ['2', 'Program 2', '', '1.1.1'], ['3', 'Lesná', '', '8395.2.702'], ['4', 'Lesná', '', '8442.12.502'], ['5', 'CZ: Lesná HD', '', '8442.12.502'], ['6', 'Horská', 'owl-one', '8442.12.501'], ['7', 'Horská HD'], ['8', 'Horská TV +1'], ['9', 'Jazerná'], ['10', 'Program 4', 'owl-one', '8442.12.501']] },
];
// Vety, pri ktorých rozhoduje zápor, dĺžka, čas slovom alebo ďalší názov stanice.
const KATALOG_VIET = [
  novaStanica('sk.javor', 'Javor'), novaStanica('sk.javortamto', 'Javor Tamto', { aliasy: ['Tamto'] }), novaStanica('sk.javorsport', 'Javor Šport', { aliasyDoma: ['Šport'] }),
  novaStanica('sk.bor', 'BOR'), novaStanica('sk.borko', 'BORKO', { aliasy: ['BOR BORKO'] }), novaStanica('sk.bor24', 'BOR 24'), novaStanica('cz.lp1', 'LP1'), novaStanica('cz.lp24', 'LP24'), novaStanica('cz.tvbukov', 'TV Bukov', { aliasy: ['Bukov'] }),
];
const VETY_NAVYSE = ['dnes nič strašidelné', 'nič s vraždou', 'dnes žiadny horor', 'nič pre deti', 'dnes nič', 'Nie je čas spať', 'film na 2 hodiny', 'niečo na 90 minút', 'film na hodinu', 'dvojhodinový film', 'film 90 minút', 'film pred 2 hodinami', 'film do 22 hodiny', 'film o 8 hodine', 'film o 20. hodine', 'film 2',
  'film na Tamto', 'film Tamto', 'film tamto', 'film okrem Tamta', 'film na Bukove', 'film na Televízii Bukov', 'na stanici Tamto', 'film na lp 1', 'na LP 24', 'bor24', 'film na Borke', 'film na Borku', 'krimi na Tamto, Bukove alebo Borke', 'niečo na šport', 'na Šport',
  'film okolo ôsmej', 'film okolo 20:15', 'krimi okolo polnoci', 'film pre celú rodinu', 'starý film', 'starý český film', 'nový slovenský film', 'žiadne staré filmy', 'čiernobiely film', 'film v pôvodnom znení'];
// Vymyslený súbor od programu, ktorý relácie sťahuje: každý stav raz a po ňom to, čo sa má preskočiť alebo opraviť.
const STAV_OD = 1798312500;
const stavova = (stanica, minut, nazov, zvysok) => ({ stanica, od: STAV_OD + minut * 60, do: STAV_OD + (minut + 50) * 60, nazov, ...zvysok });
const SUBOR_STAVU = { format: 'stav-relacii', verzia: 1, kedy: 1798456000, relacie: [
  stavova('a', 0, 'Doktor Hrach', { idStanice: 'sk.javor', stav: 'stahuje', podiel: 0.42 }), stavova('a', 60, 'Večer pri jazere', { idStanice: 'sk.javor', stav: 'caka' }), stavova('b', 0, 'Zlatá lipa', { stav: 'pripravene' }),
  stavova('b', 60, 'Cesta okolo mlyna', { stav: 'hotove', podiel: 1 }), stavova('b', 120, 'Tajomstvo starej veže', { stav: 'nejde', dovod: 'Stanica túto reláciu v archíve nemá.' }),
  stavova('d', 0, 'Dvakrát zapísaná', { stav: 'caka' }), stavova('d', 0, 'Dvakrát zapísaná', { stav: 'stahuje', podiel: 0.999 }), stavova('d', 60, 'Podiel mimo rozsahu', { stav: 'stahuje', podiel: 1.5 }),
  stavova('c', 0, 'Stav z budúcnosti', { stav: 'prevadza' }), { stanica: 'c', od: STAV_OD, nazov: 'Bez konca', stav: 'caka' },
] };
// Moje stanice z dvoch vymyslených programov a stanice, ktoré má čitateľ.
const moja = (stanica, nazovStanice, idStanice) => ({ stanica, ...(idStanice ? { idStanice } : {}), nazovStanice });
const NASE_STANICE = { zmenene: 1798470000, stanice: [moja('a', 'Javor HD', 'sk.javor'), moja('b', 'Javor SD', 'sk.javor'), moja('m', 'Miestna'), moja('l', 'Lipa', 'sk.lipa')] };
const STANICE_Z_WEBU = [{ zmenene: 1798474000, stanice: [moja('sk.lipa', 'Lipa', 'sk.lipa'), moja('sk.javor', 'Javor', 'sk.javor')] }, { zmenene: 1798478000, stanice: [moja('sk.lipa', 'Lipa', 'sk.lipa')] }];
const SUBOR_MOJICH = { format: 'moje-stanice', verzia: 1, zmenene: 1798460000, stanice: [
  moja('7', 'Javor', 'sk.javor'), moja('12', 'Lesná'), moja('30', 'Vzdialená', 'pl.vzdialena'), moja('8', 'Javor HD', 'sk.javor'), moja('15', 'Horská HD', 'cz.horska'), { stanica: '99' }, moja('12', 'Lesná'),
] };
const MOJE_MAME = [{ id: 'a', nazov: 'Horská', krajina: 'CZ', poradie: 1, idStanice: 'cz.horska' }, { id: 'b', nazov: 'Lesná HD', poradie: 4 }, { id: 'c', nazov: 'Javor', krajina: 'SK', poradie: 1, idStanice: 'sk.javor' }];
/** Čas, v ktorom sa vzory čítajú: pondelok 28. 12. 2026 o 20:00. */
const CITANE = 1798484400;
const skus = (f) => { try { return f(); } catch (e) { return { odmietnute: e.message }; } };
const parujem = (z, kde, krajina) => z.map(([nazov, tvgId, dvb]) => ({ nazov, ...(tvgId ? { tvgId } : {}), ...(dvb ? { dvb } : {}), ...(({ id, podla } = { id: null }) => ({ id, ...(podla ? { podla } : {}) }))(rozpoznajStanicu({ nazov, tvgId, dvb, krajina }, kde)) }));
const stanicePreVyber = [{ id: '101', nazov: 'Javor', krajina: 'SK', poradie: 1, idStanice: 'sk.javor' }, { id: 'x9', nazov: 'Dolina', krajina: 'CZ', poradie: 1 }];
const preVyber = [
  r('v3', 'x9', 1260, 95, 'Smiech do tmy', 'film', { rok: 2021, povodny: 'Laughter', tmdb: 'movie/900005' }),
  r('v1', '101', 1215, 60, 'Doktor Hrach', 'serial', { seria: 2, cast: 5, podnazov: 'Nový začiatok', imdb: 'tt9000001' }),
  r('v2', 'x9', 1215, 45, 'Správy', 'spravy'), r('v1b', '101', 1215, 60, 'Doktor Hrach', 'serial'),
];
/** Obrazovka 1280 × 720: ponuka, dva riadky plagátov a úzky stĺpec vpravo. */
const PRVKY = [[16, 14, 120, 44], [150, 14, 120, 44], [284, 14, 120, 44], [16, 300, 220, 200], [246, 300, 220, 200], [476, 300, 220, 200], [16, 520, 450, 60], [476, 520, 220, 60], [1100, 14, 160, 44], [1100, 560, 160, 44], [300, 80, 0, 0]].map(([x, y, sirka, vyska]) => ({ x, y, sirka, vyska }));
const SMERY = ['vlavo', 'vpravo', 'hore', 'dole'];
const vahyZapis = (rel, vyniknut) => vahyDna(rel, vyniknut, (x) => (kontext.chcem.has(klucTitulu(x)) ? 1 : kontext.videne.has(klucTitulu(x)) ? -1 : 0), polnoc + 20.5 * H);

export const vektory = {
  'program.json': { poznamka: 'Časy sú sekundy od 1970 UTC, pásmo Európa/Bratislava.', teraz: s(teraz), polnoc: s(polnoc), kontext: { videne: [...kontext.videne], chcem: [...kontext.chcem], oblubeneStanice: [...kontext.oblubeneStanice] }, stanice, relacie: relacie.map((x) => ({ ...x, od: s(x.od), do: s(x.do) })) },
  'poziadavky.json': vety.map((veta) => { const v = rozober(veta, stanice, { teraz }); return { veta, stitky: v.stitky, filter: v.filter, vyhovuju: relacie.filter((x) => vyhovuje(x, v.filter, kontext)).map((x) => x.id) }; }),
  'stav-relacii.json': (() => {
    const v = citajStavRelacii(JSON.stringify(SUBOR_STAVU)), podla = new Map(v.relacie.map((x) => [klucStavu(x), x]));
    return {
      poznamka: 'Čo s odovzdaným výberom urobil program, ktorý relácie sťahuje. Večernica súbor iba číta. Neznámy stav a záznam bez povinného poľa sa berú, ako keby chýbali; keď je relácia dvakrát, platí posledný záznam; podiel platí iba pri stahuje a dovod iba pri nejde.',
      subor: SUBOR_STAVU, vysledok: { kedy: s(v.kedy), relacie: v.relacie.map((x) => ({ ...x, od: s(x.od), do: s(x.do), popis: popisStavu(x) })), vynechane: v.vynechane },
      parovanie: [['a', 0], ['a', 60], ['b', 0], ['c', 0]].map(([stanica, m]) => { const od = STAV_OD + m * 60; return { stanica, od, stav: podla.get(klucStavu({ stanica, od: od * 1000 }))?.stav ?? null }; }),
    };
  })(),
  'moje-stanice.json': (() => {
    const v = citajMojeStanice(JSON.stringify(SUBOR_MOJICH)), lesna = [moja('b', 'Lesná')], horska = [moja('a', 'Horská', 'cz.horska')];
    const pripady = [[lesna, 5, horska, 6], [lesna, 6, horska, 5], [lesna, 5, horska, 5], [[], 0, horska, 0], [lesna, 0, [], 0], [lesna, 5, [], 6], [[], 6, horska, 5], [lesna, 0, horska, 0, true], [lesna, 0, horska, 9, true], [lesna, 0, [], 0, true], [lesna, 0, [moja('12', 'Lesná HD')], 9, true]];
    return {
      poznamka: 'Ten istý výber staníc vo viacerých programoch. Stanica sa hľadá podľa idStanice, potom podľa názvu, pole stanica platí iba v programe, ktorý súbor zapísal. null = čitateľ stanicu nemá, čaká na svojom mieste a v jeho súbore sa vráti bez zmeny. predSpojenim = vlastný zoznam zostavil človek skôr, než sa programy spojili; vtedy sa zoznamy spoja, najprv stanice z Večernice.',
      subor: SUBOR_MOJICH, vysledok: v, mame: MOJE_MAME, priradenie: priradMojeStanice(v.stanice, MOJE_MAME),
      platia: pripady.map(([stanice, zmenene, cudzie, cas, predSpojenim]) => { const vlastny = { zmenene, stanice, ...(predSpojenim ? { predSpojenim } : {}) }, cudzi = { zmenene: cas, stanice: cudzie }; const platia = ktoreStanicePlatia(vlastny, cudzi); return { vlastny, cudzi, platia, ...(platia === 'spojit' ? { spolu: spojMojeStanice({ zmenene, stanice }, cudzi) } : {}) }; }),
    };
  })(),
  'stav-titulov.json': (() => {
    const vysledky = VZORY_TITULOV.map((x) => skus(() => { const { tituly, vynechane } = citajStavTitulov(JSON.stringify(x), CITANE * 1000); return { tituly, vynechane }; }));
    const spoj = (kde) => spojTituly(kde.map((i) => ({ zariadenie: VZORY_TITULOV[i].zariadenie, tituly: vysledky[i].tituly, tu: true }))).map(({ hladanie, ...t }) => t);
    return {
      poznamka: 'Čo človek videl, rozpozeral, stiahol a chce vidieť. Pri každom stave platí väčšie zmenene. subory sú vstupy, vysledky ich prečítanie v čase teraz, spolu je spojenie viacerých súborov; výsledok nesmie závisieť od ich poradia, poradie titulov v ňom nič neznamená.',
      teraz: CITANE, subory: VZORY_TITULOV, vysledky, spolu: [[0, 1], [3, 4, 5]].map((kde) => ({ subory: kde, tituly: spoj(kde) })),
    };
  })(),
  'odporucania.json': {
    poznamka: 'Čo program navrhuje pozrieť, zapísané ako vo výbere. Nikdy to nie je povel na stiahnutie. Relácie vo výsledku sú podľa poradia, bez poradia idú na koniec; neznámy dôvod sa vynechá.',
    teraz: CITANE, subory: VZORY_ODPORUCANI, vysledky: VZORY_ODPORUCANI.map((x) => skus(() => { const v = citajOdporucania(JSON.stringify(x), CITANE * 1000); return { ...v, vytvorene: s(v.vytvorene), platiDo: s(v.platiDo), relacie: v.relacie.map((y) => ({ ...y, od: s(y.od), do: s(y.do) })) }; })),
  },
  // Rozpis testovacieho režimu: bežný deň, noc po polnoci, prelom roka a obe zmeny času.
  'testovaci-rezim.json': (() => {
    const kedy = [[2026, 11, 29, 21], [2026, 11, 30, 1], [2026, 11, 31, 23, 30], [2027, 0, 1, 4, 59], [2027, 2, 28, 1, 30], [2027, 2, 28, 3, 30], [2027, 9, 31, 1], [2027, 9, 31, 4]];
    return {
      znak: { nazov: 'testovaci-rezim', obsah: { format: 'testovaci-rezim', verzia: 1, zariadenie: 'aaaaaaa1' } },
      poznamka: 'Čo v testovacom režime beží v čase teraz; s je poradie stanice v 03-data/ROZHRANIE.md, časy sú sekundy UTC a deň sa počíta v pásme Európa/Bratislava.',
      rozpis: kedy.map((k) => {
        const t = new Date(...k).getTime(), v = testovacie(t, () => undefined);
        return { teraz: s(t), bezi: v.relacie.filter((x) => x.od <= t && x.do > t).map((x) => ({ s: v.stanice.findIndex((y) => y.id === x.stanica), od: s(x.od), do: s(x.do), nazov: x.nazov, rok: x.rok })) };
      }),
    };
  })(),
  'pre-web.json': (() => {
    let nas = NASE_STANICE;
    const kroky = STANICE_Z_WEBU.map((web) => { nas = zosuladStanice(nas, web, false) ?? nas; return { web, vysledok: nas.stanice.map((x) => x.nazovStanice) }; });
    const pripady = [[['Javor', 'Lipa'], 0, ['Dub', 'Lipa'], 0, false], [['Javor', 'Lipa'], 0, ['Dub', 'Lipa'], 0, true], [['Javor'], 0, ['Dub'], 7, false], [['Javor'], 7, ['Dub'], 7, false], [['Javor'], 7, ['Dub'], 7, true], [['Javor'], 8, ['Dub'], 7, true], [[], 0, ['Dub'], 0, false], [['Javor'], 0, [], 0, true], [['Javor'], 9, ['Dub'], 7, false, true], [['Javor'], 9, [], 7, false, true]];
    const zoznam = (mena, zmenene) => ({ zmenene, stanice: mena.map((n) => moja(`sk.${n.toLowerCase()}`, n, `sk.${n.toLowerCase()}`)) });
    return {
      poznamka: 'Moje stanice z iného počítača. Cez web ide iba stanica s trvalým označením; čo sa poslať nedá, ostane príjemcovi na svojom mieste a druhá verzia zrušenej stanice odíde s ňou. webJeMensi = zoznam z webu má menšie zariadenie, rozhoduje iba pri rovnakom čase. prvyRaz = spoločný zoznam ešte nebol, preto sa zoznamy spoja. null = platí doterajší zoznam.',
      stanice: { nas: NASE_STANICE, kroky },
      platia: pripady.map(([a, casA, b, casB, webJeMensi, prvyRaz]) => { const vlastny = { ...zoznam(a, casA), ...(prvyRaz ? { prvyRaz } : {}) }, web = zoznam(b, casB); return { vlastny, web, webJeMensi, vysledok: zosuladStanice(vlastny, web, webJeMensi) }; }),
    };
  })(),
  'vety.json': {
    poznamka: 'Vety navyše k poziadavky.json: zápor, dĺžka, čas slovom, ďalšie názvy staníc z katalógu a slová, ktoré sa použiť nedali (nevyuzite). V programe je relácia s názvom „Nie je čas spať“.',
    teraz: s(teraz), katalog: KATALOG_VIET, nazvy: ['nie je cas spat'], stanice: KATALOG_VIET.map((x) => ({ id: x.id, nazov: x.nazov, krajina: x.krajina, poradie: x.poradie, idStanice: x.id })),
    vety: VETY_NAVYSE.map((veta) => { const v = rozober(veta, KATALOG_VIET.map((x) => ({ id: x.id, nazov: x.nazov, krajina: x.krajina, poradie: x.poradie, idStanice: x.id })), { teraz, nazvy: new Set(['nie je cas spat']), katalog: pripravKatalog(KATALOG_VIET) }); return { veta, stitky: v.stitky, nevyuzite: v.nevyuzite, filter: Object.fromEntries(Object.entries(v.filter).filter(([, x]) => !Array.isArray(x) || x.length)) }; }),
  },
  'parovanie.json': { tituly, hladane: hladane.map((h) => { const { minuty, ...x } = h; return { ...h, najdene: najdiTitul(index, { id: 'x', stanica: 'a', od: 0, do: minuty * MIN, zanre: [], ...x })?.cislo ?? null }; }) },
  'vecer.json': ['najlepsi', 'pokojny', 'pestry'].map((povaha) => ({ od: s(vecer.od), do: s(vecer.do), povaha, vyber: zlozVecer(relacie, { ...vecer, povaha, pripnute: new Set(), vynechane: new Set() }).relacie.map((x) => x.id) })),
  'temy.json': relacie.map((x) => ({ id: x.id, temy: temyRelacie(x), slovenska: jeProdukcia(x, 'SK'), ceska: jeProdukcia(x, 'CZ'), ceskoslovenska: jeProdukcia(x, 'CS'), ceskoslovenskaDo1989: jeProdukcia(x, 'CS', 1989) })),
  'jedalnicek.json': zlozJedalnicek(relacie, { dni: [polnoc, polnoc + 24 * H], chody: CHODY.map((c) => c.id), teraz }).map((d) => d.map((j) => ({ chod: j.chod, relacia: j.relacia?.id ?? null, ine: j.ine.map((x) => x.id) }))),
  'texty.json': {
    poznamka: 'Čo jadro vyčíta zo slov v programe: krajinu a rok z opisu, druh a žánre z kategórií, tri témy z úvodu opisu.',
    opisy: OPISY.map((opis) => ({ opis, ...vyrobaZOpisu(opis) })),
    krajiny: ['Slovensko', 'SK', 'svk', 'Česko', 'Česká republika', 'ČSSR', 'Československo', 'ČSR', 'USA', 'Veľká Británia', 'UK', 'Nemecko', 'SRN', 'Francie', 'Polska', 'Magyarország', 'XY', 'neznáma', ''].map((x) => ({ zapis: x, kody: najdiKrajiny([x]) })),
    kategorie: KATEGORIE.map(([kategorie, minuty, maCast]) => ({ kategorie, minuty, maCast, druh: najdiDruh(kategorie, minuty, maCast), zanre: najdiZanre(kategorie) })),
    temyZUvodu: UVODY.map(([nazov, druh, opis]) => { const x = { id: 'x', stanica: 'a', od: 0, do: 90 * MIN, nazov, druh, zanre: [], opis }; doplnZTextu(x); return { nazov, druh, opis, zanre: x.zanre }; }),
  },
  'velky-program.json': presne(velky),
  'velky-vysledky.json': {
    poznamka: 'Výsledky nad velky-program.json. Odtlačok je FNV-1a (32 bitov) z poradových čísel relácií, každé 4 bajty, najnižší prvý; relácie sú v poradí programu, pri večeri a jedálničku v poradí výberu.',
    kluce: { titulov: new Set(velky.relacie.map(klucTitulu)).size, casti: new Set(velky.relacie.map(klucCasti).filter(Boolean)).size, dni: Object.fromEntries([...velky.relacie.reduce((m, x) => m.set(klucDna(x.od), (m.get(klucDna(x.od)) ?? 0) + 1), new Map())]) },
    vety: VETY.map((veta) => { const v = rozober(veta, velky.stanice, { teraz: velky.kontext.teraz }); return { veta, stitky: v.stitky.map((x) => x.popis), filter: Object.fromEntries(Object.entries(v.filter).filter(([, x]) => !Array.isArray(x) || x.length)), ...zaznam(velky.relacie.filter(sito(v.filter, mnozina({})))) }; }),
    temy: Object.fromEntries([...velky.relacie.reduce((m, x) => { for (const t of temyRelacie(x)) m.set(t, [...(m.get(t) ?? []), x]); return m; }, new Map())].sort().map(([t, x]) => [t, zaznam(x)])),
    produkcia: Object.fromEntries(['SK', 'CZ', 'CS', 'CS-1989'].map((k) => [k, zaznam(velky.relacie.filter((x) => jeProdukcia(x, k.slice(0, 2), k.length > 2 ? 1989 : undefined)))])),
    vecer: ['najlepsi', 'pokojny', 'pestry'].flatMap((povaha) => [[0, 1080, 1440], [1, 720, 1500]].map(([den, od, doo]) => { const w = vecerVelky(den, od, doo), v = zlozVecer(velky.relacie, { ...w, povaha }); return { povaha, od: s(w.od), do: s(w.do), volne: v.volne, vyber: v.relacie.map((x) => poradie.get(x.id)) }; })),
    vecerPodmnoziny: {
      poznamka: 'Bit j čísla (poradie + 1) znamená stanicu j. Sobota 14:00 až 24:00. Úžitok na 4 desatinné miesta. Pripnutá je prvá relácia podmnožiny od 20:00, chcené tituly majú +60.',
      ...Object.fromEntries(['najlepsi', 'pokojny', 'pestry'].map((povaha) => [povaha, podmnoziny.map((rel) => { const w = vecerVelky(0, 840, 1440), v = zlozVecer(rel, { ...w, povaha }); return [na4(v.uzitok), v.volne]; })])),
      pripnute: podmnoziny.map((rel) => { const w = vecerVelky(0, 840, 1440), pin = rel.find((x) => x.od >= w.od + 6 * H && x.do <= w.do); const v = zlozVecer(rel, { ...w, povaha: 'pestry', pripnute: new Set(pin ? [pin.id] : []), bonus: (x) => (chcemVelke.has(klucTitulu(x)) ? 60 : 0) }); return [na4(v.uzitok % 1e6), odtlacok(v.relacie.map((x) => poradie.get(x.id)))]; }),
    },
    jedalnicekPodmnoziny: {
      poznamka: 'Tri dni od piatka 26. 3., všetky chody; teraz = piatok 7:07. Súčet bodov na 4 miesta a odtlačok výberu aj náhrad (prázdny chod = 4294967295).',
      vysledky: podmnoziny.map((rel) => { const v = zlozJedalnicek(rel, { dni: dniVelke, chody: chodyVsetky, teraz: velky.kontext.polnoc - 24 * H + 427 * MIN }).flat(); return [na4(v.reduce((a, j) => a + j.body, 0)), odtlacok(v.flatMap((j) => [j.relacia ? poradie.get(j.relacia.id) : 0xffffffff, ...j.ine.map((x) => poradie.get(x.id))]))]; }),
      poChodoch: Object.fromEntries(chodyVsetky.map((c) => [c, podmnoziny.filter((_, i) => (i + 1 & i) === 0).map((rel) => zlozJedalnicek(rel, { dni: dniVelke, chody: [c], teraz: velky.kontext.polnoc - 24 * H }).map(([j]) => [j.relacia ? poradie.get(j.relacia.id) : null, na4(j.body)]))])),
    },
    jedalnicek: zlozJedalnicek(velky.relacie, { dni: [0, 1].map((d) => posunDni(velky.kontext.polnoc, d)), chody: CHODY.map((c) => c.id), teraz: velky.kontext.teraz }).map((d) => d.map((j) => ({ chod: j.chod, relacia: j.relacia ? poradie.get(j.relacia.id) : null, ine: j.ine.map((x) => poradie.get(x.id)) }))),
  },
  'parovanie-stanic.json': {
    poznamka: 'Vymyslený katalóg a vymyslení dodávatelia, pravidlá sú v 03-data/STANICE.md. id je trvalé označenie, null = neznáma alebo nejasná stanica. Číslo je iba dočasný odkaz dodávateľa a do porovnania nevstupuje.',
    katalog: SKUSOBNY_KATALOG,
    zoznamy: DODAVATELIA.map((d) => ({ ...d, stanice: parujem(d.stanice.map((x) => x.slice(1)), pripravKatalog(SKUSOBNY_KATALOG), d.krajina).map((x, i) => ({ cislo: d.stanice[i][0], ...x })) })),
  },
  'vyber.json': { poznamka: 'Označené relácie a presný súbor, ktorý z nich vznikne. Rovnaká stanica a začiatok sú vo výbere raz.', stanice: stanicePreVyber, relacie: preVyber.map((x) => ({ ...x, od: s(x.od), do: s(x.do) })), vystup: JSON.parse(zapisVyber(preVyber, stanicePreVyber)), najviacNaraz: najviacNaraz(preVyber.slice(0, 3)) },
  'vahy.json': {
    poznamka: 'Váha relácie v prehľade: 3 výrazná, 2 bežná, 1 tichá, 0 drobná. Počíta sa po dňoch stanice. Relácie sú z program.json, chcené a videné z jeho kontextu, hlavný čas je 20:30.',
    ...Object.fromEntries(['filmy', 'spravy', 'sport', 'vsetko'].map((v) => [v, Object.fromEntries(stanice.map((st) => { const z = relacie.filter((x) => x.stanica === st.id && x.od < polnoc + 24 * H); return [st.id, vahyZapis(z, v)]; }))])),
  },
  'plagaty.json': {
    poznamka: 'Čo večer stojí za pozornosť, z velky-program.json: poradové čísla relácií. Začiatok je 19:30, váha 3 pre filmy a seriály.',
    vysledky: [0, 1].flatMap((den) => [3, 5, 8].map((najviac) => {
      const z = posunDni(velky.kontext.polnoc, den) + 19.5 * H, v = new Map();
      for (const st of velky.stanice) { const den2 = velky.relacie.filter((x) => x.stanica === st.id && x.od >= z - 14.5 * H && x.od < z + 9.5 * H); vahyDna(den2, 'filmy', () => 0, z + H).forEach((n, i) => v.set(den2[i].id, n)); }
      return { zaciatok: s(z), najviac, vyber: plagatyVecera(velky.relacie, { stanice: velky.stanice.map((x) => x.id), zaciatok: z, teraz: velky.kontext.teraz, najviac, vaha: (x) => v.get(x.id) ?? 0, chcene: (x) => chcemVelke.has(klucTitulu(x)) }).map((x) => poradie.get(x.id)) };
    })),
  },
  'pohyb.json': {
    poznamka: 'Pohyb šípkami: z ktorého prvku na ktorý sa ide (poradové čísla od nuly, -1 = nikam). Prvok bez plochy sa preskočí.',
    prvky: PRVKY, pohyb: Object.fromEntries(SMERY.map((smer) => [smer, PRVKY.map((z, i) => (z.sirka ? ((n) => (n < 0 ? -1 : n < i ? n : n + 1))(najblizsi(z, smer, PRVKY.filter((_, j) => j !== i))) : -1))])),
  },
  'reklamy.json': relacie.map((x) => ({ id: x.id, odhad: odhadReklam(x) })),
  'casova-os.json': { ...os, od: s(os.od), do: s(os.do), stred: s(os.stred), polohy: [16, 18, 19.5, 20, 20.25, 22, 26, 29].map((h) => ({ cas: s(polnoc + h * H), poloha: Number(naPolohu(os, polnoc + h * H).toFixed(6)) })) },
};
/** Veľký program má na každom riadku jednu reláciu, ostatné vzory sú odsadené. */
export const zapis = (meno, obsah) => (meno === 'velky-vysledky.json' ? `{\n${Object.entries(obsah).map(([k, x]) => `${JSON.stringify(k)}:${k === 'vety' ? `[\n${x.map((y) => JSON.stringify(y)).join(',\n')}\n]` : JSON.stringify(x)}`).join(',\n')}\n}\n` : meno === 'velky-program.json'
  ? `{"poznamka":${JSON.stringify(obsah.poznamka)},\n"kontext":${JSON.stringify(obsah.kontext)},\n"stanice":${JSON.stringify(obsah.stanice)},\n"relacie":[\n${obsah.relacie.map((x) => JSON.stringify(x)).join(',\n')}\n]}\n`
  : `${JSON.stringify(obsah, null, 1)}\n`);
export const priecinok = resolve(dirname(fileURLToPath(import.meta.url)), '../03-data/vektory');

export const odtlacokSuboru = (text) => createHash('sha256').update(text).digest('hex');
const precitaj = (meno) => { try { return readFileSync(resolve(priecinok, meno), 'utf8'); } catch { return null; } };
/** Pribudlo iba niečo nové a všetko staré platí? Poznámky sa neporovnávajú. */
export const ibaDoplnene = (stare, nove) => (Array.isArray(stare) ? Array.isArray(nove) && stare.every((x) => nove.some((y) => ibaDoplnene(x, y)))
  : stare && typeof stare === 'object' ? !!nove && typeof nove === 'object' && Object.entries(stare).every(([k, x]) => k === 'poznamka' || k in nove && ibaDoplnene(x, nove[k])) : stare === nove);
/** Verzia vzorov: zmenený výsledok ju zvýši o jednu, nové príklady iba číslo doplnku. */
export function novaVerzia(stary, zmenene, doplnene) {
  if (zmenene.length) return { verzia: stary.verzia + 1, doplnok: 0 };
  return { verzia: stary.verzia, doplnok: stary.doplnok + (doplnene.length ? 1 : 0) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  mkdirSync(priecinok, { recursive: true });
  const stary = JSON.parse(precitaj('zoznam.json') ?? '{"verzia":1,"doplnok":0,"subory":{}}');
  const zmenene = [], doplnene = [], subory = {};
  for (const meno of Object.keys(stary.subory)) if (!vektory[meno]) zmenene.push(meno);
  for (const [meno, obsah] of Object.entries(vektory)) {
    const text = zapis(meno, obsah), bolo = precitaj(meno);
    if (bolo === null) doplnene.push(meno); else if (bolo !== text) (ibaDoplnene(JSON.parse(bolo), JSON.parse(text)) ? doplnene : zmenene).push(meno);
    writeFileSync(resolve(priecinok, meno), text);
    subory[meno] = odtlacokSuboru(text);
  }
  const v = novaVerzia(stary, zmenene, doplnene);
  writeFileSync(resolve(priecinok, 'zoznam.json'), `${JSON.stringify({ format: 'skusobne-vzory', ...v, poznamka: 'Odtlačky súborov sú SHA-256. Pravidlo verzií je v 03-data/ROZHRANIE.md.', subory }, null, 1)}\n`);
  console.log(`Verzia ${v.verzia}, doplnok ${v.doplnok}. Zmenené: ${zmenene.join(', ') || 'nič'}. Doplnené: ${doplnene.join(', ') || 'nič'}.`);
}
