// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { citajOdporucania, citajStavTitulov, dovodOdporucania, indexStavov, klucTitulu, najdiStav, spojTituly, titulRelacie, zapisOdporucania, zapisStavTitulov } from '../index.ts';
import type { Relacia, StavTitulu, SuborTitulov, ZdrojTitulov } from '../index.ts';

const T = 1_798_480_800, TERAZ = T * 1000;
const ano = (zmenene = T, je = true) => ({ ano: je, zmenene });
const zdroj = (zariadenie: string, tituly: StavTitulu[], tu = true): ZdrojTitulov => ({ zariadenie, tituly, tu });
const subor = (o: object) => JSON.stringify({ format: 'stav-titulov', verzia: 1, zariadenie: 'aaaaaaaa', tituly: [], ...o });
const rel = (viac: Partial<Relacia>): Relacia => ({ id: 'x', stanica: 's', od: TERAZ, do: TERAZ + 3_600_000, nazov: 'Modrá záhrada', druh: 'film', zanre: [], ...viac });
const strucne = (z: ZdrojTitulov[]) => spojTituly(z).map((t) => JSON.stringify([t.hladanie, t.tmdb, t.druh, t.cast, t.pozrete, t.chcem, t.rozpozerane, t.stiahnute, t.stiahnuteInde])).sort();

test('stav titulov: zápis a čítanie, chyby sa vynechajú po jednej', () => {
  const s: SuborTitulov = { zariadenie: 'k7m2q9xd', program: 'vecernica', kedy: T, tituly: [{ tmdb: 'movie/1', nazov: 'Lipový "med"},{"tmdb', pozrete: ano() }, { klucTitulu: 'x|2000', rozpozerane: { podiel: 0.4, zmenene: T } }] };
  assert.deepEqual(citajStavTitulov(zapisStavTitulov(s), TERAZ), { ...s, vynechane: 0 });
  assert.equal(citajStavTitulov(zapisStavTitulov({ ...s, tituly: [{ tmdb: 'movie/1' }] }), TERAZ).tituly.length, 0, 'titul bez stavu sa nezapíše');
  const v = citajStavTitulov(subor({ tituly: [null, { nazov: 'Bez kľúča', pozrete: ano() }, { tmdb: 'film/1', imdb: 'tt1', pozrete: { ano: 1, zmenene: T }, chcem: ano(T + 90_000), stiahnute: ano(T + 80_000), rozpozerane: { podiel: 2, zmenene: T } }] }), TERAZ);
  assert.deepEqual([v.vynechane, v.tituly], [2, [{ imdb: 'tt1', stiahnute: ano(T + 80_000) }]]);
  for (const [o, preco] of [[{ verzia: 2 }, /novšej verzie/], [{ format: 'iny' }, /nie je stav titulov/], [{ zariadenie: 'Môj počítač' }, /poškodený/], [{ tituly: {} }, /poškodený/]] as [object, RegExp][]) assert.throws(() => citajStavTitulov(subor(o), TERAZ), preco);
  // strop: najprv odídu najstaršie zrušené, chránené nie
  const vela = Array.from({ length: 5002 }, (_, i): StavTitulu => ({ tmdb: `movie/${i}`, pozrete: ano(T - i, i > 2) }));
  const o = citajStavTitulov(zapisStavTitulov({ zariadenie: 'aaaaaaaa', tituly: vela }, (t) => t.tmdb === 'movie/1'), TERAZ).tituly.map((t) => t.tmdb);
  assert.deepEqual([o.length, o.includes('movie/0'), o.includes('movie/1'), o.includes('movie/2'), o.includes('movie/5001')], [5000, false, true, false, true]);
});

test('stav titulov: pri každom stave platí posledná zmena', () => {
  const [t] = spojTituly([zdroj('aaaaaaaa', [{ tmdb: 'movie/1', pozrete: ano(T + 5, false) }]), zdroj('bbbbbbbb', [{ tmdb: 'movie/1', pozrete: ano(T), stiahnute: ano(T + 9), chcem: ano(T) }])]);
  assert.deepEqual([t.pozrete, t.stiahnute, t.chcem], [ano(T + 5, false), ano(T + 9), ano(T)], 'zrušené pozreté sa stiahnutím nevráti');
  const rovnako = (a: boolean, b: boolean) => spojTituly([zdroj('bbbbbbbb', [{ imdb: 'tt1', chcem: ano(T, a) }]), zdroj('aaaaaaaa', [{ imdb: 'tt1', chcem: ano(T, b) }])])[0].chcem!.ano;
  assert.deepEqual([rovnako(false, true), rovnako(true, false)], [false, true], 'pri rovnakom čase rozhodne zariadenie');
  const p = (pozrete: number, je = true) => spojTituly([zdroj('aaaaaaaa', [{ tmdb: 'movie/1', rozpozerane: { podiel: 0.5, zmenene: T }, pozrete: ano(pozrete, je) }])])[0].rozpozerane?.podiel;
  assert.deepEqual([p(T + 1), p(T - 1), p(T + 1, false)], [undefined, 0.5, 0.5]);
  const [inde] = spojTituly([zdroj('aaaaaaaa', [{ tmdb: 'movie/1', stiahnute: ano() }], false), zdroj('bbbbbbbb', [{ tmdb: 'movie/1', stiahnute: ano(T, false) }])]);
  assert.deepEqual([inde.stiahnute, inde.stiahnuteInde], [undefined, ano()]);
});

