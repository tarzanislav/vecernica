// SPDX-License-Identifier: Apache-2.0
import type { Relacia } from '../../../03-data/schema/program.ts';
import { cislaProgramu, DATABAZY, archivStanice, hhmm, meniny, nazovDruhu, zaujimavost, zaujimavostiProgramu } from '../../../04-jadro/index.ts';
import type { CislaProgramu, KalendarMien, ZaujimavostProgramu } from '../../../04-jadro/index.ts';
import { ulozene } from '../archiv.ts';
import { panelPocasia } from '../pocasie.ts';
import { h, vymen } from '../prvky/html.ts';
import { ikona, IKONA_DRUHU, triedaObrazu } from '../prvky/kresba.ts';
import { jeChcene, riadok, vaha } from '../prvky/spolocne.ts';
import { obsahStahovania } from '../stahovanie.ts';
import { mnozinaTitulov, nazovStanice, p, pocetTitulov, polnocDna, radar, volby, zmeskane } from '../stav.ts';
import { vetaZmeny, vetyStretov, zmeny } from '../zmeny.ts';
import { vytlacTyzden } from './stena.ts';
import { uvod } from './uvod.ts';

/** Domovská stránka: čo je dnes za deň, čo stojí za pozornosť a kam sa dá ísť ďalej. */
const HODINA = 3_600_000, NARAZ = 6;
export const NAVRHY = ['film večer nad 8', 'krimi po 20:00, nevidené', 'československá komédia', 'rozprávky', 'včera večer film', 'komédia bez hororu', 'dokument do hodiny', 'zajtra Leonardo DiCaprio'];
const dlazdica = (trieda: string, nadpis: string, ...obsah: Parameters<typeof h>[2][]) => h('section', { class: `dlazdica ${trieda}`, 'aria-label': nadpis }, h('h3', {}, nadpis), ...obsah);
const pohlad = (id: string) => () => document.querySelector<HTMLElement>(`#pohlady [data-pohlad="${id}"]`)?.click();
const stlac = (vyber: string) => () => document.querySelector<HTMLElement>(vyber)?.click();

/* ---------- vrch: dátum, meniny, počasie na obraze mesta ---------- */

const zoznamMien = (v: string[]) => (v.length < 2 ? v.join('') : `${v.slice(0, -1).join(', ')} a ${v[v.length - 1]}`);
function vetyMenin(): string[] {
  if (volby.meniny === 'nie') return [];
  const kalendare: KalendarMien[] = volby.meniny === 'obe' ? ['sk', 'cz'] : [volby.meniny];
  const mena = (cas: number) => [...new Set(kalendare.flatMap((k) => meniny(cas, k).mena))];
  const dnes = mena(p.teraz), zajtra = mena(polnocDna(1) + 12 * HODINA), sviatky = [...new Set(kalendare.flatMap((k) => meniny(p.teraz, k).sviatky))];
  return [sviatky.length > 0 && `Dnes je ${zoznamMien(sviatky)}.`, dnes.length > 0 && `Meniny ${dnes.length > 1 ? 'majú' : 'má'} ${zoznamMien(dnes)}.`, zajtra.length > 0 && `Zajtra ${zoznamMien(zajtra)}.`].filter((x): x is string => !!x);
}
function vrch(): HTMLElement {
  const d = new Date(p.teraz);
  return h('section', { class: `vrchDomu ${triedaObrazu(p.teraz)}`, 'aria-label': 'Dnes' },
    h('div', { class: 'dnes' }, h('p', { class: 'hodiny', id: 'hodiny' }, hhmm(p.teraz)), h('h2', {}, d.toLocaleDateString('sk-SK', { weekday: 'long', day: 'numeric', month: 'long' })),
      h('p', {}, vetyMenin().join(' '))),
    panelPocasia());
}

/* ---------- dlaždice ---------- */

