// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Druh, Relacia } from '../../03-data/schema/program.ts';
import { vahaRelacie, vahyDna } from '../src/program/vaha.ts';

const M = 60_000;
const r = (druh: Druh, minut: number, x: Partial<Relacia> = {}): Relacia => ({ id: 'a', stanica: 's', od: 0, do: minut * M, nazov: 'Vlak', druh, zanre: [], ...x });

test('váha: film vynikne, správy sú drobné, neznáme nikdy nezmizne', () => {
  const v = (d: Druh, m = 60, x = {}) => vahaRelacie(r(d, m, x), 'filmy');
  assert.deepEqual([v('film', 100), v('serial'), v('dokument'), v('zabava'), v('spravy', 25)], [3, 2, 2, 1, 0]);
  assert.deepEqual([v('sport', 120, { nazivo: true }), v('sport', 30, { nazivo: true }), v('sport', 120)], [3, 2, 2]);
  assert.deepEqual([v('zabava', 8), v('zabava', 60, { nazov: 'Teleshopping' }), v('zabava', 60, { nazov: 'Konec vysílání' })], [0, 0, 0]);
});

test('váha: želanie, hodnotenie a videné posunú najviac o jeden stupeň', () => {
  assert.deepEqual([vahaRelacie(r('serial', 45), 'filmy', 1), vahaRelacie(r('film', 90), 'filmy', -1), vahaRelacie(r('dokument', 50, { hodnotenie: 8.4 }), 'filmy'), vahaRelacie(r('serial', 45, { hodnotenie: 9 }), 'filmy', -1)], [3, 2, 3, 1]);
  assert.deepEqual([vahaRelacie(r('spravy', 25), 'spravy'), vahaRelacie(r('spravy', 5), 'spravy'), vahaRelacie(r('film', 90), 'spravy'), vahaRelacie(r('spravy', 25), 'vsetko')], [3, 1, 2, 3]);
});

test('váha: na filmovej stanici vynikne hlavný film večera a to, čo divák chce', () => {
  const den = [0, 100, 200, 300, 400].map((od, i) => r('film', 0, { id: String(i), od: od * M, do: (od + 100) * M }));
  assert.deepEqual(vahyDna(den, 'filmy', (x) => (x.id === '4' ? 1 : 0), 250 * M), [2, 2, 3, 2, 3]);
  assert.deepEqual(vahyDna([den[0], ...[1, 2, 3].map((i) => r('serial', 0, { id: String(i), od: i * 100 * M, do: (i * 100 + 100) * M }))], 'filmy', () => 0, 0), [3, 2, 2, 2]);
});
