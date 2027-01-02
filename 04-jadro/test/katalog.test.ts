// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { hladkaj, jeIdStanice, pripravKatalog, rovnakaStanica, rozpoznajStanicu, zaradStanicu } from '../index.ts';
import type { ZaznamStanice } from '../index.ts';

const subor = new URL('../../03-data/stanice.json', import.meta.url);
const katalog = JSON.parse(readFileSync(subor, 'utf8')) as { format: string; verzia: number; stanice: ZaznamStanice[] };
const id = (nazov: string, tvgId = '', krajina?: string) => rozpoznajStanicu({ nazov, tvgId, krajina })?.id;

test('katalóg má správny tvar a každé id je raz', () => {
  assert.deepEqual([katalog.format, katalog.verzia], ['katalog-stanic', 1]);
  const ids = katalog.stanice.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const s of katalog.stanice) {
    assert.ok(jeIdStanice(s.id) && !/\.plus\d+$/.test(s.id), s.id);
    assert.equal(s.id.slice(0, 2), (s.krajina ?? 'CS').toLowerCase(), s.id);
    assert.ok(s.plati.every((k) => /^[A-Z]{2}$/.test(k)) && (!s.krajina || s.plati.includes(s.krajina)), s.id);
    assert.ok(!s.jazyk || /^[a-z]{2}$/.test(s.jazyk), s.id);
    for (const d of s.dvb ?? []) assert.match(d, /^\d+\.\d+\.\d+$/, s.id);
  }
});

test('každá stanica sa spozná pod svojím názvom aj pod každým ďalším názvom', () => {
  for (const s of katalog.stanice) {
    if (s.zaniknuta) continue;
    const krajina = s.krajina ?? 'CZ';
    for (const n of [s.nazov, ...(s.aliasy ?? []), ...(s.aliasyDoma ?? [])]) for (const pripona of ['', ' HD', ' SD', ' 4K']) assert.equal(id(n + pripona, '', krajina), s.id, `${n}${pripona} ${krajina}`);
  }
});

test('pripravené stanice sa zaradia, trvalé označenie však ešte nedostanú', () => {
  const nove = JSON.parse(readFileSync(new URL('../../03-data/stanice-pripravene.json', import.meta.url), 'utf8')) as { format: string; stanice: (ZaznamStanice & { za: string })[] };
  assert.equal(nove.format, 'stanice-pripravene');
  const zname = new Set(katalog.stanice.map((s) => s.id)), ids = nove.stanice.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const s of nove.stanice) {
    assert.ok(jeIdStanice(s.id) && zname.has(s.za), s.id);
    assert.equal(s.id.slice(0, 2), (s.krajina ?? 'CS').toLowerCase(), s.id);
    assert.ok(s.plati.every((k) => /^[A-Z]{2}$/.test(k)) && (!s.krajina || s.plati.includes(s.krajina)), s.id);
    for (const n of [s.nazov, ...(s.aliasy ?? [])]) for (const pripona of ['', ' HD']) {
      assert.equal(id(n + pripona), undefined, n);
      assert.equal(zaradStanicu('', n + pripona).poradie, s.poradie, n);
    }
  }
  const poradie = (...mena: string[]) => mena.map((n) => zaradStanicu('', n).vyznam);
  const [filmbox, emotion, filmeurope, tv7] = poradie('FilmBox', 'FilmBox+ Emotion', 'Film Europe', 'TV7');
  assert.ok(filmbox < emotion && Math.abs(emotion - filmbox) < 1 && filmeurope !== emotion);
  // Všeobecný názov bez krajiny nepatrí nikomu.
  assert.ok(tv7 >= 900);
  assert.equal(zaradStanicu('TV7.sk', 'TV7').poradie, 1);
});

test('zverejnené označenie sa nestratí ani nezmení význam', (t) => {
  let stare: ZaznamStanice[];
  try { stare = JSON.parse(execFileSync('git', ['show', 'origin/main:03-data/stanice.json'], { cwd: new URL('.', import.meta.url), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })).stanice; } catch { t.skip('zverejnený katalóg tu nie je'); return; }
  const nove = new Map(katalog.stanice.map((s) => [s.id, s]));
  for (const s of stare) {
    const n = nove.get(s.id);
    assert.ok(n, `${s.id}: stanica sa z katalógu nemaže, dostane príznak zaniknuta`);
    assert.equal(n.krajina, s.krajina, s.id);
    assert.ok(n.zaniknuta || [n.nazov, ...(n.aliasy ?? []), ...(n.aliasyDoma ?? [])].includes(s.nazov), `${s.id}: starý názov „${s.nazov}“ musí ostať medzi ďalšími názvami`);
  }
});

