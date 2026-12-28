// SPDX-License-Identifier: Apache-2.0
import type { Relacia } from '../../../03-data/schema/program.ts';
import { klucTitulu } from '../hladanie/filter.ts';
import { hladkaj } from '../hladanie/text.ts';
import { dohladaj } from './vyber.ts';

const MIN = 60_000;
/** O koľko sa relácia musí posunúť, aby to diváka zaujímalo. */
export const POSUN_ZMENY = 10 * MIN;
/** Ak v novom programe stanice chýba viac filmov a seriálov, zmenil sa zápis, nie program. */
const PRIVELA = 0.4;

/** Bez novej relácie ju stanica z programu vyradila; `namiesto` je to, čo ide v pôvodnom čase. */
export interface ZmenaProgramu { povodna: Relacia; nova?: Relacia; namiesto?: Relacia }

/**
 * Čo stanice od posledného čítania presunuli alebo vyradili. Porovnávajú sa iba filmy
 * a seriály, ktoré sa ešte nezačali, a iba v čase, ktorý nový program naozaj pokrýva.
 * Oba programy musia byť z toho istého zdroja, inak by sa rozdiel v zápise tváril ako zmena.
 */
export function zmenyProgramu(stary: Relacia[], novy: Relacia[], odkedy: number): ZmenaProgramu[] {
  const podla = new Map<string, Relacia[]>();
  for (const r of novy) { const z = podla.get(r.stanica); if (z) z.push(r); else podla.set(r.stanica, [r]); }
  const zmeny = new Map<string, ZmenaProgramu[]>(), pocty = new Map<string, number>();
  const rozsah = new Map([...podla].map(([id, z]) => [id, [Math.min(...z.map((r) => r.od)), Math.max(...z.map((r) => r.do))]]));
  for (const r of stary) {
    const nove = podla.get(r.stanica), x = rozsah.get(r.stanica);
    if (!nove || !x || r.od <= odkedy || (r.druh !== 'film' && r.druh !== 'serial') || r.od < x[0] || r.do > x[1]) continue;
    pocty.set(r.stanica, (pocty.get(r.stanica) ?? 0) + 1);
    // Pri seriáli je iná časť v tom istom čase stále ten istý večer, nie zmena.
    if (r.druh === 'serial' && nove.some((n) => Math.abs(n.od - r.od) < POSUN_ZMENY && hladkaj(n.nazov) === hladkaj(r.nazov))) continue;
    const nova = dohladaj(r, nove);
    if (nova === undefined || (nova && Math.abs(nova.od - r.od) < POSUN_ZMENY)) continue;
    const z = zmeny.get(r.stanica) ?? [];
    z.push(nova ? { povodna: r, nova } : { povodna: r, namiesto: nove.find((n) => n.od <= r.od && n.do > r.od) });
    zmeny.set(r.stanica, z);
  }
  return [...zmeny].flatMap(([id, z]) => (z.length > 3 && z.length > pocty.get(id)! * PRIVELA ? [] : z)).sort((a, b) => a.povodna.od - b.povodna.od);
}

/** Dve relácie naraz a kedy sa dá jedna z nich vidieť inokedy. */
export interface Stret { a: Relacia; b: Relacia; navrh?: { namiesto: Relacia; ide: Relacia } }

/**
 * Relácie, ktoré idú v tom istom čase aspoň päť minút. Ak sa jedna z dvojice vysiela aj inokedy
 * a nič iné z výberu jej tam neprekáža, je to návrh. Prednosť má to najskoršie vysielanie.
 */
export function strety(vyber: Relacia[], inokedy: (r: Relacia) => Relacia[], odkedy: number): Stret[] {
  const v = vyber.filter((r) => r.do > odkedy).sort((x, y) => x.od - y.od), vysledok: Stret[] = [];
  const naraz = (x: Relacia, y: Relacia) => Math.min(x.do, y.do) - Math.max(x.od, y.od) >= 5 * MIN;
  for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length && v[j].od < v[i].do; j++) {
    const a = v[i], b = v[j];
    if (!naraz(a, b) || klucTitulu(a) === klucTitulu(b)) continue;
    const mozne = [a, b].flatMap((r) => inokedy(r)
      .filter((x) => x.od > odkedy && (x.stanica !== r.stanica || x.od !== r.od) && !v.some((y) => y !== r && naraz(x, y)))
      .map((ide) => ({ namiesto: r, ide }))).sort((x, y) => x.ide.od - y.ide.od);
    vysledok.push(mozne.length ? { a, b, navrh: mozne[0] } : { a, b });
  }
  return vysledok;
}
