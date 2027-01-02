// SPDX-License-Identifier: Apache-2.0
import type { Relacia } from '../../03-data/schema/program.ts';
import { kalendar, klucTitulu, najviacNaraz, popisStavu, pozvanka, zapisVyber } from '../../04-jadro/index.ts';
import { ajDoHistry } from './chcem.ts';
import { je, KLAVESY } from './klavesy.ts';
import { most } from './most.ts';
import { nastavenie } from './nastavenia.ts';
import { h, oznam, ulozSubor, vymen } from './prvky/html.ts';
import { ikona } from './prvky/kresba.ts';
import { okno } from './prvky/okna.ts';
import { priecinokVyberu } from './prvky/pocitac.ts';
import { denSlovom, jeTitul, riadok, vDen } from './prvky/spolocne.ts';
import { popisStavov, znakStahovania } from './stahovanie.ts';
import { TEST } from './rezim.ts';
import { znackaZariadenia } from './tituly.ts';
import { maTitul, nazovStanice, p, prepniTitul, uloz, volby } from './stav.ts';
import type { Oznacena, Ucel } from './stav.ts';
import { vetyStretov } from './zmeny.ts';

/**
 * Označovanie relácií. Hore sú dva posuvníky, na stiahnutie a na zhliadnutie: zapnutý je
 * najviac jeden a kým je, ťuknutie označí reláciu na to, čo je zapnuté. Divák prejde
 * pokojne celý týždeň a všetko potvrdí naraz. Označené relácie prežijú aj zatvorenie
 * programu. Označiť sa dá aj v detaile, klávesom O alebo žltým tlačidlom ovládača.
 */
const kluc = (r: Relacia) => `${r.stanica}|${r.od}`;
export const ucelOznacenia = (r: Relacia): Ucel | undefined => p.vybrane.get(kluc(r))?.ucel;
const oznacene = (ucel?: Ucel) => [...p.vybrane.values()].filter((r) => !ucel || r.ucel === ucel).sort((a, b) => a.od - b.od);
const kolko = (n: number, koho = false) => `${n} ${n === 1 ? (koho ? 'reláciu' : 'relácia') : n < 5 ? 'relácie' : 'relácií'}`;
/** Kým je zapnuté, ťuknutie označuje a detail sa neotvára. */
let tukanim = false;
/** Čo sa práve posiela do Histry, napríklad „2 z 5“. */
let posiela = '';

const relaciePrvku = (e: HTMLElement) => (e.dataset.zhluk ?? e.dataset.relacia ?? '').split('\n').flatMap((id) => p.podlaId.get(id) ?? []);

/** Rám a znak na označenej relácii: šípka = na stiahnutie, hviezda = na zhliadnutie. K tomu stav sťahovania, ak ho poznáme. */
export function znakOznacenia(e: Element, relacie: Relacia[]): void {
  const ucel = p.vybrane.size ? relacie.map(ucelOznacenia).find(Boolean) : undefined;
  e.classList.toggle('oznacene', !!ucel); e.classList.toggle('zhliadnutie', ucel === 'zhliadnutie');
  const popis = [ucel && `označené na ${ucel}`, ...(relacie.length === 1 ? popisStavov(relacie[0]) : [])].filter(Boolean).join(', ');
  if (popis) e.setAttribute('aria-description', popis); else e.removeAttribute('aria-description');
  znakStahovania(e, relacie);
}
/** Označí už nakreslené prvky a ukáže riadok hore. Volá sa po každom kreslení. */
export function ukazOznacene(rozsah: ParentNode = document): void {
  for (const e of rozsah.querySelectorAll<HTMLElement>('[data-relacia]')) if (!e.closest('.oznaceneZoznam')) znakOznacenia(e, relaciePrvku(e));
  if (rozsah === document) kresliZnacenie();
}
function zapamataj(): void {
  // Opis a herci sa do výberu nezapisujú, iba by zaberali miesto.
  volby.oznacene = [...p.vybrane.values()].map(({ opis, ludia, ...r }) => r);
  uloz(); ukazOznacene();
}

