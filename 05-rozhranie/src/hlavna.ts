// SPDX-License-Identifier: Apache-2.0
import { zistiMedzery } from './doplnky.ts'; // musí byť prvý: dopĺňa funkcie, ktoré starším prehliadačom chýbajú
import { bezStitku, hhmm, NAZVY_SKUPIN, rozober } from '../../04-jadro/index.ts';
import type { Skupina } from '../../04-jadro/index.ts';
import { obnovProgram } from './archiv.ts';
import { most } from './most.ts';
import { pouziTelevizor, zapniOvladac } from './ovladac.ts';
import { h, vymen } from './prvky/html.ts';
import { detail, kalendarDni, mojeEpg, vzhlad } from './prvky/okna.ts';
import { denSlovom } from './prvky/spolocne.ts';
import { mojeZoznamy } from './prvky/zoznamy.ts';
import { nastavZoznamy, nazovStanice, okno, p, polnocDna, prepocitaj, pripravProgram, radar, uloz, volby, vOkne, vyberSkupinu, zmeskane } from './stav.ts';
import type { Zobrazenie } from './stav.ts';
import { trezor } from './trezor.ts';
import { jedalnicek } from './zobrazenia/jedalnicek.ts';
import { stlpce, teraz, zoznam } from './zobrazenia/ostatne.ts';
import { sosovka } from './zobrazenia/sosovka.ts';
import { temy } from './zobrazenia/temy.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const POHLADY: Record<Zobrazenie, () => HTMLElement> = { teraz, sosovka, stlpce, temy, zoznam, vecer: jedalnicek };
const NAVRHY = ['film večer nad 8', 'krimi po 20:00, nevidené', 'československá komédia', 'rozprávky', 'včera večer film', 'komédia bez hororu', 'dokument do hodiny', 'zajtra Leonardo DiCaprio'];
const pole = $<HTMLTextAreaElement>('poziadavka');

function pouziVzhlad(): void {
  document.documentElement.dataset.tema = volby.tema;
  if (volby.svetlo === 'auto') delete document.documentElement.dataset.svetlo; else document.documentElement.dataset.svetlo = volby.svetlo;
}

/** Z požiadavky odstráni štítky, ktoré menujú deň. */
function bezDna(text: string): string {
  for (let i = 0; i < 9; i++) {
    const s = rozober(text).stitky.find((x) => x.den);
    if (!s) return text;
    text = bezStitku(text, s);
  }
  return text;
}

function chodNaDen(d: number): void {
  p.den = d; p.stred = d === 0 ? p.teraz : polnocDna(d) + 20.25 * 3_600_000;
  if (p.dni && !p.dni.includes(d)) { volby.text = bezDna(volby.text); pole.value = volby.text; }
  if (volby.zobrazenie === 'temy') volby.temy.obdobie = 'den';
  if (volby.zobrazenie === 'teraz') volby.zobrazenie = 'stlpce';
  uloz(); kresli();
}

function kresliDni(): void {
  const maProgram = (d: number) => (p.dniData.get(d) ?? 0) > 0;
  // V archíve stačia susedné dni, inak najbližší týždeň; zvyšok je v kalendári.
  const dni = p.den < -1 ? [p.den - 1, p.den, p.den + 1, 0] : [-1, 0, 1, 2, 3, 4];
  vymen($('dni'), h('button', { class: 'kal', onclick: () => kalendarDni(chodNaDen) }, 'Kalendár'),
    [...new Set(dni)].filter((d) => d === 0 || maProgram(d)).map((d) => h('button', { 'aria-pressed': String((p.den === d || (p.dni?.length ?? 0) > 1 && p.dni!.includes(d)) && !(volby.zobrazenie === 'temy' && volby.temy.obdobie !== 'den')), onclick: () => chodNaDen(d) }, denKratko(d))),
    volby.zobrazenie === 'temy' && ([['tyzden', 'Celý týždeň'], ['archiv', 'Mesiac dozadu']] as const).map(([o, n]) => h('button', { 'aria-pressed': String(volby.temy.obdobie === o), onclick: () => { volby.temy.obdobie = o; uloz(); kresli(); } }, n)));
}
const denKratko = (d: number) => { const t = polnocDna(d) + 43_200_000; return Math.abs(d) < 2 ? denSlovom(t) : new Date(t).toLocaleDateString('sk-SK', { weekday: 'short', day: 'numeric', month: 'numeric' }); };

