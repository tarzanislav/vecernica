// SPDX-License-Identifier: Apache-2.0
import type { Stanica } from '../../../03-data/schema/program.ts';
import { hladkaj } from '../hladanie/text.ts';
import { rovnakaStanica } from './stanice.ts';

/**
 * Zo zoznamu staníc M3U sa berie iba názov, id a skupina. Riadky s adresami,
 * v ktorých býva meno a heslo, sa vôbec nečítajú a nikam sa neukladajú.
 */
export interface StanicaM3u { id: string; nazov: string; skupina: string }

const VIDEOTEKA = /\/(?:movie|series|vod)\/|\.(?:mp4|mkv|avi)$/i;
export function citajM3u(text: string): StanicaM3u[] {
  const v: StanicaM3u[] = [];
  let info = '';
  for (const r of text.split(/\r?\n/)) {
    const t = r.trim();
    if (t.startsWith('#EXTINF')) { info = t; continue; }
    if (!t || t.startsWith('#') || !info) continue;
    const udaj = (k: string) => info.match(new RegExp(`\\b${k}="([^"]*)"`, 'i'))?.[1].trim() ?? '';
    const nazov = info.slice(info.indexOf(',', Math.max(0, info.lastIndexOf('"'))) + 1).trim() || udaj('tvg-name');
    // Filmy a seriály z videotéky nie sú stanice.
    if (nazov && !VIDEOTEKA.test(t)) v.push({ id: udaj('tvg-id'), nazov, skupina: udaj('group-title') });
    info = '';
  }
  return v;
}

/** Adresa programu, ktorú zoznam uvádza v prvom riadku. Použije sa, iba ak s tým divák súhlasí. */
export function adresaProgramuM3u(text: string): string {
  const adresy = text.slice(0, 8000).split(/\r?\n/).find((r) => /#EXTM3U/.test(r))?.match(/\b(?:url-tvg|x-tvg-url|tvg-url)="([^"]+)"/i)?.[1] ?? '';
  return adresy.split(',').map((a) => a.trim()).find((a) => /^https?:\/\/[^\s]+$/i.test(a)) ?? '';
}

/** Servery typu Xtream Codes majú program vždy na rovnakom mieste. */
export function adresaXtream(server: string, meno: string, heslo: string): string {
  const s = (/^https?:\/\//i.test(server) ? server : `http://${server}`).replace(/[/?#]+$/, '').replace(/\/(?:get|xmltv|player_api|panel_api)\.php.*$/i, '');
  return `${s}/xmltv.php?username=${encodeURIComponent(meno)}&password=${encodeURIComponent(heslo)}`;
}

export const PRE_DOSPELYCH = /\b(?:erot\w*|xxx|adult\w*|porn\w*|dospel\w*)\b|18\s?\+/;
/** Ktoré stanice programu má divák vo svojom zozname; stanice pre dospelých zvlášť. */
export function stanicePodlaM3u(stanice: Stanica[], zoznam: StanicaM3u[]): { mame: Set<string>; dospeli: Set<string>; bezProgramu: string[] } {
  const ids = new Set(stanice.map((s) => s.id));
  const podlaMena = new Map(stanice.map((s) => [rovnakaStanica(s.id, s.nazov), s.id]));
  const mame = new Set<string>(), dospeli = new Set<string>(), bezProgramu: string[] = [];
  for (const z of zoznam) {
    const id = z.id && ids.has(z.id) ? z.id : podlaMena.get(rovnakaStanica('', z.nazov));
    if (id === undefined) bezProgramu.push(z.nazov);
    else (PRE_DOSPELYCH.test(hladkaj(z.skupina)) ? dospeli : mame).add(id);
  }
  return { mame, dospeli, bezProgramu };
}