/** Rovnaký účel druhý raz označenie zruší, iný ho zmení. */
export function prepniOznacenie(r: Relacia, ucel: Ucel = volby.oznacitNa): boolean {
  if (ucel === 'zhliadnutie' && !jeTitul(r)) { oznam('Na zhliadnutie sa dajú označiť iba filmy a seriály.'); return false; }
  if (ucelOznacenia(r) === ucel) p.vybrane.delete(kluc(r)); else p.vybrane.set(kluc(r), { ...r, ucel });
  // Na dotykovom displeji nie je Ctrl, po prvej označenej sa ďalšie označujú ťuknutím.
  if (p.vybrane.size === 1 && matchMedia('(hover: none)').matches) tukanim = true;
  zapamataj();
  return ucelOznacenia(r) === ucel;
}
function odober(r: Oznacena): void { p.vybrane.delete(kluc(r)); zapamataj(); }
function zrusVsetko(): void { p.vybrane.clear(); tukanim = false; zapamataj(); }

/** Zapnutý posuvník sa ťuknutím vypne, druhý ho vystrieda. Označené relácie pri tom ostanú. */
function prepniZnacenie(ucel: Ucel): void {
  tukanim = !(tukanim && volby.oznacitNa === ucel);
  volby.oznacitNa = ucel; uloz(); kresliZnacenie();
}

function kresliZnacenie(): void {
  const e = document.getElementById('znacenie')!, n = p.vybrane.size, koren = document.documentElement, lista = e.parentElement!;
  const mal = e.contains(document.activeElement) ? [...e.querySelectorAll('button')].indexOf(document.activeElement as HTMLButtonElement) : -1;
  koren.classList.toggle('oznacuje', n > 0 || tukanim);
  vymen(e, h('button', { class: 'popisZnacenia', tabindex: '-1', onclick: () => prepniZnacenie(volby.oznacitNa) }, 'Označovať'),
    nastavenie('oznacitNa').moznosti!.map(({ hodnota, nazov }) => h('button', { class: 'posuvnik', role: 'switch', 'aria-checked': String(tukanim && volby.oznacitNa === hodnota), 'aria-label': `Označovať ${nazov.toLowerCase()}`, onclick: () => prepniZnacenie(hodnota as Ucel) }, nazov.toLowerCase(), h('i', { 'aria-hidden': 'true' }))),
    n > 0 ? h('div', { class: 'akcieZnacenia' },
      h('button', { class: 'tl hlavne', disabled: !!posiela, onclick: () => void potvrd() }, posiela ? `Do Histry ${posiela}` : h('span', {}, `Potvrdiť ${n}`, h('span', { class: 'slovo' }, kolko(n, true).slice(String(n).length)))),
      h('button', { class: 'tl dalsie', onclick: oknoOznacenych }, 'Ukázať'), h('button', { class: 'tl zrus', 'aria-label': 'Zrušiť označenie', onclick: zrusVsetko }, '×'))
      : tukanim && h('span', { class: 'rada', role: 'status' }, 'Ťukaj na relácie'));
  // Na domovskej stránke je riadok iba vtedy, keď je čo ukázať.
  lista.hidden = lista.classList.contains('vitanie') || (lista.classList.contains('doma') && !n && !tukanim);
  if (mal >= 0) (e.querySelectorAll('button')[mal] ?? e.querySelector('.posuvnik'))?.focus();
  // Pri posúvaní stránky má hore ostať iba tento riadok, nie dni nad ním na úzkej obrazovke.
  const a = lista.getBoundingClientRect(), nad = Math.max(0, e.getBoundingClientRect().top - a.top - 6);
  koren.style.setProperty('--listaHore', `${-nad}px`); koren.style.setProperty('--znacenieVyska', `${a.height - nad}px`);
}

