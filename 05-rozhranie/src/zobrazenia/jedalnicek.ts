// SPDX-License-Identifier: Apache-2.0
import type { Relacia } from '../../../03-data/schema/program.ts';
import { CHODY, hhmm, kalendar, klucTitulu, pozvanka, zlozJedalnicek } from '../../../04-jadro/index.ts';
import type { Chod, Jedlo } from '../../../04-jadro/index.ts';
import { h, oznam, ulozSubor, znacka } from '../prvky/html.ts';
import { ikona, kresbaChodu, prazdnyStav } from '../prvky/kresba.ts';
import { cislo, denSlovom, jeChcene, jeVidene, minuty, popisPreCitacku, rokDiela, trvanie } from '../prvky/spolocne.ts';
import { nazovStanice, p, polnocDna, sitoObdobia, uloz, volby } from '../stav.ts';
import { vecer } from './ostatne.ts';

const prekresli = (e: Event) => (e.target as HTMLElement).dispatchEvent(new CustomEvent('prekresli', { bubbles: true }));
const nazovChodu = (c: Chod) => CHODY.find((x) => x.id === c)!.nazov;

/** Zloží jedálniček na dané dni z daných relácií podľa zoznamov a staníc diváka. */
export function zlozPlan(relacie: Relacia[], dni: number[], chody: Chod[]): Jedlo[][] {
  const obl = new Set(volby.oblubene);
  return zlozJedalnicek(relacie, {
    dni: dni.map(polnocDna), chody, teraz: p.teraz, pripnute: p.pripnute, vynechane: p.vynechane, umelecka: (s) => p.umelecke.has(s),
    bonus: (r) => (jeChcene(r) ? 0.9 : 0) - (jeVidene(r) ? 0.9 : 0) + (obl.has(r.stanica) ? 0.12 : 0),
    dovod: (r) => (jeChcene(r) ? 'Čaká v tvojom zozname Chcem vidieť.' : undefined),
  });
}