function kresliSkupiny(): void {
  const e = $('skupiny');
  const mam = (Object.keys(NAZVY_SKUPIN) as Skupina[]).map((k) => [k, p.vsetky.filter((s) => p.skupiny.get(s.id)?.has(k)).length] as const).filter(([, n]) => n > 0);
  e.hidden = mam.length < 3;
  vymen(e, mam.map(([k, n]) => h('button', { 'aria-pressed': String(volby.skupina === k), 'aria-label': `${NAZVY_SKUPIN[k]}, staníc: ${n}`, onclick: () => { volby.skupina = k; uloz(); vyberSkupinu(); kresli(); } }, NAZVY_SKUPIN[k])));
}

function kresliStitky(): void {
  const { stitky, prazdny } = p.rozbor, viacDni = (p.dni?.length ?? 0) > 1;
  $('stitky').classList.toggle('mam', !prazdny);
  vymen($('stitky'), prazdny
    ? [h('span', { class: 'rada' }, 'Skús:'), NAVRHY.map((n) => h('button', { class: 'navrh', onclick: () => { zmenText(n); pole.focus(); } }, n))]
    : [stitky.map((s) => h('button', { class: 'stitok', 'aria-label': `Zrušiť ${s.popis}`, onclick: () => zmenText(bezStitku(volby.text, s)) }, s.popis, h('i', { 'aria-hidden': 'true' }, '×'))),
      viacDni && !['zoznam', 'temy', 'vecer'].includes(volby.zobrazenie) && h('button', { class: 'odkaz', onclick: () => { volby.zobrazenie = 'zoznam'; uloz(); kresli(); } }, 'Všetky dni naraz'),
      h('button', { class: 'odkaz', onclick: () => zmenText('') }, 'Zrušiť všetko')]);
  const spolu = p.stanice.reduce((n, s) => n + vOkne(s.id).length, 0);
  const denny = !['temy', 'vecer'].includes(volby.zobrazenie);
  $('pocet').textContent = prazdny || !denny || (viacDni && volby.zobrazenie === 'zoznam') ? '' : `${p.zhody.size} z ${spolu}`;
  const l = $<HTMLButtonElement>('len');
  l.hidden = prazdny || !denny;
  l.setAttribute('aria-pressed', String(volby.lenZhody));
}

function kresliRadar(): void {
  const vsetko = radar(), r = vsetko.slice(0, 3), islo = zmeskane().slice(0, 3);
  const e = $('radar');
  e.hidden = !r.length && !islo.length;
  vymen(e, r.length > 0 && h('b', {}, 'Z tvojho zoznamu: '), r.map((x, i) => [i > 0 && ', ', h('button', { class: 'odkaz', 'data-relacia': x.id }, `${x.nazov} (${x.od <= p.teraz ? 'práve beží' : `${denSlovom(x.od)} ${hhmm(x.od)}`}, ${nazovStanice(x.stanica)})`)]), vsetko.length > 3 && [' a ', h('button', { class: 'odkaz', onclick: () => { volby.zobrazenie = 'zoznam'; volby.lenZhody = true; zmenText('môj zoznam'); } }, `ďalšie (${vsetko.length - 3})`)],
    islo.length > 0 && [h('b', {}, `${r.length ? ' ' : ''}Zmeškané: `), islo.map((x, i) => [i > 0 && ', ', h('button', { class: 'odkaz', 'data-relacia': x.id }, `${x.nazov} (${denSlovom(x.od)}, ${nazovStanice(x.stanica)})`)])]);
}