/** Vybaví naraz všetko označené: súbor na stiahnutie aj Chcem vidieť. Čo sa nepodarí, ostane označené. */
let uklada = false;
async function potvrd(): Promise<void> {
  if (posiela || uklada) return;
  if (oznacene('stiahnutie').length && most.vyber && !most.vyber.nastaveny) {
    const d = okno('okno-priecinok', 'Kam ukladať relácie na stiahnutie', h('h2', {}, 'Kam ukladať relácie na stiahnutie'),
      h('p', {}, 'Program, ktorý relácie sťahuje, si ich vezme z tohto priečinka. Nabudúce sa už nespýtam, zmeniť sa dá v Nastaveniach.'),
      priecinokVyberu(() => { d.close(); void potvrd(); }));
    return;
  }
  uklada = true; // druhé ťuknutie pri pomalom disku by uložilo ten istý súbor znova
  let vety: string[];
  try { vety = [await ulozNaStiahnutie(), ...await pridajNaZhliadnutie()].filter(Boolean); } finally { uklada = false; }
  if (!p.vybrane.size) tukanim = false;
  zapamataj();
  document.dispatchEvent(new Event('prekresli'));
  if (vety.length) oznam(vety.join(' '));
}

/** Program pre počítač uloží súbor do priečinka diváka, inde ho uloží prehliadač. */
async function ulozNaStiahnutie(): Promise<string> {
  const vsetko = oznacene('stiahnutie'), v = vsetko.filter((r) => !p.zmiznute.has(kluc(r))), chybaju = vsetko.length - v.length;
  const veta = chybaju ? `V programe už nie ${chybaju === 1 ? 'je' : 'sú'}, ostáva označené: ${kolko(chybaju)}.` : '';
  if (!v.length) return veta;
  if (TEST) { for (const r of v) p.vybrane.delete(kluc(r)); return 'V testovacom režime sa na stiahnutie nič neukladá.'; }
  const obsah = zapisVyber(v, p.vsetky, znackaZariadenia());
  try { if (most.vyber) await most.ulozVyber(obsah); else await ulozSubor('vyber-relacii.json', obsah, 'application/json'); } catch (e) { return (e as Error).message; }
  for (const r of v) p.vybrane.delete(kluc(r));
  return `Na stiahnutie uložené: ${kolko(v.length)}.${veta && ` ${veta}`}`;
}

/** Filmy a seriály pribudnú v Chcem vidieť, podľa nastavenia aj v Histre. */
async function pridajNaZhliadnutie(): Promise<string[]> {
  const v = oznacene('zhliadnutie');
  if (!v.length) return [];
  const nove = new Map(v.filter((r) => !maTitul('chcem', klucTitulu(r))).map((r) => [klucTitulu(r), r]));
  for (const r of nove.values()) prepniTitul('chcem', r);
  const histra = await ajDoHistry(v, (i, spolu) => { posiela = `${i + 1} z ${spolu}`; kresliZnacenie(); });
  posiela = '';
  // Pri výpadku Histry ostane označené, čo do nej ešte neprišlo, a stačí to skúsiť znova.
  for (const r of v) if (!histra?.chyba || histra.pridane.has(klucTitulu(r))) p.vybrane.delete(kluc(r));
  return [histra?.pridane.size ? `Do Chcem vidieť aj do Histry pridané: ${histra.tituly.length > 5 ? histra.tituly.length : histra.tituly.join(', ')}.` : nove.size ? `V Chcem vidieť pribudlo: ${nove.size}.` : 'V Chcem vidieť už sú.',
    histra?.nezname.length ? `V Histre sa nenašlo: ${histra.nezname.join(', ')}.` : '', histra?.sukromie ?? '', histra?.chyba ?? ''];
}

