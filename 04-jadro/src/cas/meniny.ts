// SPDX-License-Identifier: Apache-2.0
import udaje from '../../../03-data/meniny.json' with { type: 'json' };

export type KalendarMien = 'sk' | 'cz';
export interface MeninyDna { mena: string[]; sviatky: string[] }

/** Kto má v daný deň meniny a či je sviatok. Mená sa neprekladajú. */
export function meniny(cas: number, kalendar: KalendarMien = 'sk'): MeninyDna {
  const d = new Date(cas), kluc = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const v = (udaje[kalendar] as Record<string, string[]>)[kluc] ?? [];
  return { mena: v.filter((x) => !x.startsWith('!')), sviatky: v.filter((x) => x.startsWith('!')).map((x) => x.slice(1)) };
}
