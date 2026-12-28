// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { slnkoSvieti, vecerPreOci } from '../index.ts';

/** Prvá minúta dňa, keď sa zmení, či slnko svieti. */
function zmena(den: string, od: number, svieti: boolean, poloha?: [number, number]): number {
  const zaciatok = Date.parse(`${den}T00:00:00Z`);
  for (let m = od * 60; m < 1440; m++) if (slnkoSvieti(zaciatok + m * 60_000, poloha) === svieti) return m;
  return -1;
}

test('východ a západ slnka sedia na pár minút', () => {
  // Greenwich, stredná poloha: slnovraty a rovnodennosť v čase UTC podľa bežných kalendárov.
  const londyn: [number, number] = [51.48, 0];
  for (const [den, vychod, zapad] of [['2026-06-21', 3 * 60 + 43, 20 * 60 + 21], ['2026-12-21', 8 * 60 + 4, 15 * 60 + 53], ['2026-03-20', 6 * 60 + 4, 18 * 60 + 13]] as const) {
    assert.ok(Math.abs(zmena(den, 0, true, londyn) - vychod) <= 4, `${den} východ ${zmena(den, 0, true, londyn)}`);
    assert.ok(Math.abs(zmena(den, 12, false, londyn) - zapad) <= 4, `${den} západ ${zmena(den, 12, false, londyn)}`);
  }
});

test('stránka sa stmaví večer, nie v zimné popoludnie ani v letný podvečer', () => {
  const o = (r: number, m: number, d: number, h: number, min = 0) => vecerPreOci(new Date(r, m - 1, d, h, min).getTime());
  assert.equal(o(2026, 12, 27, 16, 30), false); assert.equal(o(2026, 12, 27, 18), true); assert.equal(o(2026, 12, 27, 22, 16), true);
  assert.equal(o(2026, 12, 28, 6, 30), true); assert.equal(o(2026, 12, 28, 7), false);
  assert.equal(vecerPreOci(new Date(2026, 11, 27, 22).getTime(), 'nezmysel'), true);
});
