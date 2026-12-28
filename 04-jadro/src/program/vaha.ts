// SPDX-License-Identifier: Apache-2.0
import type { Druh, Relacia } from '../../../03-data/schema/program.ts';
import { hladkaj } from '../hladanie/text.ts';

/**
 * Akú váhu má relácia v celkovom pohľade. Keď je výrazné všetko, nie je výrazné nič.
 * Rozhoduje forma relácie a želanie diváka, nikdy nie stanica, sledovanosť ani názor.
 *
 * 3 = výrazná (film, veľký prenos), 2 = bežná (seriál, dokument), 1 = tichá (zábava, reality),
 * 0 = drobná (správy, počasie, výplň).
 */
export type Vaha = 0 | 1 | 2 | 3;
export type Vyniknut = 'filmy' | 'spravy' | 'sport' | 'vsetko';

const SADY: Record<Exclude<Vyniknut, 'vsetko'>, Record<Druh, Vaha>> = {
  filmy: { film: 3, serial: 2, sport: 2, dokument: 2, deti: 2, kultura: 2, zabava: 1, spravy: 0 },
  spravy: { spravy: 3, film: 2, dokument: 2, kultura: 2, serial: 1, sport: 1, deti: 1, zabava: 1 },
  sport: { sport: 3, film: 2, serial: 2, dokument: 1, kultura: 1, deti: 1, zabava: 1, spravy: 0 },
};
const VYPLN = /\b(?:teleshop\w*|telenakup\w*|konec vysilani|koniec vysielania|vysielanie sa skoncilo|bez programu|monoskop|prestavka|losovani\w*|losovanie)\b/;
const MIN = 60_000;

/** Seriály majú v databázach hodnotenia vyššie než filmy. */
const vynimocne = (r: Relacia) => (r.hodnotenie ?? 0) >= (r.druh === 'serial' ? 8.8 : 8);

/** `posun`: +1 čo divák chce vidieť, −1 čo už videl. */
export function vahaRelacie(r: Relacia, vyniknut: Vyniknut, posun: -1 | 0 | 1 = 0): Vaha {
  if (vyniknut === 'vsetko') return 3;
  const minut = (r.do - r.od) / MIN;
  let v: number = SADY[vyniknut][r.druh];
  if (r.druh === 'sport' && r.nazivo && minut >= 60) v = 3;
  if (r.druh === 'spravy' && v === 3 && minut < 20) v = 1;
  if (r.druh === 'zabava' && (minut <= 10 || VYPLN.test(hladkaj(r.nazov)))) return 0;
  const zmena = posun || (vynimocne(r) ? 1 : 0);
  return Math.min(3, Math.max(0, v + zmena)) as Vaha;
}

/**
 * Váhy jedného dňa stanice. Na filmovej stanici je film všetko, preto tam ostane výrazný
 * iba hlavný film večera a to, čo divák chce alebo má vysoké hodnotenie.
 */
export function vahyDna(relacie: Relacia[], vyniknut: Vyniknut, posun: (r: Relacia) => -1 | 0 | 1, hlavnyCas: number): Vaha[] {
  const v = relacie.map((r) => vahaRelacie(r, vyniknut, posun(r)));
  if (vyniknut === 'vsetko') return v;
  const dlzka = (i: number) => relacie[i].do - relacie[i].od;
  const spolu = relacie.reduce((s, _, i) => s + dlzka(i), 0), vyrazne = v.reduce<number>((s, x, i) => s + (x === 3 ? dlzka(i) : 0), 0);
  if (relacie.length < 4 || vyrazne <= spolu * 0.6) return v;
  return v.map((x, i) => {
    const r = relacie[i];
    return x === 3 && posun(r) !== 1 && !vynimocne(r) && !(r.od <= hlavnyCas && hlavnyCas < r.do) ? 2 : x;
  });
}
