// SPDX-License-Identifier: Apache-2.0
import type { Druh, Relacia, Stanica } from '../../../03-data/schema/program.ts';

/**
 * Skupiny staníc, ktoré sa vytvoria samy: podľa krajiny a podľa toho, čo
 * stanica naozaj vysiela. Nová stanica sa tak zaradí bez nastavovania.
 */
export type Skupina = 'vsetky' | 'oblubene' | 'sk' | 'cz' | 'film' | 'sport' | 'dokument' | 'deti' | 'zahranicne';

export const NAZVY_SKUPIN: Record<Skupina, string> = {
  oblubene: 'Môj program', vsetky: 'Všetky', sk: 'Slovenské', cz: 'České', film: 'Filmové',
  sport: 'Športové', dokument: 'Dokumentárne', deti: 'Detské', zahranicne: 'Zahraničné',
};
const PRAHY: [Skupina & Druh, number][] = [['film', 0.5], ['sport', 0.6], ['dokument', 0.55], ['deti', 0.45]];

export function skupinyStanice(s: Stanica, relacie: Relacia[], oblubene: Set<string>): Set<Skupina> {
  const v = new Set<Skupina>(['vsetky']);
  if (oblubene.has(s.id)) v.add('oblubene');
  if (s.krajina === 'SK') v.add('sk');
  else if (s.krajina === 'CZ') v.add('cz');
  else if (s.krajina || s.poradie > 1) v.add('zahranicne');
  const cas = new Map<Druh, number>();
  let spolu = 0;
  for (const r of relacie) { const d = r.do - r.od; spolu += d; cas.set(r.druh, (cas.get(r.druh) ?? 0) + d); }
  if (spolu > 0) for (const [d, prah] of PRAHY) if ((cas.get(d) ?? 0) / spolu >= prah) v.add(d);
  return v;
}
