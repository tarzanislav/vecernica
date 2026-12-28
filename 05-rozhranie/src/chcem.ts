// SPDX-License-Identifier: Apache-2.0
import type { Relacia } from '../../03-data/schema/program.ts';
import { klucTitulu, ZOZNAM_V_HISTRE } from '../../04-jadro/index.ts';
import { most } from './most.ts';
import { nastavenie } from './nastavenia.ts';
import { h, oznam } from './prvky/html.ts';
import { okno } from './prvky/okna.ts';
import { cisloHistry, uloz, volby } from './stav.ts';

/** Kým sa divák nerozhodol, opýta sa ho. Zavreté okno znamená teraz nie, nabudúce sa opýta znova. */
function opytajSa(): Promise<boolean> {
  return new Promise((hotovo) => {
    const rozhodni = (v: 'ano' | 'nie') => () => { volby.chcemDoHistry = v; uloz(); d.close(); };
    const d = okno('okno-histra', nastavenie('chcemDoHistry').nazov, h('h2', {}, 'Pridávať aj do Histry?'),
      h('p', {}, `Čo pridáš do Chcem vidieť, môže Večernica pridať aj do tvojho účtu Histry, do súkromného zoznamu ${ZOZNAM_V_HISTRE}. Ak ho ešte nemáš, vytvorí ho. Tvoje ostatné zoznamy nechá tak a nikdy nič neodoberie.`),
      h('div', { class: 'volba' }, h('button', { class: 'tl hlavne', onclick: rozhodni('ano') }, 'Áno, aj do Histry'), h('button', { class: 'tl', onclick: rozhodni('nie') }, 'Nie, iba sem')),
      h('p', { class: 'pozn' }, 'Zmeniť sa to dá v Nastaveniach.'));
    d.addEventListener('close', () => hotovo(volby.chcemDoHistry === 'ano'));
  });
}

export interface DoHistry {
  /** kľúče titulov, ktoré v Histre už sú */
  pridane: Set<string>;
  /** ako sa pridané tituly volajú v Histre, aj s rokom */
  tituly: string[];
  /** názvy, ktoré Histra nepozná, alebo ich má viac rovnakých */
  nezname: string[];
  /** čo treba povedať o tom, kto zoznam v Histre vidí */
  sukromie: string;
  /** prečo sa skončilo skôr */
  chyba?: string;
}

/**
 * Pridá tituly do nášho zoznamu v Histre, každý raz a po jednom. Vráti null, keď sa do Histry
 * pridávať nemá alebo nedá. Pri chybe prestane, aby server nezaťažovala.
 */
export async function ajDoHistry(relacie: Relacia[], priebeh: (hotovo: number, spolu: number) => void = () => {}): Promise<DoHistry | null> {
  if (!most.histraZapis || volby.chcemDoHistry === 'nie') return null;
  if (volby.chcemDoHistry === 'opytaj' && !await opytajSa()) return null;
  const tituly = [...new Map(relacie.map((r) => [klucTitulu(r), r]))], v: DoHistry = { pridane: new Set(), tituly: [], nezname: [], sukromie: '' };
  for (const [i, [kluc, r]] of tituly.entries()) {
    priebeh(i, tituly.length);
    try {
      const { ako, titul } = await most.pridajDoHistry(r, cisloHistry(kluc));
      if (ako === 'nepozna') v.nezname.push(r.nazov); else { v.pridane.add(kluc); v.tituly.push(titul); }
      if (ako === 'verejny') v.sukromie = 'Zoznam v Histre je verejný, súkromný si ho nastav tam.';
      if (ako === 'neisty') v.sukromie ||= 'Histra neuviedla, či je zoznam súkromný. Raz sa naň tam pozri.';
    } catch (e) { v.chyba = (e as Error).message || 'Histra neodpovedala.'; break; }
  }
  return v;
}

/** Jeden titul z detailu: výsledok oznámi sám. */
export async function jedenDoHistry(r: Relacia): Promise<void> {
  const v = await ajDoHistry([r]);
  if (v) oznam(v.chyba ?? (v.pridane.size ? `Do Histry pridané: ${v.tituly[0]}, zoznam ${ZOZNAM_V_HISTRE}.${v.sukromie && ` ${v.sukromie}`}` : 'Pridané iba sem. V Histre sa titul nenašiel alebo ich je viac s rovnakým názvom.'));
}
