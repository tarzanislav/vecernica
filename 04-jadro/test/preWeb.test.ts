// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { chybajuceStavy, citajStavTitulov, davkyTitulov, mojeStanicePreWeb, prevzatyZoznam, stanicaPreWeb, zosuladStanice } from '../index.ts';
import type { MojaStanica, MojeStanice, StavTitulu, ZdrojTitulov } from '../index.ts';
import { testovacie } from '../../03-data/vzorky/testovacie.ts';
import vzory from '../../03-data/vektory/pre-web.json' with { type: 'json' };

const mena = (m: MojeStanice | null) => m?.stanice.map((s) => s.nazovStanice).join();

test('cez web ide iba verejný názov stanice', () => {
  assert.deepEqual(stanicaPreWeb({ id: 'x.1', nazov: 'SK| JOJ FHD', poradie: 1 }), { id: 'sk.joj', nazov: 'JOJ', idStanice: 'sk.joj', poradie: 1 });
  assert.equal(stanicaPreWeb({ id: 'x.2', nazov: 'Naša miestna 7', poradie: 1 }), undefined);
  assert.equal(stanicaPreWeb({ id: 'x.3', nazov: 'JOJ +1', poradie: 1 })?.nazov, 'JOJ +1');
  const s = (nazovStanice: string, idStanice?: string): MojaStanica => ({ stanica: `poskytovatel-${nazovStanice}`, ...(idStanice ? { idStanice } : {}), nazovStanice });
  assert.deepEqual(mojeStanicePreWeb([s('SK| JOJ FHD', 'sk.joj'), s('SK| JOJ SD', 'sk.joj'), s('Naša miestna 7'), s('Neznáma', 'sk.niejevkatalogu')]), [{ stanica: 'sk.joj', idStanice: 'sk.joj', nazovStanice: 'JOJ' }]);
  assert.deepEqual([mojeStanicePreWeb([s('Naša miestna 7')]), mojeStanicePreWeb([])], [[], []]);
});

test('stanice z iného počítača: dohodnutý vzor', () => {
  let nas = vzory.stanice.nas as MojeStanice;
  for (const k of vzory.stanice.kroky) {
    nas = zosuladStanice(nas, k.web as MojeStanice, false) ?? nas;
    assert.equal(mena(nas), k.vysledok.join());
    assert.equal(nas.zmenene, k.web.zmenene);
    assert.equal(zosuladStanice(nas, k.web as MojeStanice, true), null, 'druhý raz sa už nič nemení');
  }
});

/** Opakovateľná „náhoda“ na skúšky. */
function nahoda(sem: number) { return (n: number) => { sem = (sem + 0x6d2b79f5) | 0; let t = Math.imul(sem ^ (sem >>> 15), 1 | sem); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; }; }

test('stanice z iného počítača: dva počítače sa vždy zhodnú a miestne stanice ostanú', () => {
  const trvale = (m: MojeStanice) => [...new Set(m.stanice.flatMap((s) => s.idStanice ?? []))].join();
  for (let beh = 0; beh < 3000; beh++) {
    const n = nahoda(beh);
    const zoznam = (kto: string): MojaStanica[] => { const v: MojaStanica[] = []; for (let i = n(7); i > 0; i--) { const c = n(6), druha = n(4) === 0; const x = c === 0 ? { stanica: `${kto}${i}`, nazovStanice: `Miestna ${kto}${i}` } : { stanica: `${kto}${i}`, idStanice: `sk.s${c}`, nazovStanice: `S${c}${druha ? ' SD' : ''}` }; if (!v.some((y) => y.nazovStanice === x.nazovStanice)) v.push(x); } return v; };
    const cas = [0, 0, 5, 9], a0: MojeStanice = { zmenene: cas[n(4)], stanice: zoznam('a') }, b0: MojeStanice = { zmenene: cas[n(4)], stanice: zoznam('b') };
    let a = a0, b = b0;
    for (let kolo = 0; kolo < 4; kolo++) { a = zosuladStanice(a, b, false) ?? a; b = zosuladStanice(b, a, true) ?? b; }
    assert.equal(trvale(a), trvale(b), JSON.stringify([a0, b0]));
    for (const [m, m0] of [[a, a0], [b, b0]]) for (const s of m0.stanice.filter((x) => !x.idStanice)) assert.ok(m.stanice.includes(s), 'miestna stanica sa nestratila');
    assert.ok(zosuladStanice(a, b, false) === null && zosuladStanice(b, a, true) === null, 'ustálili sa');
    // Čo človek potom na jednom počítači zruší, to sa z druhého nevráti.
    const zrusena = a.stanice.find((s) => s.idStanice)?.idStanice;
    if (!zrusena) continue;
    b = { zmenene: 50, stanice: b.stanice.filter((s) => s.idStanice !== zrusena) };
    a = zosuladStanice(a, b, false) ?? a;
    assert.ok(!a.stanice.some((s) => s.idStanice === zrusena) && zosuladStanice(b, a, true) === null, JSON.stringify([a0, b0]));
  }
});

