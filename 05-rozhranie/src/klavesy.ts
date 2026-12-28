// SPDX-License-Identifier: Apache-2.0
import type { Smer } from '../../04-jadro/index.ts';

/** Klávesy a tlačidlá diaľkového ovládača na jednom mieste. Číselné kódy majú televízory, ktoré meno klávesu neposielajú. */
export interface Klaves { mena: string[]; kody?: number[] }
export const KLAVESY = {
  /** webOS 461, Tizen 10009 */
  spat: { mena: ['GoBack', 'BrowserBack', 'XF86Back'], kody: [461, 10009] },
  /** žlté tlačidlo ovládača, na klávesnici písmeno O */
  oznac: { mena: ['o', 'O', 'ColorF2Yellow'], kody: [405] },
  poziadavka: { mena: ['/'] },
} satisfies Record<string, Klaves>;
export const SMERY: Record<string, Smer | undefined> = { ArrowLeft: 'vlavo', ArrowRight: 'vpravo', ArrowUp: 'hore', ArrowDown: 'dole' };
/** Nula otvorí domovskú stránku, číslice 1 až 6 prepnú zobrazenie v tomto poradí. */
export const DOMOV = '0';
export const ZOBRAZENIA = ['teraz', 'sosovka', 'stlpce', 'temy', 'zoznam', 'vecer'] as const;
/** O koľko minút posunú šípky časovú os. */
export const POSUN_OSI = 60;

export const je = (e: { key: string; keyCode: number }, k: Klaves) => k.mena.includes(e.key) || !!k.kody?.includes(e.keyCode);
