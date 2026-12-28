// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { rozrez, zloz, zlozVizaze } from './kresby.mjs';
import { KRESBY } from '../05-rozhranie/src/prvky/kresby-data.ts';
import { VIZAZE } from '../05-rozhranie/src/prvky/vizaze-data.ts';

const harok = (vnutro, navyse = '') => `<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="#FFFFFF"/>${navyse}${vnutro}</svg>`;
const skupina = (id, obsah = '<path fill="#0B3A40" d="M0 0h1z"/>') => `<g id="${id}">${obsah}</g>`;

test('kresby: hárok sa rozreže podľa poradia a farby sa zmenia na úlohy', () => {
  const v = rozrez(harok(skupina('krimi') + skupina('komedia', '<g fill="none" stroke="#E8704A"><circle cx="1.23456" cy="2" r="3"/></g>') + skupina('drama') + skupina('sci-fi', '<path fill="#FFC531" d="M0 0h1z"/>')));
  assert.deepEqual(Object.keys(v), ['krimi', 'komedia', 'drama', 'sci-fi']);
  assert.match(v.komedia, /viewBox="200 0 200 200"/);
  assert.match(v.drama, /viewBox="0 200 200 200"/);
  assert.match(v.komedia, /<circle class="s2" cx="1\.23" cy="2" r="3" fill="none"\/>/);
  assert.match(v['sci-fi'], /class="f4"/);
  assert.doesNotMatch(Object.values(v).join(''), /#[0-9a-f]{3}/i);
});

test('kresby: cudzí obsah, neznáma farba ani zlý počet neprejdú', () => {
  const styri = (x) => harok(skupina('a', x) + skupina('b') + skupina('c') + skupina('d'));
  for (const zly of ['<script>alert(1)</script>', '<image href="x.png"/>', '<path onload="x()" d="M0 0"/>', '<path style="fill:red" d="M0 0"/>', '<path fill="#123456" d="M0 0"/>', '<path fill="url(#p)" d="M0 0"/>', '<path opacity="0.5" fill="#0B3A40" d="M0 0"/>', '<text>x</text>'])
    assert.throws(() => rozrez(styri(zly)), undefined, zly);
  assert.throws(() => rozrez(harok(skupina('a') + skupina('b'))), /2 kresieb/);
  assert.throws(() => rozrez(harok(skupina('Zlé meno'))), /meno/);
  assert.throws(() => rozrez(harok(skupina('a'), '<path d="M0 0"/>')), /Mimo skupín/);
});

test('kresby: súbor v programe sedí s priečinkom kresieb', async () => {
  assert.equal(await readFile(new URL('../05-rozhranie/src/prvky/kresby-data.ts', import.meta.url), 'utf8'), await zloz());
  assert.equal(await readFile(new URL('../05-rozhranie/src/prvky/vizaze-data.ts', import.meta.url), 'utf8'), await zlozVizaze());
});

test('ikony vizáží: obe sady majú tie isté mená a každá má náprotivok medzi bežnými ikonami', async () => {
  const [a, b] = [VIZAZE.rukopis, VIZAZE.renesancia].map((s) => Object.keys(s.ikony));
  assert.deepEqual(a, b); assert.equal(a.length, 32);
  for (const m of a) assert.ok(`ikona-${m}` in KRESBY, m);
});
