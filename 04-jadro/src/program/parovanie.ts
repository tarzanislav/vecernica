// SPDX-License-Identifier: Apache-2.0
import type { Relacia, Titul } from '../../../03-data/schema/program.ts';
import { klucNazvu } from '../hladanie/text.ts';

/**
 * Spája vysielané relácie s titulmi z vlastných zoznamov. Vysielací program
 * býva stručný, preto sa z nájdeného titulu doplní rok, hodnotenie, dĺžka
 * a čísla v databázach. Neistá zhoda sa radšej vynechá.
 */
export interface Index {
  tmdb: Map<string, Titul>;
  imdb: Map<string, Titul>;
  mena: Map<string, Titul[]>;
  pamat: Map<string, Titul | null>;
}

const kodTmdb = (t: Titul) => (t.tmdb ? `${t.druh === 'movie' ? 'movie' : 'tv'}/${t.tmdb}` : undefined);
const totozne = (a: Titul, b: Titul) =>
  a === b || (a.druh === b.druh && ((a.cislo > 0 && a.cislo === b.cislo) || (!!a.tmdb && a.tmdb === b.tmdb)));

export function vytvorIndex(tituly: Iterable<Titul>): Index {
  const x: Index = { tmdb: new Map(), imdb: new Map(), mena: new Map(), pamat: new Map() };
  for (const t of tituly) {
    const k = kodTmdb(t);
    if (k && !x.tmdb.has(k)) x.tmdb.set(k, t);
    if (t.imdb && !x.imdb.has(t.imdb)) x.imdb.set(t.imdb, t);
    for (const meno of new Set([klucNazvu(t.nazov), klucNazvu(t.povodny)])) {
      if (!meno) continue;
      const z = x.mena.get(meno);
      if (!z) x.mena.set(meno, [t]);
      else if (!z.some((y) => totozne(y, t))) z.push(t);
    }
  }
  return x;
}

/** „Dr. House IV (12)“ → „Dr. House“; používa sa iba pri seriáloch. */
const bezCasti = (nazov: string) => nazov.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+(?:[IVXL]+|\d{1,2})\.?(?:\s*série?)?\s*$/, '').trim();

function podlaMena(x: Index, r: Relacia, mena: string[], serial: boolean): Titul | null {
  const minuty = (r.do - r.od) / 60_000;
  const vhodne: { t: Titul; body: number }[] = [];
  for (const [poradie, meno] of mena.entries()) {
    for (const t of x.mena.get(meno) ?? []) {
      if (r.druh === 'film' ? t.druh !== 'movie' : serial ? t.druh !== 'show' : false) continue;
      let rozdiel = 0;
      if (r.rok !== undefined && t.rok !== undefined) {
        // Pri seriáli býva v programe rok série, nie rok začiatku.
        rozdiel = t.druh === 'show' && r.rok >= t.rok ? 0 : Math.abs(r.rok - t.rok);
        if (rozdiel > 1) continue;
      } else if (serial) {
        if (meno.length < 4) continue;
      } else {
        // Bez roku musí sedieť aspoň dĺžka filmu a času vo vysielaní.
        if (r.druh !== 'film' || !t.dlzka || minuty < t.dlzka * 0.93 - 3 || minuty > t.dlzka * 1.6 + 15) continue;
      }
      if (!vhodne.some((v) => totozne(v.t, t))) vhodne.push({ t, body: poradie * 2 + rozdiel });
    }
  }
  vhodne.sort((a, b) => a.body - b.body);
  return vhodne.length === 0 || (vhodne.length > 1 && vhodne[0].body === vhodne[1].body) ? null : vhodne[0].t;
}

export function najdiTitul(x: Index, r: Relacia): Titul | null {
  if (r.tmdb) return x.tmdb.get(r.tmdb) ?? null;
  const podlaImdb = r.imdb && x.imdb.get(r.imdb);
  if (podlaImdb) return podlaImdb;
  const bezRoku = r.rok === undefined && r.druh === 'film' ? Math.round((r.do - r.od) / 60_000) : '';
  const pamatKluc = `${r.druh}|${r.povodny ?? ''}|${r.nazov}|${r.rok ?? ''}|${bezRoku}`;
  const znamy = x.pamat.get(pamatKluc);
  if (znamy !== undefined) return znamy;
  const serial = r.druh === 'serial' || r.cast !== undefined || r.seria !== undefined;
  const mena = [r.povodny, r.nazov].map(klucNazvu).filter(Boolean);
  let v = podlaMena(x, r, mena, serial);
  if (!v && serial) v = podlaMena(x, r, [r.povodny, r.nazov].map((n) => klucNazvu(bezCasti(n ?? ''))).filter(Boolean), true);
  x.pamat.set(pamatKluc, v);
  return v;
}

/** Doplní len to, čo v programe chýba; údaje stanice majú prednosť. */
export function doplnRelaciu(r: Relacia, t: Titul): Relacia {
  const v = { ...r };
  v.tmdb ??= kodTmdb(t);
  v.imdb ??= t.imdb;
  v.rok ??= t.rok;
  v.povodny ??= t.povodny;
  v.hodnotenie ??= t.hodnotenie;
  v.opis ||= t.opis;
  if (t.druh === 'movie') v.dlzkaFilmu ??= t.dlzka;
  return v;
}
