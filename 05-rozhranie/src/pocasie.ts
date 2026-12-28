// SPDX-License-Identifier: Apache-2.0
import { citajPocasie, hhmm, NAZVY_POCASIA } from '../../04-jadro/index.ts';
import type { HodinaPocasia, Pocasie, StavPocasia } from '../../04-jadro/index.ts';
import { most } from './most.ts';
import type { Obec } from './most.ts';
import { h, oznam, vymen } from './prvky/html.ts';
import { okno } from './prvky/okna.ts';
import { p, uloz, volby } from './stav.ts';

/** Kým má mostík odpoveď v pamäti, na server sa nejde; tu stačí nepýtať sa ho pri každom kreslení. */
const POKOJ = 30 * 60_000;
let pytaneNa = '', pytane = 0;

/** Predpoveď pre obec diváka. Volá sa iba vtedy, keď ju má kto vidieť. */
export async function obnovPocasie(): Promise<void> {
  const m = volby.miesto;
  if (!most.pocasie || !m.poloha) return;
  if (pytaneNa === m.poloha && Date.now() - pytane < POKOJ) return;
  if (pytaneNa !== m.poloha) p.pocasie = null;
  pytaneNa = m.poloha; pytane = Date.now();
  const v = citajPocasie(await most.predpoved(m.poloha).catch(() => null));
  if (!v || volby.miesto.poloha !== m.poloha) return;
  p.pocasie = v;
  document.dispatchEvent(new Event('prekresli'));
}

export function vyberMiesto(): void {
  const vysledky = h('div', { class: 'obce', role: 'group', 'aria-label': 'Nájdené obce' });
  const nastav = (m: { nazov: string; poloha: string }) => { volby.miesto = m; if (!m.poloha) p.pocasie = null; uloz(); d.close(); document.dispatchEvent(new Event('prekresli')); };
  let poradie = 0;
  const hladaj = async () => {
    const moje = ++poradie, text = pole.value.trim();
    const v: Obec[] = text ? await most.obce(text).catch(() => []) : [];
    if (moje !== poradie) return;
    vymen(vysledky, v.map((o) => h('button', { class: 'tl', onclick: () => { nastav({ nazov: o.nazov, poloha: o.miesto }); oznam(`Počasie: ${o.nazov}.`); } }, o.nazov, h('small', {}, o.kraj))), text && !v.length && h('p', { class: 'pozn' }, 'Taká obec v zozname nie je.'));
  };
  const pole = h('input', { id: 'obec', type: 'text', autocomplete: 'off', spellcheck: 'false', placeholder: 'Názov obce alebo mesta', 'aria-label': 'Názov obce alebo mesta', oninput: () => void hladaj() });
  pole.addEventListener('keydown', (e) => { if (e.key === 'Enter') vysledky.querySelector<HTMLElement>('button')?.click(); });
  const d = okno('okno-miesto', 'Počasie', h('h2', {}, 'Kde chceš vedieť počasie?'), pole, vysledky,
    h('p', { class: 'pozn' }, 'Obec sa hľadá iba v tvojom počítači. Službe Open-Meteo sa pošle len poloha zaokrúhlená asi na 10 km, najviac raz za tri hodiny.'),
    !!volby.miesto.poloha && h('button', { class: 'tl', onclick: () => nastav({ nazov: '', poloha: '' }) }, 'Počasie neukazovať'));
  pole.focus();
}

const IKONY = ['jasno', 'jasno-noc', 'takmerJasno', 'takmerJasno-noc', 'polojasno', 'polojasno-noc', 'zamracene', 'hmla', 'namraza', 'mrholenie', 'mrznuceMrholenie', 'dazd', 'silnyDazd', 'mrznuciDazd', 'sneh', 'silneSnezenie', 'snehoveZrnka', 'prehanky', 'prehanky-noc', 'silnePrehanky', 'snehovePrehanky', 'snehovePrehanky-noc', 'burka', 'burkaKrupy', 'vietor', 'zrazky', 'teplomer', 'vychod', 'zapad'];
/** Ikona zo spoločného obrazu `02-dizajn/obrazy/pocasie.webp`: šesť v rade, v poradí zoznamu. */
export function ikonaPocasia(meno: StavPocasia | 'vietor' | 'zrazky' | 'teplomer' | 'vychod' | 'zapad', noc = false): HTMLElement {
  const i = noc && IKONY.includes(`${meno}-noc`) ? IKONY.indexOf(`${meno}-noc`) : IKONY.indexOf(meno);
  return h('i', { class: 'ikonaPocasia', 'aria-hidden': 'true', style: `background-position:${(i % 6) * 20}% ${Math.floor(i / 6) * 25}%` });
}

export const stupne = (n: number) => `${n < 0 ? '−' : ''}${Math.abs(n)}°`;
/** Licencia údajov žiada pri predpovedi odkaz na službu aj na licenciu. */
const zdroj = () => h('small', { class: 'zdrojPocasia' }, ([['Open-Meteo.com', 'https://open-meteo.com/'], [', '], ['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/deed.sk']]).map(([t, href]) => (href ? h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, t) : t)));
const denTyzdna = (cas: number, dlhy = false) => { const d = new Date(cas); return d.toDateString() === new Date(p.teraz).toDateString() ? 'dnes' : d.toLocaleDateString('sk-SK', { weekday: dlhy ? 'long' : 'short' }); };
const dnesnyDen = (v: Pocasie) => v.dni.find((d) => new Date(d.cas).toDateString() === new Date(p.teraz).toDateString()) ?? v.dni[0];

