// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Relacia } from '../../03-data/schema/program.ts';
import { doplnRelaciu, najdiTitul, vytvorIndex } from '../src/program/parovanie.ts';
import type { PolozkaHistry } from '../src/zdroje/histra.ts';

const M = 60_000;
const rel = (x: Partial<Relacia>, minuty = 120): Relacia => ({ id: '1', stanica: 'a', od: 0, do: minuty * M, nazov: 'X', druh: 'film', zanre: [], ...x });
const T: PolozkaHistry[] = [
  { druh: 'movie', cislo: 1, nazov: 'Matrix', povodny: 'The Matrix', rok: 1999, tmdb: 603, imdb: 'tt0133093', hodnotenie: 8.2, dlzka: 136, opis: 'Opis.' },
  { druh: 'movie', cislo: 2, nazov: 'Duna', povodny: 'Dune', rok: 1984, tmdb: 841, dlzka: 137 },
  { druh: 'movie', cislo: 3, nazov: 'Duna', povodny: 'Dune', rok: 2021, tmdb: 438631, dlzka: 155 },
  { druh: 'show', cislo: 4, nazov: 'Dr. House', povodny: 'House', rok: 2004, tmdb: 1408 },
  { druh: 'movie', cislo: 5, nazov: 'Zem', povodny: 'Earth', rok: 2007 },
];
const x = vytvorIndex(T);

test('presné čísla majú prednosť pred názvom', () => {
  assert.equal(najdiTitul(x, rel({ nazov: 'Čokoľvek', tmdb: 'movie/603' }))?.cislo, 1);
  assert.equal(najdiTitul(x, rel({ nazov: 'Čokoľvek', imdb: 'tt0133093' }))?.cislo, 1);
  assert.equal(najdiTitul(x, rel({ nazov: 'Matrix', rok: 1999, tmdb: 'movie/999' })), null, 'iné číslo je iný titul');
});

test('názov s rokom rozlíši dve verzie toho istého filmu', () => {
  assert.equal(najdiTitul(x, rel({ nazov: 'Duna', rok: 2021 }))?.cislo, 3);
  assert.equal(najdiTitul(x, rel({ nazov: 'DUNA', rok: 1985 }))?.cislo, 2);
  assert.equal(najdiTitul(x, rel({ nazov: 'Duna', rok: 2005 })), null);
});

test('bez roku rozhoduje dĺžka a pri pochybnosti sa nespojí nič', () => {
  assert.equal(najdiTitul(x, rel({ nazov: 'Matrix' }, 175))?.cislo, 1);
  assert.equal(najdiTitul(x, rel({ nazov: 'Matrix' }, 50)), null);
  assert.equal(najdiTitul(x, rel({ nazov: 'Duna' }, 190)), null, 'sedia obe verzie');
  assert.equal(najdiTitul(x, rel({ nazov: 'Zem' }, 100)), null, 'dĺžku nepoznáme');
  assert.equal(najdiTitul(x, rel({ nazov: 'Matrix', druh: 'spravy' }, 150)), null);
});

test('seriál sa nájde aj s číslom série a časti', () => {
  assert.equal(najdiTitul(x, rel({ nazov: 'Dr. House IV (12)', druh: 'serial', rok: 2007 }, 60))?.cislo, 4);
  assert.equal(najdiTitul(x, rel({ nazov: 'Dr. House', druh: 'serial' }, 60))?.cislo, 4);
  assert.equal(najdiTitul(x, rel({ nazov: 'Dr. House', druh: 'film', rok: 2004 })), null);
});

test('doplní sa iba to, čo v programe chýba', () => {
  const r = doplnRelaciu(rel({ nazov: 'Matrix', hodnotenie: 9 }), T[0]);
  assert.deepEqual([r.tmdb, r.imdb, r.rok, r.hodnotenie, r.dlzkaFilmu, r.opis], ['movie/603', 'tt0133093', 1999, 9, 136, 'Opis.']);
});
