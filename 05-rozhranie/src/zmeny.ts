// SPDX-License-Identifier: Apache-2.0
import type { Relacia } from '../../03-data/schema/program.ts';
import { dohladaj, hhmm, klucTitulu, strety, zmenyProgramu } from '../../04-jadro/index.ts';
import type { ZmenaProgramu } from '../../04-jadro/index.ts';
import { h } from './prvky/html.ts';
import { denSlovom, jeChcene, vDen } from './prvky/spolocne.ts';
import { nazovStanice, p, volby } from './stav.ts';

/**
 * Čo stanice v programe zmenili a čo sa bije s čím. Pamätá sa iba pôvodná relácia,
 * kde je teraz, sa vždy zistí z programu, takže zmena, ktorú stanica vezme späť, zmizne sama.
 */
const NAJVIAC = 150, HODINA = 3_600_000;
const kluc = (r: Relacia) => `${r.stanica}|${r.od}|${klucTitulu(r)}`;
const kde = (r: Relacia, sDnom = true) => `${sDnom ? `${vDen(r.od)} ` : ''}${hhmm(r.od)}`;

/** Zavolá sa, keď príde nový program z toho istého zdroja. */
export function zapamatajZmeny(stary: Relacia[], novy: Relacia[]): void {
  const zapnute = new Set(p.vsetky.map((s) => s.id));
  const nove = zmenyProgramu(stary, novy, Date.now()).filter((z) => zapnute.has(z.povodna.stanica) && !volby.upravy[z.povodna.stanica]?.posun).map((z) => z.povodna);
  // Film presunutý druhý raz má ostať pri svojom prvom čase.
  const zname = new Set(volby.zmeny.flatMap((r) => { const n = dohladaj(r, p.podlaStanice.get(r.stanica) ?? []); return n ? [kluc(r), kluc(n)] : [kluc(r)]; }));
  volby.zmeny = [...volby.zmeny.filter((r) => r.do > Date.now() - 24 * HODINA), ...nove.filter((r) => !zname.has(kluc(r))).map(({ opis, ludia, ...r }) => r)].slice(-NAJVIAC);
}

/** Platné zmeny: moje stanice a chcené tituly, najprv chcené, potom filmy, potom podľa času. */
export function zmeny(): ZmenaProgramu[] {
  const moje = new Set(volby.oblubene), v: ZmenaProgramu[] = [];
  for (const r of volby.zmeny) {
    if (typeof r?.nazov !== 'string' || !Array.isArray(r.zanre)) continue;
    const stanica = p.podlaStanice.get(r.stanica);
    if (!stanica || (moje.size && !moje.has(r.stanica) && !jeChcene(r))) continue;
    const nova = dohladaj(r, stanica);
    if (nova === undefined || (nova && Math.abs(nova.od - r.od) < 10 * 60_000) || Math.max(nova?.do ?? 0, r.do) < p.teraz - 3 * HODINA) continue;
    v.push(nova ? { povodna: r, nova } : { povodna: r, namiesto: stanica.find((n) => n.od <= r.od && n.do > r.od) });
  }
  const poradie = (z: ZmenaProgramu) => (jeChcene(z.povodna) ? 0 : z.povodna.druh === 'film' ? 1 : 2);
  return v.sort((a, b) => poradie(a) - poradie(b) || a.povodna.od - b.povodna.od);
}
export const zmenaRelacie = (r: Relacia) => (volby.zmeny.length ? zmeny().find((z) => z.nova?.id === r.id) : undefined);

const odkaz = (r: Relacia, text: string) => h('button', { class: 'odkaz', 'data-relacia': r.id }, text);
/** Najbližšie vysielanie toho istého titulu, ktoré sa ešte dá stihnúť. */
export const inokedy = (r: Relacia) => (p.podlaTitulu.get(klucTitulu(r)) ?? []).filter((x) => x.od > p.teraz && (x.stanica !== r.stanica || x.od !== r.od)).sort((a, b) => a.od - b.od);
export function vetaZmeny({ povodna: r, nova, namiesto }: ZmenaProgramu): HTMLElement {
  if (nova) return h('p', {}, odkaz(nova, r.nazov), ` ide ${kde(nova)} namiesto ${kde(r, denSlovom(r.od) !== denSlovom(nova.od))}, ${nazovStanice(r.stanica)}.`);
  const este = inokedy(r)[0];
  return h('p', {}, h('b', {}, r.nazov), `, ${denSlovom(r.od)} ${hhmm(r.od)}, ${nazovStanice(r.stanica)}: vyradené z programu.`, namiesto && [' Namiesto toho ide ', odkaz(namiesto, namiesto.nazov), '.'], este && [' Vidieť sa dá ', odkaz(este, `${kde(este)}, ${nazovStanice(este.stanica)}`), '.']);
}

/** Vety o tom, čo z výberu ide naraz. S `vymen` pribudne tlačidlo, ktoré označenie presunie na voľný čas. */
export function vetyStretov(vyber: Relacia[], vymen?: (co: Relacia, za: Relacia) => void): HTMLElement[] {
  return strety(vyber, inokedy, p.teraz).slice(0, 3).map(({ a, b, navrh }) => h('p', { class: 'stret' }, 'Naraz idú ', h('b', {}, a.nazov), ' a ', h('b', {}, b.nazov), `, ${kde(b)}.`,
    navrh && [` ${navrh.namiesto.nazov} ide aj `, odkaz(navrh.ide, `${kde(navrh.ide)}, ${nazovStanice(navrh.ide.stanica)}`), '.',
      vymen && h('button', { class: 'tl', onclick: () => vymen(navrh.namiesto, navrh.ide) }, 'Vymeniť')]));
}