function bezi(): HTMLElement {
  const moje = volby.oblubene.length ? p.vsetky.filter((s) => volby.oblubene.includes(s.id)) : p.vsetky;
  const v = moje.flatMap((s) => (p.podlaStanice.get(s.id) ?? []).filter((r) => r.od <= p.teraz && r.do > p.teraz + 5 * 60_000).slice(0, 1));
  const poradie = (r: Relacia) => vaha(r) + (jeChcene(r) ? 4 : 0);
  const vyber = v.map((r, i) => [r, i] as const).sort(([a, i], [b, j]) => poradie(b) - poradie(a) || i - j).slice(0, NARAZ).map(([r]) => r);
  return dlazdica('bezi2', 'Práve beží', vyber.length ? vyber.map((r) => {
    const e = riadok(r, { vyhovuje: true });
    e.querySelector('.v')!.lastElementChild!.append(h('span', { class: 'priebeh', style: `--k:${((p.teraz - r.od) / (r.do - r.od)).toFixed(3)}` }));
    return e;
  }) : h('p', { class: 'pozn' }, 'Na tvojich staniciach sa práve nevysiela.'),
  h('button', { class: 'odkaz', onclick: pohlad('teraz') }, `Všetko, čo práve beží (${v.length})`));
}

/** Iba keď stanica niečo naozaj zmenila, inak tu miesto nezaberá. */
let vsetkyZmeny = false;
function zmenene(): HTMLElement | false {
  const v = zmeny(), kolko = vsetkyZmeny ? 40 : 4;
  return v.length > 0 && dlazdica('zmeny', 'Zmeny v programe', h('div', { class: 'vety' }, v.slice(0, kolko).map(vetaZmeny)),
    v.length > 4 && h('button', { class: 'odkaz', onclick: (e: Event) => { vsetkyZmeny = !vsetkyZmeny; (e.target as HTMLElement).dispatchEvent(new CustomEvent('prekresli', { bubbles: true })); } }, vsetkyZmeny ? 'Ukázať menej' : `Všetky zmeny (${v.length})`));
}

function mojZoznam(): HTMLElement {
  const vsetko = radar(), r = vsetko.slice(0, 5), islo = zmeskane().slice(0, 3);
  return dlazdica('zoznam2', 'Z tvojho Chcem vidieť',
    r.map((x) => riadok(x, { den: true, vyhovuje: true })), vetyStretov(vsetko.slice(0, 12)).slice(0, 2),
    islo.length > 0 && [h('h4', {}, 'Už išlo'), islo.map((x) => riadok(x, { den: true, vyhovuje: true }))],
    !r.length && !islo.length && [h('p', {}, mnozinaTitulov('chcem').size || pocetTitulov('chcem') ? 'Nič z tvojho zoznamu sa v najbližších dňoch nevysiela.' : 'Keď si pri filme alebo seriáli ťukneš na Chcem vidieť, tu uvidíš, kedy pôjde.'),
      h('button', { class: 'odkaz', onclick: pohlad('temy') }, 'Vybrať si v Témach')]);
}

/** Iba kým má čo ukázať, čiže keď si označené relácie prevzal iný program. */
function stahovanie(): HTMLElement | false {
  const v = obsahStahovania();
  return v && dlazdica('stahovanie', 'Sťahovanie', v);
}

/** Výpočty z celého programu sa opakujú najviac raz za hodinu alebo po zmene programu. */
let spocitane: { kluc: string; cisla: CislaProgramu; fakty: ZaujimavostProgramu[] } | null = null;
function vypocty() {
  const den = new Date(p.teraz).getHours() < 5 ? -1 : 0, od = polnocDna(den) + 5 * HODINA, do_ = od + 24 * HODINA;
  const kluc = [od, new Date(p.teraz).getHours(), p.vsetkyRelacie.length, p.vsetky.length].join('|');
  if (spocitane?.kluc !== kluc) {
    const blizke = p.vsetkyRelacie.filter((r) => r.do > od && r.od < od + 8 * 24 * HODINA);
    spocitane = { kluc, cisla: cislaProgramu(blizke, od, do_), fakty: zaujimavostiProgramu(blizke, { teraz: p.teraz, od, do_, nazovStanice }) };
  }
  return spocitane;
}

let posun = 0;
function zaujimave(): HTMLElement {
  const obsah = h('div', {}), den = Math.floor(polnocDna(0) / 86_400_000);
  const veta = (i: string, nadpis: string, text: string, relacia?: string) => h('div', { class: 'fakt' }, ikona(i), h('div', {}, h('h4', {}, nadpis), relacia ? h('button', { class: 'faktRelacia', 'data-relacia': relacia }, text) : h('p', {}, text)));
  const kresli = () => {
    const { fakty } = vypocty(), f = fakty.length ? fakty[(den + posun) % fakty.length] : null;
    vymen(obsah, f && veta('teraz', 'Z programu', f.text, f.relacia), veta('film', 'Zo sveta filmu, televízie a seriálov', zaujimavost(['film', 'televizia', 'serial'], p.teraz, posun).text), veta('chcem-vidiet', 'O Večernici', zaujimavost(['vecernica'], p.teraz, posun).text));
  };
  kresli();
  return dlazdica('zaujimave', 'Vedel si, že…', obsah, h('button', { class: 'odkaz', onclick: () => { posun++; kresli(); } }, 'Ďalšie zaujímavosti'));
}

