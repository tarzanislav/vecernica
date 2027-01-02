// SPDX-License-Identifier: Apache-2.0
import type { Druh, Relacia, Stanica } from '../../../03-data/schema/program.ts';
import { klucTitulu } from '../hladanie/filter.ts';
import { hladkaj } from '../hladanie/text.ts';
import { sOznacenim } from '../pripojky.ts';
import { jeIdStanice } from './stanice.ts';

/**
 * Výber: relácie, ktoré divák označil a chce ich odovzdať inému programu,
 * napríklad na nahrávanie, pripomenutie alebo zoznam. Každý záznam je
 * samostatný, príjemca nepotrebuje celý program ani naše čísla relácií.
 */
export const FORMAT_VYBERU = 'vyber-relacii';
export const VERZIA_VYBERU = 1;

export interface Epizoda { seria?: number; cast?: number; nazov?: string }
/** Časy sú v milisekundách, v súbore celé sekundy od roku 1970 (UTC). */
export interface Vybrana {
  /** id stanice v programe, z ktorého výber vznikol; inde nemusí platiť */
  stanica: string;
  /** trvalé označenie z katalógu staníc; chýba, keď stanicu nepoznáme */
  idStanice?: string;
  nazovStanice?: string;
  od: number;
  do: number;
  nazov: string;
  epizoda?: Epizoda;
  povodny?: string;
  rok?: number;
  druh?: Druh;
  tmdb?: string;
  imdb?: string;
}

const jeText = (x: unknown): x is string => typeof x === 'string' && x.length > 0;
const jeCislo = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0;
const DRUHY = new Set(['film', 'serial', 'sport', 'dokument', 'deti', 'spravy', 'zabava', 'kultura']);

/** Podľa času, pri rovnakom čase podľa poradia staníc. Tá istá relácia je vo výbere raz. */
export function zlozVyber(relacie: Iterable<Relacia>, stanice: Stanica[]): Vybrana[] {
  const poradie = new Map(stanice.map((s, i) => [s.id, i])), podlaId = new Map(stanice.map((s) => [s.id, sOznacenim(s)]));
  const raz = new Map<string, Relacia>();
  for (const r of relacie) if (r.do > r.od && !raz.has(`${r.stanica}|${r.od}`)) raz.set(`${r.stanica}|${r.od}`, r);
  const miesto = (r: Relacia) => poradie.get(r.stanica) ?? stanice.length;
  return [...raz.values()].sort((a, b) => a.od - b.od || miesto(a) - miesto(b)).map((r) => {
    const epizoda: Epizoda = { ...(r.seria ? { seria: r.seria } : {}), ...(r.cast ? { cast: r.cast } : {}), ...(r.podnazov ? { nazov: r.podnazov } : {}) };
    const s = podlaId.get(r.stanica);
    return {
      stanica: r.stanica, ...(s?.idStanice ? { idStanice: s.idStanice } : {}), ...(s ? { nazovStanice: s.nazov } : {}), od: r.od, do: r.do, nazov: r.nazov,
      ...(Object.keys(epizoda).length ? { epizoda } : {}), ...(r.povodny ? { povodny: r.povodny } : {}), ...(r.rok ? { rok: r.rok } : {}),
      druh: r.druh, ...(r.tmdb ? { tmdb: r.tmdb } : {}), ...(r.imdb ? { imdb: r.imdb } : {}),
    };
  });
}

export function zapisVyber(relacie: Iterable<Relacia>, stanice: Stanica[], zariadenie?: string): string {
  return `${JSON.stringify({ format: FORMAT_VYBERU, verzia: VERZIA_VYBERU, ...(zariadenie ? { zariadenie } : {}), relacie: zlozVyber(relacie, stanice).map((v) => ({ ...v, od: Math.round(v.od / 1000), do: Math.round(v.do / 1000) })) }, null, 1)}\n`;
}

