// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { casZmeny, citajMojeStanice, ktoreStanicePlatia, preusporiadaj, priradMojeStanice, rovnakeStanice, spojMojeStanice, zapisMojeStanice } from '../index.ts';
import type { MojaStanica, Stanica } from '../index.ts';

const z = (nazovStanice: string, idStanice?: string, stanica = nazovStanice.toLowerCase()): MojaStanica => ({ stanica, ...(idStanice ? { idStanice } : {}), nazovStanice });
const st = (id: string, nazov: string, idStanice?: string): Stanica => ({ id, nazov, poradie: 1, ...(idStanice ? { idStanice } : {}) });
const subor = (viac: object) => JSON.stringify({ format: 'moje-stanice', verzia: 1, zmenene: 5, stanice: [], ...viac });

test('moje stanice: zápis a čítanie, poradie ostáva', () => {
  const m = { zmenene: 1798460000, stanice: [z('Lesná', 'sk.lesna', 'b'), z('Horská')] };
  assert.deepEqual(JSON.parse(zapisMojeStanice(m)), { format: 'moje-stanice', verzia: 1, ...m });
  assert.deepEqual(citajMojeStanice(zapisMojeStanice(m)), { ...m, vynechane: 0 });
  const v = citajMojeStanice(subor({ nieco: 1, stanice: [z('Lesná'), z('Lesná'), { stanica: 'x' }, null, { ...z('Horská'), idStanice: 'nezmysel', farba: 'modrá' }] }));
  assert.deepEqual(v, { zmenene: 5, stanice: [z('Lesná'), z('Horská')], vynechane: 2 });
});

test('moje stanice: poškodený súbor nie je prázdny zoznam', () => {
  for (const [viac, preco] of [[{ verzia: 2 }, /novšej verzie/], [{ format: 'iny' }, /nie sú moje stanice/], [{ stanice: undefined }, /poškodený/], [{ stanice: [{ stanica: 'a' }] }, /poškodený/], [{ zmenene: -1 }, /poškodený/], [{ zmenene: 1.5 }, /poškodený/], [{ zmenene: 1798460000000 }, /poškodený/]] as [object, RegExp][]) assert.throws(() => citajMojeStanice(subor(viac)), preco);
  assert.throws(() => citajMojeStanice('{"format":'));
  assert.deepEqual(citajMojeStanice(subor({})).stanice, []);
});

test('moje stanice: platí posledná zmena človeka', () => {
  const a = [z('Lesná')], b = [z('Horská')], ako = (moje: MojaStanica[], m: number, cudzie: MojaStanica[], c: number, predSpojenim = false) => ktoreStanicePlatia({ zmenene: m, stanice: moje, predSpojenim }, { zmenene: c, stanice: cudzie });
  assert.equal(ako(a, 5, b, 6), 'cudzie'); assert.equal(ako(a, 6, b, 5), 'vlastne'); assert.equal(ako(a, 5, b, 5), 'vlastne', 'po prevzatí je pokoj');
  assert.equal(ako([], 0, b, 0), 'cudzie'); assert.equal(ako(a, 0, [], 0), 'vlastne'); assert.equal(ako(a, 5, [], 6), 'cudzie');
  assert.equal(ako([], 6, b, 5), 'vlastne', 'zámerne vyprázdnený zoznam sa nenaplní starším');
  // zoznam spred spojenia sa neprepíše, spojí sa
  assert.equal(ako(a, 0, b, 0, true), 'spojit'); assert.equal(ako(a, 0, b, 9, true), 'spojit'); assert.equal(ako(a, 0, [], 9, true), 'spojit');
  assert.equal(ako(a, 0, [], 0, true), 'vlastne'); assert.equal(ako(a, 0, [z('Lesná HD', undefined, 'iné')], 9, true), 'spojit'); assert.equal(ako([], 0, b, 0, true), 'cudzie');
  assert.equal(casZmeny(9_999, 3), 9); assert.equal(casZmeny(9_999, 9), 10, 'aj pri zlých hodinách je nová zmena novšia');
  assert.equal(rovnakeStanice([z('Lesná', 'sk.lesna')], [z('Lesná HD', 'sk.lesna', '7')]), true); assert.equal(rovnakeStanice([...a, ...b], [...b, ...a]), false);
});

test('moje stanice: prvé spojenie nič nestratí a oba programy dôjdu k rovnakému', () => {
  const nase = { zmenene: 0, stanice: [z('Lesná'), z('Javor HD', 'sk.javor')] }, jeho = { zmenene: 0, stanice: [z('Horská'), z('Javor', 'sk.javor'), z('Javor SD', 'sk.javor'), z('Lesná HD')] };
  const spolu = spojMojeStanice(nase, jeho);
  assert.deepEqual([spolu.zmenene, spolu.stanice.map((s) => s.nazovStanice)], [1, ['Lesná', 'Javor HD', 'Horská', 'Javor SD']]);
  // druhý program spojil zoznamy skôr: jeho výsledok sa prevezme aj s časom
  const skor = { zmenene: 7, stanice: spolu.stanice };
  assert.equal(spojMojeStanice(nase, skor), skor);
  assert.deepEqual(spojMojeStanice(nase, { zmenene: 7, stanice: [] }), { zmenene: 8, stanice: nase.stanice }, 'prázdny zoznam náš nevymaže');
  assert.equal(spojMojeStanice(nase, { zmenene: 9, stanice: [z('Horská')] }).zmenene, 10);
});

test('moje stanice: hľadajú sa podľa trvalého označenia, potom podľa názvu, neznáma čaká', () => {
  const mame = [st('1', 'Lesná HD', 'sk.lesna'), st('2', 'Lesná', 'sk.lesna'), st('3', 'Horská HD'), st('4', 'Jazerná', 'cz.jazerna')];
  assert.deepEqual(priradMojeStanice([z('Lesná', 'sk.lesna', '3'), z('Neznáma'), z('Horská', 'sk.horska'), z('Lesná HD', 'sk.lesna')], mame), ['2', null, '3', '1']);
  assert.deepEqual(priradMojeStanice([z('Iný názov', 'sk.lesna'), z('Iný názov', 'sk.lesna', 'b'), z('Iný názov', 'sk.lesna', 'c')], mame), ['1', '2', null], 'jedna stanica sa použije raz');
  assert.deepEqual(priradMojeStanice([z('Jazerná', 'sk.jazerna'), z('Jazerná')], mame), [null, '4'], 'rovnaký názov, iná stanica');
  assert.deepEqual(preusporiadaj(['a', '~', 'b', 'c'], ['c', 'a', 'b']), ['c', '~', 'a', 'b']);
});
