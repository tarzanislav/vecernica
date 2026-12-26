// SPDX-License-Identifier: Apache-2.0
import type { Relacia } from '../../../03-data/schema/program.ts';

/** Koľko percent filmov a seriálov má v programe daný údaj. Od toho závisí, čo dokážu témy a odporúčania. */
export interface Pokrytie { titulov: number; krajina: number; rok: number; zaner: number; hodnotenie: number; opis: number; ludia: number }

export function pokrytie(relacie: Iterable<Relacia>): Pokrytie {
  const v: Pokrytie = { titulov: 0, krajina: 0, rok: 0, zaner: 0, hodnotenie: 0, opis: 0, ludia: 0 };
  for (const r of relacie) {
    if (r.druh !== 'film' && r.druh !== 'serial') continue;
    v.titulov++;
    if (r.krajiny?.length) v.krajina++;
    if (r.rok !== undefined) v.rok++;
    if (r.zanre.length) v.zaner++;
    if (r.hodnotenie !== undefined) v.hodnotenie++;
    if (r.opis) v.opis++;
    if (r.ludia?.length) v.ludia++;
  }
  const podiel = (n: number) => (v.titulov ? Math.round((n / v.titulov) * 100) : 0);
  return { titulov: v.titulov, krajina: podiel(v.krajina), rok: podiel(v.rok), zaner: podiel(v.zaner), hodnotenie: podiel(v.hodnotenie), opis: podiel(v.opis), ludia: podiel(v.ludia) };
}
