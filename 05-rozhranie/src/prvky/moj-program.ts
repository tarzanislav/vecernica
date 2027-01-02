// SPDX-License-Identifier: Apache-2.0
import type { Stanica } from '../../../03-data/schema/program.ts';
import { hladkaj, preusporiadaj } from '../../../04-jadro/index.ts';
import { p, uloz, volby, vratMoje, vyberSkupinu, vyberStanice, zmenilMoje } from '../stav.ts';
import { chybaZosuladenia } from '../zosuladenie.ts';
import { h, vymen } from './html.ts';
import { prazdnyStav } from './kresba.ts';
import { okno } from './okna.ts';

/** Skupiny v okne výberu, v takom poradí, v akom ich divák najskôr hľadá. */
const CASTI: [string, (s: Stanica) => boolean][] = [
  ['Slovenské', (s) => s.krajina === 'SK'], ['České', (s) => s.krajina === 'CZ'], ['Medzinárodné v našom jazyku', (s) => s.poradie === 1],
  ['Poľské a maďarské', (s) => s.poradie === 2], ['Ďalšie zahraničné', (s) => s.poradie === 3], ['Ostatné', () => true],
];

/**
 * Môj TV program: divák zaškrtne stanice, ktoré chce mať hneď po otvorení, a zoradí si ich.
 * Každá zmena platí okamžite, nič sa nepotvrdzuje.
 */
