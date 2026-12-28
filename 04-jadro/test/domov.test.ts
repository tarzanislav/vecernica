// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cislaProgramu, citajPocasie, meniny, NAZVY_POCASIA, stavPocasia, zaujimavost, zaujimavostiProgramu } from '../index.ts';
import type { Oblast, Relacia } from '../index.ts';

const citaj = (m: string) => readFileSync(new URL(`../../03-data/${m}`, import.meta.url), 'utf8');
const H = 3_600_000, MIN = 60_000;

test('meniny majú všetkých 366 dní v oboch kalendároch a sviatok sa oddelí od mien', () => {
  const u = JSON.parse(citaj('meniny.json'));
  for (const k of ['sk', 'cz'] as const) {
    for (let d = new Date(2028, 0, 1, 12); d.getFullYear() === 2028; d.setDate(d.getDate() + 1)) {
      const m = meniny(d.getTime(), k);
      assert.ok(m.mena.length + m.sviatky.length > 0, `${k} ${d.toDateString()}`);
      assert.ok([...m.mena, ...m.sviatky].every((x) => x && !x.includes('!') && x === x.trim()), `${k} ${d.toDateString()}`);
    }
    assert.equal(Object.keys(u[k]).length, 366, k);
  }
  const stedry = new Date(2026, 11, 24, 23, 59).getTime();
  assert.ok(meniny(stedry).mena.includes('Adam') && meniny(stedry).mena.includes('Eva'));
  assert.ok(meniny(stedry).sviatky.length > 0);
});

test('obce: krajina, kraj, obec a súradnice iba na desatinu stupňa', () => {
  const v = citaj('obce.tsv').split('\n').filter((x) => x && !x.startsWith('#')).map((x) => x.split('\t'));
  assert.ok(v.length > 9000);
  for (const x of v) {
    assert.equal(x.length, 5, x.join());
    assert.ok(['SK', 'CZ'].includes(x[0]) && x[1] && x[2] && /^4[7-9]\.\d$|^5[01]\.\d$|^4[7-9]$|^5[01]$/.test(x[3]) && /^[12]\d(\.\d)?$/.test(x[4]), x.join());
  }
});

test('počasie: časy v sekundách, celé stupne, noc podľa východu a západu', () => {
  const den = Date.UTC(2026, 11, 26, 23) / 1000, vychod = den + 7.5 * 3600, zapad = den + 16 * 3600;
  const o = {
    current: { time: den + 20 * 3600, temperature_2m: -0.4, apparent_temperature: -5.6, weather_code: 71, wind_speed_10m: 12.4 },
    hourly: { time: [den + 7 * 3600, den + 12 * 3600, den + 16 * 3600, 'zle'], temperature_2m: [-3.5, 1.2, 0.6, 1], weather_code: [0, 2, 61, 1], precipitation_probability: [0, 34, 130, 1] },
    daily: { time: [den, den + 86400], weather_code: [71, 3], temperature_2m_max: [1.4, 3], temperature_2m_min: [-4.6, null], sunrise: [vychod, 1], sunset: [zapad, 1], precipitation_probability_max: [46, 5] },
  };
  const p = citajPocasie(o)!;
  assert.deepEqual([p.teplota, Object.is(p.teplota, -0), p.stav, p.noc, p.pocitovo, p.vietor], [0, false, 'sneh', true, -6, 12]);
  assert.deepEqual(p.hodiny.map((x) => [x.teplota, x.stav, x.noc, x.zrazky]), [[-3, 'jasno', true, 0], [1, 'polojasno', false, 30], [1, 'dazd', true, 100]]);
  assert.deepEqual(p.dni, [{ cas: den * 1000, stav: 'sneh', najviac: 1, najmenej: -5, vychod: vychod * 1000, zapad: zapad * 1000, zrazky: 50 }]);
  const iba = citajPocasie({ current: { temperature_2m: 5, weather_code: 0 } })!;
  assert.deepEqual([iba.noc, iba.hodiny, iba.dni, iba.vietor], [false, [], [], undefined]);
  for (const zle of [null, [], 'x', {}, { current: null }, { current: { temperature_2m: '5', weather_code: 0 } }, { current: { temperature_2m: 5 } }]) assert.equal(citajPocasie(zle), null);
});

