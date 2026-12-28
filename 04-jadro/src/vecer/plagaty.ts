// SPDX-License-Identifier: Apache-2.0
import type { Relacia } from '../../../03-data/schema/program.ts';
import { klucTitulu } from '../hladanie/filter.ts';
import type { Vaha } from '../program/vaha.ts';

const HODINA = 3_600_000;

export interface ZadaniePlagatov {
  /** stanice v poradí diváka; skoršia má prednosť */
  stanice: string[];
  /** od kedy sa vyberá, zvyčajne 19:30; vyberajú sa začiatky do troch hodín */
  zaciatok: number;
  teraz: number;
  najviac: number;
  vaha: (r: Relacia) => Vaha;
  chcene?: (r: Relacia) => boolean;
  /** kľúče titulov, ktoré sú už ukázané inde */
  okrem?: Iterable<string>;
}

/** Čo večer stojí za pozornosť: iba výrazné relácie, z každej stanice najviac jedna, každý titul raz. */
export function plagatyVecera(relacie: Relacia[], z: ZadaniePlagatov): Relacia[] {
  const poradie = new Map(z.stanice.map((id, i) => [id, i]));
  const body = (r: Relacia) => (z.chcene?.(r) ? 100 : 0) + (r.hodnotenie ?? 5.5) * 8 + (r.premiera ? 6 : 0) + (r.nazivo ? 6 : 0) + (r.opis ? 3 : 0)
    - Math.min(24, poradie.get(r.stanica)! * 0.8) - Math.abs(r.od - z.zaciatok - 0.75 * HODINA) / HODINA * 5;
  const mozne = relacie.filter((r) => poradie.has(r.stanica) && r.od >= z.zaciatok && r.od < z.zaciatok + 3 * HODINA && r.do > z.teraz + 20 * 60_000 && z.vaha(r) === 3)
    .map((r) => ({ r, b: body(r) })).sort((a, b) => b.b - a.b || a.r.od - b.r.od || poradie.get(a.r.stanica)! - poradie.get(b.r.stanica)!);
  const v: Relacia[] = [], stanice = new Set<string>(), tituly = new Set(z.okrem);
  for (const { r } of mozne) {
    const t = klucTitulu(r);
    if (stanice.has(r.stanica) || tituly.has(t)) continue;
    stanice.add(r.stanica); tituly.add(t); v.push(r);
    if (v.length === z.najviac) break;
  }
  return v.sort((a, b) => a.od - b.od || poradie.get(a.stanica)! - poradie.get(b.stanica)!);
}
