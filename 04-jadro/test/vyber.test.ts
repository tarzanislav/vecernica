// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { citajJsonProgramu, citajStavRelacii, citajVyber, dohladaj, jsonProgramu, klucStavu, najblizsi, najviacNaraz, obdobie, plagatyVecera, popisStavu, pozvanka, velkaNoc, zapisVyber } from '../index.ts';
import type { Relacia, Stanica } from '../index.ts';

const T = Date.UTC(2026, 11, 26, 19), MIN = 60_000;
const r = (id: string, stanica: string, od: number, dlzka: number, viac: Partial<Relacia> = {}): Relacia => ({ id, stanica, od: T + od * MIN, do: T + (od + dlzka) * MIN, nazov: `Relácia ${id}`, druh: 'film', zanre: [], ...viac });
const stanice: Stanica[] = [{ id: '12', nazov: 'JOJ HD', krajina: 'SK', poradie: 1 }, { id: '13', nazov: 'Lesná', poradie: 4 }];

test('výber: poradie podľa času a staníc, každá relácia raz, bez prázdnych polí', () => {
  const v = JSON.parse(zapisVyber([r('c', '13', 60, 30), r('b', '13', 0, 60), r('a', '12', 0, 45, { seria: 1, cast: 2 }), r('a2', '12', 0, 45), r('zla', '12', 5, 0)], stanice));
  assert.deepEqual([v.format, v.verzia], ['vyber-relacii', 1]);
  assert.deepEqual(v.relacie, [
    { stanica: '12', idStanice: 'sk.joj', nazovStanice: 'JOJ HD', od: T / 1000, do: T / 1000 + 45 * 60, nazov: 'Relácia a', epizoda: { seria: 1, cast: 2 }, druh: 'film' },
    { stanica: '13', nazovStanice: 'Lesná', od: T / 1000, do: T / 1000 + 3600, nazov: 'Relácia b', druh: 'film' },
    { stanica: '13', nazovStanice: 'Lesná', od: T / 1000 + 3600, do: T / 1000 + 5400, nazov: 'Relácia c', druh: 'film' },
  ]);
});

test('výber sa prečíta späť, neznáme polia sa preskočia a chybné záznamy spočítajú', () => {
  const text = zapisVyber([r('a', '12', 0, 45, { podnazov: 'Prvá', rok: 1999, tmdb: 'movie/900001' })], stanice), o = JSON.parse(text);
  Object.assign(o.relacie[0], { buduce: { pole: 1 } });
  o.relacie.push({ stanica: '12', nazov: 'Bez času' }, { stanica: '', od: 1, do: 2, nazov: 'x' }, { stanica: '12', od: 5, do: 5, nazov: 'x' }, null, { stanica: '12', idStanice: 'JOJ!', od: 1, do: 2, nazov: 'x', druh: 'iný' });
  const v = citajVyber(JSON.stringify(o));
  assert.equal(v.vynechane, 4);
  assert.deepEqual(v.relacie, [{ stanica: '12', idStanice: 'sk.joj', nazovStanice: 'JOJ HD', od: T, do: T + 45 * MIN, nazov: 'Relácia a', epizoda: { nazov: 'Prvá' }, rok: 1999, druh: 'film', tmdb: 'movie/900001' }, { stanica: '12', od: 1000, do: 2000, nazov: 'x' }]);
  for (const zly of ['{}', 'null', '[]', '{"format":"program-stanic","verzia":1}', '{"format":"vyber-relacii"}']) assert.throws(() => citajVyber(zly), /nie je výber/, zly);
  assert.throws(() => citajVyber('{"format":"vyber-relacii","verzia":2,"relacie":[]}'), /novšej/);
});

test('trvalé označenie stanice prejde cez neutrálny program a verzia ostáva', () => {
  const o = JSON.parse(jsonProgramu.zapis({ stanice, relacie: [] }));
  assert.equal(o.verzia, 1);
  assert.deepEqual(o.stanice.map((s: Stanica) => s.idStanice), ['sk.joj', undefined]);
  o.stanice[1].idStanice = 'nesprávne';
  assert.deepEqual(citajJsonProgramu(JSON.stringify(o)).program.stanice.map((s) => s.idStanice), ['sk.joj', undefined]);
});

