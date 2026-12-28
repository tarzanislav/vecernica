// SPDX-License-Identifier: Apache-2.0

const STUPEN = Math.PI / 180, DEN = 86_400_000;
/** Stred Slovenska; pre celú krajinu sa západ slnka od neho líši najviac o štvrťhodinu. */
const STRED: [number, number] = [48.7, 19.5];

/** Či je slnko nad obzorom. Stačí presnosť na pár minút, preto iba deklinácia a časová rovnica. */
export function slnkoSvieti(cas: number, [sirka, dlzka] = STRED): boolean {
  const n = cas / DEN - 10_957.5; // dni od poludnia 1. 1. 2000
  const g = (357.528 + 0.9856003 * n) * STUPEN, q = 280.46 + 0.9856474 * n;
  const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * STUPEN, e = 23.439 * STUPEN;
  const deklinacia = Math.asin(Math.sin(e) * Math.sin(l)), rektascenzia = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)) / STUPEN;
  const hodinovy = (280.46061837 + 360.98564736629 * n + dlzka - rektascenzia) * STUPEN;
  const vyska = Math.asin(Math.sin(sirka * STUPEN) * Math.sin(deklinacia) + Math.cos(sirka * STUPEN) * Math.cos(deklinacia) * Math.cos(hodinovy));
  return vyska > -0.833 * STUPEN;
}

/** Večer a noc pre oči: slnko je pod obzorom a na hodinách nie je pracovný deň. V zime sa preto o štvrtej ešte nestmaví. */
export function vecerPreOci(cas: number, poloha?: string): boolean {
  const m = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(poloha ?? ''), h = new Date(cas).getHours();
  return (h >= 18 || h < 7) && !slnkoSvieti(cas, m ? [Number(m[1]), Number(m[2])] : undefined);
}