test('stav titulov: ten istý titul sa spozná bez ohľadu na poradie súborov', () => {
  const x = zdroj('a1a1a1a1', [{ druh: 'film', nazov: 'Modrá záhrada', povodny: 'The Blue Garden', rok: 2005, klucTitulu: 'the blue garden|2005' }]);
  const y = zdroj('b2b2b2b2', [{ druh: 'film', nazov: 'Modrá záhrada', rok: 2005, klucTitulu: 'modra zahrada|2005' }]);
  const w = zdroj('c3c3c3c3', [{ druh: 'film', nazov: 'The Blue Garden', rok: 2005, klucTitulu: 'the blue garden|2005' }, { nazov: 'Modrá záhrada', rok: 2005, seria: 1, cast: 1, klucTitulu: 'modra zahrada|2005' }]);
  for (const v of [[x, y, w], [y, w, x], [w, x, y], [y, x, w], [x, w, y], [w, y, x]]) assert.equal(spojTituly(v).length, 2);
  // Dva filmy s rovnakým názvom a rokom: záznam bez čísla ostane radšej sám.
  assert.equal(spojTituly([zdroj('aaaaaaaa', [{ tmdb: 'movie/1', nazov: 'Leto', rok: 2010 }, { tmdb: 'movie/2', nazov: 'Leto', rok: 2010 }, { nazov: 'Leto', rok: 2010, klucTitulu: 'leto|2010' }])]).length, 3);
  assert.equal(spojTituly([zdroj('aaaaaaaa', [{ nazov: 'Leto', klucTitulu: 'leto|' }]), zdroj('bbbbbbbb', [{ nazov: 'Leto', klucTitulu: 'leto|' }])]).length, 2, 'bez roku sa nespája');
  let sem = 11; const n = (k: number) => (sem = (sem * 1_103_515_245 + 12_345) % 2_147_483_648) % k;
  for (let i = 0; i < 1500; i++) {
    const z = Array.from({ length: 2 + n(5) }, (_, j) => zdroj(`zzzzzzz${j}`, [{ nazov: 'abc'[n(3)], ...(n(2) ? { povodny: 'abc'[n(3)] } : {}), ...(n(5) ? { rok: 2000 + n(2) } : {}), ...(n(3) ? {} : { tmdb: `${['movie', 'tv'][n(2)]}/${n(2)}` }), ...(n(3) ? {} : { imdb: `tt${n(2)}` }), ...(n(3) ? { druh: (['film', 'serial'] as const)[n(2)] } : {}), pozrete: ano(n(3), !!n(2)) }], !!n(2)));
    assert.deepEqual(strucne([...z].reverse()), strucne(z));
    assert.deepEqual(strucne([...z.slice(1), z[0]]), strucne(z));
  }
});

