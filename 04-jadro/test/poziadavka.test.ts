// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { bezStitku, rozober, vyhovuje } from '../src/hladanie/poziadavka.ts';
import type { Kontext } from '../src/hladanie/poziadavka.ts';
import type { Relacia, Stanica } from '../../03-data/schema/program.ts';

const popisy = (t: string, s: Stanica[] = []) => rozober(t, s).stitky.map((x) => x.popis);

test('zložená veta sa rozloží na štítky', () => {
  const r = rozober('krimi po 20:00 nad 8, nevidené');
  assert.deepEqual(r.stitky.map((s) => s.popis), ['Krimi', 'od 20:00', 'hodnotenie od 8', 'Nevidené']);
  assert.equal(r.filter.zacatOd, 1200);
  assert.equal(r.filter.hodnotenieOd, 8);
});

test('čas, dĺžka, rok a hodnotenie sa nezamenia', () => {
  assert.equal(rozober('film do 22:00').filter.skoncitDo, 1320);
  assert.equal(rozober('film do 90 minút').filter.dlzkaDo, 90);
  assert.equal(rozober('film do 2 hodín').filter.dlzkaDo, 120);
  assert.equal(rozober('dokument do hodiny').filter.dlzkaDo, 60);
  assert.equal(rozober('film do roku 1990').filter.rokDo, 1990);
  assert.equal(rozober('film po roku 2000').filter.rokOd, 2001);
  assert.equal(rozober('film po 20').filter.zacatOd, 1200);
  assert.equal(rozober('nad 7,5').filter.hodnotenieOd, 7.5);
  assert.equal(rozober('nad 80 %').filter.hodnotenieOd, 8);
  assert.deepEqual([rozober('90. roky').filter.rokOd, rozober('90. roky').filter.rokDo], [1990, 1999]);
  assert.equal(rozober('komédia o hodinu').filter.beziO, 60);
});

test('rozsah cez polnoc', () => {
  const f = rozober('medzi 22 a 1').filter;
  assert.deepEqual([f.zacatOd, f.zacatDo], [1320, 1500]);
});

test('zápor cez „bez“ aj cez mínus', () => {
  assert.deepEqual(rozober('film bez hororu').filter.bezZanrov, ['horor']);
  assert.deepEqual(rozober('film -krimi').filter.bezZanrov, ['krimi']);
  assert.deepEqual(rozober('film -krimi').filter.druhy, ['film']);
});

test('stanica sa spozná aj bez diakritiky, bežné slovo potrebuje „na“', () => {
  const s: Stanica[] = [{ id: 'm', nazov: 'Markíza', poradie: 1 }, { id: 'f', nazov: 'Film', poradie: 1 }];
  assert.deepEqual(rozober('serial markiza', s).filter.stanice, ['m']);
  assert.deepEqual(rozober('film vecer', s).filter.stanice, []);
  assert.deepEqual(rozober('na film', s).filter.stanice, ['f']);
});

test('neznáme slovo sa hľadá v texte a zachová pôvodný zápis', () => {
  assert.deepEqual(popisy('Matrix'), ['„Matrix“']);
  assert.deepEqual(rozober('chcem niečo vtipné s Tomom Javorom').filter.text, [['tom'], ['javor']]);
});

