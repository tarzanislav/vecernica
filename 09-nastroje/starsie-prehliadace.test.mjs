// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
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
  assert.equal((v.match(/--pas:/g) ?? []).length, 27); // 9 tém × deň, noc podľa zariadenia, noc zvolená
  assert.ok(!/var\(|oklch\([^0]/.test(v), 'náhrada nesmie závisieť od nových zápisov');
});

test('nové zápisy štýlu dostanú staršiu náhradu pred seba', () => {
  const v = preStarsie('.a { padding-inline: max(16px, calc((100vw - 1500px) / 2)); }\n.b { display: flex; gap: 7px; flex-wrap: wrap; }\n.c { grid-template-columns: repeat(auto-fill, minmax(min(100%, 290px), 1fr)); }');
  assert.match(v, /padding-left: 16px; padding-left: max\(16px/);
  assert.match(v, /\.bezMedzier \.b > \* \{ margin-right: 7px; margin-bottom: 7px; \}/);
  assert.match(v, /minmax\(290px, 1fr\)\); grid-template-columns/);
});

test('prechody farieb nemajú dve miesta pri jednej farbe, Chromium 69 ich nepozná', () => {
  for (const s of ['05-rozhranie/src/styl.css', '02-dizajn/vizaze/vizaze.css']) {
    const css = readFileSync(new URL(`../${s}`, import.meta.url), 'utf8');
    for (const [prechod] of css.matchAll(/(?:linear|radial)-gradient\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)/g)) {
      const zastavky = prechod.replace(/^[^(]*\(/, '').replace(/\)$/, '').replace(/^(?:circle|ellipse)[^,]*,/, '').split(/,(?![^(]*\))/);
      for (const z of zastavky) assert.ok(!/\s-?[\d.]+(?:px|%)?\s+-?[\d.]+(?:px|%)?\s*$/.test(z), `${s}: ${prechod}`);
    }
  }
});

test('kód nepoužíva nič, čo Chromium 69 na televízoroch nepozná a nedopĺňa ho doplnky.ts', () => {
  const nepozna = /\bglobalThis\b|\bObject\.hasOwn\b|\bstructuredClone\b|\bPromise\.(?:any|withResolvers)\b|\bAbortSignal\.(?:any|timeout)\b/;
  for (const kde of ['04-jadro/src', '05-rozhranie/src']) for (const m of readdirSync(new URL(`../${kde}`, import.meta.url), { recursive: true })) {
    if (!m.endsWith('.ts') || m.endsWith('doplnky.ts')) continue;
    const kod = readFileSync(new URL(`../${kde}/${m}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/ .*$/gm, '');
    assert.equal(nepozna.exec(kod)?.[0], undefined, `${kde}/${m}`);
  }
});