const cislo = (n: number) => n.toLocaleString('sk-SK');
function cisla(): HTMLElement {
  const { cisla: c } = vypocty(), spolu = c.hodiny.reduce((a, x) => a + x.hodin, 0) || 1, najviac = c.hodiny[0]?.hodin || 1;
  const udaje: [string, number][] = [['staníc', c.stanic], ['relácií', c.relacii], ['filmov', c.filmov], ['častí seriálov', c.casti]];
  const moje = ([['v Chcem vidieť', pocetTitulov('chcem')], ['videných', pocetTitulov('videne')], ['dní v archíve', ulozene.size]] as [string, number][]).filter(([, n]) => n > 0);
  return dlazdica('cisla', 'Dnešný program v číslach',
    h('dl', { class: 'velkeCisla' }, udaje.map(([n, x]) => h('div', {}, h('dt', {}, n), h('dd', {}, cislo(x))))),
    h('h4', {}, 'Hodiny vysielania podľa druhu'),
    h('ul', { class: 'pruhy' }, c.hodiny.map(({ druh, hodin }) => h('li', {}, h('span', {}, ikona(IKONA_DRUHU[druh]), druh === 'zabava' ? 'Ostatné' : nazovDruhu(druh)), h('i', { 'aria-hidden': 'true', style: `--k:${(hodin / najviac).toFixed(3)}` }), h('b', {}, `${cislo(Math.round(hodin))} h`), h('small', {}, `${Math.round((hodin / spolu) * 100)} %`)))),
    moje.length > 0 && h('p', { class: 'mojeCisla' }, 'Ty máš ', moje.map(([n, x], i) => [i > 0 && (i === moje.length - 1 ? ' a ' : ', '), h('b', {}, cislo(x)), ` ${n}`]), '.'));
}

function odkazy(): HTMLElement {
  const ziadaj = (t: string) => () => document.dispatchEvent(new CustomEvent('ziadaj', { detail: t }));
  const archivy = [...new Map(p.vsetky.flatMap((s) => { const a = archivStanice(s); return a ? [[a.adresa, a] as const] : []; })).values()];
  const von = (nazov: string, adresa: string) => h('a', { class: 'tl', href: adresa, target: '_blank', rel: 'noopener noreferrer' }, nazov);
  return dlazdica('odkazy', 'Kam ďalej',
    h('h4', {}, 'V programe'), h('div', { class: 'volba' },
      h('button', { class: 'tl', onclick: pohlad('sosovka') }, ikona('prehlad'), 'Celý program'), h('button', { class: 'tl', onclick: pohlad('vecer') }, ikona('jedalnicek'), 'Jedálniček'),
      h('button', { class: 'tl', onclick: pohlad('temy') }, ikona('temy'), 'Témy'), h('button', { class: 'tl', onclick: stlac('#dni .kal') }, ikona('kalendar'), 'Kalendár a archív'),
      !('vecernicaUloz' in window) && h('button', { class: 'tl', onclick: vytlacTyzden }, ikona('vytlacit-program-na-stenu'), 'Vytlačiť týždeň')),
    h('h4', {}, 'Skús sa opýtať'), h('div', { class: 'volba' }, NAVRHY.filter((n) => p.hodnotene || !/ nad \d/.test(n)).slice(0, 6).map((n) => h('button', { class: 'tl', onclick: ziadaj(n) }, n))),
    h('h4', {}, 'Na internete'), h('div', { class: 'volba' }, DATABAZY.map((d) => von(d.nazov, d.adresa)), archivy.map((a) => von(a.nazov, a.adresa))));
}

export function domov(): HTMLElement {
  return h('div', { class: 'domov' }, vrch(), uvod(), h('div', { class: 'dlazdice' }, zmenene(), bezi(), mojZoznam(), zaujimave(), stahovanie(), cisla(), odkazy()));
}
