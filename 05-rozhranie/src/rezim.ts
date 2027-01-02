// SPDX-License-Identifier: Apache-2.0
/**
 * Testovací režim: to isté okno, ale iba vymyslené údaje. Skutočné nastavenia, zoznamy, prihlásenia ani program
 * diváka sa v ňom nečítajú a nemenia, ležia bokom a po vypnutí sú späť. Stránka má vlastnú pamäť a program pre
 * počítač jej pri hlavičke `test` skutočné údaje nevydá, ani keby si ich omylom vypýtala.
 */
const KLUC = 'vecernica.rezim';
const VOLBY_TESTU = 'vecernica.test.volby.1';
export const TEST: boolean = (() => {
  try {
    const rezim = localStorage.getItem(KLUC);
    // Testovacie voľby sa zmažú až tu, pri zatváraní stránky by ich ešte zapísala späť.
    if (rezim === 'zabudni') { localStorage.removeItem(VOLBY_TESTU); localStorage.removeItem(KLUC); }
    return rezim === 'test';
  } catch { return false; }
})();
/** Kde má stránka svoje voľby. */
export const KLUC_VOLIEB = TEST ? VOLBY_TESTU : 'vecernica.volby.1';
export const DATABAZA = TEST ? 'vecernica-test' : 'vecernica';

/** Prepne režim a načíta stránku znova, aby v pamäti neostalo nič z toho druhého. `vzhlad` platí pri prvom zapnutí, `zabudni` ho vypne a testovacie voľby zmaže. */
export function prepniRezim(na: 'test' | 'skutocny' | 'zabudni', vzhlad?: object): void {
  if (vzhlad && localStorage.getItem(VOLBY_TESTU) === null) localStorage.setItem(VOLBY_TESTU, JSON.stringify(vzhlad));
  if (na === 'skutocny') localStorage.removeItem(KLUC); else localStorage.setItem(KLUC, na);
  location.reload();
}
