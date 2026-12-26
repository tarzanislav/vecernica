// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { hodiny, naCas, naPolohu } from '../src/cas/sosovka.ts';
import { odhadReklam } from '../src/program/reklamy.ts';
import { titulZHistry, odkazHistra, odkazImdb, odkazTmdb } from '../src/program/odkazy.ts';
import { skupinyStanice } from '../src/program/skupiny.ts';
import { zlozVecer } from '../src/vecer/skladac.ts';
import type { Relacia } from '../../03-data/schema/program.ts';

const H = 3_600_000;
const T = new Date(2026, 11, 26, 18).getTime();
const rel = (id: string, od: number, doo: number, o: Partial<Relacia> = {}): Relacia =>
  ({ id, stanica: 'a', od: T + od * H, do: T + doo * H, nazov: id, druh: 'film', zanre: [], ...o });

test('šošovka: okraje, rast a presný opak', () => {
  for (const sila of [0, 0.5, 1]) {
    const s = { od: T - 2 * H, do: T + 22 * H, stred: T, sila };
    assert.equal(naPolohu(s, s.od), 0);
    assert.equal(naPolohu(s, s.do), 1);
    let p = -1;
    for (let t = s.od; t <= s.do; t += H / 4) {
      const x = naPolohu(s, t);
      assert.ok(x > p);
      p = x;
      assert.ok(Math.abs(naCas(s, x) - t) < 50);
    }
  }
});

test('šošovka: hodina pri strede je oveľa širšia než vzdialená', () => {
  const s = { od: T - 2 * H, do: T + 22 * H, stred: T, sila: 0.8 };
  const blizko = naPolohu(s, T + H) - naPolohu(s, T);
  const daleko = naPolohu(s, T + 21 * H) - naPolohu(s, T + 20 * H);
  assert.ok(blizko > 10 * daleko);
  const h = hodiny(s, 800).map((t) => naPolohu(s, t) * 800);
  h.forEach((x, i) => i && assert.ok(x - h[i - 1] >= 46));
});

test('odhad reklám počíta s rýchlejším európskym vysielaním', () => {
  assert.deepEqual(odhadReklam(rel('a', 0, 2.75, { dlzkaFilmu: 136 })), { typ: 'reklamy', minuty: 34 });
  assert.deepEqual(odhadReklam(rel('a', 0, 2.2, { dlzkaFilmu: 136 })), { typ: 'bez-reklam' });
  assert.deepEqual(odhadReklam(rel('a', 0, 1.8, { dlzkaFilmu: 136 })), { typ: 'strih', minuty: 23 });
  assert.equal(odhadReklam(rel('a', 0, 2)), null);
});

test('odkazy: presné číslo alebo hľadanie', () => {
  const r = rel('Matrix', 0, 2, { povodny: 'The Matrix', rok: 1999, tmdb: 'movie/603', imdb: 'tt0133093' });
  assert.equal(odkazTmdb(r).adresa, 'https://www.themoviedb.org/movie/603');
  assert.equal(odkazImdb(r).adresa, 'https://www.imdb.com/title/tt0133093/');
  assert.equal(odkazHistra(r, 29).adresa, 'https://histra.net/movie/29');
  assert.equal(odkazHistra({ ...r, tmdb: 'tv/1396' }, 30).adresa, 'https://histra.net/show/30');
  assert.equal(odkazHistra(r).presny, false);
  assert.deepEqual(titulZHistry('https://histra.net/movie/1001'), { druh: 'movie', cislo: 1001 });
  assert.deepEqual(titulZHistry('histra.net/sk/show/7-nazov?x=1'), { druh: 'show', cislo: 7 });
  assert.equal(titulZHistry('https://histra.net.zle.example/movie/1001'), null);
  assert.equal(titulZHistry('https://zle.example/histra.net/movie/1'), null);
});

test('skladač: bez prekrytia, v rámci času a s pripnutým', () => {
  const r = [
    rel('kratky', 1, 2, { hodnotenie: 7 }), rel('dlhy', 1.5, 4, { hodnotenie: 8.8, stanica: 'b' }),
    rel('po', 4, 5, { hodnotenie: 8, stanica: 'c', druh: 'serial' }), rel('mimo', 5, 8, { hodnotenie: 9.9 }),
  ];
  const v = zlozVecer(r, { od: T + H, do: T + 5 * H, povaha: 'najlepsi' });
  assert.deepEqual(v.relacie.map((x) => x.id), ['dlhy', 'po']);
  assert.equal(v.volne, 30);
  const p = zlozVecer(r, { od: T + H, do: T + 5 * H, povaha: 'najlepsi', pripnute: new Set(['kratky']) });
  assert.deepEqual(p.relacie.map((x) => x.id), ['kratky', 'po']);
  assert.deepEqual(zlozVecer(r, { od: T + H, do: T + 5 * H, povaha: 'najlepsi', vynechane: new Set(['dlhy']) }).relacie.map((x) => x.id), ['kratky', 'po']);
  assert.deepEqual(zlozVecer([], { od: T, do: T + H, povaha: 'pestry' }).relacie, []);
});

test('skladač dá rovnaký výsledok ako úplné prehľadanie', () => {
  let n = 7;
  const nah = () => (n = (n * 48271) % 2147483647) / 2147483647;
  for (let k = 0; k < 40; k++) {
    const r = Array.from({ length: 9 }, (_, i) => {
      const od = Math.floor(nah() * 16) / 4;
      return rel('r' + i, od, od + 0.5 + Math.floor(nah() * 6) / 4, { hodnotenie: 5.5 + nah() * 4, stanica: 's' + Math.floor(nah() * 3) });
    });
    const z = { od: T, do: T + 6 * H, povaha: 'najlepsi' as const };
    const v = zlozVecer(r, z);
    let max = -Infinity;
    for (let m = 1; m < 512; m++) {
      const vyber = r.filter((_, i) => m & (1 << i)).sort((a, b) => a.od - b.od);
      if (vyber.some((x, i) => x.do > z.do || (i > 0 && vyber[i - 1].do > x.od))) continue;
      const u = zlozVecer(vyber, { ...z, pripnute: new Set(vyber.map((x) => x.id)) }).uzitok - vyber.length * 1e6;
      max = Math.max(max, u);
    }
    assert.ok(Math.abs(v.uzitok - max) < 1e-3, `${v.uzitok} ${max}`);
  }
});

test('skupiny staníc vzniknú podľa krajiny a obsahu', () => {
  const st = { id: 'a', nazov: 'A', krajina: 'CZ', poradie: 1 as const };
  const filmy = [rel('1', 0, 2), rel('2', 2, 4), rel('3', 4, 5, { druh: 'spravy' })];
  assert.deepEqual([...skupinyStanice(st, filmy, new Set(['a']))].sort(), ['cz', 'film', 'oblubene', 'vsetky']);
  assert.deepEqual([...skupinyStanice({ ...st, krajina: 'PL', poradie: 2 }, [rel('1', 0, 2, { druh: 'spravy' })], new Set())].sort(), ['vsetky', 'zahranicne']);
});