export function mojProgram(zmena: () => void): void {
  const vybrane = h('ol', { class: 'vybrane', 'aria-label': 'Vybrané stanice v poradí' });
  const nadpis = h('h3', {}), prazdne = h('div', {}), dalsie = h('div', {});
  const zoznam = h('div', { class: 'vyber' });
  const hladanie = h('input', { id: 'moj-hladaj', type: 'search', placeholder: 'Nájsť stanicu', 'aria-label': 'Nájsť stanicu' });
  const nazov = (id: string) => volby.upravy[id]?.nazov ?? p.surovy.stanice.find((s) => s.id === id)?.nazov;
  /** Vybrané stanice, ktoré súčasný program naozaj má. */
  const moje = () => volby.oblubene.filter((id) => nazov(id) !== undefined);

  const vyber = (ids: string[], ano: boolean) => {
    vyberStanice(ids, ano);
    p.zacniMojim = true;
    if (ano) volby.skupina = 'oblubene';
    uloz(); vyberSkupinu(); zmena(); kresli();
  };
  /** Presunie stanicu na iné miesto medzi viditeľnými; tie, čo práve chýbajú, ostanú na svojom mieste. */
  const presun = (id: string, kam: number) => {
    const v = moje(), i = v.indexOf(id);
    if (i < 0 || kam < 0 || kam >= v.length || kam === i) return false;
    v.splice(kam, 0, ...v.splice(i, 1));
    volby.oblubene = preusporiadaj(volby.oblubene, v);
    zmenilMoje(); uloz(); vyberSkupinu(); zmena(); kresliVybrane();
    return true;
  };

  function kresliVybrane(): void {
    const v = moje();
    vymen(nadpis, v.length ? `Na prvej stránke (${v.length})` : 'Na prvej stránke zatiaľ nič nie je');
    vymen(prazdne, !v.length && prazdnyStav('Zaškrtni stanice, ktoré chceš mať hneď po otvorení.', 'vyber-si-stanice'));
    const zamerane = document.activeElement?.id ?? '';
    vymen(vybrane, v.map((id, i) => {
      const k = `moj-${i}`, meno = nazov(id)!;
      const rukovat = h('span', { class: 'rukovat', 'aria-hidden': 'true', title: 'Potiahni na iné miesto' }, '⠿');
      const riadok = h('li', { 'data-id': id }, rukovat, h('span', {}, meno),
        h('button', { class: 'tl', id: `${k}-hore`, disabled: i === 0, 'aria-label': `${meno} vyššie`, onclick: () => { if (presun(id, i - 1)) document.getElementById(`moj-${i - 1}-hore`)?.focus(); } }, '↑'),
        h('button', { class: 'tl', id: `${k}-dole`, disabled: i === v.length - 1, 'aria-label': `${meno} nižšie`, onclick: () => { if (presun(id, i + 1)) document.getElementById(`moj-${i + 1}-dole`)?.focus(); } }, '↓'),
        h('button', { class: 'tl', 'aria-label': `Odobrať ${meno}`, onclick: () => vyber([id], false) }, '×'));
      rukovat.addEventListener('pointerdown', (e) => tahaj(e, riadok));
      return riadok;
    }));
    const chybaju = volby.oblubene.filter((id) => nazov(id) === undefined && volby.nazvyMojich[id]).map((id) => volby.nazvyMojich[id]), predtym = volby.mojePredtym.oblubene.length;
    vymen(dalsie, chybaju.length > 0 && h('p', { class: 'pozn' }, `Na svojom mieste čakajú stanice, ktoré tu teraz program nemajú: ${chybaju.join(', ')}.`),
      chybaZosuladenia && h('p', { class: 'pozn' }, `Zoznam z druhého programu sa nedá prečítať. ${chybaZosuladenia}`),
      predtym > 0 && h('button', { class: 'odkaz', onclick: () => { vratMoje(); zmena(); kresli(); } }, `Vrátiť predošlý zoznam (${predtym})`));
    if (zamerane.startsWith('moj-') && !document.activeElement?.closest('#moj-program')) document.getElementById(zamerane)?.focus({ preventScroll: true });
  }

  /** Ťahanie prstom aj myšou: riadok sa počas neho presúva v zozname, poradie sa uloží po pustení. */
  function tahaj(e: PointerEvent, riadok: HTMLElement): void {
    e.preventDefault();
    const rukovat = e.currentTarget as HTMLElement;
    rukovat.setPointerCapture(e.pointerId);
    riadok.classList.add('taha');
    const pohyb = (x: PointerEvent) => {
      const ostatne = [...vybrane.children].filter((r) => r !== riadok) as HTMLElement[];
      const pred = ostatne.find((r) => { const b = r.getBoundingClientRect(); return x.clientY < b.top + b.height / 2; });
      if (pred ? riadok.nextElementSibling !== pred : riadok.nextElementSibling) { vybrane.insertBefore(riadok, pred ?? null); rukovat.setPointerCapture(x.pointerId); }
      const okraj = vybrane.getBoundingClientRect();
      if (x.clientY < okraj.top + 30) vybrane.scrollTop -= 12; else if (x.clientY > okraj.bottom - 30) vybrane.scrollTop += 12;
    };
    const koniec = () => {
      rukovat.removeEventListener('pointermove', pohyb);
      riadok.classList.remove('taha');
      if (!presun(riadok.dataset.id!, [...vybrane.children].indexOf(riadok))) kresliVybrane();
    };
    rukovat.addEventListener('pointermove', pohyb);
    rukovat.addEventListener('pointerup', koniec, { once: true });
    rukovat.addEventListener('pointercancel', koniec, { once: true });
  }

  function kresliZoznam(): void {
    const q = hladkaj(hladanie.value).trim(), mam = new Set(volby.oblubene), zamerane = document.activeElement?.id ?? '';
    const otvorene = new Map([...zoznam.querySelectorAll('details')].map((x) => [x.dataset.cast, x.open]));
    const casti = CASTI.map(([n]) => [n, [] as Stanica[]] as const);
    for (const s of p.surovy.stanice) if (!q || hladkaj(`${volby.upravy[s.id]?.nazov ?? ''} ${s.nazov}`).includes(q)) casti[CASTI.findIndex(([, patri]) => patri(s))][1].push(s);
    vymen(zoznam, casti.map(([n, z]) => {
      if (!z.length) return null;
      const vsetky = z.every((s) => mam.has(s.id)), pocet = z.filter((s) => mam.has(s.id)).length;
      return h('details', { open: !!q || (otvorene.get(n) ?? (n !== 'Ostatné' || casti.every(([m, x]) => m === 'Ostatné' || !x.length))), 'data-cast': n },
        h('summary', {}, n, h('small', {}, ` ${pocet} z ${z.length}`)),
        !q && h('button', { class: 'odkaz', onclick: () => vyber(z.map((s) => s.id), !vsetky) }, vsetky ? 'Zrušiť všetky' : 'Vybrať všetky'),
        h('div', { class: 'mriezka' }, z.map((s) => h('label', {}, h('input', { type: 'checkbox', id: `moj-st-${s.id}`, checked: mam.has(s.id), onchange: (e: Event) => vyber([s.id], (e.target as HTMLInputElement).checked) }), volby.upravy[s.id]?.nazov ?? s.nazov))));
    }), !casti.some(([, z]) => z.length) && h('p', { class: 'pozn' }, 'Takú stanicu program nemá.'));
    if (zamerane) document.getElementById(zamerane)?.focus({ preventScroll: true });
  }
  const kresli = () => { kresliVybrane(); kresliZoznam(); };
  hladanie.addEventListener('input', kresliZoznam);

  const d = okno('moj-program', 'Môj TV program', h('h2', {}, 'Môj TV program'),
    h('p', {}, 'Zaškrtni stanice, ktoré chceš mať hneď po otvorení. Ostatné nájdeš vždy pod tlačidlom Všetky.'),
    h('div', { class: 'dvaStlpce' }, h('section', {}, hladanie, zoznam), h('section', {}, nadpis, prazdne, vybrane, dalsie)),
    h('div', { class: 'volba' }, h('button', { class: 'tl hlavne', onclick: () => d.close() }, 'Hotovo')));
  kresli();
  document.addEventListener('moje-prevzate', kresli);
  d.addEventListener('close', () => document.removeEventListener('moje-prevzate', kresli));
  // Na dotykovej obrazovke by zameranie hneď vysunulo klávesnicu.
  if (matchMedia('(pointer: fine)').matches) hladanie.focus({ preventScroll: true });
}
