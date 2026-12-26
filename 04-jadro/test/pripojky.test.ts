// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import type { Program, Relacia } from '../index.ts';
import * as jadro from '../index.ts';
import { citajJsonProgramu, jsonProgramu, spojProgramy } from '../index.ts';
import { priecinok, vektory } from '../../09-nastroje/vektory.mjs';

const M = 60_000;
const rel = (stanica: string, od: number, doo: number, nazov: string, x: Partial<Relacia> = {}): Relacia => ({ id: `${stanica}${od}`, stanica, od: od * M, do: doo * M, nazov, druh: 'film', zanre: [], ...x });
const A: Program = { stanice: [{ id: 'jedna.sk', nazov: 'Jedna HD', krajina: 'SK', poradie: 1 }], relacie: [rel('jedna.sk', 0, 60, 'Prvý'), rel('jedna.sk', 120, 180, 'Tretí')] };
const B: Program = {
  stanice: [{ id: 'x7', nazov: 'jedna', krajina: 'SK', poradie: 1 }, { id: 'dva', nazov: 'Dva', poradie: 2 }],
  relacie: [rel('x7', 5, 65, 'PRVÝ', { opis: 'Opis.', rok: 1999 }), rel('x7', 65, 110, 'Druhý'), rel('x7', 110, 190, 'Celkom iný'), rel('dva', 0, 30, 'Iná stanica')],
};

test('spojenie zdrojov: prvý má prednosť, ďalší dopĺňa údaje, medzery a stanice', () => {
  const v = spojProgramy([A, B]);
  assert.deepEqual(v.stanice.map((s) => s.id), ['jedna.sk', 'dva']);
  assert.deepEqual(v.relacie.map((r) => [r.stanica, r.nazov, r.od / M]), [['jedna.sk', 'Prvý', 0], ['jedna.sk', 'Druhý', 65], ['jedna.sk', 'Tretí', 120], ['dva', 'Iná stanica', 0]]);
  assert.deepEqual([v.relacie[0].opis, v.relacie[0].rok], ['Opis.', 1999]);
  assert.equal(A.relacie[0].opis, undefined, 'vstup sa nemení');
});

test('neutrálny JSON prejde tam aj späť a chybné záznamy vynechá', () => {
  assert.deepEqual(citajJsonProgramu(jsonProgramu.zapis(A)), { program: A, vynechane: 0 });
  const o = JSON.parse(jsonProgramu.zapis(A));
  o.relacie.push({ stanica: 'neznama', od: 1, do: 2, nazov: 'X' }, { stanica: 'jedna.sk', od: 5, do: 2, nazov: 'X' }, null);
  o.relacie[0].cudzie = 'pole';
  const v = citajJsonProgramu(JSON.stringify(o));
  assert.equal(v.vynechane, 3);
  assert.deepEqual(v.program, A);
  assert.throws(() => citajJsonProgramu('{"format":"iné"}'));
  assert.throws(() => citajJsonProgramu('{"format":"program-stanic","verzia":99}'), /novšej/);
});

test('jadro nezávisí od obrazovky, siete, súborov ani od vyšších priečinkov', () => {
  const koren = new URL('../src/', import.meta.url);
  for (const f of readdirSync(koren, { recursive: true }) as string[]) {
    if (!f.endsWith('.ts')) continue;
    const kod = readFileSync(new URL(f.replaceAll('\\', '/'), koren), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    assert.ok(!/\b(document|window|localStorage|navigator|process|Deno)\.|\bfetch\(|from '(node:|\.\.\/\.\.\/\.\.\/0[5-9])/.test(kod), f);
    for (const [, odkial] of kod.matchAll(/from '([^']+)'/g)) assert.ok(odkial.startsWith('.'), `${f}: cudzia knižnica ${odkial}`);
  }
  assert.ok(Object.keys(jadro).length > 25);
});

test('uložené skúšobné vzory zodpovedajú jadru', () => {
  for (const [meno, obsah] of Object.entries(vektory)) assert.deepEqual(JSON.parse(readFileSync(`${priecinok}/${meno}`, 'utf8')), JSON.parse(JSON.stringify(obsah)), meno);
});
