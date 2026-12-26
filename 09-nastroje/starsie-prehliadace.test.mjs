// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nahradneFarby, oklchNaRgb, preStarsie } from './starsie-prehliadace.mjs';

test('prevod farieb sedí so známymi hodnotami', () => {
  assert.deepEqual(oklchNaRgb(1, 0, 0), [255, 255, 255]);
  assert.deepEqual(oklchNaRgb(0, 0, 0), [0, 0, 0]);
  const [r, g, b] = oklchNaRgb(0.62796, 0.25768, 29.234); // čistá červená
  assert.ok(r >= 254 && g <= 2 && b <= 2, `${r} ${g} ${b}`);
});

test('každá téma má náhradné farby pre deň aj noc', () => {
  const tokeny = readFileSync(new URL('../02-dizajn/tokeny/tokeny.css', import.meta.url), 'utf8');
  const v = nahradneFarby(tokeny);
  assert.equal((v.match(/--pas:/g) ?? []).length, 21); // 7 tém × deň, noc podľa zariadenia, noc zvolená
  assert.ok(!/var\(|oklch\([^0]/.test(v), 'náhrada nesmie závisieť od nových zápisov');
});

test('nové zápisy štýlu dostanú staršiu náhradu pred seba', () => {
  const v = preStarsie('.a { padding-inline: max(16px, calc((100vw - 1500px) / 2)); }\n.b { display: flex; gap: 7px; flex-wrap: wrap; }\n.c { grid-template-columns: repeat(auto-fill, minmax(min(100%, 290px), 1fr)); }');
  assert.match(v, /padding-left: 16px; padding-left: max\(16px/);
  assert.match(v, /\.bezMedzier \.b > \* \{ margin-right: 7px; margin-bottom: 7px; \}/);
  assert.match(v, /minmax\(290px, 1fr\)\); grid-template-columns/);
});
