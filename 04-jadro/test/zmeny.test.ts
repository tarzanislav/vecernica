// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { strety, zmenyProgramu } from '../index.ts';
import type { Relacia } from '../index.ts';

const T = Date.UTC(2026, 11, 26, 19), MIN = 60_000;
const r = (nazov: string, stanica: string, od: number, dlzka: number, viac: Partial<Relacia> = {}): Relacia => ({ id: `${stanica}@${od}`, stanica, od: T + od * MIN, do: T + (od + dlzka) * MIN, nazov, druh: 'film', zanre: [], ...viac });
const den = (...z: Relacia[]) => [r('Ráno', 'a', -600, 60, { druh: 'ine' }), ...z, r('Noc', 'a', 900, 60, { druh: 'ine' })];
const kratko = (stary: Relacia[], novy: Relacia[]) => zmenyProgramu(stary, novy, T).map((z) => [z.povodna.nazov, z.nova ? (z.nova.od - z.povodna.od) / MIN : null, z.namiesto?.nazov]);

test('zmeny programu: posunutý film, vyradený film a čo ide namiesto neho', () => {
  const stary = den(r('Oceľové nebo', 'a', 60, 120), r('Tichý dom', 'a', 180, 100), r('Večerné správy', 'a', 20, 30, { druh: 'spravy' }));
  assert.deepEqual(kratko(stary, den(r('Oceľové nebo', 'a', 95, 120), r('Iný film', 'a', 215, 100))), [['Oceľové nebo', 35, undefined], ['Tichý dom', null, 'Oceľové nebo']]);
  assert.deepEqual(kratko(stary, stary), []);
  assert.deepEqual(kratko(stary, den(r('Oceľové nebo', 'a', 65, 115), r('Tichý dom', 'a', 180, 100))), [], 'päť minút nie je zmena');
});

test('zmeny programu: minulosť, iná stanica a nepokrytý čas sa neposudzujú', () => {
  const film = r('Oceľové nebo', 'a', 60, 120);
  assert.deepEqual(kratko(den(r('Oceľové nebo', 'a', -120, 60)), den()), []);
  assert.deepEqual(kratko([film], [r('Iné', 'b', 60, 120)]), []);
  assert.deepEqual(kratko([film], [r('Iné', 'a', -300, 60)]), [], 'nový program tak ďaleko nesiaha');
});

test('zmeny programu: iná časť seriálu v tom istom čase nie je zmena, chýbajúci seriál áno', () => {
  const cast = (c: number, od = 60) => r('Doktor Hrach', 'a', od, 50, { druh: 'serial', seria: 1, cast: c });
  assert.deepEqual(kratko(den(cast(4)), den(cast(5))), []);
  assert.deepEqual(kratko(den(cast(4)), den(r('Futbal', 'a', 60, 120, { druh: 'sport' }))), [['Doktor Hrach', null, 'Futbal']]);
});

test('zmeny programu: keď stanica prepíše takmer všetko, zmenil sa zápis a nie program', () => {
  const v = (predpona: string) => den(...Array.from({ length: 6 }, (_, i) => r(`${predpona} ${'abcdef'[i]}`, 'a', 60 + i * 100, 90)));
  assert.deepEqual(kratko(v('Film'), v('Movie')), []);
});

test('strety: dva filmy naraz a návrh, ktorý neprekáža ničomu inému', () => {
  const a = r('Oceľové nebo', 'a', 0, 120), b = r('Tichý dom', 'b', 60, 120), c = r('Tretí', 'c', 1440, 100);
  const inokedy: Record<string, Relacia[]> = { 'Oceľové nebo': [a], 'Tichý dom': [b, r('Tichý dom', 'b', 1460, 120), r('Tichý dom', 'd', 2880, 120)], Tretí: [c] };
  const v = strety([c, b, a], (x) => inokedy[x.nazov], T);
  assert.equal(v.length, 1);
  assert.deepEqual([v[0].a.nazov, v[0].b.nazov, v[0].navrh?.namiesto.nazov, (v[0].navrh!.ide.od - T) / MIN], ['Oceľové nebo', 'Tichý dom', 'Tichý dom', 2880]);
  assert.deepEqual(strety([a, b], () => [], T).map((s) => s.navrh), [undefined]);
  assert.deepEqual(strety([a, r('Tichý dom', 'b', 117, 60)], () => [], T), [], 'tri minúty cez seba nevadia');
  assert.deepEqual(strety([a, r('Oceľové nebo', 'b', 30, 120)], () => [], T), [], 'ten istý film nie je stret');
});
