// SPDX-License-Identifier: Apache-2.0
/* Doplnky pre staršie prehliadače v televízoroch (Chromium od verzie 68). Kde funkcia je, nič sa nemení. */
/* eslint-disable no-extend-native */
type Pole = { length: number; [i: number]: unknown };
const doplni = (ciel: object, meno: string, funkcia: unknown) => { if (!(meno in ciel)) Object.defineProperty(ciel, meno, { value: funkcia, configurable: true, writable: true }); };

function at(this: Pole, i: number): unknown { const n = Math.trunc(i) || 0; return this[n < 0 ? this.length + n : n]; }
doplni(Array.prototype, 'at', at);
doplni(String.prototype, 'at', at);
doplni(Array.prototype, 'findLast', function (this: unknown[], f: (x: unknown, i: number, p: unknown[]) => unknown) { for (let i = this.length - 1; i >= 0; i--) if (f(this[i], i, this)) return this[i]; return undefined; });
doplni(Array.prototype, 'flatMap', function (this: unknown[], f: (x: unknown, i: number, p: unknown[]) => unknown) { return ([] as unknown[]).concat(...this.map(f)); });
doplni(Array.prototype, 'flat', function (this: unknown[]) { return ([] as unknown[]).concat(...this); });
doplni(Object, 'fromEntries', (dvojice: Iterable<[string, unknown]>) => { const v: Record<string, unknown> = {}; for (const [k, x] of dvojice) v[k] = x; return v; });
doplni(String.prototype, 'replaceAll', function (this: string, co: string | RegExp, cim: never) { return this.replace(co instanceof RegExp ? co : new RegExp(co.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), cim); });
doplni(String.prototype, 'matchAll', function (this: string, vzor: RegExp) {
  const r = new RegExp(vzor.source, vzor.flags), v: RegExpExecArray[] = [];
  for (let m = r.exec(this); m; m = r.exec(this)) { v.push(m); if (m[0] === '') r.lastIndex++; }
  return v[Symbol.iterator]();
});
if (typeof Blob !== 'undefined') doplni(Blob.prototype, 'arrayBuffer', function (this: Blob) { return new Response(this).arrayBuffer(); });

/** Staršie prehliadače nepoznajú medzery medzi prvkami vo flexboxe; štýl ich potom nahradí okrajmi. */
export function zistiMedzery(): void {
  const e = document.createElement('div');
  e.style.cssText = 'display:flex;flex-direction:column;row-gap:1px;position:absolute';
  e.append(document.createElement('div'), document.createElement('div'));
  document.body.append(e);
  if (e.scrollHeight !== 1) document.documentElement.classList.add('bezMedzier');
  e.remove();
}