/** Zapamätá si zameraný prvok a po prekreslení ho vráti; bez toho sa diaľkovým ovládačom ani klávesmi nedá pohybovať. */
function zapamatajZameranie(): () => void {
  const a = document.activeElement as HTMLElement | null;
  if (!a || a === document.body || a.closest('dialog')) return () => {};
  const oblast = a.closest<HTMLElement>('[id]:not(button):not(input):not(select):not(textarea)');
  const znak = a.tagName.toLowerCase() + (a.classList[0] ? `.${CSS.escape(a.classList[0])}` : '') + (a.dataset.relacia ? `[data-relacia="${CSS.escape(a.dataset.relacia)}"]` : '');
  const poradie = oblast ? [...oblast.querySelectorAll(znak)].indexOf(a) : -1;
  return () => {
    if (a.isConnected && document.activeElement === a) return;
    const o = a.id ? null : oblast && document.getElementById(oblast.id);
    const zhody = o ? [...o.querySelectorAll<HTMLElement>(znak)] : [];
    const novy = a.id ? document.getElementById(a.id) : zhody[poradie] ?? zhody.at(-1) ?? o?.querySelector<HTMLElement>('button');
    novy?.focus({ preventScroll: true });
  };
}

let nakreslene = '';
const podpis = () => [volby.zobrazenie, p.den, volby.skupina, volby.lenZhody && !p.rozbor.prazdny].join('|');

/** Počas písania stačí zmeniť, čo vyhovuje; stavať tisíce prvkov nanovo by zdržiavalo. */
function obnovZhody(): boolean {
  if (volby.lenZhody || nakreslene !== podpis() || !['teraz', 'sosovka', 'stlpce'].includes(volby.zobrazenie)) return false;
  const plocha = $('plocha');
  for (const e of plocha.querySelectorAll<HTMLElement>('[data-relacia]')) e.classList.toggle('mimo', !p.rozbor.prazdny && !p.zhody.has(e.dataset.relacia!));
  for (const k of plocha.querySelectorAll('.karta')) k.classList.toggle('mimo', !k.querySelector('[data-relacia]:not(.mimo)'));
  plocha.firstElementChild?.dispatchEvent(new CustomEvent('zhody'));
  return true;
}

function kresli(): void {
  const vratZameranie = zapamatajZameranie();
  document.querySelectorAll<HTMLElement>('#pohlady button').forEach((b) => b.setAttribute('aria-current', b.dataset.pohlad === volby.zobrazenie ? 'page' : 'false'));
  prepocitaj();
  kresliDni(); kresliSkupiny(); kresliStitky(); kresliRadar();
  const y = scrollY;
  const stary = document.querySelector('.stlpce');
  const x = stary?.scrollLeft ?? 0, yStlpcov = stary?.scrollTop ?? 0;
  const novy = POHLADY[volby.zobrazenie]();
  vymen($('plocha'), novy);
  nakreslene = podpis();
  const stlpce2 = novy.querySelector('.stlpce');
  if (stlpce2 && stary) { stlpce2.scrollLeft = x; stlpce2.scrollTop = yStlpcov; }
  scrollTo(scrollX, y);
  $('dni').hidden = volby.zobrazenie === 'teraz';
  vratZameranie();
}

let odlozene = 0;
function zmenText(t: string, pise = false): void {
  volby.text = t;
  if (pole.value !== t) pole.value = t;
  uloz();
  const bolo = p.dni, den = p.den;
  prepocitaj();
  if (p.den !== den) p.stred = p.den === 0 ? p.teraz : polnocDna(p.den) + 20.25 * 3_600_000;
  if (!p.dni && bolo) { p.den = 0; p.stred = p.teraz; }
  if (volby.zobrazenie === 'sosovka' && !p.rozbor.prazdny && p.zhody.size) {
    // Šošovka sa sama posunie tam, kde požiadavka niečo našla.
    const o = okno();
    const prve = p.relacie.filter((r) => p.zhody.has(r.id) && (p.den < 0 || r.do > p.teraz) && r.od < o.do).sort((a, b) => a.od - b.od)[0];
    if (prve && Math.abs(prve.od - p.stred) > 3 * 3_600_000) p.stred = Math.max(p.den === 0 ? p.teraz : 0, prve.od + 1_800_000);
  }
  clearTimeout(odlozene);
  if (obnovZhody()) { kresliDni(); kresliStitky(); return; }
  kresliDni(); kresliStitky();
  odlozene = setTimeout(kresli, pise ? 90 : 0) as unknown as number;
}

