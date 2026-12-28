// SPDX-License-Identifier: Apache-2.0
import type { Druh, Relacia } from '../../../03-data/schema/program.ts';
import { klucTitulu } from '../hladanie/filter.ts';
import { hhmm } from '../vecer/vystup.ts';
import { jeProdukcia } from './krajiny.ts';

/** Čísla a zaujímavosti, ktoré sa dajú vyčítať zo samotného programu. */
export interface CislaProgramu {
  stanic: number; relacii: number; filmov: number; casti: number;
  /** hodiny vysielania podľa druhu, od najväčšieho */
  hodiny: { druh: Druh; hodin: number }[];
}
export function cislaProgramu(relacie: Relacia[], od: number, do_: number): CislaProgramu {
  const v = relacie.filter((r) => r.od < do_ && r.do > od), hodiny = new Map<Druh, number>();
  for (const r of v) hodiny.set(r.druh, (hodiny.get(r.druh) ?? 0) + (Math.min(r.do, do_) - Math.max(r.od, od)) / 3_600_000);
  const zacina = v.filter((r) => r.od >= od);
  return {
    stanic: new Set(v.map((r) => r.stanica)).size, relacii: zacina.length,
    filmov: zacina.filter((r) => r.druh === 'film').length, casti: zacina.filter((r) => r.druh === 'serial').length,
    hodiny: [...hodiny].map(([druh, hodin]) => ({ druh, hodin })).sort((a, b) => b.hodin - a.hodin),
  };
}

export interface ZaujimavostProgramu { id: string; text: string; relacia?: string }
const DEN = 86_400_000;
const dlzka = (r: Relacia) => { const m = Math.round((r.do - r.od) / 60_000); return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
const najviac = <T>(v: Iterable<T>, hodnota: (x: T) => number): T | undefined => { let a: T | undefined, n = -Infinity; for (const x of v) { const h = hodnota(x); if (h > n) { n = h; a = x; } } return a; };
function podla<K>(relacie: Relacia[], kluce: (r: Relacia) => K[]): Map<K, Relacia[]> {
  const m = new Map<K, Relacia[]>();
  for (const r of relacie) for (const k of kluce(r)) { const z = m.get(k); if (z) z.push(r); else m.set(k, [r]); }
  return m;
}
const roznych = (z: Relacia[]) => new Set(z.map(klucTitulu)).size;

/**
 * Vety o programe dneška a najbližších dní. Čo z programu nevyplýva dosť presvedčivo, sa vynechá,
 * preto ich môže byť menej alebo žiadna. `od` a `do_` je dnešný televízny deň.
 */
export function zaujimavostiProgramu(relacie: Relacia[], z: { teraz: number; od: number; do_: number; nazovStanice: (id: string) => string }): ZaujimavostProgramu[] {
  const v: ZaujimavostProgramu[] = [];
  const pridaj = (id: string, text: string, r?: Relacia) => { v.push({ id, text, ...(r ? { relacia: r.id } : {}) }); };
  const kde = (r: Relacia) => `${z.nazovStanice(r.stanica)}, ${hhmm(r.od)}`;
  const dnes = relacie.filter((r) => r.od >= z.od && r.od < z.do_), pride = relacie.filter((r) => r.do > z.teraz);
  const filmyDnes = dnes.filter((r) => r.druh === 'film'), filmyPridu = pride.filter((r) => r.druh === 'film');

  const dlhy = najviac(filmyDnes.filter((r) => r.do > z.teraz), (r) => r.do - r.od);
  if (dlhy && dlhy.do - dlhy.od >= 150 * 60_000) pridaj('najdlhsi', `Najviac času si dnes vypýta film ${dlhy.nazov}: ${dlzka(dlhy)} (${kde(dlhy)}).`, dlhy);

  const stary = najviac(filmyPridu.filter((r) => r.rok), (r) => -r.rok!);
  if (stary?.rok && stary.rok <= new Date(z.teraz).getFullYear() - 40) pridaj('najstarsi', `Najstarší film najbližších dní je ${stary.nazov} z roku ${stary.rok}.`, stary);

  const hodnotene = najviac(dnes.filter((r) => r.do > z.teraz && r.hodnotenie !== undefined), (r) => r.hodnotenie!);
  if (hodnotene && hodnotene.hodnotenie! >= 7.5) pridaj('hodnotenie', `Najvyššie hodnotenie z toho, čo dnes ešte príde, má ${hodnotene.nazov}: ${hodnotene.hodnotenie!.toLocaleString('sk-SK', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} (${kde(hodnotene)}).`, hodnotene);

  const stanica = najviac(podla(filmyDnes, (r) => [r.stanica]), ([, x]) => x.length);
  if (stanica && stanica[1].length >= 5) pridaj('filmova-stanica', `Najviac filmov dnes vysiela ${z.nazovStanice(stanica[0])}: ${stanica[1].length}.`);

  const naraz = najviac(podla(filmyDnes, (r) => [Math.floor(r.od / 900_000) * 900_000]), ([, x]) => x.length);
  if (naraz && naraz[1].length >= 4) pridaj('naraz', `V tej istej štvrťhodine, od ${hhmm(naraz[0])}, dnes začína až ${naraz[1].length} filmov.`);

  const opakovany = najviac(podla(filmyPridu, (r) => [klucTitulu(r)]), ([, x]) => x.length);
  if (opakovany && opakovany[1].length >= 4) pridaj('najcastejsi', `Film ${opakovany[1][0].nazov} dajú v najbližších dňoch ${opakovany[1].length}-krát.`, opakovany[1][0]);

  const clovek = najviac(podla(pride.filter((r) => r.od < z.teraz + 7 * DEN && (r.druh === 'film' || r.druh === 'serial')), (r) => r.ludia ?? []), ([, x]) => roznych(x));
  if (clovek && roznych(clovek[1]) >= 3) pridaj('clovek', `Najčastejšie meno v programe najbližších dní je ${clovek[0]}, počet titulov: ${roznych(clovek[1])}.`);

  const domace = dnes.filter((r) => (r.druh === 'film' || r.druh === 'serial') && ['SK', 'CZ', 'CS'].some((k) => jeProdukcia(r, k))).length;
  if (domace >= 5) pridaj('domace', `Slovenské a české filmy a seriály dnes v programe: ${domace}.`);

  const noc = najviac(filmyDnes.filter((r) => { const h = new Date(r.od).getHours(); return h >= 1 && h < 5 && r.od > z.teraz; }), (r) => r.hodnotenie ?? 0);
  if (noc) pridaj('nocny', `Pre nočné vtáky: o ${hhmm(noc.od)} sa začína ${noc.nazov} (${z.nazovStanice(noc.stanica)}).`, noc);
  return v;
}