/** Stránka pri prenose: zoznam pošle, až keď prečítala, čo je inde; prázdny, iba keď spoločný už bol. */
test('druhý počítač sa pripojí a nič sa nestratí, ani keď sú oba zoznamy s časom', () => {
  interface Pc { m: MojeStanice; prenos: number; web: MojeStanice | null }
  const mam = ['sk.jednotka', 'sk.dvojka', 'sk.joj', 'sk.ta3'], von = (m: MojeStanice) => mojeStanicePreWeb(m.stanice).map((s) => s.stanica);
  for (let beh = 0; beh < 4000; beh++) {
    const n = nahoda(beh);
    let cas = 100;
    const zmen = (p: Pc, i: number) => { cas += 5; const s: MojaStanica = i < 4 ? { stanica: `p${i}`, idStanice: mam[i], nazovStanice: `P${i}` } : { stanica: `m${i}`, nazovStanice: `Miestna ${i}` }, bez = p.m.stanice.filter((x) => (s.idStanice ? x.idStanice !== s.idStanice : x.nazovStanice !== s.nazovStanice)); p.m = { zmenene: cas, stanice: bez.length < p.m.stanice.length ? bez : [...p.m.stanice, s] }; };
    const p = [0, 1, 2].map((): Pc => ({ m: { zmenene: 0, stanice: [] }, prenos: 0, web: null }));
    const kolo = (i: number) => {
      const x = p[i];
      let naj = -1;
      p.forEach((y, j) => { if (j !== i && y.web && (naj < 0 || y.web.zmenene > p[naj].web!.zmenene)) naj = j; });
      if (naj >= 0) x.m = zosuladStanice({ ...x.m, prvyRaz: x.prenos !== 2 }, p[naj].web!, naj < i) ?? x.m;
      if (x.prenos !== 2) x.prenos = von(x.m).length ? 2 : 1;
      if (x.prenos === 2) x.web = { zmenene: x.m.zmenene, stanice: mojeStanicePreWeb(x.m.stanice) };
    };
    for (const x of p) for (let i = n(5); i > 0; i--) zmen(x, n(6));
    const pred = new Set(p.flatMap((x) => von(x.m)));
    for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) for (let j = 0; j <= i; j++) kolo(j);
    assert.deepEqual(new Set(von(p[0].m)), pred, `beh ${beh}: pri pripojení sa nič nestratilo`);
    // Zrušenie všetkých staníc, ktoré sa dajú poslať, dôjde všade, aj keď ostali iba miestne.
    for (const id of von(p[1].m)) zmen(p[1], mam.indexOf(id));
    for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) kolo(j);
    for (const x of p) assert.deepEqual(von(x.m), [], `beh ${beh}`);
  }
});

