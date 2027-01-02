// SPDX-License-Identifier: Apache-2.0
import { najblizsi } from '../../04-jadro/index.ts';
import type { Smer } from '../../04-jadro/index.ts';
import { je, KLAVESY, SMERY } from './klavesy.ts';
import { volby } from './stav.ts';

/**
 * Diaľkový ovládač: šípky idú na najbližší prvok v danom smere, OK ho
 * otvorí a Späť zavrie okno alebo vráti na ponuku zobrazení. Rovnaké pravidlo
 * platí vo všetkých zobrazeniach aj oknách. Časová šošovka má vlastný pohyb.
 */
const PRVKY = 'button, a[href], input, select, textarea, summary, [tabindex="0"]';

export const jeTelevizor = (): boolean => volby.tv === 'ano' || (volby.tv === 'auto' && /\bTizen\b|Web0S|SMART-?TV|GoogleTV|Android TV|\bAFT[A-Z]|BRAVIA|HbbTV|AppleTV/i.test(navigator.userAgent) && !/Mobile/.test(navigator.userAgent));
export function pouziTelevizor(): void {
  // toggleAttribute v najstarších televízoroch chýba
  if (jeTelevizor()) document.documentElement.setAttribute('data-tv', ''); else document.documentElement.removeAttribute('data-tv');
}

const obdlznik = (r: DOMRect) => ({ x: r.left, y: r.top, sirka: r.width, vyska: r.height });
function susedny(od: HTMLElement, smer: Smer, medzi: Iterable<HTMLElement>): HTMLElement | undefined {
  const v = [...medzi].filter((e) => e !== od && !(e as HTMLButtonElement).disabled && (e.tabIndex >= 0 || e.matches('button')));
  return v[najblizsi(obdlznik(od.getBoundingClientRect()), smer, v.map((e) => obdlznik(e.getBoundingClientRect())))];
}

/** Zameranie rovno do programu, aby sa k nemu nemuselo klikať cez celé ovládanie. */
export function doProgramu(): void {
  const os = document.querySelector<HTMLElement>('#plocha .os');
  if (os) { os.focus({ preventScroll: true }); os.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })); return; }
  document.querySelector<HTMLElement>('#plocha [data-relacia]')?.focus();
}

function chodNa(ciel: HTMLElement): void {
  ciel.focus({ preventScroll: true });
  ciel.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/** Aj na klávesnici idú šípky v Stĺpcoch z relácie na reláciu, rovnako ako v Prehľade. Kým nie je zameraná žiadna, posúvajú tabuľku. */
function sipkyVStlpcoch(e: KeyboardEvent): void {
  const smer = SMERY[e.key], a = document.activeElement, tabulka = a?.closest('.stlpce');
  if (!smer || !tabulka || a === tabulka) return;
  const ciel = susedny(a as HTMLElement, smer, tabulka.querySelectorAll<HTMLElement>('button'));
  if (ciel) { e.preventDefault(); chodNa(ciel); }
}

export function zapniOvladac(): void {
  document.getElementById('pohlady')!.addEventListener('click', () => { if (jeTelevizor()) requestAnimationFrame(doProgramu); });
  if (jeTelevizor()) requestAnimationFrame(doProgramu);
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
    if (!jeTelevizor()) { sipkyVStlpcoch(e); return; }
    const dialog = document.querySelector<HTMLDialogElement>('dialog[open]');
    const a = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    if (je(e, KLAVESY.spat)) {
      const karta = document.querySelector<HTMLElement>('#pohlady [aria-current=page]');
      if (dialog) { e.preventDefault(); dialog.close(); } else if (a !== karta) { e.preventDefault(); karta?.focus(); scrollTo(0, 0); }
      return;
    }
    const smer = SMERY[e.key];
    if (!smer) return;
    const vodorovne = smer === 'vlavo' || smer === 'vpravo';
    if (a instanceof HTMLTextAreaElement || (a instanceof HTMLInputElement && /^(text|search|url)$/.test(a.type))) {
      if (vodorovne && a.value && (smer === 'vlavo' ? a.selectionStart !== 0 : a.selectionEnd !== a.value.length)) return;
    } else if (a instanceof HTMLInputElement && (a.type === 'range' || a.type === 'radio') && vodorovne) return;
    const rozsah: ParentNode = dialog ?? document;
    if (!a && !dialog) { e.preventDefault(); doProgramu(); return; }
    const prvky = [...rozsah.querySelectorAll<HTMLElement>(PRVKY)];
    const ciel = a && rozsah.contains(a) ? susedny(a, smer, prvky) : rozsah.querySelector<HTMLElement>(PRVKY);
    if (!ciel) return;
    e.preventDefault();
    chodNa(ciel);
  });
}
