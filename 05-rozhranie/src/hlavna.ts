// SPDX-License-Identifier: Apache-2.0
import { zistiMedzery } from './doplnky.ts'; // musí byť prvý: dopĺňa funkcie, ktoré starším prehliadačom chýbajú
import { bezStitku, hhmm, NAZVY_SKUPIN, rozober, vecerPreOci } from '../../04-jadro/index.ts';
import type { Skupina } from '../../04-jadro/index.ts';
import { obnovProgram } from './archiv.ts';
import { aplikacia, most } from './most.ts';
import { TEST } from './rezim.ts';
import { pasTestu } from './prvky/testovaci-rezim.ts';
import { pouziTelevizor, zapniOvladac } from './ovladac.ts';
import { h, oznam, vymen } from './prvky/html.ts';
import { ikona, obnovIkony, prazdnyStav, triedaObrazu } from './prvky/kresba.ts';
import { detail, kalendarDni, mojeEpg, programStanice, spolu, vzhlad } from './prvky/okna.ts';
import { denSlovom, zabudniVahy } from './prvky/spolocne.ts';
import { mojProgram } from './prvky/moj-program.ts';
import { mojeZoznamy } from './prvky/zoznamy.ts';
import { obnovStahovanie } from './stahovanie.ts';
import { zosuladMoje } from './zosuladenie.ts';
import { nacitajTituly, zosuladTituly } from './tituly.ts';
import { odovzdajOdporucania } from './odporucania.ts';
import { zapniVymenu } from './vymena.ts';
import { nastavZoznamy, nazovStanice, okno, p, polnocDna, prepocitaj, pripravProgram, radar, testovaciProgram, uloz, volby, vOkne, vyberSkupinu, zmeskane } from './stav.ts';
import type { Zobrazenie } from './stav.ts';
import { obnovMojeEpg } from './moje.ts';
import { doplnMesiac, mameStranky, obnovZoStranok, otvorStaryDen, staciMojeEpg } from './stranky.ts';
import { trezor } from './trezor.ts';
import { oznacKliknutim, ukazOznacene, zapniOznacovanie } from './vyber.ts';
import { DOMOV, KLAVESY, je, ZOBRAZENIA } from './klavesy.ts';
import { jeSiroko } from './miery.ts';
import { domov, NAVRHY } from './zobrazenia/domov.ts';
import { jedalnicek } from './zobrazenia/jedalnicek.ts';
import { stlpce, teraz, zoznam } from './zobrazenia/ostatne.ts';
import { sosovka } from './zobrazenia/sosovka.ts';
import { temy } from './zobrazenia/temy.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const POHLADY: Record<Zobrazenie, () => HTMLElement> = { domov, teraz, sosovka, stlpce, temy, zoznam, vecer: jedalnicek };
/** Z domovskej stránky sa po zadaní požiadavky alebo dňa ide tam, kde bol divák naposledy. */
let minulePohlad: Zobrazenie = volby.zobrazenie === 'domov' ? 'sosovka' : volby.zobrazenie;
function otvorPohlad(z: Zobrazenie): void {
  if (volby.zobrazenie !== 'domov') minulePohlad = volby.zobrazenie;
  if (z === 'domov') { p.den = 0; p.stred = p.teraz; }
  volby.zobrazenie = z; uloz(); kresli();
}
const odidZDomu = () => { if (volby.zobrazenie === 'domov') volby.zobrazenie = minulePohlad === 'teraz' ? 'sosovka' : minulePohlad; };
const pole = $<HTMLTextAreaElement>('poziadavka');

/** Ikony v ponuke, vždy so slovom. */
function doplnIkony(): void {
  const IKONY: Record<Zobrazenie, string> = { domov: 'domov', teraz: 'teraz', sosovka: 'prehlad', stlpce: 'stlpce', temy: 'temy', zoznam: 'zoznam', vecer: 'jedalnicek' };
  for (const b of document.querySelectorAll<HTMLElement>('#pohlady button')) b.prepend(ikona(IKONY[b.dataset.pohlad as Zobrazenie]));
  for (const [id, i] of [['otvor-epg', 'moje-stanice'], ['otvor-zoznamy', 'databaza-filmov'], ['otvor-vzhlad', 'nastavenia']]) $(id).prepend(ikona(i));
  document.querySelector('.pole')!.prepend(ikona('hladat'));
}