const STANICE: Stanica[] = ['Markíza', 'JOJ', 'JOJ Plus', 'ČT1', 'Nova', 'Dvojka', 'Nočné kino', 'HBO'].map((n) => ({ id: n, nazov: n, poradie: 1 }));
const NAZVY = new Set(['dobre rano', 'hra o trony', 'obchod na korze']);
for (const [veta, caka] of Object.entries({
  'film o 20:15': 'Film | okolo 20:15', 'čo ide o 20:00': 'beží o 20:00', 'film o ôsmej večer': 'Film | okolo 20:00',
  'po 8 večer krimi': 'od 20:00 | Krimi', 'od 6 ráno': 'od 6:00', 'film po 22': 'Film | od 22:00', 'film od 21h': 'Film | od 21:00',
  '20:00-22:00 film': 'začne 20:00–22:00 | Film', 'od 20 do 22 film': 'začne 20:00–22:00 | Film', 'od 8 do 10 večer': 'začne 20:00–22:00',
  'film pred 22:00': 'Film | začne pred 22:00', 'film do polnoci': 'Film | skončí do polnoci', 'po polnoci horor': 'Po polnoci | Horor', 'film neskoro večer': 'Film | Neskoro večer',
  'bez hororu a krimi': 'bez: Horor | bez: Krimi', 'film bez hororov, krimi a drámy': 'Film | bez: Horor | bez: Krimi | bez: Dráma',
  'bez hororu, komédia': 'bez: Horor | Komédia', 'nechcem horor': 'bez: Horor', 'film, ale nie horor': 'Film | bez: Horor', 'film ktorý nie je horor': 'Film | bez: Horor',
  'žiadny šport': 'bez: Šport', 'okrem správ': 'bez: Správy', 'bez titulkov': 'bez: S titulkami', 'nie naživo': 'bez: Naživo',
  'nie na Markíze': 'bez: Markíza', 'okrem Markízy': 'bez: Markíza', 'krimi nie na JOJ': 'Krimi | bez: JOJ', 'film na Markíze': 'Film | Markíza', 'krimi na Jojke': 'Krimi | JOJ',
  'film na Dvojke': 'Film | Dvojka', 'JOJ večer': 'JOJ | Večer', 'JOJ Plus večer': 'JOJ Plus | Večer', 'ČT1 dnes večer': 'ČT1 | Večer', 'HBO film': 'HBO | Film', 'Nočné kino': 'Nočné kino', 'na Nočnom kine': 'Nočné kino',
  'nová komédia': 'od roku 2024 | Komédia', 'Nova komédia': 'Nova | Komédia', 'nové filmy': 'od roku 2024 | Film',
  'dobrodružný film': 'Dobrodružný | Film', 'Dobré ráno': '„Dobré ráno“', 'dobrý film': 'hodnotenie od 7,5 | Film', 'hra o trony zajtra': '„hra o trony“ | Zajtra', 'Obchod na korze': '„Obchod na korze“',
  'film aspoň 8/10': 'Film | hodnotenie od 8', 'hodnotenie viac ako 8': 'hodnotenie od 8', 'minimálne 8 bodov': 'hodnotenie od 8', 'nejlepší filmy': 'hodnotenie od 7,5 | Film',
  'film dlhší ako 2 hodiny': 'Film | aspoň 120 min', 'film nad 2 hodiny': 'Film | aspoň 120 min', 'film kratší ako 90 minút': 'Film | najviac 90 min', 'film do dvoch hodín': 'Film | najviac 120 min',
  'film rok 1994': 'Film | rok 1994', 'Matrix 1999': '„Matrix“ | rok 1999', 'film starší ako 1990': 'Film | pred rokom 1990', 'film novší ako 2010': 'Film | po roku 2010', 'filmy z deväťdesiatych rokov': 'Film | roky 1990–1999',
  'pre deti do 10 rokov': 'Pre deti', 'v sobotu večer film': 'Sobota | Večer | Film', 'cez víkend komédia': 'Víkend | Komédia', 'film vo štvrtok': 'Film | Štvrtok',
  'sci fi film': 'Sci-fi | Film', 'vtipný film': 'Komédia | Film', 'dokument o vojne': 'Dokument | Vojnový', 'dokument o prírode': 'Dokument | Príroda',
  'už videné filmy': 'Už videné | Film', 'co jsem ještě neviděl': 'Nevidené', 'Matrix alebo Titanic': '„Matrix“ | „Titanic“', 'zítra večer komedie': 'Zajtra | Večer | Komédia', 'pohádka odpoledne': 'Rozprávka | Popoludní', 'rozprávky': 'Rozprávka', 'životopisný film': 'Biografia | Film', 'umelecké filmy': 'Umelecké | Film',
  'slovenský film': 'Slovenská výroba | Film', 'iba česká produkcia': 'Česká výroba', 'československá komédia': 'Československá výroba | Komédia', 'české stanice': '„české“', 'film s českým dabingom': 'Film | „českým“ | „dabingom“',
  'iba seriály krimi': 'Iba seriály | Krimi', 'len filmy o prírode': 'Iba filmy | Príroda', 'včera večer film': 'Včera | Večer | Film', 'predvčerom': 'Predvčerom', 'pred 10 dňami krimi': 'pred 10 dňami | Krimi',
  'minulý piatok film': 'minulý piatok | Film', '5. 12. večer': '5. 12. | Večer', 'film 24.12.2026': 'Film | 24. 12.',
})) test(`veta: ${veta}`, () => assert.equal(rozober(veta, STANICE, { nazvy: NAZVY, teraz: new Date(2026, 11, 26).getTime() }).stitky.map((s) => s.popis).join(' | '), caka));