pole.value = volby.text;
// Návrhy sú na malej obrazovke vidieť, iba kým sa píše; chvíľu ostanú, aby sa na ne dalo ťuknúť.
const pas = document.querySelector('.pas')!;
let skry = 0;
pole.addEventListener('focus', () => { clearTimeout(skry); pas.classList.add('pise'); });
pas.addEventListener('focusin', () => clearTimeout(skry));
pas.addEventListener('focusout', () => { skry = setTimeout(() => pas.classList.remove('pise'), 300) as unknown as number; });
let naplanovane = 0;
pole.addEventListener('input', () => { cancelAnimationFrame(naplanovane); naplanovane = requestAnimationFrame(() => zmenText(pole.value.replace(/\n/g, ' ').normalize('NFC'), true)); });
pole.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); pole.blur(); } if (e.key === 'Escape') zmenText(''); });
$('len').addEventListener('click', () => { volby.lenZhody = !volby.lenZhody; uloz(); kresli(); });
$('pohlady').addEventListener('click', (e) => {
  const v = (e.target as HTMLElement).closest<HTMLElement>('button')?.dataset.pohlad as Zobrazenie | undefined;
  if (v) { volby.zobrazenie = v; uloz(); kresli(); }
});
$('otvor-epg').addEventListener('click', () => mojeEpg(kresli));
$('otvor-zoznamy').addEventListener('click', () => mojeZoznamy(kresli));
$('otvor-vzhlad').addEventListener('click', () => vzhlad(pouziVzhlad));
document.addEventListener('prekresli', kresli);
document.addEventListener('click', (e) => {
  const id = (e.target as HTMLElement).closest<HTMLElement>('[data-relacia]')?.dataset.relacia;
  const r = id && p.podlaId.get(id);
  if (r) detail(r, kresli, zmenText).addEventListener('close', () => { if (document.activeElement === document.body) document.querySelector<HTMLElement>(`#plocha [data-relacia="${CSS.escape(r.id)}"]`)?.focus({ preventScroll: true }); });
});
document.addEventListener('keydown', (e) => {
  const pise = (e.target as HTMLElement).matches('input, textarea, select');
  if (pise || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
  if (e.key === '/') { e.preventDefault(); pole.focus(); pole.select(); }
  const i = '123456'.indexOf(e.key);
  if (i >= 0) { volby.zobrazenie = (['teraz', 'sosovka', 'stlpce', 'temy', 'zoznam', 'vecer'] as Zobrazenie[])[i]; uloz(); kresli(); }
});
// Čas beží ďalej: raz za minútu, a len keď sa na stránku niekto pozerá.
setInterval(() => {
  if (document.hidden || document.querySelector('dialog[open]') || document.activeElement?.closest('#plocha')) return;
  const priTeraz = Math.abs(p.stred - p.teraz) < 120_000;
  p.teraz = Date.now();
  if (priTeraz && p.den === 0) p.stred = p.teraz;
  kresli();
}, 60_000);

zistiMedzery();
pouziVzhlad();
pouziTelevizor();
zapniOvladac();
pripravProgram();
kresli();
void (async () => {
  await most.pripoj();
  const zoznamy = await trezor.nacitajZoznamy();
  if (zoznamy?.zoznamy?.length) { nastavZoznamy(zoznamy); kresli(); }
  await obnovProgram(kresli);
})();