const titul = (i: number, n = 1): StavTitulu => ({ klucTitulu: `film ${i}|2000`, druh: 'film', nazov: `Film ${i} ľščťž`, rok: 2000, pozrete: { ano: true, zmenene: n } });
test('stav titulov sa delí na dávky, zmena jedného titulu zmení jednu', () => {
  assert.deepEqual(davkyTitulov({ zariadenie: 'aaaaaaa1', tituly: [] }), []);
  const tituly = Array.from({ length: 1400 }, (_, i) => titul(i)), prve = davkyTitulov({ zariadenie: 'aaaaaaa1', program: 'vecernica', tituly });
  const vsetky = prve.flatMap((d) => { const s = citajStavTitulov(d.obsah, 1e12); assert.ok(s.tituly.length <= 250 && s.zariadenie === 'aaaaaaa1' && new TextEncoder().encode(d.obsah).length <= 92 * 1024); return s.tituly; });
  assert.ok(prve.length >= 6 && prve.length <= 16, String(prve.length));
  assert.equal(new Set(vsetky.map((t) => t.klucTitulu)).size, 1400);
  const nazvy = prve.map((d) => d.nazov), druhe = davkyTitulov({ zariadenie: 'aaaaaaa1', program: 'vecernica', tituly: tituly.map((t, i) => (i === 77 ? titul(77, 5) : t)) }, nazvy);
  assert.deepEqual(druhe.map((d) => d.nazov), nazvy);
  assert.equal(druhe.filter((d, i) => d.obsah !== prve[i].obsah).length, 1);
  // zmenšený zoznam sa naspäť nespája
  assert.ok(davkyTitulov({ zariadenie: 'aaaaaaa1', tituly: tituly.slice(0, 40) }, nazvy).length > 1);
  // dlhé názvy: rozhodne veľkosť, nie počet
  const dlhe = davkyTitulov({ zariadenie: 'aaaaaaa1', tituly: Array.from({ length: 200 }, (_, i) => ({ ...titul(i), nazov: `${i} ${'ž'.repeat(400)}` })) });
  assert.ok(dlhe.length > 1 && dlhe.every((d) => new TextEncoder().encode(d.obsah).length <= 92 * 1024));
});

test('po zaniknutom zariadení ostane iba to, čo nevie nikto iný', () => {
  const inde: ZdrojTitulov = { zariadenie: 'bbbbbbb2', tu: false, tituly: [titul(1, 5), titul(2, 1)] };
  const v = chybajuceStavy([titul(1, 4), titul(2, 3), { ...titul(3), stiahnute: { ano: true, zmenene: 9 } }, { klucTitulu: 'film 4|2000', stiahnute: { ano: true, zmenene: 9 } }], [inde]);
  assert.deepEqual(v.map((t) => [t.klucTitulu, t.pozrete?.zmenene, t.stiahnute]), [['film 2|2000', 3, undefined], ['film 3|2000', 1, undefined]]);
});

test('prevzatý zoznam sa pozná aj so stanicou, ktorú tento katalóg nemá', () => {
  const st = (id: string, nazovStanice: string): MojaStanica => ({ stanica: id, idStanice: id, nazovStanice });
  const web: MojeStanice = { zmenene: 5000, stanice: [st('sk.joj', 'JOJ'), st('sk.novinka', 'Novinka'), st('sk.ta3', 'TA3')] };
  const m = zosuladStanice({ zmenene: 0, stanice: [{ stanica: 'm', nazovStanice: 'Miestna' }] }, web, true);
  assert.ok(m && m.stanice.length === 4);
  assert.equal(mojeStanicePreWeb(m.stanice).length, 2, 'poslaný by bol skrátený');
  assert.ok(prevzatyZoznam(m, [web]));
  assert.ok(!prevzatyZoznam({ ...m, zmenene: 6000 }, [web]), 'zmena človeka');
  assert.ok(!prevzatyZoznam({ ...m, stanice: [...m.stanice].reverse() }, [web]), 'iné poradie');
  assert.ok(!prevzatyZoznam(m, []));
});

/**
 * Tri počítače, stanicu `sk.novinka` pozná iba katalóg prvého. Bez zmeny človeka na počítači, ktorý ju nepozná,
 * sa nestratí, ani keď sa programy spustia znova.
 */
