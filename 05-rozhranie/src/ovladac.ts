// SPDX-License-Identifier: Apache-2.0
import { volby } from './stav.ts';

/**
 * Diaľkový ovládač: šípky idú na najbližší prvok v danom smere, OK ho
 * otvorí a Späť zavrie okno alebo vráti na ponuku zobrazení. Rovnaké pravidlo
 * platí vo všetkých zobrazeniach aj oknách. Časová šošovka má vlastný pohyb.
 */
type Smer = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown';
const PRVKY = 'button, a[href], input, select, textarea, summary, [tabindex="0"]';
/** Späť: webOS 461, Tizen 10009, ostatné podľa mena klávesu. */
const SPAT = new Set(['GoBack', 'BrowserBack', 'XF86Back']);

export const jeTelevizor = (): boolean => volby.tv === 'ano' || (volby.tv === 'auto' && /\bTizen\b|Web0S|SMART-?TV|GoogleTV|Android TV|\bAFT[A-Z]|BRAVIA|HbbTV|AppleTV/i.test(navigator.userAgent) && !/Mobile/.test(navigator.userAgent));
export function pouziTelevizor(): void {
  // toggleAttribute v najstarších televízoroch chýba
  if (jeTelevizor()) document.documentElement.setAttribute('data-tv', ''); else document.documentElement.removeAttribute('data-tv');
}

function najblizsi(z: DOMRect, smer: Smer, medzi: Iterable<HTMLElement>, okrem: Element | null): HTMLElement | null {
  const zvisle = smer === 'ArrowUp' || smer === 'ArrowDown', vpred = smer === 'ArrowRight' || smer === 'ArrowDown';
  let kto: HTMLElement | null = null, naj = Infinity;
  for (const e of medzi) {
    if (e === okrem || (e as HTMLButtonElement).disabled || e.tabIndex < 0 && !e.matches('button')) continue;
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    // Vzdialenosť v smere pohybu a odchýlka nabok; prekryté nabok je na dosah.
    const [a, b, c, d] = zvisle ? [z.top, z.bottom, r.top, r.bottom] : [z.left, z.right, r.left, r.right];
    const dialka = vpred ? c - b : a - d;
    if (dialka < -Math.min(b - a, d - c) * 0.4 || (vpred ? d <= b : c >= a)) continue;
    const [p, q, s, t] = zvisle ? [z.left, z.right, r.left, r.right] : [z.top, z.bottom, r.top, r.bottom];
    const bokom = Math.max(0, s - q, p - t), stredy = Math.abs((p + q) / 2 - (s + t) / 2);
    const cena = Math.max(0, dialka) + bokom * (zvisle ? 2 : 6) + stredy * 0.15;
    if (cena < naj) { naj = cena; kto = e; }
  }
  return kto;
}

/** Zameranie rovno do programu, aby sa k nemu nemuselo klikať cez celé ovládanie. */
export function doProgramu(): void {
  const os = document.querySelector<HTMLElement>('#plocha .os');
  if (os) { os.focus({ preventScroll: true }); os.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })); return; }
  document.querySelector<HTMLElement>('#plocha [data-relacia]')?.focus();
}

export function zapniOvladac(): void {
  document.getElementById('pohlady')!.addEventListener('click', () => { if (jeTelevizor()) requestAnimationFrame(doProgramu); });
  if (jeTelevizor()) requestAnimationFrame(doProgramu);
  document.addEventListener('keydown', (e) => {
    if (!jeTelevizor() || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
    const dialog = document.querySelector<HTMLDialogElement>('dialog[open]');
    const a = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    if (SPAT.has(e.key) || e.keyCode === 461 || e.keyCode === 10009) {
      const karta = document.querySelector<HTMLElement>('#pohlady [aria-current=page]');
      if (dialog) { e.preventDefault(); dialog.close(); } else if (a !== karta) { e.preventDefault(); karta?.focus(); scrollTo(0, 0); }
      return;
    }
    if (!/^Arrow(Left|Right|Up|Down)$/.test(e.key)) return;
    const smer = e.key as Smer, vodorovne = smer === 'ArrowLeft' || smer === 'ArrowRight';
    if (a instanceof HTMLTextAreaElement || (a instanceof HTMLInputElement && /^(text|search|url)$/.test(a.type))) {
      if (vodorovne && a.value && (smer === 'ArrowLeft' ? a.selectionStart !== 0 : a.selectionEnd !== a.value.length)) return;
    } else if (a instanceof HTMLInputElement && (a.type === 'range' || a.type === 'radio') && vodorovne) return;
    const rozsah: ParentNode = dialog ?? document;
    if (!a && !dialog) { e.preventDefault(); doProgramu(); return; }
    const ciel = a && rozsah.contains(a) ? najblizsi(a.getBoundingClientRect(), smer, rozsah.querySelectorAll<HTMLElement>(PRVKY), a)
      : rozsah.querySelector<HTMLElement>(PRVKY);
    if (!ciel) return;
    e.preventDefault();
    ciel.focus({ preventScroll: true });
    ciel.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
}