/** Bez pevnej voľby platí zariadenie, večer sa však stránka stmaví, aby v šere nesvietila do očí. */
function pouziSvetlo(): void {
  const s = volby.svetlo === 'auto' && vecerPreOci(Date.now(), volby.miesto.poloha) ? 'noc' : volby.svetlo;
  if (s === 'den' || s === 'noc') document.documentElement.dataset.svetlo = s; else delete document.documentElement.dataset.svetlo;
}

function pouziVzhlad(): void {
  const ina = document.documentElement.dataset.tema !== volby.tema;
  Object.assign(document.documentElement.dataset, { tema: volby.tema, pismo: volby.pismo, farby: volby.farby });
  pouziSvetlo();
  // Obrazy a rámy maľovanej vizáže; kým ich program nemá, platia kreslené zo štýlu.
  const malby = most.malby.get(volby.tema), koren = document.documentElement;
  const velke = ['obraz-den', 'obraz-noc', 'ram', 'lem', 'linka'], mame = velke.filter((m) => malby?.has(m));
  if (malby) koren.dataset.malby = mame.join(' '); else delete koren.dataset.malby;
  for (const m of velke) if (mame.includes(m)) koren.style.setProperty(`--${m}`, `url(/vizaz/${volby.tema}/${m}.webp)`); else koren.style.removeProperty(`--${m}`);
  if (ina) obnovIkony();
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
  odidZDomu();
  if (volby.zobrazenie === 'temy') volby.temy.obdobie = 'den';
  if (volby.zobrazenie === 'teraz') volby.zobrazenie = 'stlpce';
  uloz(); kresli();
  if (d < 0 && !maProgram(d)) void (async () => {
    p.hladanyDen = d; kresli();
    const mame = await otvorStaryDen(d).catch(() => false);
    if (p.hladanyDen === d) p.hladanyDen = null;
    if (p.den === d) kresli();
    if (mame) oznam('Program z toho dňa je tu.');
  })();
}
/** Pri starom dni nestačí pár nočných relácií, ktoré presahujú zo susedného. */
const maProgram = (d: number) => (p.dniData.get(d) ?? 0) > (d < 0 ? 12 : 0);

function kresliDni(): void {
  // V archíve stačia susedné dni, inak najbližší týždeň; zvyšok je v kalendári.
  const dni = p.den < -1 ? [p.den - 1, p.den, p.den + 1, 0] : [-1, 0, 1, 2, 3, 4];
  vymen($('dni'), h('button', { class: 'kal', onclick: () => kalendarDni(chodNaDen) }, ikona('kalendar'), h('span', {}, 'Kalendár')),
    [...new Set(dni)].filter((d) => d === 0 || maProgram(d) || (d < 0 && mameStranky())).map((d) => h('button', { 'aria-pressed': String((p.den === d || (p.dni?.length ?? 0) > 1 && p.dni!.includes(d)) && !(volby.zobrazenie === 'temy' && volby.temy.obdobie !== 'den')), onclick: () => chodNaDen(d) }, denKratko(d))),
    volby.zobrazenie === 'temy' && ([['tyzden', 'Celý týždeň'], ['archiv', 'Mesiac dozadu']] as const).map(([o, n]) => h('button', { 'aria-pressed': String(volby.temy.obdobie === o), onclick: () => { volby.temy.obdobie = o; uloz(); kresli(); } }, n)));
}
const denKratko = (d: number) => { const t = polnocDna(d) + 43_200_000; return Math.abs(d) < 2 ? denSlovom(t) : new Date(t).toLocaleDateString('sk-SK', { weekday: 'short', day: 'numeric', month: 'numeric' }); };

