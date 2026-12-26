// SPDX-License-Identifier: Apache-2.0
/* Hraničné prípady, ktoré kedysi zlyhali. Každý má svoju skúšku, aby sa chyba nevrátila. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { casDna, dniPoziadavky, klucCasti, klucTitulu, pokrytie, rozober, sito, vyhovuje, zlozJedalnicek, zlozVecer } from '../index.ts';
import type { Kontext, Relacia, Stanica } from '../index.ts';

const MIN = 60_000;
const teraz = new Date(2026, 11, 26, 18).getTime(); // sobota
const polnoc = new Date(2026, 11, 26).getTime();
const stanice: Stanica[] = [['j', 'Jednotka'], ['d', 'Dvojka'], ['m', 'Markíza'], ['n', 'Nova'], ['p', 'Prima'], ['jo', 'JOJ']].map(([id, nazov]) => ({ id, nazov, poradie: 1 }));
const f = (t: string) => rozober(t, stanice, { teraz }).filter;
const popisy = (t: string) => rozober(t, stanice, { teraz }).stitky.map((s) => s.popis);
const k: Kontext = { teraz, polnoc, videne: new Set(), chcem: new Set(), oblubeneStanice: new Set() };
let cislo = 0;
const r = (den: number, od: number, dlzka: number, viac: Partial<Relacia> = {}): Relacia => { const zac = casDna(new Date(2026, 11, 26 + den).getTime(), od); return { id: String(++cislo), stanica: 'j', od: zac, do: zac + dlzka * MIN, nazov: `Relácia ${cislo}`, druh: 'film', zanre: [], ...viac }; };

test('viac častí dňa a viac dní: štítok sľubuje len to, čo filter naozaj robí', () => {
  assert.deepEqual([f('ráno alebo večer').zacatOd, f('ráno alebo večer').okna], [300, [[1080, 1440]]]);
  assert.deepEqual(f('zajtra a pozajtra').dni, [1, 2]);
  assert.deepEqual(f('dnes a zajtra').dni, [0, 1]);
  const zhody = (t: string, z: Relacia[]) => { const s = sito(f(t), k); return z.map(s); };
  assert.deepEqual(zhody('zajtra alebo pozajtra ráno alebo večer', [r(1, 420, 60), r(1, 780, 60), r(1, 1200, 60), r(2, 420, 60), r(0, 1200, 60), r(3, 420, 60)]), [true, false, true, true, false, false]);
});

test('zoznam staníc aj zápor pred stanicou', () => {
  for (const t of ['na Jednotke alebo Dvojke', 'na Jednotke, Dvojke', 'Jednotka a Dvojka']) assert.deepEqual([...f(t).stanice].sort(), ['d', 'j'], t);
  assert.deepEqual([...f('na Jednotke, Dvojke a JOJ').stanice].sort(), ['d', 'j', 'jo']);
  for (const t of ['bez Markízy', 'okrem Markízy', 'film bez Markízy']) assert.deepEqual(f(t).bezStanic, ['m'], t);
  assert.deepEqual([...f('bez Novy a Primy').bezStanic].sort(), ['n', 'p']);
  assert.deepEqual(f('bez novej komédie').bezStanic, []);
});

test('čas povedaný slovami', () => {
  for (const [t, od] of [['o pol ôsmej', 1140], ['o štvrť na deväť', 1185], ['o trištvrte na osem', 1155], ['v půl osmé', 1140]] as const) assert.equal(f(t).zacatOd, od, t);
  assert.equal(f('po pol deviatej').zacatOd, 1230);
  assert.equal(f('o pol ôsmej ráno').zacatOd, 420);
  assert.equal(f('do pol jedenástej').skoncitDo, 1350);
  assert.equal(f('film na pol hodiny').zacatOd, undefined);
});

test('dátumy, sviatky a týždne', () => {
  for (const t of ['31. 12.', '31. decembra', '31. prosince', 'na Silvestra']) assert.deepEqual(f(t).dni, [5], t);
  assert.deepEqual(f('na Vianoce').dni, [-2, -1, 0]);
  assert.deepEqual(f('posledný týždeň').dni, [-7, -6, -5, -4, -3, -2, -1]);
  assert.deepEqual(f('tento týždeň').dni, [0, 1]);
  assert.deepEqual(f('budúci piatok').dni, [6]);
  assert.deepEqual(f('minulý piatok').dni, [-1]);
  assert.deepEqual(dniPoziadavky(f('v sobotu a v nedeľu'), teraz), [0, 1]);
  assert.ok(rozober('krimi zajtra', [], { teraz }).stitky.every((s) => !!s.den === (s.popis === 'Zajtra')));
});

test('celovečerný film a film bez reklám', () => {
  assert.deepEqual([f('celovečerné filmy').forma, f('celovečerné filmy').dlzkaOd], ['film', 70]);
  assert.deepEqual(popisy('film bez reklám'), ['Film', 'Bez reklám']);
  assert.ok(vyhovuje(r(0, 1215, 100, { dlzkaFilmu: 100 }), f('bez reklám'), k));
  assert.ok(!vyhovuje(r(0, 1215, 140, { dlzkaFilmu: 100 }), f('bez reklám'), k));
});

test('videná časť neskryje celý seriál, videný seriál skryje všetky časti', () => {
  const c = (n: number) => r(0, 1200, 60, { druh: 'serial', nazov: 'Doktor Hrach', seria: 1, cast: n });
  const [a, b] = [c(1), c(2)];
  const cast = { ...k, videne: new Set([klucCasti(a)!]) }, cely = { ...k, videne: new Set([klucTitulu(a)]) };
  assert.deepEqual([a, b].map(sito(f('nevidené'), cast)), [false, true]);
  assert.deepEqual([a, b].map(sito(f('nevidené'), cely)), [false, false]);
});

test('čas na hodinách platí aj v deň, keď sa mení letný čas', () => {
  const tz = process.env.TZ;
  process.env.TZ = 'Europe/Bratislava';
  try {
    const sobota = new Date(2027, 2, 27, 18).getTime(), nedela = new Date(2027, 2, 28).getTime();
    const vecer: Relacia = { id: 'x', stanica: 'j', od: new Date(2027, 2, 28, 20, 0).getTime(), do: new Date(2027, 2, 28, 22, 0).getTime(), nazov: 'Film', druh: 'film', zanre: [], hodnotenie: 8 };
    const x = { ...k, teraz: sobota, polnoc: new Date(2027, 2, 27).getTime() };
    assert.ok(vyhovuje(vecer, rozober('zajtra po 20:00', [], { teraz: sobota }).filter, x));
    assert.ok(!vyhovuje(vecer, rozober('zajtra pred 20:00', [], { teraz: sobota }).filter, x));
    assert.equal(casDna(nedela, 1200), vecer.od);
    assert.equal(zlozJedalnicek([vecer], { dni: [nedela], chody: ['hlavny'], teraz: sobota })[0][0].relacia?.id, 'x');
  } finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; }
});

test('skladač večera nevyberie ten istý titul dvakrát', () => {
  const z = [r(0, 1080, 90, { nazov: 'Zimná cesta', rok: 2016, hodnotenie: 9 }), r(0, 1170, 90, { nazov: 'Zimná cesta', rok: 2016, hodnotenie: 9, stanica: 'd' }), r(0, 1170, 90, { nazov: 'Púšť', rok: 1999, hodnotenie: 7 })];
  const v = zlozVecer(z, { od: casDna(polnoc, 1080), do: casDna(polnoc, 1260), povaha: 'najlepsi' });
  assert.deepEqual(v.relacie.map((x) => x.nazov), ['Zimná cesta', 'Púšť']);
});

test('pokrytie údajov ráta iba filmy a seriály', () => {
  const v = pokrytie([r(0, 600, 90, { krajiny: ['SK'], rok: 1999 }), r(0, 700, 90, { rok: 2000 }), r(0, 800, 30, { druh: 'spravy' })]);
  assert.deepEqual([v.titulov, v.krajina, v.rok, v.hodnotenie], [2, 50, 100, 0]);
});
