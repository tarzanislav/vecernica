// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bezPodtitulu, zviaz } from '../index.ts';

test('sadzba: predložka neostane na konci riadka', () => {
  assert.equal(zviaz('Koncert z filharmónie a v kine'), 'Koncert z\u00a0filharmónie a\u00a0v\u00a0kine');
  assert.equal(zviaz('V tichu lesa'), 'V\u00a0tichu lesa');
  assert.equal(zviaz('Mesto zo snov'), 'Mesto zo snov');
});

test('sadzba: do úzkeho políčka bez podtitulu', () => {
  assert.deepEqual(['Pán vetrov: Dve veže', 'Sám doma 2', '911: Pomoc', 'CSI: Mesto'].map(bezPodtitulu), ['Pán vetrov', 'Sám doma 2', '911: Pomoc', 'CSI: Mesto']);
});
