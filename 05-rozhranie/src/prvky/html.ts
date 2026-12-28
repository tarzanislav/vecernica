// SPDX-License-Identifier: Apache-2.0
/** Stavba prvkov bez innerHTML: text z programu je vždy iba text, nikdy značky. */
type Dieta = Node | string | number | null | undefined | false | Dieta[];
type Vlastnosti = Record<string, unknown>;

/** Nezlomiteľná medzera po jednopísmenových predložkách a spojkách. */
export const typo = (t: string) => t.replace(/(^|[\s(„])([kvszouaiKVSZOUAI]) (?=\S)/g, '$1$2\u00a0');

export function h<K extends keyof HTMLElementTagNameMap>(znacka: K, v: Vlastnosti = {}, ...deti: Dieta[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(znacka);
  for (const [k, x] of Object.entries(v)) {
    if (x === undefined || x === null || x === false) continue;
    // Odkazy prichádzajú aj z cudzích súborov: do stránky smie iba adresa webu alebo súbor, ktorý vytvoril program.
    if (k === 'href' && !/^(?:https?:\/\/|blob:|#)/i.test(String(x))) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), x as EventListener);
    else if (k === 'style') e.style.cssText = String(x);
    else if (k in e && typeof x !== 'string') (e as unknown as Vlastnosti)[k] = x;
    else e.setAttribute(k, x === true ? '' : String(x));
  }
  pridaj(e, deti);
  return e;
}

export function pridaj(e: Node, deti: Dieta[]): void {
  for (const d of deti) {
    if (d === null || d === undefined || d === false) continue;
    if (Array.isArray(d)) pridaj(e, d);
    else e.appendChild(d instanceof Node ? d : document.createTextNode(typo(String(d))));
  }
}

export function vymen(e: Element, ...deti: Dieta[]): void {
  e.textContent = '';
  pridaj(e, deti);
}

/** Tvar značky druhu v štvorci 12 × 12, vyplnený pravidlom evenodd. */
export const TVARY: Record<string, string> = {
  film: 'M1 2h10v8H1zM3 4h6v4H3z', serial: 'M1 1h8v2H1zM1 5h10v2H1zM1 9h6v2H1z', sport: 'M6 1a5 5 0 1 0 0 10A5 5 0 1 0 6 1zM6 4a2 2 0 1 1 0 4a2 2 0 1 1 0-4z',
  dokument: 'M6 .5 11.5 6 6 11.5.5 6z', deti: 'M6 1 11.5 11H.5z', spravy: 'M1 1h10v10H1z', zabava: 'M6 1a5 5 0 1 0 0 10A5 5 0 1 0 6 1z', kultura: 'M1 11V6a5 5 0 0 1 10 0v5z',
};

export function znacka(druh: string): SVGSVGElement {
  const NS = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 12 12'); s.setAttribute('class', 'znacka'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', TVARY[druh] ?? TVARY.spravy); p.setAttribute('fill-rule', 'evenodd'); p.setAttribute('fill', 'currentColor');
  s.appendChild(p);
  return s;
}

/** Krátka správa dole na obrazovke, prečíta ju aj čítačka. */
export function oznam(text: string): void {
  const o = document.getElementById('oznam')!;
  // Otvorené okno je nad stránkou, správa musí byť ešte nad ním.
  if ('showPopover' in o) { o.popover = 'manual'; if (o.matches(':popover-open')) o.hidePopover(); o.showPopover(); }
  o.textContent = typo(text);
  o.classList.add('vidno');
  clearTimeout(Number(o.dataset.cas));
  o.dataset.cas = String(setTimeout(() => o.classList.remove('vidno'), 4200));
}

/** Uloží súbor: cez obal, ktorý stránku zobrazuje (`window.vecernicaUloz`), inak bežným stiahnutím. */
export async function ulozSubor(meno: string, obsah: string, typ: string): Promise<void> {
  const obal = (window as unknown as { vecernicaUloz?: (meno: string, data: Blob) => Promise<boolean> }).vecernicaUloz;
  const data = new Blob([obsah], { type: typ });
  try {
    if (obal) { oznam(await obal(meno, data) ? `Uložené: ${meno}` : 'Ukladanie tu nie je dostupné. Použi verziu v počítači.'); return; }
    const a = h('a', { href: URL.createObjectURL(data), download: meno });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    oznam(`Uložené: ${meno}`);
  } catch { oznam('Súbor sa neuložil.'); }
}
