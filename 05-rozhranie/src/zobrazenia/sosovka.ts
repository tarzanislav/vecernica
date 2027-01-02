// SPDX-License-Identifier: Apache-2.0
import type { Relacia } from '../../../03-data/schema/program.ts';
import { bezPodtitulu, hhmm, hodiny, naCas, naPolohu, zviaz } from '../../../04-jadro/index.ts';
import type { Sosovka, Vaha } from '../../../04-jadro/index.ts';
import { POSUN_OSI } from '../klavesy.ts';
import { HRANICE, SPOJ } from '../miery.ts';
import { h, znacka } from '../prvky/html.ts';
import { prazdnyStav } from '../prvky/kresba.ts';
import { jeChcene, jeVidene, menoStanice, popisPreCitacku, udaje, vaha } from '../prvky/spolocne.ts';
import { jeZhoda, okno, p, polnocDna, uloz, volby, vOkne } from '../stav.ts';
import { znakOznacenia } from '../vyber.ts';
import { inde, uvod } from './uvod.ts';

const MIN = 60_000;
const NARAZ = 40;
let pocet = NARAZ;

interface Blok { r: Relacia; e: HTMLElement; nazov: Text; cas: Text; dalej: Text; v: Vaha; a: number; w: number }
const stupen = (w: number) => String(HRANICE.filter((x) => w >= x).length);

const zaCasom = (r: Relacia) => udaje(r).map((x) => ` · ${x}`).join('');