test('sviatky z dátumu', () => {
  assert.deepEqual([2024, 2025, 2026, 2027, 2038].map(velkaNoc), [[3, 31], [4, 20], [4, 5], [3, 28], [4, 25]]);
  const v = (rok: number, mesiac: number, den: number) => obdobie(new Date(rok, mesiac - 1, den, 20, 15).getTime());
  assert.deepEqual([v(2026, 12, 23), v(2026, 12, 24), v(2026, 12, 30), v(2026, 12, 31), v(2027, 1, 1), v(2027, 1, 6), v(2027, 1, 7)], [undefined, 'vianoce', 'vianoce', 'silvester', 'silvester', 'vianoce', undefined]);
  assert.deepEqual([v(2027, 3, 25), v(2027, 3, 26), v(2027, 3, 29), v(2027, 3, 30), v(2027, 7, 1), v(2027, 11, 2)], [undefined, 'velka-noc', 'velka-noc', undefined, 'leto', 'dusicky']);
});

test('koľko relácií ide naraz', () => {
  assert.equal(najviacNaraz([]), 0);
  assert.equal(najviacNaraz([r('a', '12', 0, 60), r('b', '13', 60, 60)]), 1);
  assert.equal(najviacNaraz([r('a', '12', 0, 60), r('b', '13', 59, 60), r('c', '13', 30, 5)]), 2);
});

test('text výberu z viacerých dní má nadpis pre každý deň', () => {
  const nazov = () => 'JOJ';
  assert.equal(pozvanka([], nazov), '');
  assert.equal(pozvanka([r('a', '12', 0, 60), r('b', '12', 360, 60)], nazov).split('\n').length, 3);
  const v = pozvanka([r('a', '12', 0, 60), r('b', '12', 1440, 60)], nazov, 'Vybrané');
  assert.match(v, /^Vybrané:\n\n\S+ 26\. decembra:\n.+\n\n\S+ 27\. decembra:\n.+$/);
});

test('pohyb: najbližší v smere, prekryté bokom majú prednosť, prázdny prvok sa preskočí', () => {
  const o = (x: number, y: number, sirka = 100, vyska = 40) => ({ x, y, sirka, vyska });
  assert.equal(najblizsi(o(0, 0), 'vpravo', [o(300, 0), o(110, 0), o(105, 60), o(50, 0, 0, 0)]), 1);
  assert.equal(najblizsi(o(0, 0), 'dole', [o(400, 50), o(0, 90)]), 1);
  assert.equal(najblizsi(o(0, 0), 'hore', [o(0, 50)]), -1);
  assert.equal(najblizsi(o(0, 0), 'vlavo', []), -1);
});

test('plagáty: iba výrazné, stanica aj titul raz, najviac zadaný počet', () => {
  const rel = [r('a', '12', 0, 100, { hodnotenie: 8 }), r('b', '12', 110, 100, { hodnotenie: 9 }), r('c', '13', 0, 100, { nazov: 'Relácia a', hodnotenie: 8 }), r('d', '13', 100, 90, { hodnotenie: 6 }), r('e', '13', 30, 60, { druh: 'spravy' }), r('f', 'iná', 0, 90)];
  const z = { stanice: ['12', '13'], zaciatok: T - 30 * MIN, teraz: T, najviac: 5, vaha: (x: Relacia) => (x.druh === 'film' ? 3 : 0) as 0 | 3 };
  assert.deepEqual(plagatyVecera(rel, z).map((x) => x.id), ['c', 'b']);
  assert.deepEqual(plagatyVecera(rel, { ...z, najviac: 1 }).length, 1);
  assert.deepEqual(plagatyVecera(rel, { ...z, chcene: (x) => x.id === 'd' }).map((x) => x.id), ['d', 'b']);
});