export function oknoOznacenych(): void {
  if (!p.vybrane.size) { oznam('Nič nie je označené.'); return; }
  const zoznam = h('div', { class: 'oznaceneZoznam' }), naraz = h('div', { class: 'pozn' }), nadpis = h('h2', {});
  const vymenZa = (co: Relacia, za: Relacia) => { const ucel = ucelOznacenia(co); if (ucel) { p.vybrane.delete(kluc(co)); p.vybrane.set(kluc(za), { ...za, ucel }); zapamataj(); kresli(); oznam(`${za.nazov}: označené je vysielanie ${vDen(za.od)}.`); } };
  const cast = (nazov: string, v: Oznacena[]) => v.length > 0 && [h('h3', {}, `${nazov} (${v.length})`), v.map((r) => h('div', { class: 'radOznacene' }, riadok(r, { den: true, vyhovuje: true }), p.zmiznute.has(kluc(r)) && h('small', { class: 'zmizla' }, 'V programe už nie je.'),
    h('button', { class: 'tl', 'aria-label': `Odobrať ${r.nazov}`, onclick: () => { odober(r); kresli(); (zoznam.querySelector<HTMLElement>('.tl') ?? d).focus(); } }, 'Odobrať')))];
  const kresli = () => {
    const v = oznacene(), naStiahnutie = oznacene('stiahnutie'), n = najviacNaraz(naStiahnutie);
    if (!v.length) { d.close(); return; }
    vymen(nadpis, `Označené: ${kolko(v.length)}`);
    vymen(zoznam, cast('Na stiahnutie', naStiahnutie), cast('Na zhliadnutie', oznacene('zhliadnutie')));
    const vety = [...vetyStretov(oznacene('zhliadnutie'), vymenZa), ...(n > 1 ? [h('p', {}, `Na stiahnutie idú niektoré v tom istom čase, najviac ${n} naraz.`), ...vetyStretov(naStiahnutie, vymenZa)] : [])];
    naraz.hidden = !vety.length;
    vymen(naraz, vety);
  };
  kresli(); // pred otvorením, starší prehliadač výšku otvoreného okna už neprepočíta
  const d = okno('okno-oznacene', 'Označené relácie', nadpis, zoznam, naraz,
    h('div', { class: 'volba' },
      h('button', { class: 'tl hlavne', onclick: () => { d.close(); void potvrd(); } }, 'Potvrdiť všetko'),
      h('button', { class: 'tl', onclick: () => ulozSubor('vyber-relacii.ics', kalendar(oznacene(), nazovStanice, Date.now()), 'text/calendar') }, ikona('kalendar'), 'Do kalendára'),
      h('button', { class: 'tl', onclick: async () => { try { await navigator.clipboard.writeText(pozvanka(oznacene(), nazovStanice, 'Vybrané z programu')); oznam('Zoznam je skopírovaný.'); } catch { oznam('Kopírovanie sa nepodarilo.'); } } }, 'Kopírovať ako text'),
      h('button', { class: 'tl', onclick: () => { zrusVsetko(); d.close(); } }, 'Zrušiť označenie')),
    h('p', { class: 'pozn' }, 'Na stiahnutie sa uloží súbor so stanicou, začiatkom, koncom, názvom a časťou seriálu. Prečíta ho program, ktorý vie relácie sťahovať alebo nahrávať.'));
}

/** Ťuknutie so zapnutým označovaním (alebo s Ctrl) reláciu označí. Vráti, či sa kliknutie vybavilo. */
export function oznacKliknutim(e: MouseEvent): boolean {
  const prvok = (e.target as HTMLElement).closest<HTMLElement>('[data-relacia]');
  if (!prvok || !(tukanim || e.ctrlKey || e.metaKey) || prvok.closest('#okno-oznacene')) return false;
  const v = relaciePrvku(prvok);
  if (v.length !== 1) return false; // spojené drobnosti sa najprv otvoria
  prepniOznacenie(v[0]);
  return true;
}

export function zapniOznacovanie(): void {
  addEventListener('resize', kresliZnacenie);
  document.addEventListener('keydown', (e) => {
    const a = e.target as HTMLElement;
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || !je(e, KLAVESY.oznac) || a.matches('input, textarea, select')) return;
    const prvok = a.closest<HTMLElement>('[data-relacia]'), v = prvok ? relaciePrvku(prvok) : [];
    e.preventDefault();
    if (v.length === 1) {
      const r = v[0], bolo = !!ucelOznacenia(r);
      if (prepniOznacenie(r)) oznam(`Označené na ${volby.oznacitNa}: ${r.nazov}, ${denSlovom(r.od)}. Spolu ${p.vybrane.size}.`); else if (bolo) oznam(`Označenie zrušené: ${r.nazov}.`);
      return;
    }
    if (v.length) { prvok!.click(); return; }
    if (!document.querySelector('dialog[open]')) oknoOznacenych();
  });
}
