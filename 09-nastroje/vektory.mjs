// SPDX-License-Identifier: Apache-2.0
// Skúšobné vzory pre iné programy a jazyky: vstup a presný očakávaný výsledok jadra.
// Zápis: node --experimental-strip-types 09-nastroje/vektory.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHODY, jeProdukcia, klucCasti, klucDna, klucTitulu, najdiTitul, naPolohu, odhadReklam, posunDni, rozober, sito, temyRelacie, vyhovuje, vytvorIndex, zlozJedalnicek, zlozVecer } from '../04-jadro/index.ts';
import { najdiDruh, najdiZanre } from '../04-jadro/src/hladanie/slovnik.ts';
import { najdiKrajiny, vyrobaZOpisu } from '../04-jadro/src/program/krajiny.ts';
import { doplnZTextu } from '../04-jadro/src/program/temy.ts';
import { velkyProgram, VETY } from './velky-program.mjs';

process.env.TZ = 'Europe/Bratislava';
const MIN = 60_000, H = 60 * MIN;
const polnoc = new Date(2026, 11, 26).getTime(), teraz = polnoc + 18 * H;
const s = (t) => Math.round(t / 1000);
const stanice = [['a', 'Javor', 'SK'], ['b', 'Vltava', 'CZ'], ['c', 'Kinosál', 'CZ']].map(([id, nazov, krajina]) => ({ id, nazov, krajina, poradie: 1 }));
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
const vety = ['film', 'film nad 7', 'film po 20:00 nad 8', 'film o 20:15', 'čo ide o 20:30', 'bez hororu a krimi', 'film bez hororu', 'krimi alebo komédia', 'na Vltave', 'film okrem Javora', 'nevidené', 'chcem vidieť',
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

export const vektory = {
  'program.json': { poznamka: 'Časy sú sekundy od 1970 UTC, pásmo Európa/Bratislava.', teraz: s(teraz), polnoc: s(polnoc), kontext: { videne: [...kontext.videne], chcem: [...kontext.chcem], oblubeneStanice: [...kontext.oblubeneStanice] }, stanice, relacie: relacie.map((x) => ({ ...x, od: s(x.od), do: s(x.do) })) },
  'poziadavky.json': vety.map((veta) => { const v = rozober(veta, stanice, { teraz }); return { veta, stitky: v.stitky, filter: v.filter, vyhovuju: relacie.filter((x) => vyhovuje(x, v.filter, kontext)).map((x) => x.id) }; }),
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
  'reklamy.json': relacie.map((x) => ({ id: x.id, odhad: odhadReklam(x) })),
  'casova-os.json': { ...os, od: s(os.od), do: s(os.do), stred: s(os.stred), polohy: [16, 18, 19.5, 20, 20.25, 22, 26, 29].map((h) => ({ cas: s(polnoc + h * H), poloha: Number(naPolohu(os, polnoc + h * H).toFixed(6)) })) },
};
/** Veľký program má na každom riadku jednu reláciu, ostatné vzory sú odsadené. */
export const zapis = (meno, obsah) => (meno === 'velky-vysledky.json' ? `{\n${Object.entries(obsah).map(([k, x]) => `${JSON.stringify(k)}:${k === 'vety' ? `[\n${x.map((y) => JSON.stringify(y)).join(',\n')}\n]` : JSON.stringify(x)}`).join(',\n')}\n}\n` : meno === 'velky-program.json'
  ? `{"poznamka":${JSON.stringify(obsah.poznamka)},\n"kontext":${JSON.stringify(obsah.kontext)},\n"stanice":${JSON.stringify(obsah.stanice)},\n"relacie":[\n${obsah.relacie.map((x) => JSON.stringify(x)).join(',\n')}\n]}\n`
  : `${JSON.stringify(obsah, null, 1)}\n`);
export const priecinok = resolve(dirname(fileURLToPath(import.meta.url)), '../03-data/vektory');

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  mkdirSync(priecinok, { recursive: true });
  for (const [meno, obsah] of Object.entries(vektory)) writeFileSync(resolve(priecinok, meno), zapis(meno, obsah));
  console.log(`Zapísané: ${Object.keys(vektory).join(', ')}`);
}