// Stanice s trvalým označením: ich ďalšie názvy sa berú z katalógu.
const ZNAME: Stanica[] = ([['sk.jednotka', 'Jednotka'], ['sk.markiza', 'Markíza'], ['sk.markizadoma', 'Markíza Doma'], ['sk.markizadajto', 'Markíza Dajto'], ['sk.joj', 'JOJ'], ['sk.jojko', 'JOJKO'], ['sk.joj24', 'JOJ 24'], ['sk.tvlux', 'TV Lux'], ['sk.stvrsport', 'STVR Šport'],
  ['cz.ct1', 'ČT1'], ['cz.ct24', 'ČT24'], ['cz.tvbarrandov', 'TV Barrandov']] as const).map(([idStanice, nazov], i) => ({ id: String(i), nazov, idStanice, poradie: 1 }));
for (const [veta, caka] of Object.entries({
  'dnes nič strašidelné': 'Dnes | bez: Horor', 'nič s vraždou': 'bez: „vraždou“', 'dnes nic strasidelneho': 'Dnes | bez: Horor', 'nič pre deti': 'bez: Pre deti',
  'film na 2 hodiny': 'Film | okolo 2 h', 'niečo na 90 minút': 'okolo 90 min', 'film na hodinu': 'Film | okolo 1 h', 'dvojhodinový film': 'okolo 2 h | Film', 'film 90 minút': 'Film | okolo 90 min', 'film pred 2 hodinami': 'Film | pred 120 min',
  'film do 22 hodiny': 'Film | skončí do 22:00', 'film o 8 hodine': 'Film | okolo 20:00', 'film o 20. hodine': 'Film | okolo 20:00', 'film od 4 hodiny poobede': 'Film | od 16:00', 'film o 2 hodiny': 'Film | o 120 min',
  'film na Doma': 'Film | Markíza Doma', 'film na Dajto': 'Film | Markíza Dajto', 'film Dajto': 'Film | Markíza Dajto', 'film okrem Dajta': 'Film | bez: Markíza Dajto', 'film na Barrandove': 'Film | TV Barrandov', 'film na Televízii Lux': 'Film | TV Lux', 'na stanici Doma': 'Markíza Doma',
  'film na čt 1': 'Film | ČT1', 'na ČT 24': 'ČT24', 'joj24': 'JOJ 24', 'na STV 1': 'Jednotka', 'film na Jojke': 'Film | JOJ', 'film na Jojku': 'Film | JOJKO', 'krimi na Doma, Dajto alebo Jojke': 'Krimi | Markíza Doma | Markíza Dajto | JOJ',
  'film doma': 'Film | „doma“', 'niečo na šport': 'Šport', 'na Šport': 'STVR Šport',
  'film okolo ôsmej': 'Film | okolo 20:00', 'film okolo 20:15': 'Film | okolo 20:15', 'krimi okolo polnoci': 'Krimi | okolo polnoci', 'film pre celú rodinu': 'Film | Pre celú rodinu',
  'starý film': 'staré, do roku 1990 | Film', 'starý český film': 'staré, do roku 1990 | Česká výroba | Film', 'nový slovenský film': 'od roku 2024 | Slovenská výroba | Film', 'žiadne staré filmy': 'bez: staré, do roku 1990 | Film',
  'čiernobiely film': 'asi čiernobiele, do roku 1965 | Film', 'film v pôvodnom znení': 'Film | V pôvodnom znení',
  'Nie je čas zomrieť': '„Nie je čas zomrieť“', 'bez viny večer': '„bez viny“ | Večer',
})) test(`veta: ${veta}`, () => assert.equal(rozober(veta, ZNAME, { nazvy: new Set(['nie je cas zomriet', 'bez viny']), teraz: new Date(2026, 11, 26).getTime() }).stitky.map((s) => s.popis).join(' | '), caka));

