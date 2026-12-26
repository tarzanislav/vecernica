// SPDX-License-Identifier: Apache-2.0
import type { Relacia } from '../../../03-data/schema/program.ts';
import { klucCasti, klucTitulu } from '../hladanie/filter.ts';

/**
 * Skladač večera: z relácií v zadanom čase vyberie takú postupnosť, ktorá sa
 * neprekrýva a má najväčší úžitok. Je to vážené rozvrhovanie úsekov riešené
 * dynamickým programovaním, takže výsledok je pri danej cene najlepší možný.
 * Práca rastie s počtom relácií, nie s jeho druhou mocninou.
 */
export type Povaha = 'najlepsi' | 'pokojny' | 'pestry';

export interface Zadanie {
  od: number;
  do: number;
  povaha: Povaha;
  pripnute?: Set<string>;
  vynechane?: Set<string>;
  /** Úprava úžitku podľa človeka, napríklad menej za už videné. */
  bonus?: (r: Relacia) => number;
}

export interface Vecer { relacie: Relacia[]; uzitok: number; volne: number }

const MIN = 60_000;
const CENA = {
  najlepsi: { prepnutie: 6, medzera: 0.35, opakovanie: 0 },
  pokojny: { prepnutie: 45, medzera: 0.6, opakovanie: 0 },
  pestry: { prepnutie: 3, medzera: 0.35, opakovanie: 60 },
} as const;

export function uzitok(r: Relacia): number {
  const minuty = (r.do - r.od) / MIN;
  const kvalita = r.hodnotenie === undefined ? 0.35 : Math.max(0.05, (r.hodnotenie - 5) / 4);
  return minuty * kvalita ** 1.6;
}

/** Ten istý titul večer dvakrát nechceme; zo zhodných ostane najužitočnejší a ostatné sa vynechajú. */
export function zlozVecer(relacie: Relacia[], z: Zadanie): Vecer {
  const vynechane = new Set(z.vynechane);
  for (;;) {
    const v = zlozRaz(relacie, { ...z, vynechane });
    const mam = new Map<string, Relacia>();
    let opakuje = false;
    for (const r of v.relacie) {
      if (r.druh === 'spravy') continue;
      const k = klucCasti(r) ?? klucTitulu(r), prvy = mam.get(k);
      if (!prvy) { mam.set(k, r); continue; }
      const zbytocny = z.pripnute?.has(r.id) ? prvy : r;
      if (z.pripnute?.has(zbytocny.id)) continue;
      vynechane.add(zbytocny.id); opakuje = true;
    }
    if (!opakuje) return v;
  }
}

function zlozRaz(relacie: Relacia[], z: Zadanie): Vecer {
  const c = CENA[z.povaha];
  const pripnute = relacie.filter((r) => z.pripnute?.has(r.id));
  const prekryva = (a: Relacia, b: Relacia) => a.od < b.do && b.od < a.do;
  const k = relacie
    .filter((r) => z.pripnute?.has(r.id) || (r.od >= z.od && r.do <= z.do && r.do - r.od >= 5 * MIN
      && !z.vynechane?.has(r.id) && !pripnute.some((p) => prekryva(p, r))))
    .sort((a, b) => a.od - b.od || a.do - b.do);
  const podlaKonca = k.map((_, i) => i).sort((a, b) => k[a].do - k[b].do);

  // Na relácie nadväzujeme v poradí, v akom končia. Pre každú stanicu a druh stačí pamätať si najlepší koniec.
  type Koniec = { hodnota: number; kto: number };
  const lepsi = (m: Map<string, Koniec>, kluc: string, n: Koniec) => { const x = m.get(kluc); if (!x || n.hodnota > x.hodnota) m.set(kluc, n); };
  const podlaDruhu = new Map<string, Koniec>(), podlaStanice = new Map<string, Map<string, Koniec>>();
  const najlepsie: number[] = [], predtym: number[] = [];
  let uz = 0;
  k.forEach((r, i) => {
    for (; uz < k.length && k[podlaKonca[uz]].do <= r.od; uz++) {
      const j = podlaKonca[uz], n = { hodnota: najlepsie[j] + (k[j].do / MIN) * c.medzera, kto: j };
      lepsi(podlaDruhu, k[j].druh, n);
      let m = podlaStanice.get(k[j].stanica);
      if (!m) podlaStanice.set(k[j].stanica, m = new Map());
      lepsi(m, k[j].druh, n);
    }
    let max = -Math.max(0, (r.od - z.od) / MIN) * c.medzera, kto = -1;
    const skus = (m: Map<string, Koniec> | undefined, prepnutie: number) => m?.forEach((x, druh) => {
      const v = x.hodnota - (r.od / MIN) * c.medzera - prepnutie - (druh === r.druh ? c.opakovanie : 0);
      if (v > max) { max = v; kto = x.kto; }
    });
    skus(podlaStanice.get(r.stanica), 0);
    skus(podlaDruhu, c.prepnutie);
    najlepsie[i] = max + uzitok(r) + (z.bonus?.(r) ?? 0) + (z.pripnute?.has(r.id) ? 1e6 : 0);
    predtym[i] = kto;
  });

  let i = -1;
  let spolu = -Infinity;
  najlepsie.forEach((v, j) => {
    const s = v - Math.max(0, (z.do - k[j].do) / MIN) * c.medzera;
    if (s > spolu) { spolu = s; i = j; }
  });
  const cesta: Relacia[] = [];
  for (; i >= 0; i = predtym[i]) cesta.unshift(k[i]);
  const obsadene = cesta.reduce((s, r) => s + Math.min(r.do, z.do) - Math.max(r.od, z.od), 0);
  return { relacie: cesta, uzitok: spolu, volne: Math.max(0, Math.round((z.do - z.od - obsadene) / MIN)) };
}
