// SPDX-License-Identifier: Apache-2.0
import type { Relacia } from '../../../03-data/schema/program.ts';
import { hhmm, klucCasti, klucTitulu } from '../../../04-jadro/index.ts';
import { jeZhoda, nazovStanice, p, volby } from '../stav.ts';
import { h, znacka } from './html.ts';

export const minuty = (r: Relacia) => Math.round((r.do - r.od) / 60_000);
export const cislo = (n: number) => n.toLocaleString('sk-SK', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const trvanie = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
export const denSlovom = (t: number) => {
  const rozdiel = Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date(p.teraz).setHours(0, 0, 0, 0)) / 86_400_000);
  return rozdiel === 0 ? 'dnes' : rozdiel === 1 ? 'zajtra' : rozdiel === -1 ? 'včera'
    : new Date(t).toLocaleDateString('sk-SK', rozdiel > 1 && rozdiel < 7 ? { weekday: 'long' } : { weekday: 'short', day: 'numeric', month: 'numeric' });
};
export const jeVidene = (r: Relacia) => { const k = klucTitulu(r), c = klucCasti(r); return volby.videne.includes(k) || (c !== undefined && volby.videne.includes(c)) || p.zoZoznamov.videne.has(k); };
export const jeChcene = (r: Relacia) => volby.chcem.includes(klucTitulu(r)) || p.zoZoznamov.chcem.has(klucTitulu(r));
export const epizoda = (r: Relacia) => (r.seria || r.cast ? `${r.seria ? `${r.seria}. séria` : ''}${r.seria && r.cast ? ', ' : ''}${r.cast ? `${r.cast}. časť` : ''}` : '');

export function popisPreCitacku(r: Relacia): string {
  return `${r.nazov}, ${nazovStanice(r.stanica)}, ${denSlovom(r.od)} ${hhmm(r.od)} až ${hhmm(r.do)}`;
}

/** Riadok relácie, spoločný pre Zoznam, Teraz aj detail. */
export function riadok(r: Relacia, volby2: { stanica?: boolean; den?: boolean; vyhovuje?: boolean } = {}): HTMLElement {
  return h('button', { class: `riadok${volby2.vyhovuje || jeZhoda(r) ? '' : ' mimo'}${jeVidene(r) ? ' videne' : ''}`, 'data-relacia': r.id, 'data-druh': r.druh, 'aria-label': popisPreCitacku(r) },
    h('span', { class: 'v' }, h('span', { class: 'kedy' }, hhmm(r.od), volby2.den && h('small', {}, denSlovom(r.od))),
    h('span', { class: 'co' }, h('b', {}, r.nazov), h('small', {},
      [volby2.stanica !== false && nazovStanice(r.stanica), trvanie(minuty(r)), r.rok, epizoda(r)].filter(Boolean).join(' · '))),
    h('span', { class: 'druh' }, znacka(r.druh)),
    r.hodnotenie !== undefined && h('span', { class: 'bod' }, cislo(r.hodnotenie))));
}