/** Odporúčanie na večer, deň alebo týždeň naprieč stanicami. */
export function jedalnicek(): HTMLElement {
  const j = volby.jedalnicek;
  const rozsahy = h('div', { class: 'prepinac', role: 'group', 'aria-label': 'Na aký čas' }, ([['vecer', 'Jeden večer'], ['den', 'Celý deň'], ['tyzden', 'Celý týždeň']] as const)
    .map(([x, n]) => h('button', { 'aria-pressed': String(j.rozsah === x), onclick: (e: Event) => { j.rozsah = x; uloz(); prekresli(e); } }, n)));
  if (j.rozsah === 'vecer') return h('section', {}, rozsahy, vecer());

  const tyzden = j.rozsah === 'tyzden';
  const prvy = Math.max(0, p.den);
  const dni = (tyzden ? [0, 1, 2, 3, 4, 5, 6] : [0]).map((d) => prvy + d).filter((d) => (p.dniData.get(d) ?? 0) > 0);
  const sito = sitoObdobia(prvy, prvy + 7);
  const chody = tyzden ? j.tyzden : j.den;
  const plan = zlozPlan(p.relacie.filter((r) => r.do > p.teraz && (sito(r) || p.pripnute.has(r.id))), dni, chody);
  const vsetko = plan.flat().map((x) => x.relacia).filter((r): r is Relacia => !!r);

  const kde = (r: Relacia) => `${hhmm(r.od)}, ${nazovStanice(r.stanica)}`;
  const vymen = (r: Relacia, nahrada?: Relacia) => (e: Event) => {
    p.pripnute.delete(r.id); p.vynechane.add(r.id);
    for (const x of p.podlaTitulu.get(klucTitulu(r)) ?? []) if (Math.abs(x.od - r.od) < 86_400_000 && x.druh !== 'spravy') p.vynechane.add(x.id);
    if (nahrada) { p.vynechane.delete(nahrada.id); p.pripnute.add(nahrada.id); }
    prekresli(e);
  };
  const sKresbou = !tyzden && CHODY.every((c) => kresbaChodu(c.id));
  const jedlo = (x: Jedlo) => {
    const r = x.relacia;
    return h('li', { class: `jedlo${r ? '' : ' volny'}`, 'data-druh': r?.druh },
      h('span', { class: 'chod' }, sKresbou && kresbaChodu(x.chod), nazovChodu(x.chod)),
      r ? h('button', { class: 'jedloHlavne', 'data-relacia': r.id, 'aria-label': `${nazovChodu(x.chod)}: ${popisPreCitacku(r)}` }, h('b', {}, r.nazov),
        h('span', { class: 'kde' }, znacka(r.druh), kde(r)), !tyzden && h('small', {}, [trvanie(minuty(r)), rokDiela(r), r.hodnotenie !== undefined && cislo(r.hodnotenie)].filter(Boolean).join(' · '))) : null,
      h('p', { class: 'preco' }, x.preco),
      r && h('div', { class: 'vymena' }, x.ine.map((y) => h('button', { class: 'odkaz', onclick: vymen(r, y), 'aria-label': `Vymeniť za ${y.nazov}, ${kde(y)}` }, y.nazov)),
        h('button', { class: 'tl', 'aria-label': `Vymeniť ${r.nazov} za niečo iné`, onclick: vymen(r) }, 'Iné')));
  };
  const vyberChodov = h('div', { class: 'volba', role: 'group', 'aria-label': 'Ktoré chody chceš' }, CHODY.map((c) => h('button', { class: 'tl', 'aria-pressed': String(chody.includes(c.id)), onclick: (e: Event) => {
    const novy = chody.includes(c.id) ? chody.filter((y) => y !== c.id) : [...chody, c.id];
    if (!novy.length) { oznam('Aspoň jeden chod musí ostať.'); return; }
    if (tyzden) j.tyzden = novy; else j.den = novy;
    uloz(); prekresli(e);
  } }, c.nazov)));

  return h('section', { class: 'jedalnicek', 'aria-label': 'TV jedálniček' },
    h('div', { class: 'ovladanieTem dvojradie' }, rozsahy, vyberChodov),
    p.vynechane.size > 0 && h('p', { class: 'pozn' }, h('button', { class: 'odkaz', onclick: (e: Event) => { p.vynechane.clear(); p.pripnute.clear(); prekresli(e); } }, 'Vrátiť pôvodný výber')),
    vsetko.length ? h('div', { class: tyzden ? 'tyzden' : 'denne' }, plan.map((d, i) => h('article', { class: 'listok' }, h('h2', {}, denSlovom(polnocDna(dni[i]) + 43_200_000)), h('ol', {}, d.filter((x) => x.relacia || polnocDna(dni[i]) + CHODY.find((c) => c.id === x.chod)!.do * 60_000 > p.teraz).map(jedlo)))))
      : prazdnyStav('Na tento čas sa nič nenašlo. Skús inú požiadavku alebo iný deň.', 'prazdny-stol'),
    vsetko.length > 0 && h('div', { class: 'volba' },
      h('button', { class: 'tl hlavne', onclick: () => ulozSubor(tyzden ? 'jedalnicek-tyzden.ics' : 'jedalnicek.ics', kalendar(vsetko, nazovStanice, Date.now()), 'text/calendar') }, ikona('kalendar'), 'Do kalendára'),
      h('button', { class: 'tl', onclick: async () => {
        const text = plan.map((d) => pozvanka(d.map((x) => x.relacia).filter((r): r is Relacia => !!r), nazovStanice, 'TV jedálniček')).filter(Boolean).join('\n\n');
        try { await navigator.clipboard.writeText(text); oznam('Jedálniček je skopírovaný. Vlož ho do správy.'); } catch { oznam('Kopírovanie sa nepodarilo.'); }
      } }, 'Kopírovať'),
      !('vecernicaUloz' in window) && h('button', { class: 'tl', onclick: () => print() }, ikona('vytlacit-program-na-stenu'), 'Vytlačiť')),
    h('p', { class: 'pozn' }, p.rozbor.prazdny ? 'Vyberá zo všetkých staníc podľa hodnotenia, času, tvojich zoznamov a pestrosti. Chuť mu povieš hore, napríklad „komédia alebo krimi, bez hororu“.' : 'Vyberá iba z toho, čo vyhovuje požiadavke.'));
}
