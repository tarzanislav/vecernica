// SPDX-License-Identifier: Apache-2.0
import type { Relacia, Stanica } from '../../../03-data/schema/program.ts';
import { hhmm, klucCasti, klucTitulu, nazovZanru, vahaRelacie, vahyDna, zviaz } from '../../../04-jadro/index.ts';
import type { Vaha } from '../../../04-jadro/index.ts';
import { jeZhoda, maTitul, nazovStanice, p, volby } from '../stav.ts';
import { h, znacka } from './html.ts';

export const minuty = (r: Relacia) => Math.round((r.do - r.od) / 60_000);
export const cislo = (n: number) => n.toLocaleString('sk-SK', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const trvanie = (m: number) => (m < 60 ? `${m}\u00a0min` : `${Math.floor(m / 60)}\u00a0h${m % 60 ? `\u00a0${m % 60}\u00a0min` : ''}`);
export const denSlovom = (t: number) => {
  const rozdiel = Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date(p.teraz).setHours(0, 0, 0, 0)) / 86_400_000);
  return rozdiel === 0 ? 'dnes' : rozdiel === 1 ? 'zajtra' : rozdiel === -1 ? 'včera'
    : new Date(t).toLocaleDateString('sk-SK', rozdiel > 1 && rozdiel < 7 ? { weekday: 'long' } : { weekday: 'short', day: 'numeric', month: 'numeric' });
};
/** To isté do vety: „ide v stredu 20:30“. */
const V_DEN = ['v nedeľu', 'v pondelok', 'v utorok', 'v stredu', 'vo štvrtok', 'v piatok', 'v sobotu'];
export const vDen = (t: number) => { const d = denSlovom(t); return /\d/.test(d) ? new Date(t).toLocaleDateString('sk-SK', { day: 'numeric', month: 'numeric' }) : /^(dnes|zajtra|včera)$/.test(d) ? d : V_DEN[new Date(t).getDay()]; };
export const jeVidene = (r: Relacia) => { const c = klucCasti(r); return maTitul('videne', klucTitulu(r)) || (c !== undefined && maTitul('videne', c)); };
export const jeChcene = (r: Relacia) => maTitul('chcem', klucTitulu(r));
/** Film alebo seriál, ktorý sa dá sledovať a hľadať v databázach. */
export const jeTitul = (r: Relacia) => r.druh === 'film' || r.druh === 'serial' || !!r.tmdb;
export const epizoda = (r: Relacia) => (r.seria || r.cast ? `${r.seria ? `${r.seria}. séria` : ''}${r.seria && r.cast ? ', ' : ''}${r.cast ? `${r.cast}. časť` : ''}` : '');

/** Váhy sa počítajú po dňoch stanice, až keď ich niektorý pohľad potrebuje. */
const vahy = new Map<string, Vaha>();
export const zabudniVahy = () => vahy.clear();
export function vaha(r: Relacia): Vaha {
  const mame = vahy.get(r.id);
  if (mame !== undefined) return mame;
  const zaciatok = new Date(r.od - 5 * 3_600_000).setHours(5, 0, 0, 0);
  const den = (p.podlaStanice.get(r.stanica) ?? []).filter((x) => x.od >= zaciatok && x.od < zaciatok + 86_400_000);
  const posun = (x: Relacia) => (jeChcene(x) ? 1 : jeVidene(x) ? -1 : 0);
  vahyDna(den, volby.vyniknut, posun, zaciatok + 15.5 * 3_600_000).forEach((v, i) => vahy.set(den[i].id, v));
  if (!vahy.has(r.id)) vahy.set(r.id, vahaRelacie(r, volby.vyniknut, posun(r)));
  return vahy.get(r.id)!;
}

