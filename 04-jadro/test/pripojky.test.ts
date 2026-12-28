// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import type { Program, Relacia } from '../index.ts';
import * as jadro from '../index.ts';
import { citajJsonProgramu, jsonProgramu, obohat, pripojStarsie, spojProgramy } from '../index.ts';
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

test('vlastný program sa obohatí: časy a názvy ostanú, cudzia stanica nepribudne, vzdialené dni sa nezmenia', () => {
  const daleko = rel('jedna.sk', 9000, 9060, 'Prvý');
  const v = obohat({ stanice: A.stanice, relacie: [...A.relacie, daleko] }, B);
  assert.deepEqual(v.stanice, A.stanice);
  assert.deepEqual(v.relacie.map((r) => [r.nazov, r.od / M, r.rok]).sort((a, b) => Number(a[1]) - Number(b[1])), [['Prvý', 0, 1999], ['Druhý', 65, undefined], ['Tretí', 120, undefined], ['Prvý', 9000, undefined]]);
  assert.deepEqual(obohat(A, { stanice: [], relacie: [] }).relacie, A.relacie);
});

test('známa stanica sa spozná aj pod starým názvom, dve podobné stanice jedného zdroja ostanú dve', () => {
  const moj: Program = { stanice: [{ id: '125', nazov: 'RTVS :24 HD', krajina: 'SK', poradie: 1 }, { id: '7', nazov: 'JOJ Svet CZ', krajina: 'CZ', poradie: 1 }, { id: '8', nazov: 'JOJ Svet SK', krajina: 'SK', poradie: 1 }], relacie: [rel('125', 0, 60, 'Správy'), rel('7', 0, 60, 'Prvý'), rel('8', 0, 60, 'Druhý')] };
  const zoStranky: Program = { stanice: [{ id: 'stvr24', nazov: 'STVR 24', krajina: 'SK', poradie: 1 }], relacie: [rel('stvr24', 0, 60, 'Správy', { nazivo: true, odkaz: 'https://www.stvr.sk/x' })] };
  const v = obohat(moj, zoStranky);
  assert.deepEqual(v.relacie.map((r) => [r.stanica, r.nazov, r.nazivo, r.odkaz]), [['125', 'Správy', true, 'https://www.stvr.sk/x'], ['7', 'Prvý', undefined, undefined], ['8', 'Druhý', undefined, undefined]]);
  // starý deň zo stránok sa pripojí k tej istej stanici
  const stary = pripojStarsie(moj, { ...zoStranky, relacie: [rel('stvr24', -900, -840, 'Včerajšie správy')] }, -2000 * M);
  assert.deepEqual(stary.relacie[0].stanica, '125');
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
