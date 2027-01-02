// SPDX-License-Identifier: Apache-2.0
import type { Relacia } from '../../../03-data/schema/program.ts';
import { hhmm, klucTitulu, plagatyVecera, zviaz } from '../../../04-jadro/index.ts';
import { h, znacka } from '../prvky/html.ts';
import { kresba, kresbaSviatku, rozneKresby } from '../prvky/kresba.ts';
import { denSlovom, jeChcene, minuty, popisPreCitacku, riadok, trvanie, udaje, vaha } from '../prvky/spolocne.ts';
import { nazovStanice, p, polnocDna, volby } from '../stav.ts';

const HODINA = 3_600_000;
const NAJVIAC = 5, INDE = 8;

/** Čo dnes večer stojí za pozornosť na zvolených staniciach; po pol jedenástej platí zajtrajší večer. */
export function vyberVecera(stanice = p.stanice, najviac = NAJVIAC, okrem: Iterable<string> = [], zvoleny = p.den): { zaciatok: number; relacie: Relacia[] } {
  const den = zvoleny === 0 && p.teraz > polnocDna(0) + 22.5 * HODINA ? 1 : zvoleny, zaciatok = polnocDna(den) + 19.5 * HODINA;
  return { zaciatok, relacie: plagatyVecera(stanice.flatMap((s) => p.podlaStanice.get(s.id) ?? []), { stanice: stanice.map((s) => s.id), zaciatok, teraz: p.teraz, najviac, vaha, chcene: jeChcene, okrem }) };
}

/** Na plagát patrí iba to, podľa čoho sa vyberá. */
const kratko = (r: Relacia) => (r.druh === 'serial' ? ['seriál', ...udaje({ ...r, seria: undefined, cast: undefined }).filter((x) => /^(★|premiéra)/.test(x))]  : udaje(r).filter((x) => x !== 'repríza'));

/** Plagát z písma namiesto fotky: nič sa nesťahuje a názov vždy vidno celý. */
export function plagat(r: Relacia, obraz?: string, opakovanie = 0): HTMLElement {
  const n = r.nazov.length, m = minuty(r);
  return h('button', { class: `plagat${n <= 13 ? ' kratky' : n > 30 ? ' dlhy' : ''}${opakovanie ? ` opak${1 + (opakovanie - 1) % 2}` : ''}`, 'data-relacia': r.id, 'data-druh': r.druh, 'aria-label': popisPreCitacku(r) }, kresba(obraz),
    h('span', { class: 'v' }, h('small', {}, r.druh !== 'zabava' && znacka(r.druh), kratko(r).join(' · ')), h('b', {}, zviaz(r.nazov)),
      h('small', { class: 'kde2' }, h('span', {}, `${hhmm(r.od)} ${nazovStanice(r.stanica)}`), h('span', {}, trvanie(m))),
      h('span', { class: 'dlzka', style: `--k:${Math.min(1, m / 180).toFixed(3)}` })));
}

export function uvod(): HTMLElement | null {
  if (!volby.plagaty || !p.rozbor.prazdny || p.den < 0) return null;
  const { zaciatok, relacie } = vyberVecera();
  if (relacie.length < 3) return null;
  // Plagáty vedľa seba vyzerajú rovnako: kresbu majú všetky, alebo žiadny.
  const kresby = rozneKresby(relacie), sKresbou = volby.kresby && kresby.every(Boolean);
  const slovom = denSlovom(zaciatok), den = slovom[0].toUpperCase() + slovom.slice(1);
  return h('section', { class: 'uvod', 'aria-label': `${den} večer` }, h('h3', {}, kresbaSviatku(zaciatok), h('span', {}, den), ' večer'), h('div', { class: `plagaty${sKresbou ? ' kreslene' : ''}` }, relacie.map((r, i) => plagat(r, sKresbou ? kresby[i] : undefined, kresby.slice(0, i).filter((k) => k === kresby[i]).length))));
}

/** Pod vlastnými stanicami jeden krátky blok: čo stojí večer za pozornosť na všetkých ostatných. */
export function inde(): HTMLElement | null {
  if (volby.skupina !== 'oblubene' || !p.rozbor.prazdny || p.den < 0) return null;
  const moje = new Set(p.stanice.map((s) => s.id)), ostatne = p.vsetky.filter((s) => !moje.has(s.id));
  const { zaciatok, relacie } = vyberVecera(ostatne, INDE, vyberVecera().relacie.map(klucTitulu));
  if (!relacie.length) return null;
  return h('section', { class: 'inde' }, h('h3', {}, `Na ostatných staniciach, ${denSlovom(zaciatok)} večer`), h('div', { class: 'mriezka' }, relacie.map((r) => riadok(r, { vyhovuje: true }))),
    h('button', { class: 'odkaz', 'data-skupina': 'vsetky' }, `Ukázať všetky stanice (${p.vsetky.length})`));
}
