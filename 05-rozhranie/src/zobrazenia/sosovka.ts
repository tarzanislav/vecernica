// SPDX-License-Identifier: Apache-2.0
import type { Relacia } from '../../../03-data/schema/program.ts';
import { hhmm, hodiny, naCas, naPolohu } from '../../../04-jadro/index.ts';
import type { Sosovka } from '../../../04-jadro/index.ts';
import { h, znacka } from '../prvky/html.ts';
import { jeChcene, jeVidene, popisPreCitacku } from '../prvky/spolocne.ts';
import { jeZhoda, okno, p, polnocDna, uloz, volby, vOkne } from '../stav.ts';

const MIN = 60_000;
const NARAZ = 40;
let pocet = NARAZ;

/** Celý deň na jednej obrazovke: okolo stredu detail, ďalej prehľad. */
export function sosovka(): HTMLElement {
  const o = okno();
  p.stred = Math.min(o.do, Math.max(o.od, p.stred));
  let sirka = 0;
  // Pri vypnutom priblížení je to klasická mriežka: stála mierka a posuvné okno okolo stredu.
  const s = (): Sosovka => {
    if (volby.sila > 0) return { ...o, stred: p.stred, sila: volby.sila };
    const rozsah = Math.min(o.do - o.od, Math.max(2, sirka / 210) * 60 * MIN);
    const od = Math.min(o.do - rozsah, Math.max(o.od, p.stred - rozsah * 0.3));
    return { od, do: od + rozsah, stred: p.stred, sila: 0 };
  };
  const bloky: { r: Relacia; e: HTMLElement }[] = [];
  const stlpiky: { od: number; do: number; e: HTMLElement }[] = [];

  const os = h('div', { class: 'os', role: 'slider', tabindex: 0, 'aria-label': 'Posun času, šípky doľava a doprava', 'aria-valuemin': 0, 'aria-valuemax': 1440 });
  const krivka = h('div', { class: 'krivka', 'aria-hidden': 'true' });
  const hlava = h('div', { class: 'hlava' }, krivka, os);
  const ciara = h('div', { class: 'ciara' });
  const riadky = h('div', { class: 'riadky' }, ciara);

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
    cojeto.textContent = p.rozbor.prazdny ? 'Hodnotené od 8,0' : 'Kedy ide, čo hľadáš';
    const pocty = new Array<number>(dielov).fill(0);
    for (const r of vsetky) {
      if (!(p.rozbor.prazdny ? (r.hodnotenie ?? 0) >= 8 : jeZhoda(r))) continue;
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
    const draha = h('div', { class: 'draha' });
    for (const r of vOkne(st.id, o)) {
      const ok = jeZhoda(r);
      if (!ok && volby.lenZhody) continue;
      const e = h('button', {
        class: `blok${ok ? '' : ' mimo'}${jeVidene(r) ? ' videne' : ''}${r.do <= p.teraz && p.den === 0 ? ' bolo' : ''}`, 'data-relacia': r.id, 'data-druh': r.druh,
        'aria-label': popisPreCitacku(r), tabindex: -1,
      }, h('b', {}, jeChcene(r) && h('em', { title: 'Chcem vidieť' }, '★ '), r.nazov), h('small', {}, znacka(r.druh), hhmm(r.od)));
      bloky.push({ r, e });
      draha.append(e);
    }
    riadky.append(h('div', { class: 'stanica' }, h('span', { class: 'meno', title: st.nazov }, st.nazov, h('small', {}, st.krajina ?? '')), draha));
  }

  const vklad = h('input', { type: 'range', id: 'sila', min: 0, max: 100, value: String(Math.round(volby.sila * 100)), 'aria-label': 'Priblíženie času' });
  const skoky = h('div', { class: 'skoky' });
  const skok = (nazov: string, t: number) => skoky.append(h('button', { class: 'tl', onclick: () => presun(t) }, nazov));
  if (p.den === 0) skok('Teraz', p.teraz);
  const zakl = p.den === 0 && new Date(p.teraz).getHours() >= 23 ? polnocDna(1) : polnocDna(p.den);
  for (const [n, m] of [['Ráno', 420], ['Poobede', 900], ['20:15', 1215], ['22:00', 1320]] as const) {
    const t = zakl + m * MIN;
    if (t > o.od && t < o.do) skok(n, t);
  }
  const typy = ([['Šošovka', 0.78], ['Klasická mriežka', 0]] as const).map(([n, sila]) =>
    h('button', { class: 'tl', 'data-sila': String(sila), onclick: () => { volby.sila = sila; vklad.value = String(sila * 100); uloz(); oznacTyp(); poloz(); } }, n));
  const oznacTyp = () => typy.forEach((t) => t.setAttribute('aria-pressed', String((volby.sila > 0) === (t.dataset.sila !== '0'))));
  oznacTyp();
  const plocha = h('section', { class: 'sosovka', 'aria-label': 'Prehľad staníc v čase' },
    h('div', { class: 'ovladanie' }, skoky, h('div', { class: 'volba' }, typy, h('label', { class: 'posuvnik' }, 'Priblíženie', vklad))), hlava, riadky,
    stanice.length > pocet && h('button', { class: 'tl viac', onclick: (e: Event) => { pocet += NARAZ; (e.target as HTMLElement).dispatchEvent(new CustomEvent('prekresli', { bubbles: true })); } }, `Ďalšie stanice (${stanice.length - pocet})`),
    !stanice.length && h('p', { class: 'prazdne' }, 'V tomto dni požiadavke nič nevyhovuje. Skús iný deň alebo zruš jeden zo štítkov.'));

  function poloz(): void {
    const l = s();
    sirka = os.clientWidth || sirka;
    if (!sirka) return;
    for (const { r, e } of bloky) {
      const mimo = r.do <= l.od || r.od >= l.do;
      if (e.hidden !== mimo) e.hidden = mimo;
      if (mimo) continue;
      const a = naPolohu(l, r.od) * sirka, b = naPolohu(l, r.do) * sirka, w = Math.max(1, b - a - 2);
      e.style.left = `${a}px`; e.style.width = `${w}px`;
      e.dataset.sirka = w < 26 ? '0' : w < 74 ? '1' : '2';
    }
    for (const x of stlpiky) {
      x.e.hidden = x.do <= l.od || x.od >= l.do;
      const a = naPolohu(l, x.od) * sirka;
      x.e.style.left = `${a}px`; x.e.style.width = `${Math.max(1, naPolohu(l, x.do) * sirka - a - 1)}px`;
    }
    os.textContent = '';
    for (const t of hodiny(l, sirka)) {
      const x = naPolohu(l, t) * sirka;
      if (x > 14 && x < sirka - 14) os.append(h('span', { style: `left:${x}px` }, hhmm(t)));
    }
    const vidno = p.teraz > l.od && p.teraz < l.do;
    ciara.hidden = !vidno;
    ciara.style.setProperty('--x', String(naPolohu(l, p.teraz)));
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

  vklad.addEventListener('input', () => { volby.sila = Number(vklad.value) / 100; uloz(); oznacTyp(); poloz(); });
  let tah: { x: number; stred: number; pohol: boolean } | null = null;
  hlava.addEventListener('pointerdown', (e) => { tah = { x: e.clientX, stred: p.stred, pohol: false }; hlava.setPointerCapture(e.pointerId); });
  hlava.addEventListener('pointermove', (e) => {
    if (!tah) return;
    const d = e.clientX - tah.x;
    if (Math.abs(d) > 4) tah.pohol = true;
    if (!tah.pohol) return;
    p.stred = Math.min(o.do, Math.max(o.od, tah.stred - d * (volby.sila > 0 ? 55_000 : (60 * MIN) / 210)));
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
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); presun(p.stred + (e.key === 'ArrowLeft' ? -60 : 60) * MIN); }
    if (e.key === 'ArrowDown') { e.preventDefault(); zameraj(0, p.stred); }
  });

  // Ovládanie šípkami a OK, rovnako ako diaľkovým ovládačom.
  const drahy = () => [...riadky.querySelectorAll<HTMLElement>('.draha')];
  const podla = new Map(bloky.map((b) => [b.e, b.r]));
  function zameraj(i: number, t: number): void {
    const d = drahy()[i];
    if (!d) { if (i < 0) os.focus(); else plocha.querySelector<HTMLElement>('.viac')?.focus(); return; }
    const v = [...d.children] as HTMLElement[];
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
    if (e.key === 'ArrowRight') { e.preventDefault(); (b.nextElementSibling as HTMLElement | null)?.focus(); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); (b.previousElementSibling as HTMLElement | null)?.focus(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); zameraj(i + 1, Math.max(r.od, Math.min(p.stred, r.do - 1))); }
    if (e.key === 'ArrowUp') { e.preventDefault(); zameraj(i - 1, Math.max(r.od, Math.min(p.stred, r.do - 1))); }
  });

  // Pri písaní sa mriežka nestavia nanovo, zmení sa iba krivka a stred.
  plocha.addEventListener('zhody', () => { kresliKrivku(); poloz(); });
  const ro = new ResizeObserver(poloz);
  ro.observe(os);
  return plocha;
}
