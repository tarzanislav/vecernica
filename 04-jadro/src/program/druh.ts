// SPDX-License-Identifier: Apache-2.0
import type { Druh, Relacia } from '../../../03-data/schema/program.ts';
import { najdiDruh, najdiZanre } from '../hladanie/slovnik.ts';
import { hladkaj } from '../hladanie/text.ts';
import { vyrobaZOpisu } from './krajiny.ts';
import { PRE_DOSPELYCH } from './m3u.ts';

const SPRAVY = /^(?:(?:hl(?:avne|avni)?|ranne|ranni|poledni|obedne|obednajsie|odpoledni|popoludnajsie|vecerne|vecerni|nocne|nocni|kratke|velke|prve|televizne|televizni|sportove|sportovni|regionalne|regionalni|krimi) )*(?:spravy|zpravy|zpravicky|noviny|udalosti|pocasie|pocasi|predpoved|branky body vteriny|goly body sekundy|wiadomosci|hirado|hirek|nachrichten|tagesschau)\b|^krimi(?: plus)?$|^news$/;

/** Druh, ktorý prezradí už názov stanice alebo relácie. */
export function druhStanice(stanica: string, nazov: string): Druh | undefined {
  const s = hladkaj(stanica).replace(/ (?:f?hd|uhd|4k|sd|sk|cz)\b/g, ''), n = hladkaj(nazov).replace(/[^a-z0-9]+/g, ' ').trim();
  if (/\bsport( \d)?$/.test(s)) return 'sport';
  if (SPRAVY.test(n)) return 'spravy';
  return s === 'ct :d' || s === 'jojko' ? 'deti' : undefined;
}

/** Slová, ktorými stanice pomenujú druh a žáner. Prvé platia kdekoľvek v opise, druhé by v deji bývali náhodou. */
const ISTE = /\b(?:pohadk|rozpravk|komedi|veselohr|krimi|detektivk|thriller|triler|horor|western|sci-?fi|dokument|sitcom|animovan|cestopis|koncert|balet|muzikal|zivotopisn|talk ?show|soutezn|sutazn)\w*/g;
export const zanreZTextu = (hladky: string): string[] => [...hladky.matchAll(ISTE)].map((m) => m[0]);
const IBA_PRI_DIELE = /\b(?:dram(?:a|at|e|u|y|aticky|aticka)\b|fantasy|fantazijn|akcn|rodinn|sitkom|publicisti|serial|kreslen|oper[ayu]\b|valecn|vojnov|dobrodruzn|romantick|historick|detektivn|kriminaln)\w*/g;
const PRIRODA = /\b(?:prirod|zvirat|zvirec|zvierat|zvierac|divocin)\w*/;
const ZA_KATEGORIU: Record<string, string> = { sitkom: 'sitcom', veselohr: 'komedia', muzikal: 'hudba', talk: 'talkshow', kriminaln: 'krimi', soutezn: 'soutez', sutazn: 'sutaz' };
/** Dlhé vysielania, ktoré filmom nie sú. */
const NIE_FILM = /\b(?:koncert|balet|silvest|galavecer|gala|finale|superstar|studio|prenos|zive|nazivo|omsa|mse|bohosluzb|volb|volby|pecie|peceme|vysielani|vysilani|panorama|teleshopping)\w*/;

/**
 * Kategórie z bežnej vety opisu. Rok v zátvorke prezrádza, že ide o dielo.
 * Prísne číta iba začiatok opisu a film hľadá len tam, kde je to povedané.
 */