test('čo sa nedá použiť, sa nestratí potichu', () => {
  const v = (t: string) => rozober(t, ZNAME).nevyuzite.map((x) => x.slovo);
  assert.deepEqual([v('film 2'), v('dnes nič'), v('Nič dnes'), v('hodnotenie krimi')], [['2'], ['nič'], ['Nič'], ['hodnotenie']]);
  for (const t of ['film na 2 hodiny', 'film o 20. hodine', 'čo ide dnes večer na Markíze', 'krimi nad 8 bodov', 'dnes nič strašidelné']) assert.deepEqual(v(t), [], t);
  const { nevyuzite: [x] } = rozober('film 2');
  assert.equal('film 2'.slice(x.od, x.do), '2');
});

test('pôvodné znenie: z údajov stanice aj z opisu', () => {
  const f = rozober('v pôvodnom znení').filter, k = kon(D(26, 18));
  assert.ok(vyhovuje(rel({ povodneZnenie: true }), f, k) && vyhovuje(rel({ opis: 'Film v pôvodnom znení s titulkami.' }), f, k) && !vyhovuje(rel({ titulky: true }), f, k));
});

test('zrušenie štítku zo záporného zoznamu nezmení význam ostatných', () => {
  const v = (t: string, i: number) => bezStitku(t, rozober(t).stitky[i]);
  assert.equal(v('bez hororu a krimi', 0), 'bez krimi');
  assert.equal(v('bez hororu a krimi', 1), 'bez hororu');
  assert.equal(v('film bez hororov, krimi a drámy', 2), 'film bez hororov a drámy');
  assert.equal(v('film bez hororu', 1), 'film');
});

test('štítok sa dá odobrať z textu', () => {
  const t = 'krimi, po 20:00, nad 8';
  const r = rozober(t);
  assert.equal(bezStitku(t, r.stitky[1]), 'krimi, nad 8');
  assert.equal(bezStitku(t, r.stitky[0]), 'po 20:00, nad 8');
});

const D = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
const rel = (o: Partial<Relacia>): Relacia => ({ id: 'x', stanica: 's', od: D(26, 20, 15), do: D(26, 22), nazov: 'X', druh: 'film', zanre: [], ...o });
const kon = (teraz: number): Kontext => ({ teraz, polnoc: new Date(new Date(teraz).setHours(0, 0, 0, 0)).getTime(), videne: new Set(), chcem: new Set(), oblubeneStanice: new Set() });
const sedi = (t: string, r: Relacia, teraz = D(26, 18)) => vyhovuje(r, rozober(t).filter, kon(teraz));

test('okná času v dni', () => {
  assert.ok(sedi('film po 20:00', rel({})));
  assert.ok(!sedi('film po 21:00', rel({})));
  assert.ok(sedi('film do 22:00', rel({})));
  assert.ok(!sedi('film do 21:30', rel({})));
  assert.ok(sedi('večer', rel({})));
  assert.ok(sedi('po 20:00', rel({ od: D(27, 0, 30), do: D(27, 2) })), 'po polnoci ešte patrí k večeru');
  assert.ok(!sedi('po 20:00', rel({ od: D(27, 20, 15), do: D(27, 22) })), 'zajtrajší večer nie');
  assert.ok(sedi('zajtra po 20:00', rel({ od: D(27, 20, 15), do: D(27, 22) })));
  assert.ok(sedi('ráno', rel({ od: D(27, 6), do: D(27, 7) }), D(26, 18)), 'ráno zadané večer je zajtrajšie');
  assert.ok(sedi('teraz', rel({}), D(26, 21)));
  assert.ok(sedi('po 20:00', rel({}), D(26, 3)), 'o tretej ráno sa myslí najbližší večer');
});

