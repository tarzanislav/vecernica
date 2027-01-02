// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { ROZHRANIE_JADRA } from '../index.ts';

const jadro = new URL('../', import.meta.url);
const citaj = (m: string) => readFileSync(new URL(m, jadro), 'utf8');

/** Všetky mená, ktoré jadro ponúka, aj typy; pri „export *“ sa čítajú z daného súboru. */
function mena(subor: string): string[] {
  const t = citaj(subor), v: string[] = [];
  for (const m of t.matchAll(/^export (?:type )?\{([^}]+)\}/gm)) v.push(...m[1].split(',').map((x) => x.trim().split(/ as /).pop()!).filter(Boolean));
  for (const m of t.matchAll(/^export (?:async )?(?:const|function|class|interface|type|enum) ([A-Za-z_]\w*)/gm)) v.push(m[1]);
  for (const m of t.matchAll(/^export \* from '\.\/([^']+)'/gm)) v.push(...mena(m[1]));
  return v;
}

test('rozhranie jadra sa nezmení bez nového čísla', () => {
  const zapisane = JSON.parse(citaj('rozhranie.json')) as { verzia: number; doplnok: number; mena: string[] };
  assert.deepEqual({ verzia: zapisane.verzia, doplnok: zapisane.doplnok }, { ...ROZHRANIE_JADRA });
  assert.deepEqual([...new Set(mena('index.ts'))].sort(), zapisane.mena, 'zvýš ROZHRANIE_JADRA, dopíš 04-jadro/ZMENY.md a rozhranie.json');
  assert.match(citaj('ZMENY.md'), new RegExp(`^## ${ROZHRANIE_JADRA.verzia}\\.${ROZHRANIE_JADRA.doplnok}$`, 'm'));
});

test('jadro nemá závislosti a nesiaha na stránku, sieť ani súbory', () => {
  for (const m of readdirSync(new URL('src', jadro), { recursive: true }) as string[]) {
    if (!m.endsWith('.ts')) continue;
    const t = citaj(`src/${m}`);
    for (const [, odkial] of t.matchAll(/(?:from|import) '([^']+)'/g)) assert.match(odkial, /^\.\.?\//, `${m}: ${odkial}`);
    const bezPoznamok = t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(bezPoznamok, /\b(?:document|window|localStorage|navigator)\.|(?<![.\w])fetch\(|\bprocess\./, m);
  }
});