function kresliSkupiny(): void {
  const e = $('skupiny');
  const mam = (Object.keys(NAZVY_SKUPIN) as Skupina[]).map((k) => [k, p.vsetky.filter((s) => p.skupiny.get(s.id)?.has(k)).length] as const).filter(([, n]) => n > 0);
  const mojich = p.vsetky.some((s) => p.skupiny.get(s.id)?.has('oblubene'));
  const uprav = () => mojProgram(kresli);
  vymen(e, !mojich && h('button', { class: 'zostav', onclick: uprav }, 'Zostaviť Môj program'),
    mam.map(([k, n]) => [
      h('button', { 'aria-pressed': String(volby.skupina === k), 'aria-label': `${NAZVY_SKUPIN[k]}, staníc: ${n}`, onclick: () => zvolSkupinu(k) }, NAZVY_SKUPIN[k]),
      k === 'oblubene' && volby.skupina === k && h('button', { class: 'zostav', 'aria-label': 'Upraviť Môj program', onclick: uprav }, 'Upraviť'),
    ]));
}

function zvolSkupinu(k: Skupina): void { p.zacniMojim = false; volby.skupina = k; uloz(); vyberSkupinu(); kresli(); }

function kresliStitky(): void {
  const { stitky, prazdny } = p.rozbor, viacDni = (p.dni?.length ?? 0) > 1, denny = !['temy', 'vecer'].includes(volby.zobrazenie);
  $('stitky').classList.toggle('mam', !prazdny);
  vymen($('stitky'), prazdny
    ? [h('span', { class: 'rada' }, 'Skús:'), NAVRHY.filter((n) => p.hodnotene || !/ nad \d/.test(n)).map((n) => h('button', { class: 'navrh', onclick: () => { zmenText(n); pole.focus(); } }, n))]
    : [stitky.map((s) => h('button', { class: 'stitok', 'aria-label': `Zrušiť ${s.popis}`, onclick: () => zmenText(bezStitku(volby.text, s)) }, s.popis, h('i', { 'aria-hidden': 'true' }, '×'))),
      p.rozbor.nevyuzite.length > 0 && h('span', { class: 'nevyuzite' }, 'Nepoužité: ', p.rozbor.nevyuzite.map((x) => x.slovo).join(', ')),
      viacDni && !['zoznam', 'temy', 'vecer'].includes(volby.zobrazenie) && h('button', { class: 'odkaz', onclick: () => { volby.zobrazenie = 'zoznam'; uloz(); kresli(); } }, 'Všetky dni naraz'),
      p.zhodInde > 0 && denny && h('button', { class: 'odkaz', onclick: () => zvolSkupinu('vsetky') }, `Na ostatných staniciach ešte ${p.zhodInde}`),
      h('button', { class: 'odkaz', onclick: () => zmenText('') }, 'Zrušiť všetko')]);
  const spolu = p.stanice.reduce((n, s) => n + vOkne(s.id).length, 0);
  $('pocet').textContent = prazdny || !denny || (viacDni && volby.zobrazenie === 'zoznam') ? '' : `${p.zhody.size} z ${spolu}`;
  const l = $<HTMLButtonElement>('len');
  l.hidden = prazdny || !denny;
  l.setAttribute('aria-pressed', String(volby.lenZhody));
}

function kresliRadar(): void {
  const e = $('radar'), vHlavicke = !!e.closest('.pole');
  const vsetko = radar(), r = vsetko.slice(0, vHlavicke ? 2 : 3), islo = zmeskane().slice(0, vHlavicke ? Math.max(0, 1 - r.length) : 3);
  // V hlavičke je vedľa požiadavky; keď divák niečo hľadá, miesto patrí jemu.
  e.hidden = (!r.length && !islo.length) || (vHlavicke && (!p.rozbor.prazdny || volby.zobrazenie === 'domov'));
  vymen(e, r.length > 0 && h('b', {}, 'Z tvojho zoznamu: '), r.map((x, i) => [i > 0 && ', ', h('button', { class: 'odkaz', 'data-relacia': x.id }, `${x.nazov} (${x.od <= p.teraz ? 'práve beží' : `${denSlovom(x.od)} ${hhmm(x.od)}`}, ${nazovStanice(x.stanica)})`)]), vsetko.length > r.length && [' a ', h('button', { class: 'odkaz', onclick: () => { volby.zobrazenie = 'zoznam'; volby.lenZhody = true; zmenText('môj zoznam'); } }, `ďalšie (${vsetko.length - r.length})`)],
    islo.length > 0 && [h('b', {}, `${r.length ? ' ' : ''}Zmeškané: `), islo.map((x, i) => [i > 0 && ', ', h('button', { class: 'odkaz', 'data-relacia': x.id }, `${x.nazov} (${denSlovom(x.od)}, ${nazovStanice(x.stanica)})`)])]);
}

