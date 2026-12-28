// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NASTAVENIA, UDAJE_DIVAKA } from '../05-rozhranie/src/nastavenia.ts';
import { prevezmiVolby, volby } from '../05-rozhranie/src/stav.ts';
import { ibaDoplnene, novaVerzia, odtlacokSuboru, priecinok as vzory, vektory } from './vektory.mjs';
import { priecinok, subory, zapis } from './zobrazenie.mjs';

const citaj = (kde, meno) => readFileSync(resolve(kde, meno), 'utf8');

test('uložené podklady pre iné zariadenia zodpovedajú aplikácii', () => {
  for (const [meno, obsah] of Object.entries(subory)) assert.equal(citaj(priecinok, meno), zapis(obsah), `${meno}: spusti 09-nastroje/zobrazenie.mjs`);
});

test('farby majú každú tému, deň aj noc, a dá sa čítať', () => {
  const t = subory['tokeny.json'];
  const jas = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const kontrast = (a, b) => { const [x, y] = [jas(a), jas(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  assert.equal(t.farby.temy.length, 9); assert.equal(t.druhy.zoznam.length, 8);
  for (const tema of t.farby.temy) assert.equal(tema.den.pozadie, '#ffffff', `${tema.id}: cez deň je podklad biely`);
  for (const tema of t.farby.temy) for (const cas of ['den', 'noc']) {
    const f = tema[cas];
    for (const x of Object.values(f)) assert.match(x, /^#[0-9a-f]{6}([0-9a-f]{2})?$/);
    // Pre oči: hlavný text aspoň 10 : 1, vedľajší 7 : 1, odkazy 6 : 1, čiary musí byť vidno. Tenšie písmo sa na obrazovke ešte zosvetlí, preto viac ako norma.
    for (const [a, b, aspon] of [['text', 'pozadie', 10], ['text', 'plocha', 10], ['textTichy', 'pozadie', 7], ['textTichy', 'plocha', 6.5], ['akcentText', 'pozadie', 6], ['naAkcente', 'akcent', 4.5], ['naHlavicke', 'hlavicka', 7], ['hlavickaNapoveda', 'hlavicka', 5.5], ['naZvolenom', 'zvolene', 7], ['naHviezde', 'hviezda', 4.5], ['ciara', 'pozadie', 1.35]]) assert.ok(kontrast(f[a], f[b]) >= aspon, `${tema.id} ${cas} ${a}/${b}: ${kontrast(f[a], f[b]).toFixed(1)}`);
    for (const d of tema.druhy ?? t.druhy.zoznam) for (const [a, b, aspon] of [[d[cas].naPloche, d[cas].plocha, 7], [f.textTichy, d[cas].tichaPlocha, 6.5], [d[cas].syta, f.pozadie, 3]]) assert.ok(kontrast(a, b) >= aspon, `${tema.id} ${cas} ${d.id}: ${kontrast(a, b).toFixed(1)} < ${aspon}`);
  }
  assert.deepEqual(t.farby.temy.filter((x) => x.druhy).map((x) => [x.id, x.druhy.length]), [['rukopis', 8], ['renesancia', 8]]);
});

test('pod textom je hladká plocha a dobové písmo majú iba veľké nadpisy', () => {
  const css = readFileSync(new URL('../02-dizajn/vizaze/vizaze.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, vyber, obsah] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const casti = vyber.split(',').map((x) => x.trim());
    if (/background/.test(obsah)) for (const c of casti) assert.ok(!/(?:\] body|dialog(?::not\([^)]*\))?)$/.test(c), `pozadie: ${c}`);
    if (/font(?:-family)?:[^;]*(?:Gotika|Kapitalky|Garamond)/.test(obsah) && !/^@/.test(vyber.trim())) for (const c of casti) assert.ok(/(?: h2| h3|\.znak|#poziadavka|\.plagat b|\.dlhy b|\.velkeCisla b|\.hodiny|\.terazVonku > b)$/.test(c), `drobné písmo: ${c}`);
  }
});

test('stĺpce maľovaných vizáží sú cez deň biele, v noci svetlomodré a dajú sa čítať', () => {
  const css = readFileSync(new URL('../02-dizajn/vizaze/vizaze.css', import.meta.url), 'utf8'), pravidlo = /\[data-tema='renesancia'\] \.bunka \{([^}]*)\}/.exec(css)[1];
  const jas = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const farba = (meno) => new RegExp(`--${meno}: (?:var\\([^,]*, )?(#[0-9a-f]{6})`).exec(pravidlo)[1], noc = [...css.matchAll(/--(?:stlpecNoc|terazNoc): (#[0-9a-f]{6})/g)].map((m) => m[1]);
  assert.deepEqual([farba('stlpec'), farba('stlpecTeraz')], ['#ffffff', '#ffffff']);
  assert.equal(noc.length, 8); // dve vizáže, noc zvolená aj podľa zariadenia
  for (const pozadie of [farba('stlpec'), farba('stlpecTeraz'), ...noc]) for (const [meno, aspon] of [['text', 10], ['text2', 7]]) assert.ok((jas(pozadie) + 0.05) / (jas(farba(meno)) + 0.05) >= aspon, `${meno} na ${pozadie}`);
});

test('zoznam nastavení je úplný a predvolené hodnoty sedia', () => {
  const vZozname = new Set([...NASTAVENIA.map((n) => n.id), ...UDAJE_DIVAKA]);
  const vsetky = Object.entries(volby).flatMap(([k, v]) => (k === 'temy' || k === 'jedalnicek' ? Object.entries(v).map(([x, y]) => [`${k}.${x}`, y]) : [[k, v]]));
  assert.deepEqual(vsetky.map(([k]) => k).filter((k) => !vZozname.has(k)), []);
  assert.equal(vsetky.length, vZozname.size);
  const hodnoty = new Map(vsetky);
  for (const n of NASTAVENIA) {
    assert.deepEqual(hodnoty.get(n.id), n.predvolene, n.id);
    if (n.moznosti) for (const x of [n.predvolene].flat()) assert.ok(n.moznosti.some((m) => m.hodnota === x), n.id);
  }
});

test('uložená voľba mimo zoznamu sa neprevezme, správna áno', () => {
  const pred = structuredClone(volby);
  prevezmiVolby({ hodin: 3, pismo: 'obrie', tema: 'neznama', skupina: 'x', temy: { forma: 'rozhlas', csDo: 1950 }, jedalnicek: { den: ['polnočná'], tyzden: [] } });
  assert.deepEqual(volby, pred);
  prevezmiVolby({ hodin: 4, tema: 'les', temy: { csDo: 1989 }, jedalnicek: { den: ['obed'] } });
  assert.deepEqual([volby.hodin, volby.tema, volby.temy.csDo, volby.jedalnicek.den, volby.temy.forma], [4, 'les', 1989, ['obed'], '']);
  Object.assign(volby, pred);
});

test('rozloženie má šesť zobrazení v oboch veľkostiach a druhá je 1,5-násobok prvej', () => {
  const r = JSON.parse(citaj(priecinok, 'rozlozenie.json')), t = subory['tokeny.json'];
  assert.deepEqual(Object.keys(r.zobrazenia), ['domov', 'teraz', 'sosovka', 'stlpce', 'temy', 'zoznam', 'vecer']);
  const [a, b] = [r.velkosti['1280x720'], r.velkosti['1920x1080']];
  for (const cast of ['zobrazenia', 'okna']) for (const k of Object.keys(a[cast])) {
    assert.deepEqual(a[cast][k].map((x) => x.cast), b[cast][k].map((x) => x.cast), k);
    a[cast][k].forEach((x, i) => { for (const m of ['x', 'y', 'sirka', 'vyska']) assert.ok(Math.abs(b[cast][k][i][m] - x[m] * 1.5) <= 8, `${k} ${x.cast} ${m}`); });
  }
  const prehlad = Object.fromEntries(a.zobrazenia.sosovka.map((x) => [x.cast, x]));
  assert.equal(prehlad.draha.vyska, t.velkosti.riadokStanice); assert.equal(prehlad.menoStanice.sirka, t.velkosti.menoStaniceTv); assert.equal(prehlad.znak.x, t.odstupy.okrajObrazovkyTv);
});

test('verzia skúšobných vzorov', () => {
  const z = JSON.parse(citaj(vzory, 'zoznam.json'));
  assert.equal(z.format, 'skusobne-vzory');
  assert.deepEqual(z.subory, Object.fromEntries(Object.keys(vektory).map((m) => [m, odtlacokSuboru(citaj(vzory, m))])), 'spusti 09-nastroje/vektory.mjs');
  assert.ok(ibaDoplnene({ poznamka: 'a', x: [1, { y: 2 }] }, { poznamka: 'b', x: [1, { y: 2, z: 3 }, 4], w: 5 }));
  for (const [a, b] of [[{ x: 1 }, { x: 2 }], [{ x: 1 }, {}], [[1, 2], [1]], [{ x: null }, { x: 1 }]]) assert.ok(!ibaDoplnene(a, b));
  assert.deepEqual(novaVerzia({ verzia: 1, doplnok: 2 }, [], []), { verzia: 1, doplnok: 2 });
  assert.deepEqual(novaVerzia({ verzia: 1, doplnok: 2 }, [], ['a']), { verzia: 1, doplnok: 3 });
  assert.deepEqual(novaVerzia({ verzia: 1, doplnok: 2 }, ['b'], ['a']), { verzia: 2, doplnok: 0 });
});

test('záloha sa načíta späť, chybné časti sa preskočia a miestne údaje v nej nie sú', async () => {
  const { prevezmiZalohu, zapisZalohu } = await import('../05-rozhranie/src/zaloha.ts');
  const pred = structuredClone(volby);
  Object.assign(volby, { tema: 'les', chcem: ['movie/603'], oblubene: ['a', 'b'], text: 'krimi', epgStiahnute: 5 });
  const text = zapisZalohu(0), o = JSON.parse(text);
  assert.deepEqual([o.format, o.verzia, 'text' in o.volby, 'epgStiahnute' in o.volby, 'doplnene' in o.volby], ['vecernica-zaloha', 1, false, false, false]);
  Object.assign(volby, structuredClone(pred));
  prevezmiZalohu(text);
  assert.deepEqual([volby.tema, volby.chcem, volby.oblubene, volby.text], ['les', ['movie/603'], ['a', 'b'], pred.text]);
  o.volby = { ...o.volby, chcem: ['movie/1', 5], upravy: { a: null }, histra: { x: 'y' }, tema: 'neznáma', oblubene: ['c'], neznama: 1 };
  prevezmiZalohu(JSON.stringify(o));
  assert.deepEqual([volby.tema, volby.chcem, volby.oblubene, volby.histra], ['les', ['movie/603'], ['c'], pred.histra]);
  for (const zly of ['', '{}', 'null', '[]', '{"format":"vecernica-zaloha","verzia":1}']) assert.throws(() => prevezmiZalohu(zly), /nie je záloha/, zly);
  assert.throws(() => prevezmiZalohu('{"format":"vecernica-zaloha","verzia":2,"volby":{}}'), /novšej/);
  Object.assign(volby, pred);
});
