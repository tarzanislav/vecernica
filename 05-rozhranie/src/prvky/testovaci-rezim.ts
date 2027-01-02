// SPDX-License-Identifier: Apache-2.0
// Testovací režim: prepínač v Nastaveniach a pás, ktorý ho na každej obrazovke pripomína.
import { most } from '../most.ts';
import { prepniRezim, TEST } from '../rezim.ts';
import { volby } from '../stav.ts';
import { h } from './html.ts';
import { okno } from './okna.ts';

/** Čo si testovací režim vezme pri prvom zapnutí: iba ako program vyzerá, nikdy čo v ňom divák má. */
const VZHLAD = ['tema', 'svetlo', 'pismo', 'farby', 'tv', 'kresby', 'plagaty', 'plagatyPrehlad', 'podrobne', 'hodin', 'vyniknut', 'zaciatok', 'zobrazenie', 'meniny'] as const;

export function pasTestu(): void {
  if (!TEST) return;
  document.documentElement.dataset.rezim = 'test';
  document.body.append(h('div', { id: 'pas-testu', role: 'region', 'aria-label': 'Testovací režim' }, h('span', {}, h('b', {}, 'Testovací režim.'), ' Program je vymyslený, tvoje údaje sú bokom.'), h('button', { class: 'tl', onclick: () => void vypni() }, 'Vypnúť')));
}

/** Vypne režim. Čo z neho ostalo na serveri, ponúkne zmazať; keď server neodpovedá, dá sa vypnúť aj bez toho. */
async function vypni(): Promise<void> {
  const stav = most.vymena?.stav ?? 'vypnuta';
  if (['vypnuta', 'zrusena', 'neznama'].includes(stav)) {
    if (stav !== 'vypnuta') await most.nastavVymenu('odpoj').catch(() => { /* zostane na nabudúce */ });
    prepniRezim('zabudni');
    return;
  }
  const chyba = h('p', { class: 'chyba', role: 'alert', hidden: true });
  const zmaz = h('button', { class: 'tl hlavne', onclick: () => {
    zmaz.disabled = true; chyba.hidden = true;
    most.nastavVymenu('zmaz').then(() => prepniRezim('zabudni'), (e: Error) => { chyba.textContent = e.message; chyba.hidden = false; zmaz.disabled = false; });
  } }, 'Zmazať ich a vypnúť');
  okno('vypnut-test', 'Vypnúť testovací režim', h('h2', {}, 'Vypnúť testovací režim'), h('p', {}, 'Na serveri ešte ostali testovacie údaje.'), chyba,
    h('div', { class: 'volba' }, zmaz, h('button', { class: 'tl', onclick: () => prepniRezim('skutocny') }, 'Iba vypnúť')));
}

export function testovaciRezim(): HTMLElement {
  return h('fieldset', { id: 'testovaci-rezim' }, h('legend', {}, 'Testovací režim'),
    h('p', {}, TEST ? 'Je zapnutý. Program a filmy sú vymyslené, tvoje skutočné údaje sú bokom.' : 'Na skúšanie prenosu a nových vecí. Večernica ukáže iba vymyslený program.'),
    h('div', { class: 'volba' }, TEST
      ? h('button', { class: 'tl hlavne', onclick: () => void vypni() }, 'Vypnúť testovací režim')
      : h('button', { class: 'tl', onclick: () => prepniRezim('test', Object.fromEntries(VZHLAD.map((k) => [k, volby[k]]))) }, 'Zapnúť testovací režim')),
    h('p', { class: 'pozn' }, 'Tvoj program, IPTV, stanice, zoznamy, Histra ani priečinok na sťahovanie sa v ňom nečítajú a nemenia. Po vypnutí je všetko tak, ako bolo.'));
}
