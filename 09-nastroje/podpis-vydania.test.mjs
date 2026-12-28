// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, verify } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { dovolena } from './licencie-kniznic.mjs';
import { opis, podpis, sukromnyKluc, verejnyKluc } from './podpis-vydania.mjs';

test('opis vydania: iba súbory tejto verzie, presná veľkosť a odtlačok', () => {
  const d = mkdtempSync(join(tmpdir(), 'vydanie-'));
  try {
    writeFileSync(join(d, 'Vecernica-1.2.3-windows-x64.exe'), 'obsah');
    writeFileSync(join(d, 'poznamka.txt'), 'nepatrí sem');
    const o = JSON.parse(opis(d, '1.2.3', '2026-12-26'));
    assert.deepEqual(o.subory, [{ nazov: 'Vecernica-1.2.3-windows-x64.exe', zariadenie: 'windows-x64', velkost: 5, sha256: createHash('sha256').update('obsah').digest('hex') }]);
    assert.throws(() => opis(d, '1.2.4', ''), /iná verzia/);
    assert.throws(() => opis(d, 'v1.2.3', ''), /tvar 1\.2\.3/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('podpis: rovnaký kľúč z PEM aj z jedného riadka, zmenený obsah neplatí', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const riadok = privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
  const kluc = sukromnyKluc(` ${riadok}\n`);
  assert.equal(verejnyKluc(kluc), verejnyKluc(sukromnyKluc(privateKey.export({ format: 'pem', type: 'pkcs8' }))));
  const balik = podpis(kluc, '{"a":1}\n');
  const [, kto, p, obsah] = balik.match(/^podpis ([0-9a-f]{64}) ([0-9a-f]{128})\n\n([\s\S]*)$/);
  assert.equal(kto, createHash('sha256').update(Buffer.from(verejnyKluc(kluc), 'hex')).digest('hex'));
  const plati = (t) => verify('sha256', Buffer.from(t), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(p, 'hex'));
  assert.ok(plati(obsah) && !plati(obsah.replace('1', '2')));
  assert.throws(() => sukromnyKluc(''), /Chýba/);
  assert.throws(() => sukromnyKluc(generateKeyPairSync('ec', { namedCurve: 'secp384r1' }).privateKey.export({ format: 'pem', type: 'pkcs8' })), /P-256/);
});

test('licencie: pri OR stačí jedna, pri AND musia byť všetky', () => {
  for (const [v, ma] of [['MIT', true], ['GPL-3.0', false], ['MIT OR GPL-3.0', true], ['MIT AND GPL-3.0', false], ['Unlicense/MIT', true],
    ['(MIT OR GPL-2.0) AND Unicode-3.0', true], ['Apache-2.0 WITH LLVM-exception OR GPL-3.0', true], ['', false]]) assert.equal(dovolena(v), ma, v);
});