test('každý kód počasia má pomenovaný stav', () => {
  for (let k = 0; k <= 99; k++) assert.ok(NAZVY_POCASIA[stavPocasia(k)], String(k));
  assert.deepEqual([0, 1, 2, 3, 45, 48, 53, 57, 63, 65, 67, 73, 75, 77, 81, 82, 86, 95, 99].map(stavPocasia), Object.keys(NAZVY_POCASIA));
  assert.deepEqual([10, 17, 22, 60, 70, 88, 97].map(stavPocasia), ['hmla', 'burka', 'sneh', 'dazd', 'sneh', 'sneh', 'burka']);
});

const D = new Date(2026, 11, 27, 5).getTime();
const r = (id: string, stanica: string, od: number, minut: number, viac: Partial<Relacia> = {}): Relacia => ({ id, stanica, od: D + od * H, do: D + od * H + minut * MIN, nazov: `Titul ${id}`, druh: 'film', zanre: [], ...viac });

test('čísla programu počítajú iba to, čo do dňa patrí', () => {
  const c = cislaProgramu([r('a', '1', -1, 120), r('b', '1', 1, 90), r('c', '2', 23, 120, { druh: 'serial' }), r('d', '3', 24, 60), r('e', '2', 2, 30, { druh: 'spravy' })], D, D + 24 * H);
  assert.deepEqual([c.stanic, c.relacii, c.filmov, c.casti], [2, 3, 1, 1]);
  assert.deepEqual(c.hodiny, [{ druh: 'film', hodin: 2.5 }, { druh: 'serial', hodin: 1 }, { druh: 'spravy', hodin: 0.5 }]);
  assert.deepEqual(cislaProgramu([], D, D + 24 * H), { stanic: 0, relacii: 0, filmov: 0, casti: 0, hodiny: [] });
});

test('zaujímavosti z programu: iba to, čo z neho naozaj vyplýva', () => {
  const z = { teraz: D + 10 * H, od: D, do_: D + 24 * H, nazovStanice: (id: string) => `Stanica ${id}` };
  assert.deepEqual(zaujimavostiProgramu([], z), []);
  assert.deepEqual(zaujimavostiProgramu([r('a', '1', 12, 90)], z), []);
  const v = zaujimavostiProgramu([
    r('dlhy', '1', 15, 200, { rok: 2001, hodnotenie: 9, ludia: ['Jana Vymyslená'] }), r('stary', '2', 40, 80, { rok: 1935, ludia: ['Jana Vymyslená'] }), r('tretí', '3', 50, 80, { ludia: ['Jana Vymyslená'] }),
    r('bolo', '1', 2, 300, { hodnotenie: 10 }), r('noc', '2', 21.5, 90),
  ], z);
  const podla = Object.fromEntries(v.map((x) => [x.id, x]));
  assert.deepEqual(Object.keys(podla).sort(), ['clovek', 'hodnotenie', 'najdlhsi', 'najstarsi', 'nocny']);
  assert.equal(podla.najdlhsi.text, 'Najviac času si dnes vypýta film Titul dlhy: 3 h 20 min (Stanica 1, 20:00).');
  assert.deepEqual([podla.najdlhsi.relacia, podla.hodnotenie.relacia, podla.najstarsi.relacia, podla.nocny.relacia], ['dlhy', 'dlhy', 'stary', 'noc']);
  assert.match(podla.hodnotenie.text, /9,0/);
  assert.match(podla.clovek.text, /Jana Vymyslená, počet titulov: 3/);
});

test('zaujímavosti: platné záznamy, výročie má prednosť a v kole sa nič neopakuje', () => {
  const v = JSON.parse(citaj('zaujimavosti.json')).zaujimavosti as { id: string; oblast: Oblast; text: string; den?: string }[];
  assert.equal(new Set(v.map((x) => x.id)).size, v.length);
  for (const x of v) { assert.ok(['film', 'televizia', 'serial', 'vecernica'].includes(x.oblast), x.id); assert.ok(x.text.length > 30 && x.text.length < 260 && /[.!?“]$/.test(x.text), x.id); if (x.den) assert.match(x.den, /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, x.id); }
  assert.equal(zaujimavost(['film'], new Date(2026, 11, 28, 9).getTime()).id, 'film-1');
  const svet: Oblast[] = ['film', 'televizia', 'serial'], den = new Date(2026, 5, 3, 20).getTime(), pocet = v.filter((x) => svet.includes(x.oblast)).length;
  assert.equal(new Set(Array.from({ length: pocet }, (_, i) => zaujimavost(svet, den, i).id)).size, pocet);
  assert.notEqual(zaujimavost(svet, den).id, zaujimavost(svet, den + 24 * H).id);
});