/** Zapamätá si zameraný prvok a po prekreslení ho vráti; bez toho sa diaľkovým ovládačom ani klávesmi nedá pohybovať. */
function zapamatajZameranie(): () => void {
  const a = document.activeElement as HTMLElement | null;
  if (!a || a === document.body || a.closest('dialog')) return () => {};
  const oblast = a.closest<HTMLElement>('[id]:not(button):not(input):not(select):not(textarea)');
  const podobne = a.tagName.toLowerCase() + (a.classList[0] ? `.${CSS.escape(a.classList[0])}` : '');
  const znak = podobne + (a.dataset.relacia ? `[data-relacia="${CSS.escape(a.dataset.relacia)}"]` : '');
  const miesto = (z: string) => (oblast ? [...oblast.querySelectorAll(z)].indexOf(a) : -1);
  const poradie = miesto(znak), medziPodobnymi = miesto(podobne);
  return () => {
    if (a.isConnected && document.activeElement === a) return;
    const o = a.id ? null : oblast && document.getElementById(oblast.id);
    const vsetky = (z: string) => (o ? [...o.querySelectorAll<HTMLElement>(z)] : []);
    const zhody = vsetky(znak);
    // Relácia sa medzitým skončila: zameria sa tá, ktorá je na jej mieste.
    const novy = a.id ? document.getElementById(a.id) : zhody[poradie] ?? zhody[zhody.length - 1] ?? vsetky(podobne)[medziPodobnymi] ?? o?.querySelector<HTMLElement>('button');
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

/** Keď program ešte alebo vôbec nie je, namiesto prázdnej mriežky stojí kresba, veta a čo sa dá urobiť. */
function zvlastnyStav(): HTMLElement | null {
  const uvitanie = p.zdroj.vlastny ? '' : p.uvitanie;
  const [prva, druha] = document.querySelectorAll<HTMLElement>('.lista'), doma = volby.zobrazenie === 'domov';
  prva.classList.toggle('vitanie', !!uvitanie); prva.classList.toggle('doma', doma); druha.hidden = !!uvitanie || doma;
  if (uvitanie === 'nacitava') return h('section', { class: `uvitanie ${triedaObrazu(p.teraz)}` }, h('div', {}, h('h2', {}, 'Vitaj vo Večernici'), h('p', { role: 'status' }, 'Zbieram dnešný program staníc, o chvíľu je tu.'), h('i', { class: 'nacitava', 'aria-hidden': 'true' })));
  if (uvitanie) return prazdnyStav('Program staníc sa nepodarilo načítať. Skontroluj, či ide internet.', 'bez-internetu',
    h('button', { class: 'tl hlavne', onclick: () => void programStanic() }, 'Skúsiť znova'), h('button', { class: 'tl', onclick: () => { p.uvitanie = ''; kresli(); } }, 'Pozrieť si zatiaľ ukážku'));
  if (p.den >= 0 || maProgram(p.den) || volby.zobrazenie === 'teraz' || (volby.zobrazenie === 'temy' && volby.temy.obdobie !== 'den')) return null;
  if (p.hladanyDen === p.den) return prazdnyStav('Hľadám program z toho dňa…', 'nacitavam-program');
  return prazdnyStav('Program z toho dňa sa nenašiel.', 'stary-den-sa-nenasiel', h('button', { class: 'tl hlavne', onclick: () => chodNaDen(0) }, 'Späť na dnešok'));
}

/** Čo sa v ploche posúva samo; pri obnove ostane, kde bolo. */
const POSUVNE = '.stlpce, .plagaty, .register, .ovladanie, .ovladanieTem, .volba';

/** Na šírku sa „Z tvojho zoznamu“ a „Len zhody“ zmestia do hlavičky; program tak začína vyššie. */
function rozlozVrch(): void {
  const siroko = jeSiroko(), koren = document.documentElement;
  koren.classList.toggle('nizka', volby.zobrazenie !== 'domov');
  const kam = siroko ? document.querySelector('.pole')! : document.querySelector('.lista.druha')!;
  if ($('radar').parentElement !== kam) kam.append($('len'), $('radar'));
  $('ovladace').classList.toggle('usporne', siroko && volby.zobrazenie === 'stlpce' && !document.querySelector('.lista.prva.vitanie'));
}
/** Dva riadky v Stĺpcoch sa zmestia aj do užšieho okna: medzery sa stiahnu, potom ustúpia slová, ktoré nesie ikona alebo posuvník, a podrobnosť prejde do prvého riadka. */
function zhusti(): void {
  const e = $('ovladace');
  const vRiadku = (...co: string[]) => { const y = co.flatMap((x) => [...e.querySelectorAll(x)]).filter((x) => x.getClientRects().length).map((x) => { const r = x.getBoundingClientRect(); return r.top + r.height / 2; }); return Math.max(...y) - Math.min(...y) < 14; };
  e.classList.remove('husto1', 'husto2', 'husto3');
  if (!e.classList.contains('usporne')) return;
  for (const stupen of ['husto1', 'husto2', 'husto3']) {
    if (vRiadku('#dni', '#casti', '.akcieZnacenia') && vRiadku('#skupiny', '#hustota', '.posuvnik')) return;
    e.classList.add(stupen);
  }
}
let boloSiroko = jeSiroko();
addEventListener('resize', () => { if (jeSiroko() !== boloSiroko) { boloSiroko = !boloSiroko; kresli(); } else zhusti(); });

function kresli(): void {
  const vratZameranie = zapamatajZameranie();
  document.querySelectorAll<HTMLElement>('#pohlady button').forEach((b) => b.setAttribute('aria-current', b.dataset.pohlad === volby.zobrazenie ? 'page' : 'false'));
  prepocitaj(); zabudniVahy();
  kresliDni(); kresliSkupiny(); kresliStitky();
  const y = scrollY, ibaObnova = nakreslene === podpis();
  const posunute = [...$('plocha').querySelectorAll(POSUVNE)].map((e) => [e.className, e.scrollLeft, e.scrollTop] as const);
  vymen($('casti')); vymen($('hustota'));
  const zvlastny = zvlastnyStav();
  rozlozVrch(); kresliRadar();
  const novy = zvlastny ?? POHLADY[volby.zobrazenie]();
  vymen($('plocha'), novy);
  nakreslene = podpis();
  ukazOznacene();
  novy.querySelectorAll(POSUVNE).forEach((e, i) => {
    const bolo = posunute[i];
    if (!bolo || bolo[0] !== e.className || !(ibaObnova || e.classList.contains('stlpce'))) return;
    if (bolo[1]) e.scrollLeft = bolo[1];
    if (bolo[2]) e.scrollTop = bolo[2];
  });
  scrollTo(scrollX, y);
  $('dni').hidden = volby.zobrazenie === 'teraz';
  $('o-ukazke').hidden = p.zdroj.vlastny || !!p.uvitanie;
  zhusti();
  vratZameranie();
}

let odlozene = 0;
function zmenText(t: string, pise = false): void {
  volby.text = t;
  if (pole.value !== t) pole.value = t;
  uloz();
  const bolo = p.dni, den = p.den;
  prepocitaj();
  if (!p.rozbor.prazdny) odidZDomu();
  if (p.den !== den) p.stred = p.den === 0 ? p.teraz : polnocDna(p.den) + 20.25 * 3_600_000;
  if (!p.dni && bolo) { p.den = 0; p.stred = p.teraz; }
  if (volby.zobrazenie === 'sosovka' && !p.rozbor.prazdny && p.zhody.size) {
    // Šošovka sa sama posunie tam, kde požiadavka niečo našla.
    const o = okno();
    const prve = p.relacie.filter((r) => p.zhody.has(r.id) && (p.den < 0 || r.do > p.teraz) && r.od < o.do).sort((a, b) => a.od - b.od)[0];
    if (prve && Math.abs(prve.od - p.stred) > 3 * 3_600_000) p.stred = Math.max(p.den === 0 ? p.teraz : 0, prve.od + 1_800_000);
  }
  clearTimeout(odlozene);
  if (obnovZhody()) { kresliDni(); kresliStitky(); kresliRadar(); return; }
  kresliDni(); kresliStitky(); kresliRadar();
  odlozene = setTimeout(kresli, pise ? 90 : 0) as unknown as number;
}

pole.value = volby.text;
if (innerWidth < 760) pole.placeholder = 'Na čo máš chuť?';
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
  if (v) otvorPohlad(v);
});
$('znak').addEventListener('click', () => { zmenText(''); otvorPohlad('domov'); scrollTo(0, 0); });
document.addEventListener('ziadaj', (e) => { zmenText((e as CustomEvent<string>).detail); scrollTo(0, 0); });
$('otvor-epg').addEventListener('click', () => mojeEpg(kresli));
$('otvor-zoznamy').addEventListener('click', () => mojeZoznamy(kresli));
$('otvor-vzhlad').addEventListener('click', () => vzhlad(pouziVzhlad));
document.addEventListener('prekresli', kresli);
document.addEventListener('click', (e) => {
  if (oznacKliknutim(e)) return;
  const kde = (e.target as HTMLElement).closest<HTMLElement>('[data-stanica]')?.dataset.stanica;
  if (kde) { document.querySelector<HTMLDialogElement>('#detail')?.close(); programStanice(kde, undefined, kresli); return; }
  if ((e.target as HTMLElement).closest('[data-skupina]')) { zvolSkupinu('vsetky'); scrollTo(0, 0); return; }
  const zhluk = (e.target as HTMLElement).closest<HTMLElement>('[data-zhluk]')?.dataset.zhluk;
  if (zhluk) { spolu(zhluk.split('\n').flatMap((x) => p.podlaId.get(x) ?? [])); return; }
  const id = (e.target as HTMLElement).closest<HTMLElement>('[data-relacia]')?.dataset.relacia;
  const r = id && p.podlaId.get(id);
  if (r) detail(r, kresli, zmenText).addEventListener('close', () => { if (document.activeElement === document.body) document.querySelector<HTMLElement>(`#plocha [data-relacia="${CSS.escape(r.id)}"]`)?.focus({ preventScroll: true }); });
});
document.addEventListener('keydown', (e) => {
  const pise = (e.target as HTMLElement).matches('input, textarea, select');
  if (pise || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
  if (je(e, KLAVESY.poziadavka)) { e.preventDefault(); pole.focus(); pole.select(); }
  const z = e.key === DOMOV ? 'domov' : ZOBRAZENIA[Number(e.key) - 1];
  if (z) otvorPohlad(z);
});
/** Divák práve píše, vyberá zo zoznamu alebo drží tlačidlo myši; prekreslenie by mu to vzalo spod ruky. */
const zaneprazdneny = () => !!document.querySelector('dialog[open], #plocha input:focus, #plocha select:focus, #plocha textarea:focus') || $('plocha').matches(':active');
/** Stav sťahovania číta z miestneho súboru. Keď sa zmenil, prepíše sa pri reláciách, na domovskej stránke aj v dlaždici. */
async function ukazStahovanie(): Promise<void> {
  if (!await obnovStahovanie()) return;
  if (volby.zobrazenie === 'domov' && !zaneprazdneny()) kresli(); else ukazOznacene();
}
/** Môj program z druhého programu platí hneď, ako sa v ňom zmení. Ostatné okná ostanú otvorené. */
const zosulad = () => { if (!document.hidden) void zosuladMoje(kresli); };
/** Pozreté a stiahnuté z druhého programu. Kým divák niečo píše alebo drží, prekreslí sa až pri najbližšej minúte. */
const zosuladStavy = () => { if (!document.hidden) void zosuladTituly().then((zmena) => { if (zmena && !zaneprazdneny()) kresli(); else if (zmena) ukazOznacene(); }); };
// Čas beží ďalej: raz za minútu, a len keď sa na stránku niekto pozerá. Zameraná relácia ostáva zameraná.
setInterval(() => {
  pouziSvetlo();
  if (document.hidden) return;
  void ukazStahovanie();
  if (zaneprazdneny()) return;
  const priTeraz = Math.abs(p.stred - p.teraz) < 120_000;
  p.teraz = Date.now();
  if (priTeraz && p.den === 0) p.stred = p.teraz;
  kresli();
}, 60_000);

/** Program si Večernica berie sama, divák nerobí nič. */
async function programStanic(): Promise<void> {
  if (TEST) { p.surovy = testovaciProgram(); pripravProgram(); kresli(); return; }
  await obnovMojeEpg(kresli).catch(() => false); // chybu ukáže okno Moje EPG
  if (!mameStranky() || staciMojeEpg()) { if (p.uvitanie) { p.uvitanie = ''; kresli(); } return; }
  const prvy = !p.zdroj.vlastny;
  if (prvy && p.uvitanie) { p.uvitanie = 'nacitava'; kresli(); }
  const mame = await obnovZoStranok(kresli).catch(() => false);
  if (mame) await doplnMesiac(kresli);
  else if (prvy && p.uvitanie) { p.uvitanie = 'zlyhalo'; kresli(); }
  else if (prvy) oznam('Program staníc sa nepodarilo načítať. Skontroluj internet, zatiaľ vidíš ukážku.');
}

// Hodiny idú presne, aj keď sa stránka práve neprekresľuje.
setInterval(() => { const e = document.getElementById('hodiny'), t = hhmm(Date.now()); if (e && e.textContent !== t) e.textContent = t; }, 5_000);

if (volby.zaciatok === 'domov') { volby.zobrazenie = 'domov'; volby.text = ''; pole.value = ''; }
document.addEventListener('nejde-ulozit', () => oznam('Nastavenia a zoznamy sa nedajú uložiť, asi je plný disk. Po zatvorení programu by sa stratili.'));
// Archív nesmie zmiznúť, keď systém uvoľňuje miesto na disku.
navigator.storage?.persist?.().catch(() => {});
zistiMedzery();
pouziVzhlad();
pouziTelevizor();
zapniOvladac();
zapniOznacovanie();
doplnIkony();
if (aplikacia && !TEST) p.uvitanie = 'nacitava';
pasTestu();
pripravProgram();
kresli();
void (async () => {
  await most.pripoj();
  await obnovStahovanie();
  // Počasie a maľby má iba mostík, prvé kreslenie o nich ešte nevedelo.
  if (most.malby.has(volby.tema)) { pouziVzhlad(); obnovIkony(); }
  if (most.pocasie || most.malby.size) kresli();
  if (most.vyber) {
    await nacitajTituly();
    setInterval(zosulad, 1000); setInterval(zosuladStavy, 5000); setInterval(() => { if (!document.hidden) void odovzdajOdporucania(); }, 20_000);
    for (const x of ['visibilitychange', 'tituly-zmenene']) document.addEventListener(x, zosuladStavy);
    addEventListener('focus', zosuladStavy);
    addEventListener('focus', zosulad); document.addEventListener('visibilitychange', zosulad); document.addEventListener('moje-zmenene', zosulad);
  }
  if (most.vymena) zapniVymenu((moje) => { if (moje || !zaneprazdneny()) kresli(); else ukazOznacene(); });
  const zoznamy = await trezor.nacitajZoznamy();
  if (zoznamy?.zoznamy?.length) { nastavZoznamy(zoznamy); kresli(); }
  await obnovProgram(kresli);
  await programStanic();
  // Program môže bežať celé dni: po polnoci si vezme nový deň, po výpadku to skúsi znova.
  setInterval(() => void programStanic(), 30 * 60_000);
})();