test('videné a zoznam na pozretie', () => {
  const k = kon(D(26, 18));
  k.videne.add('movie/603');
  assert.ok(!vyhovuje(rel({ tmdb: 'movie/603' }), rozober('nevidené').filter, k));
  assert.ok(vyhovuje(rel({ tmdb: 'movie/13' }), rozober('nevidené').filter, k));
  k.chcem.add('movie/13');
  assert.ok(vyhovuje(rel({ tmdb: 'movie/13' }), rozober('chcem vidieť').filter, k));
});

test('dni v týždni, okolie času a spojka alebo', () => {
  const sobota = D(26, 10); // 26. 12. 2026 je sobota
  assert.ok(sedi('v sobotu film', rel({}), sobota));
  assert.ok(!sedi('v nedeľu film', rel({}), sobota));
  assert.ok(sedi('v nedeľu film', rel({ od: D(27, 20), do: D(27, 22) }), sobota));
  assert.ok(sedi('cez víkend film', rel({ od: D(27, 20), do: D(27, 22) }), sobota));
  assert.ok(sedi('film o 20:00', rel({}), sobota));
  assert.ok(!sedi('film o 18:00', rel({}), sobota));
  assert.ok(sedi('čo ide o 21:00', rel({}), sobota));
  assert.ok(sedi('Matrix alebo Titanic', rel({ nazov: 'Titanic' }), sobota));
  assert.ok(sedi('s Tomom Javorom', rel({ ludia: ['Tom Javor'] }), sobota));
  assert.ok(!sedi('futbal', rel({ druh: 'sport', nazov: 'Hokej' }), sobota));
  assert.ok(sedi('futbal', rel({ druh: 'sport', nazov: 'Futbalová liga' }), sobota));
});

test('minulé dni: posun, dátum cez Nový rok a večer v archíve', () => {
  const posun = (t: string, teraz: Date) => rozober(t, [], { teraz: teraz.getTime() }).filter.dni?.[0];
  const sobota = new Date(2026, 11, 26, 10);
  assert.equal(posun('včera', sobota), -1);
  assert.equal(posun('pred týždňom', sobota), -7);
  assert.equal(posun('minulý piatok', sobota), -1);
  assert.equal(posun('minulú sobotu', sobota), -7);
  assert.equal(posun('5. 12.', sobota), -21);
  assert.equal(posun('2. 1.', sobota), 7, 'najbližší k dnešku, aj cez Nový rok');
  assert.equal(posun('28. 12.', new Date(2027, 0, 3, 9)), -6);
  const teraz = D(26, 10), k = kon(teraz);
  k.polnoc = D(20, 0);
  assert.ok(vyhovuje(rel({ od: D(20, 20, 15), do: D(20, 22) }), rozober('večer').filter, k), 'večer vo vybranom minulom dni');
  assert.ok(sedi('včera večer', rel({ od: D(25, 20, 15), do: D(25, 22) }), teraz));
});

test('krajina výroby a forma', () => {
  assert.deepEqual(rozober('české stanice krimi', [{ id: 'x', nazov: 'Vltava', krajina: 'CZ', poradie: 1 }, { id: 'y', nazov: 'Javor', krajina: 'SK', poradie: 1 }]).filter.stanice, ['x']);
  assert.ok(sedi('slovenský film', rel({ krajiny: ['SK', 'CZ'], rok: 2017 })));
  assert.ok(!sedi('česká produkcia', rel({ krajiny: ['SK', 'CZ'], rok: 2017 })), 'rozhoduje hlavná krajina');
  assert.ok(sedi('československý film', rel({ krajiny: ['CS'], rok: 1965 })));
  assert.ok(sedi('československý film', rel({ krajiny: ['SK'], rok: 1985 })));
  assert.ok(!sedi('československý film', rel({ krajiny: ['CZ'], rok: 1996 })));
  assert.ok(!sedi('slovenský film', rel({})), 'neznáma krajina nevyhovuje');
  assert.ok(sedi('iba filmy', rel({ druh: 'dokument' })) && !sedi('iba filmy', rel({ druh: 'dokument', cast: 3 })));
});