function terazVonku(v: Pocasie): HTMLElement {
  const dnes = dnesnyDen(v), zajtra = v.dni.find((d) => d.cas > p.teraz), den = dnes?.vychod && p.teraz < dnes.vychod ? dnes.vychod : zajtra?.vychod;
  const slnko = dnes?.zapad && dnes.vychod && p.teraz >= dnes.vychod && p.teraz < dnes.zapad ? { ikona: 'zapad' as const, slovom: 'západ slnka', cas: dnes.zapad } : den ? { ikona: 'vychod' as const, slovom: 'východ slnka', cas: den } : null;
  const udaj = (i: Parameters<typeof ikonaPocasia>[0], slovom: string, hodnota: string) => h('li', { 'aria-label': `${slovom} ${hodnota}` }, ikonaPocasia(i), hodnota);
  return h('span', { class: 'terazVonku' }, ikonaPocasia(v.stav, v.noc), h('b', {}, stupne(v.teplota)),
    h('span', { class: 'slovom' }, h('strong', {}, NAZVY_POCASIA[v.stav]), v.pocitovo !== undefined && v.pocitovo !== v.teplota && h('span', {}, `pocitovo ${stupne(v.pocitovo)}`), h('span', { class: 'miesto' }, volby.miesto.nazov)),
    h('ul', { class: 'udajePocasia' }, v.vietor !== undefined && udaj('vietor', 'vietor', `${v.vietor} km/h`), dnes?.zrazky !== undefined && udaj('zrazky', 'pravdepodobnosť zrážok dnes', `${dnes.zrazky} %`),
      dnes && udaj('teplomer', 'dnes', `${stupne(dnes.najmenej)} až ${stupne(dnes.najviac)}`), slnko && udaj(slnko.ikona, slnko.slovom, hhmm(slnko.cas))));
}
const hodina = (x: HodinaPocasia, zrazky = false) => h('li', { 'aria-label': `${hhmm(x.cas)} ${NAZVY_POCASIA[x.stav]}, ${stupne(x.teplota)}` }, h('small', {}, hhmm(x.cas)), ikonaPocasia(x.stav, x.noc), h('b', {}, stupne(x.teplota)), zrazky && h('small', { class: 'percenta' }, x.zrazky ? `${x.zrazky} %` : ''));

/** Panel na domovskej stránke. Tlačidlo ho pokrýva celý a otvorí podrobnú predpoveď, iba odkazy na zdroj sú nad ním. */
export function panelPocasia(): HTMLElement | null {
  if (!most.pocasie) return null;
  void obnovPocasie();
  const v = p.pocasie;
  if (!volby.miesto.poloha) return h('button', { class: 'pocasie prazdne', onclick: vyberMiesto }, ikonaPocasia('polojasno'), h('span', {}, h('strong', {}, 'Počasie u teba'), 'Zvoľ si obec a predpoveď bude vždy tu.'));
  if (!v) return h('button', { class: 'pocasie prazdne', onclick: vyberMiesto }, ikonaPocasia('polojasno'), h('span', {}, h('strong', {}, volby.miesto.nazov), 'Predpoveď zatiaľ nie je.'));
  const hodiny = v.hodiny.filter((x) => x.cas > p.teraz + 3_600_000).filter((_, i) => i % 3 === 0).slice(0, 4), dni = v.dni.filter((d) => d.cas > p.teraz).slice(0, 4);
  return h('div', { class: 'pocasie' }, h('button', { class: 'celok', 'aria-label': `Počasie, ${volby.miesto.nazov}: ${stupne(v.teplota)}, ${NAZVY_POCASIA[v.stav]}. Otvoriť podrobnú predpoveď`, onclick: oknoPocasia }), terazVonku(v),
    hodiny.length + dni.length > 0 && h('span', { class: 'pasPocasia' }, h('ol', {}, hodiny.map((x) => hodina(x))), h('ol', {}, dni.map((d) => h('li', {}, h('small', {}, denTyzdna(d.cas)), ikonaPocasia(d.stav), h('b', {}, stupne(d.najviac), h('small', {}, ` ${stupne(d.najmenej)}`)))))),
    zdroj());
}

function oknoPocasia(): void {
  const v = p.pocasie;
  if (!v) { vyberMiesto(); return; }
  const hodiny = v.hodiny.filter((x) => x.cas > p.teraz).filter((_, i) => i % 2 === 0).slice(0, 12);
  const dni = v.dni.filter((d) => d.cas > p.teraz - 86_400_000), dole = Math.min(...dni.map((d) => d.najmenej)), hore = Math.max(...dni.map((d) => d.najviac)), rozsah = Math.max(1, hore - dole);
  const d = okno('okno-pocasie', 'Počasie', h('h2', {}, 'Počasie'), terazVonku(v),
    h('div', { class: 'volba' }, h('button', { class: 'tl', onclick: () => { d.close(); vyberMiesto(); } }, 'Zmeniť obec')),
    hodiny.length > 0 && [h('h3', {}, 'Najbližších 24 hodín'), h('ol', { class: 'hodinyPocasia' }, hodiny.map((x) => hodina(x, true)))],
    dni.length > 0 && [h('h3', {}, 'Celý týždeň'), h('ol', { class: 'dniPocasia' }, dni.map((x) => h('li', {}, h('strong', {}, denTyzdna(x.cas, true)), ikonaPocasia(x.stav), h('span', {}, NAZVY_POCASIA[x.stav]), h('small', { class: 'percenta' }, x.zrazky ? `${x.zrazky} %` : ''),
      h('span', { class: 'cislo' }, stupne(x.najmenej)), h('i', { class: 'rozpatie', 'aria-hidden': 'true', style: `--od:${((x.najmenej - dole) / rozsah * 100).toFixed(1)}%;--po:${((hore - x.najviac) / rozsah * 100).toFixed(1)}%` }), h('b', { class: 'cislo' }, stupne(x.najviac)))))],
    zdroj());
}