/** Celý deň na jednej obrazovke: okolo stredu detail, ďalej prehľad. */
export function sosovka(): HTMLElement {
  const o = okno();
  p.stred = Math.min(o.do, Math.max(o.od, p.stred));
  let sirka = 0;
  /** Bez voľby diváka sa vyberie toľko hodín, aby hodina mala aspoň asi 160 bodov. */
  const hodin = () => volby.hodin || (sirka / 160 >= 6 ? 6 : sirka / 160 >= 4 ? 4 : 2);
  // Pri vypnutom priblížení je to klasická mriežka: stála mierka a posuvné okno okolo stredu.
  const s = (): Sosovka => {
    if (volby.sila > 0) return { ...o, stred: p.stred, sila: volby.sila };
    const rozsah = Math.min(o.do - o.od, hodin() * 60 * MIN);
    const od = Math.min(o.do - rozsah, Math.max(o.od, p.stred - rozsah * 0.3));
    return { od, do: od + rozsah, stred: p.stred, sila: 0 };
  };
  const bloky: Blok[] = [], rady: Blok[][] = [];
  const pasma: { od: number; do: number; e: HTMLElement }[] = [];
  const stlpiky: { od: number; do: number; e: HTMLElement }[] = [];

  const os = h('div', { class: 'os', role: 'slider', tabindex: 0, 'aria-label': 'Posun času, šípky doľava a doprava', 'aria-valuemin': 0, 'aria-valuemax': 1440 });
  const krivka = h('div', { class: 'krivka', 'aria-hidden': 'true' });
  const hlava = h('div', { class: 'hlava' }, krivka, os);
  const ciara = h('div', { class: 'ciara' }), pasy = h('div', { class: 'pasy', 'aria-hidden': 'true' });
  const riadky = h('div', { class: 'riadky' }, pasy, ciara);
  for (let t = polnocDna(p.den); t < o.do; t += 2 * 60 * MIN) { if (new Date(t).getHours() < 5) continue; const e = h('i', {}); pasma.push({ od: t, do: t + 60 * MIN, e }); pasy.append(e); }
  // Noc od polnoci do piatej je o stupeň tichšia, večer sa tak nezleje s ránom.
  for (const d of [p.den, p.den + 1]) { const e = h('i', { class: 'noc' }); pasma.push({ od: polnocDna(d), do: polnocDna(d) + 5 * 60 * MIN, e }); pasy.append(e); }

  // Krivka večera: koľko vyhovujúcich relácií beží v danej polhodine.
  const cojeto = h('span', { class: 'coje' });
  hlava.prepend(cojeto);
  const vsetky = p.stanice.flatMap((st) => vOkne(st.id, o));
  const dielov = Math.ceil((o.do - o.od) / (30 * MIN));
  for (let i = 0; i < dielov; i++) {
    const e = h('i', {});
    stlpiky.push({ od: o.od + i * 30 * MIN, do: o.od + (i + 1) * 30 * MIN, e });
    krivka.append(e);
  }
  const kresliKrivku = () => {
    // Bez požiadavky by krivka iba zaberala miesto.
    hlava.classList.toggle('bezKrivky', p.rozbor.prazdny);
    if (p.rozbor.prazdny) return;
    cojeto.textContent = 'Kedy ide, čo hľadáš';
    const pocty = new Array<number>(dielov).fill(0);
    for (const r of vsetky) {
      if (!jeZhoda(r)) continue;
      const od = Math.max(0, Math.floor((r.od - o.od) / (30 * MIN))), doo = Math.min(dielov, Math.ceil((r.do - o.od) / (30 * MIN)));
      for (let i = od; i < doo; i++) pocty[i]++;
    }
    const max = Math.max(1, ...pocty);
    pocty.forEach((n, i) => { stlpiky[i].e.style.height = `${n ? 12 + (n / max) * 88 : 0}%`; });
  };
  kresliKrivku();

  let stanice = p.stanice;
  if (volby.lenZhody && !p.rozbor.prazdny) stanice = stanice.filter((st) => vOkne(st.id, o).some(jeZhoda));
  for (const st of stanice.slice(0, pocet)) {
    const draha = h('div', { class: 'draha' }), rad: Blok[] = [];
    for (const r of vOkne(st.id, o)) {
      const ok = jeZhoda(r);
      if (!ok && volby.lenZhody) continue;
      const v = vaha(r), nazov = new Text(zviaz(r.nazov)), cas = new Text(hhmm(r.od)), dalej = new Text(zaCasom(r));
      const e = h('button', {
        class: `blok v${v}${ok ? '' : ' mimo'}${jeVidene(r) ? ' videne' : ''}${r.do <= p.teraz && p.den === 0 ? ' bolo' : ''}`, 'data-relacia': r.id, 'data-druh': r.druh,
        'aria-label': popisPreCitacku(r), tabindex: -1,
      }, h('b', {}, jeChcene(r) && h('em', { title: 'Chcem vidieť' }, '★ '), nazov), h('small', {}, znacka(r.druh), cas, h('i', {}, dalej)));
      rad.push({ r, e, nazov, cas, dalej, v, a: 0, w: 0 });
      draha.append(e);
    }
    if (!draha.firstChild) draha.append(h('span', { class: 'bezProgramu' }, volby.lenZhody && !p.rozbor.prazdny ? 'Nič nevyhovuje' : 'Na tento deň nemáme program'));
    bloky.push(...rad); rady.push(rad);
    riadky.append(h('div', { class: 'stanica' }, menoStanice(st, 'meno'), draha));
  }

  const skoky = h('div', { class: 'skoky' });
  const skok = (nazov: string, t: number) => skoky.append(h('button', { class: 'tl', onclick: () => presun(t) }, nazov));
  if (p.den === 0) skok('Teraz', p.teraz);
  const zakl = p.den === 0 && new Date(p.teraz).getHours() >= 23 ? polnocDna(1) : polnocDna(p.den);
  for (const [n, m] of [['Ráno', 420], ['Poobede', 900], ['20:15', 1215], ['22:00', 1320]] as const) {
    const t = zakl + m * MIN;
    if (t > o.od && t < o.do) skok(n, t);
  }
  // Koľko času je naraz na obrazovke. Celý deň je šošovka: okolo zvoleného času podrobne, ďalej prehľadovo.
  const typy = ([['2 hodiny', 2], ['4 hodiny', 4], ['6 hodín', 6], ['Celý deň', 0]] as const).map(([n, kolko]) =>
    h('button', { class: 'tl', 'data-hodin': String(kolko), onclick: () => { volby.sila = kolko ? 0 : 0.78; if (kolko) volby.hodin = kolko; uloz(); poloz(); } }, n));
  const oznacTyp = () => typy.forEach((t) => t.setAttribute('aria-pressed', String(t.dataset.hodin === String(volby.sila > 0 ? 0 : hodin()))));
  const plocha = h('section', { class: 'sosovka', 'aria-label': 'Prehľad staníc v čase' },
    h('div', { class: 'ovladanie' }, skoky, h('div', { class: 'volba', role: 'group', 'aria-label': 'Koľko času vidno naraz' }, typy)), volby.plagatyPrehlad && uvod(), hlava, riadky,
    stanice.length > pocet && h('button', { class: 'tl viac', onclick: (e: Event) => { pocet += NARAZ; (e.target as HTMLElement).dispatchEvent(new CustomEvent('prekresli', { bubbles: true })); } }, `Ďalšie stanice (${stanice.length - pocet})`),
    !stanice.length && prazdnyStav('V tomto dni požiadavke nič nevyhovuje. Skús iný deň alebo zruš jeden zo štítkov.'), inde());

  /** Drobnosti vedľa seba sa spoja, ak by samy ostali bez názvu. Práve bežiace a hľadané ostáva vždy samostatné. */
  const samo = (b: Blok) => b.w >= SPOJ[b.v] || (b.r.od <= p.teraz && p.teraz < b.r.do) || (!p.rozbor.prazdny && jeZhoda(b.r));
  const spojitelne = (x: Blok, y: Blok) => !samo(x) && !samo(y) && y.a - x.a - x.w < 6 && ((x.v < 2 && y.v < 2) || x.r.druh === y.r.druh || (x.v < 3 && y.v < 3 && x.w < 40 && y.w < 40));
  function umiestni(z: Blok[]): void {
    const b = z[0], e = b.e, posledny = z[z.length - 1], w = posledny.a + posledny.w - b.a;
    e.hidden = false;
    e.style.left = `${b.a}px`; e.style.width = `${w}px`;
    e.dataset.sirka = stupen(w);
    const kluc = z.length > 1 ? z.map((x) => x.r.id).join('\n') : '';
    znakOznacenia(e, z.map((x) => x.r));
    e.classList.toggle('zmes', z.some((x) => x.r.druh !== b.r.druh));
    // Čiara „teraz“ ide v bežiacom políčku pod textom, mimo políčok ju kreslí spoločná čiara za nimi.
    const ide = b.r.od <= p.teraz && p.teraz < posledny.r.do;
    e.classList.toggle('ide', ide);
    if (ide) e.style.setProperty('--tx', `${(naPolohu(s(), p.teraz) * sirka - b.a).toFixed(1)}px`);
    e.classList.toggle('tesny', !kluc && b.r.nazov.length * (b.v === 3 ? 9.2 : 8.2) > w - 20);
    if (!kluc) {
      const n = zviaz(w < HRANICE[2] && b.r.druh !== 'sport' ? bezPodtitulu(b.r.nazov) : b.r.nazov);
      if (b.nazov.data !== n) b.nazov.data = n;
    }
    if ((e.dataset.zhluk ?? '') !== kluc) {
      if (kluc) e.dataset.zhluk = kluc; else delete e.dataset.zhluk;
      e.setAttribute('aria-label', kluc ? `Spolu ${z.length}: ${z.map((x) => popisPreCitacku(x.r)).join('; ')}` : popisPreCitacku(b.r));
      if (kluc) b.nazov.data = [...new Set(z.map((x) => zviaz(x.r.nazov)))].join(' · ');
      b.cas.data = kluc ? `${hhmm(b.r.od)} a ešte ${z.length - 1}` : hhmm(b.r.od);
      b.dalej.data = kluc ? '' : zaCasom(b.r);
    }
    for (let i = 1; i < z.length; i++) z[i].e.hidden = true;
  }

  function poloz(): void {
    sirka = os.clientWidth || sirka;
    if (!sirka) return;
    oznacTyp();
    const l = s();
    for (const rad of rady) {
      const vidno = rad.filter((b) => {
        const mimo = b.r.do <= l.od || b.r.od >= l.do;
        if (mimo) { if (!b.e.hidden) b.e.hidden = true; return false; }
        b.a = naPolohu(l, b.r.od) * sirka; b.w = Math.max(1, naPolohu(l, b.r.do) * sirka - b.a - 2);
        return true;
      });
      for (let i = 0; i < vidno.length;) {
        let j = i + 1;
        while (j < vidno.length && spojitelne(vidno[j - 1], vidno[j])) j++;
        umiestni(vidno.slice(i, j));
        i = j;
      }
    }
    for (const { od, do: koniec, e } of pasma) {
      const a = Math.max(0, naPolohu(l, od) * sirka), b = Math.min(sirka, naPolohu(l, koniec) * sirka);
      e.hidden = koniec <= l.od || od >= l.do;
      e.style.left = `${a}px`; e.style.width = `${Math.max(0, b - a)}px`;
    }
    for (const x of stlpiky) {
      x.e.hidden = x.do <= l.od || x.od >= l.do;
      const a = naPolohu(l, x.od) * sirka;
      x.e.style.left = `${a}px`; x.e.style.width = `${Math.max(1, naPolohu(l, x.do) * sirka - a - 1)}px`;
    }
    os.textContent = '';
    for (const t of hodiny(l, sirka)) {
      const x = naPolohu(l, t) * sirka;
      if (x > 14 && x < sirka - 14 && !(p.teraz > l.od && p.teraz < l.do && Math.abs(naPolohu(l, p.teraz) * sirka - x) < 52)) os.append(h('span', { style: `left:${x}px` }, hhmm(t)));
    }
    const vidno = p.teraz > l.od && p.teraz < l.do;
    ciara.hidden = !vidno;
    ciara.style.setProperty('--x', String(naPolohu(l, p.teraz)));
    if (vidno) os.append(h('b', { style: `left:${naPolohu(l, p.teraz) * sirka}px` }, hhmm(p.teraz)));
    os.setAttribute('aria-valuenow', String(Math.round((p.stred - o.od) / MIN)));
    os.setAttribute('aria-valuetext', hhmm(p.stred));
  }

  let beh = 0;
  const pokoj = matchMedia('(prefers-reduced-motion: reduce)');
  function presun(ciel: number): void {
    ciel = Math.min(o.do - 30 * MIN, Math.max(o.od + 30 * MIN, ciel));
    cancelAnimationFrame(beh);
    if (pokoj.matches) { p.stred = ciel; poloz(); return; }
    const zac = p.stred, t0 = performance.now();
    const krok = (t: number) => {
      const k = Math.min(1, (t - t0) / 320);
      p.stred = zac + (ciel - zac) * (1 - (1 - k) ** 3);
      poloz();
      if (k < 1) beh = requestAnimationFrame(krok);
    };
    beh = requestAnimationFrame(krok);
  }

  let tah: { x: number; stred: number; pohol: boolean } | null = null;
  hlava.addEventListener('pointerdown', (e) => { tah = { x: e.clientX, stred: p.stred, pohol: false }; hlava.setPointerCapture(e.pointerId); });
  hlava.addEventListener('pointermove', (e) => {
    if (!tah) return;
    const d = e.clientX - tah.x;
    if (Math.abs(d) > 4) tah.pohol = true;
    if (!tah.pohol) return;
    p.stred = Math.min(o.do, Math.max(o.od, tah.stred - d * (volby.sila > 0 ? 55_000 : (hodin() * 60 * MIN) / (sirka || 1))));
    poloz();
  });
  hlava.addEventListener('pointerup', (e) => {
    if (tah && !tah.pohol) { const b = os.getBoundingClientRect(); presun(naCas(s(), (e.clientX - b.left) / b.width)); }
    tah = null;
  });
  plocha.addEventListener('wheel', (e) => {
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
    if (!d) return;
    e.preventDefault();
    p.stred = Math.min(o.do, Math.max(o.od, p.stred + d * 25_000));
    poloz();
  }, { passive: false });
  hlava.addEventListener('pointercancel', () => { tah = null; });
  os.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); presun(p.stred + (e.key === 'ArrowLeft' ? -POSUN_OSI : POSUN_OSI) * MIN); }
    if (e.key === 'ArrowDown') { e.preventDefault(); zameraj(0, p.stred); }
  });

  // Ovládanie šípkami a OK, rovnako ako diaľkovým ovládačom.
  const drahy = () => [...riadky.querySelectorAll<HTMLElement>('.draha')];
  const podla = new Map(bloky.map((b) => [b.e, b.r]));
  /** Susedné políčko; spojené drobnosti sa preskočia, za okrajom sa posunie čas. */
  function sused(e: HTMLElement, smer: 1 | -1): void {
    const rad = rady.find((x) => x.some((b) => b.e === e))!;
    const vZhluku = new Set((e.dataset.zhluk ?? '').split('\n'));
    let i = rad.findIndex((b) => b.e === e) + smer;
    while (rad[i] && (vZhluku.has(rad[i].r.id) || (rad[i].e.hidden && !mimoOkna(rad[i].r)))) i += smer;
    const ciel = rad[i];
    if (!ciel) return;
    if (ciel.e.hidden) { p.stred = (ciel.r.od + ciel.r.do) / 2; poloz(); }
    (ciel.e.hidden ? rad.find((b) => b.e.dataset.zhluk?.split('\n').includes(ciel.r.id)) ?? { e } : ciel).e.focus();
  }
  const mimoOkna = (r: Relacia) => { const l = s(); return r.do <= l.od || r.od >= l.do; };
  function zameraj(i: number, t: number): void {
    const d = drahy()[i];
    if (!d) { if (i < 0) os.focus(); else plocha.querySelector<HTMLElement>('.viac')?.focus(); return; }
    const v = ([...d.children] as HTMLElement[]).filter((x) => !x.hidden && podla.has(x));
    const e = v.find((x) => { const r = podla.get(x)!; return r.od <= t && t < r.do; })
      ?? v.sort((a, b) => Math.abs(podla.get(a)!.od - t) - Math.abs(podla.get(b)!.od - t))[0];
    if (!e) { zameraj(i + 1, t); return; }
    e.focus({ preventScroll: false });
  }
  riadky.addEventListener('focusin', (e) => {
    const r = podla.get(e.target as HTMLElement);
    if (r && Number((e.target as HTMLElement).dataset.sirka) < 2) presun((r.od + r.do) / 2);
  });
  riadky.addEventListener('keydown', (e) => {
    const b = e.target as HTMLElement;
    const r = podla.get(b);
    if (!r) return;
    const i = drahy().indexOf(b.parentElement!);
    if (e.key === 'ArrowRight') { e.preventDefault(); sused(b, 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); sused(b, -1); }
    if (e.key === 'ArrowDown') { e.preventDefault(); zameraj(i + 1, Math.max(r.od, Math.min(p.stred, r.do - 1))); }
    if (e.key === 'ArrowUp') { e.preventDefault(); zameraj(i - 1, Math.max(r.od, Math.min(p.stred, r.do - 1))); }
  });

  // Pri písaní sa mriežka nestavia nanovo, zmení sa iba krivka a stred.
  plocha.addEventListener('zhody', () => { kresliKrivku(); poloz(); });
  const ro = new ResizeObserver(poloz);
  ro.observe(os);
  return plocha;
}