test('označená relácia sa nájde, aj keď ju stanica posunie, a zistí sa, keď zmizne', () => {
  const film = r('f', '12', 60, 90, { nazov: 'Sám doma', rok: 1990 });
  const program = [r('a', '12', 0, 75), r('b', '12', 75, 90, { nazov: 'Sám doma', rok: 1990 }), r('c', '12', 165, 60)];
  assert.equal(dohladaj(film, program)?.id, 'b');
  assert.equal(dohladaj(film, [r('x', '12', 60, 90, { nazov: 'Sám doma (1990)' })])?.id, 'x');
  assert.equal(dohladaj(film, [r('x', '12', 60, 90, { nazov: 'Sám proti všetkým' })]), null, 'v tom čase ide niečo iné');
  assert.equal(dohladaj(film, [r('x', '12', 6000, 90, { nazov: 'Sám doma', rok: 1990 })]), undefined, 'ten deň v programe nemáme');
  assert.equal(dohladaj(film, []), undefined);
  // Z dvoch repríz tá bližšia, z dvoch častí seriálu tá istá časť.
  assert.equal(dohladaj(film, [r('p', '12', -120, 90, { nazov: 'Sám doma', rok: 1990 }), r('q', '12', 50, 90, { nazov: 'Sám doma', rok: 1990 })])?.id, 'q');
  const serial = (id: string, od: number, cast?: number) => r(id, '12', od, 25, { nazov: 'Susedia', druh: 'serial', ...(cast ? { seria: 1, cast } : {}) });
  assert.equal(dohladaj(serial('s', 0, 4), [serial('t', 0, 3), serial('u', 25, 4)])?.id, 'u');
  assert.equal(dohladaj(serial('s', 0), [r('x', '12', 0, 25), serial('u', 60)]), null, 'bez čísla časti sa vzdialenejšia časť neberie');
});

test('stav relácií: každý stav, párovanie podľa stanice a začiatku', () => {
  const z = (stanica: string, od: number, zvysok: object) => ({ stanica, od, do: od + 60, nazov: 'X', ...zvysok });
  const v = citajStavRelacii(JSON.stringify({ format: 'stav-relacii', verzia: 1, kedy: 500, nieco: true, relacie: [
    z('a', 100, { stav: 'caka', idStanice: 'sk.javor' }), z('a', 200, { stav: 'stahuje', podiel: 0.42 }), z('b', 100, { stav: 'hotove', podiel: 1 }), z('b', 200, { stav: 'nejde', dovod: 'Nie je v archíve.' }), z('b', 300, { stav: 'pripravene', dovod: 'sem nepatrí' }),
    z('c', 100, { stav: 'neznamy' }), z('c', 200, {}), { stanica: 'c', od: 5, stav: 'caka' }, z('c', 1.5, { stav: 'caka' }), null, 'x'] }));
  assert.equal(v.kedy, 500_000); assert.equal(v.vynechane, 6);
  assert.deepEqual(v.relacie.map((x) => [klucStavu(x), popisStavu(x), x.dovod]), [
    ['a|100', 'čaká na stiahnutie', undefined], ['a|200', 'sťahuje sa 42\u00a0%', undefined], ['b|100', 'stiahnuté', undefined], ['b|200', 'nedá sa stiahnuť', 'Nie je v archíve.'], ['b|300', 'pripravené na stiahnutie', undefined]]);
  assert.equal(klucStavu({ stanica: 'a', od: 100_499 }), 'a|100'); // rovnako sa zaokrúhľuje aj pri zápise výberu
  assert.equal(popisStavu({ stav: 'stahuje', podiel: 0.999 }), 'sťahuje sa 99\u00a0%');
  assert.equal(popisStavu({ stav: 'stahuje' }), 'sťahuje sa');
  assert.ok(citajStavRelacii(JSON.stringify({ format: 'stav-relacii', verzia: 1, relacie: [z('b', 1, { stav: 'nejde', dovod: 'á'.repeat(5000) })] })).relacie[0].dovod!.length <= 200);
});

test('stav relácií: cudzí súbor a novšia verzia sa odmietnu', () => {
  for (const zly of ['{}', '[]', 'null', '{"format":"vyber-relacii","verzia":1}']) assert.throws(() => citajStavRelacii(zly), /nie je stav/);
  assert.throws(() => citajStavRelacii('{"format":"stav-relacii","verzia":2}'), /novšej verzie/);
  assert.throws(() => citajStavRelacii('{'), SyntaxError);
  assert.deepEqual(citajStavRelacii('{"format":"stav-relacii","verzia":1}'), { relacie: [], vynechane: 0 });
});
