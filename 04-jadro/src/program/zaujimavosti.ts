// SPDX-License-Identifier: Apache-2.0
import subor from '../../../03-data/zaujimavosti.json' with { type: 'json' };

export type Oblast = 'film' | 'televizia' | 'serial' | 'vecernica';
export interface Zaujimavost { id: string; oblast: Oblast; text: string; den?: string }
const VSETKY = subor.zaujimavosti as Zaujimavost[];

/**
 * Zaujímavosť na dnes z daných oblastí. Výročie má prednosť, inak sa striedajú po dňoch;
 * `posun` je koľkokrát si divák vypýtal ďalšiu.
 */
export function zaujimavost(oblasti: Oblast[], cas: number, posun = 0): Zaujimavost {
  const d = new Date(cas), dnes = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const v = VSETKY.filter((x) => oblasti.includes(x.oblast)), vyrocie = v.filter((x) => x.den === dnes), ine = v.filter((x) => x.den !== dnes);
  const den = Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12).getTime() / 86_400_000), n = ine.length;
  const kolo = [...ine.slice(den % n), ...ine.slice(0, den % n)];
  const poradie = [...vyrocie, ...kolo];
  return poradie[posun % poradie.length];
}
