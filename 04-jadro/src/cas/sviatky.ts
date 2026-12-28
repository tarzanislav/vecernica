// SPDX-License-Identifier: Apache-2.0

/** Veľkonočná nedeľa podľa gregoriánskeho kalendára (Meeusov a Jonesov výpočet): [mesiac od 1, deň]. */
export function velkaNoc(rok: number): [number, number] {
  const a = rok % 19, b = Math.floor(rok / 100), c = rok % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451), x = h + l - 7 * m + 114;
  return [Math.floor(x / 31), (x % 31) + 1];
}

export type Obdobie = 'vianoce' | 'silvester' | 'velka-noc' | 'leto' | 'dusicky';

/** Sviatočné obdobie, ktoré sa dá poznať iba z dátumu. Bežný deň nemá žiadne. */
export function obdobie(cas: number): Obdobie | undefined {
  const d = new Date(cas), den = (d.getMonth() + 1) * 100 + d.getDate();
  if (den === 1231 || den === 101) return 'silvester';
  if (den >= 1224 || den <= 106) return 'vianoce';
  if (den === 1101 || den === 1102) return 'dusicky';
  if (den >= 701 && den <= 707) return 'leto'; // prvý týždeň prázdnin
  const [m, n] = velkaNoc(d.getFullYear()), posun = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12).getTime() - new Date(d.getFullYear(), m - 1, n, 12).getTime()) / 86_400_000);
  return posun >= -2 && posun <= 1 ? 'velka-noc' : undefined; // od Veľkého piatka do pondelka
}
