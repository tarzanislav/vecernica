// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('inštalátor pre Windows sa nebalí, antivírus vidí jeho obsah', () => {
  // Zabalený skúšobný inštalátor 0.0.12 antivírus zmazal, nezabalené od 0.0.13 nechal.
  const { bundle } = JSON.parse(readFileSync(new URL('../06-aplikacie/pocitac/okno/tauri.conf.json', import.meta.url), 'utf8'));
  assert.equal(bundle.windows.nsis.compression, 'none');
});
