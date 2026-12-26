// SPDX-License-Identifier: Apache-2.0
import type { Relacia } from '../../../03-data/schema/program.ts';

/**
 * Odhad reklám a strihu. Porovná dĺžku vysielacieho okna s dĺžkou filmu.
 * Európske vysielanie beží rýchlosťou 25 obrázkov za sekundu, filmy sa
 * natáčajú na 24, preto je film v televízii asi o 4 % kratší.
 */
const ZRYCHLENIE = 24 / 25;

export type Odhad =
  | { typ: 'reklamy'; minuty: number }
  | { typ: 'bez-reklam' }
  | { typ: 'strih'; minuty: number };

export function odhadReklam(r: Relacia): Odhad | null {
  if (r.druh !== 'film' || !r.dlzkaFilmu) return null;
  const okno = (r.do - r.od) / 60_000;
  const film = r.dlzkaFilmu * ZRYCHLENIE;
  const rozdiel = Math.round(okno - film);
  if (rozdiel < -4) return { typ: 'strih', minuty: -rozdiel };
  if (rozdiel <= 8) return { typ: 'bez-reklam' };
  return { typ: 'reklamy', minuty: rozdiel };
}
