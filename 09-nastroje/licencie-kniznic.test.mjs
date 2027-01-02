// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { dovolena } from './licencie-kniznic.mjs';

test('licencie: pri OR stačí jedna, pri AND musia byť všetky', () => {
  for (const [v, ma] of [['MIT', true], ['GPL-3.0', false], ['MIT OR GPL-3.0', true], ['MIT AND GPL-3.0', false], ['Unlicense/MIT', true],
    ['(MIT OR GPL-2.0) AND Unicode-3.0', true], ['Apache-2.0 WITH LLVM-exception OR GPL-3.0', true], ['', false]]) assert.equal(dovolena(v), ma, v);
});
