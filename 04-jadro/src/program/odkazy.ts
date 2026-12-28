// SPDX-License-Identifier: Apache-2.0
import type { Relacia, Stanica } from '../../../03-data/schema/program.ts';
import { hladkaj } from '../hladanie/text.ts';

/**
 * Adresy titulu v databázach. Histra má vlastné čísla titulov, TMDB a IMDb
 * svoje. Ak číslo nepoznáme, otvorí sa hľadanie. Stavajú sa len adresy
 * známych stránok s bezpečne zapísanými hodnotami.
 */
export interface Odkaz { adresa: string; presny: boolean }
export const DATABAZY = [{ nazov: 'Histra', adresa: 'https://histra.net/' }, { nazov: 'TMDB', adresa: 'https://www.themoviedb.org/' }, { nazov: 'IMDb', adresa: 'https://www.imdb.com/' }, { nazov: 'ČSFD', adresa: 'https://www.csfd.cz/' }];

export const jeSerial = (r: Relacia) => (r.tmdb ? r.tmdb.startsWith('tv/') : r.druh === 'serial');
const meno = (r: Relacia) => r.povodny ?? r.nazov;

export function odkazHistra(r: Relacia, cislo?: number): Odkaz {
  if (cislo && cislo > 0) return { adresa: `https://histra.net/${jeSerial(r) ? 'show' : 'movie'}/${cislo}`, presny: true };
  return { adresa: 'https://histra.net/search', presny: false };
}

export function odkazTmdb(r: Relacia): Odkaz {
  if (r.tmdb && /^(movie|tv)\/\d+$/.test(r.tmdb)) return { adresa: `https://www.themoviedb.org/${r.tmdb}`, presny: true };
  const rok = r.rok && !jeSerial(r) ? ` y:${r.rok}` : '';
  return { adresa: `https://www.themoviedb.org/search/${jeSerial(r) ? 'tv' : 'movie'}?query=${encodeURIComponent(meno(r) + rok)}`, presny: false };
}

export function odkazImdb(r: Relacia): Odkaz {
  if (r.imdb && /^tt\d{5,10}$/.test(r.imdb)) return { adresa: `https://www.imdb.com/title/${r.imdb}/`, presny: true };
  return { adresa: `https://www.imdb.com/find/?q=${encodeURIComponent(meno(r))}`, presny: false };
}

export function odkazCsfd(r: Relacia): Odkaz {
  return { adresa: `https://www.csfd.cz/hledat/?q=${encodeURIComponent(r.nazov)}`, presny: false };
}

/**
 * Archívy verejnoprávnych staníc. Adresu na konkrétnu reláciu nepoznáme,
 * preto sa otvorí archív a názov sa skopíruje do schránky.
 */
export function archivStanice(s: Pick<Stanica, 'nazov' | 'krajina'> | undefined): { nazov: string; adresa: string } | null {
  if (!s) return null;
  const n = hladkaj(s.nazov).replace(/[^a-z0-9]+/g, ' ').trim();
  if (s.krajina !== 'SK' && /^(ct ?(1|2|24|art|sport|d)|ceska televize)\b/.test(n)) return { nazov: 'Archív ČT', adresa: 'https://www.ceskatelevize.cz/ivysilani/' };
  if (s.krajina !== 'CZ' && /^(stvr|rtvs|stv ?[12]|jednotka|dvojka|trojka)\b/.test(n)) return { nazov: 'Archív STVR', adresa: 'https://www.stvr.sk/televizia/archiv' };
  return null;
}

/** Prečíta druh a číslo titulu z adresy, ktorú vložil používateľ. */
export function titulZHistry(adresa: string): { druh: 'movie' | 'show'; cislo: number } | null {
  const m = adresa.trim().match(/^(?:https?:\/\/)?(?:www\.)?histra\.net\/(?:[a-z]{2}\/)?(movie|show)\/([1-9]\d{0,9})(?:[/?#-].*)?$/);
  return m ? { druh: m[1] as 'movie' | 'show', cislo: Number(m[2]) } : null;
}