const FORMA: Record<Relacia['druh'], string> = { film: 'film', serial: 'seriál', sport: 'šport', dokument: 'dokument', deti: 'pre deti', spravy: 'správy', zabava: '', kultura: 'kultúra' };
const SPRAVY_V_NAZVE = /spr[áa]v|zpr[áa]v|novin|počas|pocas/i;
/** Rok patrí dielu. Pri správach, športe a pri tom, čo nevieme zaradiť, nič nehovorí. */
export const rokDiela = (r: Relacia) => (r.druh === 'spravy' || r.druh === 'sport' || r.druh === 'zabava' ? undefined : r.rok);
/**
 * Druhý riadok pod názvom, všade v rovnakom poradí: forma, čo je nové, rok alebo časť, hodnotenie.
 * Druh „zabava“ dostane aj všetko, čo program nezaradil, preto sa nepíše; riadok môže byť prázdny.
 */
export function udaje(r: Relacia): string[] {
  const zaner = r.zanre.length ? nazovZanru(r.zanre[0]).toLowerCase() : '';
  const vlastny = r.druh === 'film' || r.druh === 'dokument' || r.druh === 'deti' || (r.druh === 'serial' && !epizoda(r));
  return [r.nazivo ? 'naživo' : (vlastny && zaner) || (r.druh === 'serial' && epizoda(r)) || (!(r.druh === 'spravy' && SPRAVY_V_NAZVE.test(r.nazov)) && FORMA[r.druh]), r.premiera ? 'premiéra' : repriza(r) && 'repríza',
    r.druh !== 'serial' && epizoda(r), rokDiela(r) && String(r.rok), r.hodnotenie !== undefined && `★\u00a0${cislo(r.hodnotenie)}`].filter((x): x is string => !!x);
}

/** Názov stanice je všade tlačidlo, ktoré otvorí jej program na celý týždeň. */
export const menoStanice = (s: Stanica, trieda = '') => h('button', { class: `dvere ${trieda}`, 'data-stanica': s.id, 'aria-label': `${s.nazov}, celý program stanice` }, h('span', {}, s.nazov), h('small', {}, s.krajina ?? ''));

/** Bežala tá istá vec v poslednom mesiaci? Vie to iba náš vlastný archív, stanice to píšu málokedy. */
export function repriza(r: Relacia): boolean {
  const c = klucCasti(r);
  if (r.premiera || r.nazivo || (r.druh !== 'film' && c === undefined)) return false;
  return (p.podlaTitulu.get(klucTitulu(r)) ?? []).some((x) => x.od < r.od - 3_600_000 && x.od > r.od - 31 * 86_400_000 && (c === undefined || klucCasti(x) === c));
}

export function popisPreCitacku(r: Relacia): string {
  return `${r.nazov}, ${nazovStanice(r.stanica)}, ${denSlovom(r.od)} ${hhmm(r.od)} až ${hhmm(r.do)}`;
}

/** Riadok relácie, spoločný pre Zoznam, Teraz aj detail. */
export function riadok(r: Relacia, volby2: { stanica?: boolean; den?: boolean; vyhovuje?: boolean; aj?: Relacia[] } = {}): HTMLElement {
  return h('button', { class: `riadok v${vaha(r)}${volby2.vyhovuje || jeZhoda(r) ? '' : ' mimo'}${jeVidene(r) ? ' videne' : ''}`, 'data-relacia': r.id, 'data-druh': r.druh, 'aria-label': popisPreCitacku(r) },
    h('span', { class: 'v' }, h('span', { class: 'kedy' }, hhmm(r.od), volby2.den && h('small', {}, denSlovom(r.od))),
    h('span', { class: 'co' }, h('b', {}, zviaz(r.nazov)), h('small', {}, znacka(r.druh),
      [volby2.stanica !== false && nazovStanice(r.stanica), ...udaje(r), minuty(r) >= 60 && trvanie(minuty(r))].filter(Boolean).join(' · ')),
      !!volby2.aj?.length && h('small', { class: 'aj' }, `aj ${volby2.aj.slice(0, 4).map((x) => `${hhmm(x.od)}\u00a0${nazovStanice(x.stanica)}`).join(', ')}${volby2.aj.length > 4 ? ` a ešte ${volby2.aj.length - 4}×` : ''}`))));
}