export function kategorieZOpisu(p: Pick<Relacia, 'nazov' | 'podnazov' | 'opis' | 'cast'>, rok: number | undefined, minuty: number, prisne = false): string[] {
  const opis = hladkaj((p.opis ?? '').slice(0, prisne ? 160 : undefined));
  const text = prisne ? `${hladkaj(`${p.nazov}. ${p.podnazov ?? ''}`)}. ${opis}` : hladkaj(`${p.nazov}. ${p.podnazov ?? ''}. ${(p.opis ?? '').slice(0, 600)}`);
  // Veta s rokom hovorí presne, čo to je: „Britský kriminálny seriál (2013)“ filmom nie je.
  const veta = rok ? opis.split(`(${rok})`).slice(0, -1).join(' ').split(/[.!?] /).pop()!.slice(-160) : '';
  const zaciatok = (prisne ? opis : text).slice(0, 90);
  const najdi = (t: string) => [...t.matchAll(ISTE), ...t.matchAll(IBA_PRI_DIELE)].map((m) => m[0]);
  const zVety = najdi(veta);
  const slova = zVety.length ? zVety : [...text.matchAll(ISTE), ...zaciatok.matchAll(IBA_PRI_DIELE)].map((m) => m[0]);
  const v = [...new Set(slova.map((x) => Object.entries(ZA_KATEGORIU).find(([k]) => x.startsWith(k))?.[1] ?? x))];
  const oFilme = (t: string) => /\bfilm(?:u|y|e)?\b/.test(t);
  const dielo = prisne ? oFilme(zaciatok) : rok !== undefined || oFilme(text);
  const inyTvar = /\b(?:serial|sitcom|sitkom|relaci|publicisti|show|sou|magazin|cyklus)\w*/.test(veta);
  if (p.cast === undefined && !inyTvar && minuty >= (dielo ? 70 : prisne ? Infinity : 80) && !NIE_FILM.test(text.slice(0, 160))) v.push('film');
  if (!v.length && PRIRODA.test(prisne ? hladkaj(p.nazov) : text)) v.push('priroda');
  return v;
}

/** Rok pri relácii je ten, v ktorom sa vysiela. Začiatkom januára to platí aj pre predošlý. */
export const jeRokVysielania = (r: Relacia): boolean => r.rok !== undefined && r.rok >= new Date(r.od - 14 * 86_400_000).getFullYear();

/**
 * Program bez kategórií nepovie, čo je film a čo správy. Doplní sa iba to,
 * čo je z názvu alebo zo začiatku opisu zrejmé, ostatné ostane neurčené.
 */
export function upresniDruh(r: Relacia, stanica: string): void {
  const minuty = Math.round((r.do - r.od) / 60_000);
  // Staršie dielo správami nie je, ani keď sa tak volá.
  const zOpisu = r.rok === undefined && /(?:19|20)\d\d/.test(r.opis ?? '') ? vyrobaZOpisu(r.opis).rok : undefined;
  if (zOpisu) r.rok = zOpisu;
  const rok = r.rok !== undefined && !jeRokVysielania(r) ? r.rok : undefined;
  const zNazvu = druhStanice(stanica, r.nazov);
  if (zNazvu && !(zNazvu === 'spravy' && rok)) { r.druh = zNazvu; return; }
  const kategorie = kategorieZOpisu(r, rok, minuty, true);
  if (!kategorie.length) return;
  r.druh = najdiDruh(kategorie, minuty, r.cast !== undefined);
  for (const z of najdiZanre(kategorie)) if (!r.zanre.includes(z)) r.zanre.push(z);
}

/** Písmená slovenčiny a češtiny; druhý rad majú iba iné jazyky. */
const NASE = /[ěřůťďňľĺŕýčšž]/i, INE = /[đćąęłśźżőű]/i;
const EROTICKY_NAZOV = /\b(?:sex\w*|babes|amateurs?)\b/;

const VZORKA = 200;
const text = (r: Relacia) => `${r.nazov} ${r.podnazov ?? ''} ${(r.opis ?? '').slice(0, 200)}`;

/** Erotická stanica sa sama od seba nezapne. */
export function jeErotika(stanica: string, relacie: Relacia[]): boolean {
  const v = relacie.slice(0, VZORKA);
  const nazov = hladkaj(stanica);
  return PRE_DOSPELYCH.test(nazov) || EROTICKY_NAZOV.test(nazov) || v.filter((r) => PRE_DOSPELYCH.test(hladkaj(text(r)))).length > .2 * v.length;
}

/** Stanicu mimo katalógu prezradí jej program: keď je po slovensky alebo po česky, vysiela pre nás. */
export function jePreNas(relacie: Relacia[]): boolean {
  const v = relacie.slice(0, VZORKA);
  return new Set(v.map((r) => r.nazov)).size >= 3 && v.filter((r) => NASE.test(text(r)) && !INE.test(text(r))).length >= Math.max(2, .15 * v.length);
}
