// SPDX-License-Identifier: Apache-2.0

/** Pohyb šípkami: na ktorý prvok sa ide zo zameraného. Obdĺžniky sú v bodoch obrazovky. */
export interface Obdlznik { x: number; y: number; sirka: number; vyska: number }
export type Smer = 'vlavo' | 'vpravo' | 'hore' | 'dole';

/**
 * Vráti poradové číslo najbližšieho prvku v danom smere, alebo −1.
 * Rozhoduje vzdialenosť v smere pohybu a odchýlka nabok; prvky, ktoré sa
 * nabok prekrývajú, sú na dosah bez prirážky.
 */
export function najblizsi(z: Obdlznik, smer: Smer, prvky: Obdlznik[]): number {
  const zvisle = smer === 'hore' || smer === 'dole', vpred = smer === 'vpravo' || smer === 'dole';
  const vSmere = (o: Obdlznik) => (zvisle ? [o.y, o.y + o.vyska] : [o.x, o.x + o.sirka]);
  const naBok = (o: Obdlznik) => (zvisle ? [o.x, o.x + o.sirka] : [o.y, o.y + o.vyska]);
  const [a, b] = vSmere(z), [k, l] = naBok(z);
  let kto = -1, naj = Infinity;
  prvky.forEach((r, i) => {
    if (!r.sirka || !r.vyska) return;
    const [c, d] = vSmere(r), [m, n] = naBok(r);
    const dialka = vpred ? c - b : a - d;
    if (dialka < -Math.min(b - a, d - c) * 0.4 || (vpred ? d <= b : c >= a)) return;
    const bokom = Math.max(0, m - l, k - n), stredy = Math.abs((k + l) / 2 - (m + n) / 2);
    const cena = Math.max(0, dialka) + bokom * (zvisle ? 2 : 6) + stredy * 0.15;
    if (cena < naj) { naj = cena; kto = i; }
  });
  return kto;
}