test('stav titulov: relácia v programe nájde svoj titul', () => {
  const x = indexStavov(spojTituly([zdroj('aaaaaaaa', [
    { tmdb: 'movie/1', nazov: 'Modrá záhrada', povodny: 'The Blue Garden', rok: 2005, stiahnute: ano() }, { tmdb: 'tv/2', nazov: 'Dolina', rok: 2019, seria: 1, cast: 2, pozrete: ano() }, { nazov: 'Leto', rok: 2010, klucTitulu: 'leto|2010', chcem: ano() },
  ]), zdroj('bbbbbbbb', [{ nazov: 'Záhrada', povodny: 'The Blue Garden', rok: 2005, klucTitulu: 'the blue garden|2005', chcem: ano() }])]));
  const najdi = (viac: Partial<Relacia>, cast = false) => najdiStav(x, titulRelacie(rel(viac), cast));
  assert.equal(najdi({ tmdb: 'movie/1', nazov: 'Iný názov' })?.stiahnute?.ano, true);
  assert.equal(najdi({ rok: 2005 })?.chcem?.ano, true); assert.equal(najdi({ nazov: 'Záhrada', rok: 2005 })?.tmdb, 'movie/1', 'aj podľa názvu z druhého zariadenia');
  assert.equal(najdi({ nazov: 'Modrá záhrada' }), undefined, 'bez roku'); assert.equal(najdi({ rok: 2005, tmdb: 'movie/7' }), undefined, 'iné číslo je iný film'); assert.equal(najdi({ rok: 2005, druh: 'serial' }), undefined);
  assert.equal(najdi({ nazov: 'Dolina', druh: 'serial', rok: 2019, seria: 1, cast: 2 }, true)?.pozrete?.ano, true);
  assert.equal(najdi({ nazov: 'Dolina', druh: 'serial', rok: 2019, seria: 1, cast: 2 }), undefined, 'jedna časť nie je celý seriál'); assert.equal(najdi({ nazov: 'Dolina', druh: 'serial', rok: 2019, seria: 1, cast: 3 }, true), undefined);
  assert.equal(najdi({ nazov: 'Leto', rok: 2010, druh: 'dokument' })?.chcem?.ano, true);
  const r = rel({ nazov: 'Dolina', povodny: 'The Valley', rok: 2019, druh: 'serial', seria: 1, cast: 2 });
  assert.deepEqual([titulRelacie(r).klucTitulu, titulRelacie(r, true).klucCasti, titulRelacie({ ...r, tmdb: 'tv/5' }, true).klucTitulu], [klucTitulu(r), 'the valley|2019#1x2', 'the valley|2019']);
});

test('odporúčania: zápis, čítanie a dôvody', () => {
  const s = [{ id: 'a', nazov: 'Javor', poradie: 1 as const, idStanice: 'sk.javor' }], r = (od: number, viac: Partial<Relacia> = {}) => rel({ stanica: 'a', od: TERAZ + od * 60_000, do: TERAZ + (od + 90) * 60_000, ...viac });
  const text = zapisOdporucania('jedalnicek', TERAZ, [{ relacia: r(0), poradie: 2, preco: 'cas', chod: 'hlavny' }, { relacia: r(100, { nazov: 'Druhá' }), poradie: 1 }], s, { zariadenie: 'k7m2q9xd' });
  const o = JSON.parse(text); assert.deepEqual([o.format, o.verzia, o.zariadenie, o.vytvorene, o.platiDo, o.zostava, o.relacie.length, 'vynechane' in o], ['odporucania', 1, 'k7m2q9xd', T, T + 190 * 60, 'jedalnicek', 2, false]);
  const v = citajOdporucania(text, TERAZ)!; assert.deepEqual(v.relacie.map((x) => [x.nazov, x.poradie, x.preco, x.chod, x.idStanice]), [['Druhá', 1, undefined, undefined, 'sk.javor'], ['Modrá záhrada', 2, 'cas', 'hlavny', 'sk.javor']]);
  const cit = (viac: object) => citajOdporucania(JSON.stringify({ ...o, ...viac }), TERAZ);
  assert.equal(cit({ zostava: 'mesiac' }), null); assert.deepEqual(cit({ relacie: [] })!.relacie, []); assert.equal(cit({ platiDo: undefined })!.platiDo, (T + 190 * 60) * 1000);
  assert.equal(cit({ platiDo: T + 7 * 86_400 })!.platiDo, (T + 7 * 86_400) * 1000, 'koniec platnosti v budúcnosti byť môže');
  assert.throws(() => cit({ verzia: 2 }), /novšej verzie/); assert.throws(() => cit({ vytvorene: T + 100_000 }), /poškodené/); assert.throws(() => cit({ format: 'vyber-relacii' }), /nie sú odporúčania/);
  assert.deepEqual(cit({ relacie: [{ ...o.relacie[0], poradie: undefined, preco: 'z-buducnosti' }, { stanica: 'a' }, o.relacie[1]] })!.relacie.map((x) => [x.nazov, x.preco]), [['Druhá', undefined], ['Modrá záhrada', undefined]]);
  assert.deepEqual([[r(0, { hodnotenie: 9 }), { chcene: true }], [r(0, { hodnotenie: 9 }), { chcene: true, pripnute: true }], [r(0, { hodnotenie: 8, premiera: true }), {}], [r(0, { premiera: true }), {}], [r(0, { druh: 'sport', nazivo: true }), {}], [r(0, { druh: 'spravy', nazivo: true }), {}], [r(0), {}]].map(([x, je]) => dovodOdporucania(x as Relacia, je as object)), ['chcem', 'pripnute', 'hodnotenie', 'premiera', 'nazivo', 'prehlad', 'cas']);
});