test('počítač so starším katalógom nezmaže stanicu, ktorú nepozná', () => {
  interface Pc { m: MojeStanice; web: MojeStanice | null; cudzie: MojeStanice[]; poslane: MojeStanice | null; prenos: boolean }
  const mam = ['sk.jednotka', 'sk.joj', 'sk.ta3', 'sk.novinka'];
  const von = (m: MojeStanice, i: number) => m.stanice.filter((s) => s.idStanice && (i === 0 || s.idStanice !== 'sk.novinka')).map((s) => ({ stanica: s.idStanice!, idStanice: s.idStanice, nazovStanice: s.idStanice! }));
  const zname = (x: Pc) => x.m.stanice.map((s) => s.idStanice).filter((id) => id !== 'sk.novinka').join();
  for (let beh = 0; beh < 3000; beh++) {
    const n = nahoda(beh), p = [0, 1, 2].map((): Pc => ({ m: { zmenene: 0, stanice: [] }, web: null, cudzie: [], poslane: null, prenos: false }));
    let cas = 100, inaZmena = false;
    const kolo = (i: number) => {
      const x = p[i], inde = p.flatMap((y, j) => (j !== i && y.web ? [{ kto: j, m: y.web }] : []));
      const naj = [...inde].sort((a, b) => b.m.zmenene - a.m.zmenene || a.kto - b.kto)[0];
      x.cudzie = inde.map((y) => y.m);
      if (naj) x.m = zosuladStanice(x.m, naj.m, naj.kto < i) ?? x.m;
      x.prenos ||= !!x.m.stanice.length;
      const posli = x.prenos && ((x.poslane && prevzatyZoznam(x.m, [x.poslane])) || !prevzatyZoznam(x.m, x.cudzie));
      x.poslane = posli ? x.m : null;
      x.web = posli ? { zmenene: x.m.zmenene, stanice: von(x.m, i) } : null;
    };
    const vsetky = () => { for (let k = 0; k < 4; k++) for (const i of n(2) ? [0, 1, 2] : [2, 0, 1]) kolo(i); };
    p[0].m = { zmenene: cas, stanice: mam.map((id) => ({ stanica: id, idStanice: id, nazovStanice: id })) };
    vsetky();
    for (let krok = 0; krok < 6; krok++) {
      const i = n(3), x = p[i];
      if (n(3) === 0) { x.poslane = null; x.cudzie = p.flatMap((y, j) => (j !== i && y.web ? [y.web] : [])); } // reštart
      else { cas += 5; if (i) inaZmena = true; const id = mam[n(3)], bez = x.m.stanice.filter((s) => s.idStanice !== id); x.m = { zmenene: cas, stanice: bez.length < x.m.stanice.length ? bez : [...bez, { stanica: id, idStanice: id, nazovStanice: id }] }; }
      vsetky();
      assert.ok(zname(p[0]) === zname(p[1]) && zname(p[1]) === zname(p[2]), `beh ${beh}: počítače sa zhodli`);
      assert.ok(inaZmena || p.every((y) => y.m.stanice.some((z) => z.idStanice === 'sk.novinka')), `beh ${beh}, krok ${krok}: stanica ostala`);
    }
    assert.ok(p.filter((x) => x.web).length >= 1, 'niekto ho posiela');
  }
});

test('testovací program je na každom počítači rovnaký', () => {
  const v = testovacie(new Date(2026, 11, 29, 20, 0).getTime(), () => undefined), kedy = (h: number, d = 29) => new Date(2026, 11, d, h).getTime();
  const co = (stanica: string, od: number) => v.relacie.find((r) => r.stanica === stanica && r.od === od)?.nazov;
  assert.deepEqual([co('sk.jednotka', kedy(21)), co('sk.dvojka', kedy(21)), co('sk.jednotka', kedy(21, 30))], ['Kalná voda', 'Papierová loď', 'Lipový med']);
  assert.equal(v.relacie.length, 6 * 8 * 12);
  assert.ok(v.stanice.every((s) => stanicaPreWeb({ ...s, poradie: 1 })), 'všetky stanice sú v katalógu, preto sa dajú poslať');
  // po polnoci ešte beží program včerajška
  assert.deepEqual(testovacie(kedy(3, 30), () => undefined).relacie[0], v.relacie[0]);
  for (const s of v.stanice) { const r = v.relacie.filter((x) => x.stanica === s.id); assert.ok(r.every((x, i) => !i || r[i - 1].do === x.od), 'bez medzier'); }
});