test('posun, nesprávne tvg-id a nejasný názov', () => {
  assert.equal(id('JOJ +1', 'JOJ.sk'), 'sk.joj.plus1');
  assert.equal(id('JOJ+1 HD'), 'sk.joj.plus1');
  assert.equal(id('JOJ Plus', 'JOJ.sk'), 'sk.jojplus');
  assert.equal(id('Film+'), 'cs.filmplus');
  assert.equal(id('Kanál 7', 'CT2.cz'), 'cz.ct2');
  assert.equal(id('Kanál 7', '4412'), undefined);
  assert.equal(id('Cool'), undefined);
  assert.equal(id('Cool', '', 'CZ'), 'cz.primacool');
  assert.equal(id('Cool', 'Cool.hu'), 'hu.cool');
  assert.equal(id('Cartoon Net HD'), 'cs.cartoonnetwork');
  assert.equal(id('Crime and Inv'), 'cs.crimeinvestigation');
  assert.equal(id('National Geo'), undefined);
  assert.equal(id('Cartoon'), undefined);
  assert.equal(id(''), undefined);
  assert.notEqual(rovnakaStanica('', 'Neznáma'), rovnakaStanica('', 'Neznáma +1'));
});

test('skutočné názvy v podobách, aké dávajú dodávatelia', () => {
  for (const [nazov, tvgId, cakane] of [['SK: Jednotka SD', 'Jednotka.sk', 'sk.jednotka'], ['STVR 1 HD', 'Jednotka.sk', 'sk.jednotka'], ['RTVS Jednotka', '4411', 'sk.jednotka'], ['CT 24', 'CT24.cz', 'cz.ct24'], ['ct1 hd', '4412', 'cz.ct1'], ['Déčko', '4413', 'cz.ctdecko'],
    ['PL: HBO HD', 'HBO.pl', undefined], ['Šport', '4414', undefined], ['SK Šport', '4415', 'sk.stvrsport'], ['Nova', 'Nova.bg', undefined], ['Nova', '', 'cz.nova'], ['Prima', 'Prima.sk', 'sk.prima'], ['Prima', 'Prima.cz', 'cz.prima'], ['ORF 2 +2h', 'ORF2.at', 'at.orf2.plus2'], ['NOE+', '', 'cz.tvnoeplus']] as const) assert.equal(id(nazov, tvgId), cakane, nazov);
});

test('označenia v skúšobných vzoroch majú správny tvar', () => {
  const v = JSON.parse(readFileSync(new URL('../../03-data/vektory/parovanie-stanic.json', import.meta.url), 'utf8'));
  for (const s of [...v.katalog, ...v.zoznamy.flatMap((z: { stanice: { id: string | null }[] }) => z.stanice)]) assert.ok(s.id === null || jeIdStanice(s.id), s.id);
});

test('skúšobné vzory neobsahujú meno skutočnej stanice', () => {
  const kde = new URL('../../03-data/vektory/', import.meta.url), slova = (t: string) => ` ${hladkaj(t).replace(/[^\p{L}\d+]+/gu, ' ').trim()} `;
  // „Šport“ je v programe druh relácie, nie stanica
  const mena = katalog.stanice.flatMap((s) => [s.nazov, ...(s.aliasy ?? [])]).map(slova).filter((n) => n.length > 4);
  for (const f of readdirSync(kde)) {
    const texty: string[] = [];
    JSON.parse(readFileSync(new URL(f, kde), 'utf8'), (k, x) => { if (k) texty.push(k); if (typeof x === 'string') texty.push(x); return x; });
    for (const t of new Set(texty)) { const s = slova(t), nasiel = mena.find((n) => s.includes(n)); assert.equal(nasiel, undefined, `${f}: „${t.slice(0, 60)}“`); }
  }
});

test('zaniknutá stanica ostáva, jej názov môže prevziať nová', () => {
  const z = (x: Partial<ZaznamStanice>): ZaznamStanice => ({ id: 'sk.x', nazov: 'X', krajina: 'SK', poradie: 1, plati: ['SK'], ...x });
  const k = pripravKatalog([z({ id: 'sk.stara', nazov: 'Horská', zaniknuta: true }), z({ id: 'sk.nova', nazov: 'Horská' }), z({ id: 'sk.byvala', nazov: 'Jazerná', zaniknuta: true })]);
  assert.equal(rozpoznajStanicu({ nazov: 'Horská' }, k)?.id, 'sk.nova');
  assert.equal(rozpoznajStanicu({ nazov: 'Jazerná' }, k)?.id, 'sk.byvala');
});