/** Neznáme polia sa preskočia, chybné záznamy sa vynechajú a spočítajú. */
export function citajVyber(text: string): { relacie: Vybrana[]; vynechane: number } {
  const o = JSON.parse(text) as Record<string, unknown> | null;
  if (o?.format !== FORMAT_VYBERU || typeof o.verzia !== 'number') throw new Error('Toto nie je výber relácií.');
  if (o.verzia > VERZIA_VYBERU) throw new Error('Súbor je z novšej verzie programu.');
  const relacie: Vybrana[] = [];
  let vynechane = 0;
  for (const x of Array.isArray(o.relacie) ? o.relacie as Record<string, unknown>[] : []) {
    if (!jeText(x?.stanica) || !jeText(x.nazov) || !jeCislo(x.od) || !jeCislo(x.do) || x.do <= x.od) { vynechane++; continue; }
    const v: Vybrana = { stanica: x.stanica, ...(jeIdStanice(x.idStanice) ? { idStanice: x.idStanice } : {}), ...(jeText(x.nazovStanice) ? { nazovStanice: x.nazovStanice } : {}), od: x.od * 1000, do: x.do * 1000, nazov: x.nazov };
    const e = x.epizoda as Record<string, unknown> | undefined;
    const epizoda: Epizoda = { ...(jeCislo(e?.seria) ? { seria: e.seria } : {}), ...(jeCislo(e?.cast) ? { cast: e.cast } : {}), ...(jeText(e?.nazov) ? { nazov: e.nazov } : {}) };
    if (Object.keys(epizoda).length) v.epizoda = epizoda;
    for (const k of ['povodny', 'tmdb', 'imdb'] as const) if (jeText(x[k])) v[k] = x[k];
    if (jeCislo(x.rok)) v.rok = x.rok;
    if (DRUHY.has(x.druh as string)) v.druh = x.druh as Druh;
    relacie.push(v);
  }
  return { relacie, vynechane };
}

/** Film sa môže posunúť o celý blok. Časť seriálu bez čísla iba o kúsok, inak by to mohla byť iná časť. */
const najviacPosun = (r: Relacia) => (r.druh !== 'serial' || r.cast ? 240 : 40) * 60_000;
function taIsta(a: Relacia, b: Relacia): boolean {
  if ((a.cast && b.cast && a.cast !== b.cast) || (a.seria && b.seria && a.seria !== b.seria)) return false;
  if (klucTitulu(a) === klucTitulu(b)) return true;
  // Iný zdroj zapíše ten istý názov dlhšie, napríklad s rokom alebo podtitulom.
  const [x, y] = [hladkaj(a.nazov), hladkaj(b.nazov)].sort((p, q) => p.length - q.length);
  return a.druh === b.druh && x.length >= 4 && (y === x || y.startsWith(`${x} `));
}
/**
 * Nájde označenú reláciu v novšom programe tej istej stanice, aj keď ju stanica posunula.
 * `null`: program na ten čas máme, ale relácia v ňom už nie je. `undefined`: nevieme, program chýba.
 */
export function dohladaj<T extends Relacia>(oznacena: T, stanica: Relacia[]): Relacia | null | undefined {
  let naj: Relacia | null = null;
  for (const r of stanica) if (Math.abs(r.od - oznacena.od) <= najviacPosun(oznacena) && taIsta(oznacena, r) && (!naj || Math.abs(r.od - oznacena.od) < Math.abs(naj.od - oznacena.od))) naj = r;
  if (naj) return naj;
  return stanica.some((r) => r.od < oznacena.do && r.do > oznacena.od) ? null : undefined;
}

/** Koľko z označených relácií beží najviac naraz. Dve nadväzujúce sa neprekrývajú. */
export function najviacNaraz(relacie: Iterable<{ od: number; do: number }>): number {
  const body = [...relacie].flatMap((r) => [[r.od, 1], [r.do, -1]] as [number, number][]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let teraz = 0, naj = 0;
  for (const [, x] of body) { teraz += x; if (teraz > naj) naj = teraz; }
  return naj;
}
