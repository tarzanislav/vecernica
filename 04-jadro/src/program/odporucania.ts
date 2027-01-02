// SPDX-License-Identifier: Apache-2.0
import type { Relacia, Stanica } from '../../../03-data/schema/program.ts';
import { CHODY } from '../vecer/jedalnicek.ts';
import type { Chod } from '../vecer/jedalnicek.ts';
import { jeCasZmeny } from './stavTitulov.ts';
import { citajVyber, zlozVyber } from './vyber.ts';
import type { Vybrana } from './vyber.ts';

/**
 * Odporúčania: čo program divákovi navrhuje, aby to vedel ukázať aj iný program.
 * Relácia je zapísaná ako vo výbere, ale nikdy neznamená povel na stiahnutie.
 */
export const FORMAT_ODPORUCANI = 'odporucania';
export const VERZIA_ODPORUCANI = 1;
const NAJVIAC_RELACII = 200;

const ZOSTAVY = ['plagaty', 'jedalnicek', 'tyzden'] as const;
export type Zostava = typeof ZOSTAVY[number];
const PRECO = ['chcem', 'pripnute', 'hodnotenie', 'premiera', 'nazivo', 'prehlad', 'cas'] as const;
export type PrecoKod = typeof PRECO[number];

/** Časy sú v milisekundách, v súbore celé sekundy od roku 1970 (UTC). */
export interface Odporucana extends Vybrana { poradie?: number; preco?: PrecoKod; chod?: Chod }
export interface Odporucania { zostava: Zostava; vytvorene: number; platiDo: number; relacie: Odporucana[] }

/** Hlavný dôvod jedným kódom, vetu si každý program napíše sám. */
export function dovodOdporucania(r: Relacia, je: { chcene?: boolean; pripnute?: boolean } = {}): PrecoKod {
  return je.pripnute ? 'pripnute' : je.chcene ? 'chcem' : (r.hodnotenie ?? 0) >= 7.5 ? 'hodnotenie' : r.premiera ? 'premiera' : r.nazivo && r.druh === 'sport' ? 'nazivo' : r.druh === 'spravy' ? 'prehlad' : 'cas';
}

export interface Navrhnuta { relacia: Relacia; poradie?: number; preco?: PrecoKod; chod?: Chod }
export function zapisOdporucania(zostava: Zostava, vytvorene: number, navrhy: Navrhnuta[], stanice: Stanica[], viac: { zariadenie?: string } = {}): string {
  const relacie = navrhy.slice(0, NAJVIAC_RELACII).flatMap(({ relacia, poradie, preco, chod }) => zlozVyber([relacia], stanice).map((v) => ({ ...(poradie ? { poradie } : {}), ...(preco ? { preco } : {}), ...(chod ? { chod } : {}), ...v, od: Math.round(v.od / 1000), do: Math.round(v.do / 1000) })));
  const platiDo = Math.max(0, ...relacie.map((r) => r.do));
  return `${JSON.stringify({ format: FORMAT_ODPORUCANI, verzia: VERZIA_ODPORUCANI, ...(viac.zariadenie ? { zariadenie: viac.zariadenie } : {}), vytvorene: Math.floor(vytvorene / 1000), ...(platiDo ? { platiDo } : {}), zostava, relacie }, null, 1)}\n`;
}

/** Neznáma zostava vráti `null`, taký súbor sa neukáže. Relácie bez poradia idú za ostatnými. */
export function citajOdporucania(text: string, teraz: number): (Odporucania & { vynechane: number }) | null {
  const o = JSON.parse(text) as Record<string, unknown> | null;
  if (o?.format !== FORMAT_ODPORUCANI || typeof o.verzia !== 'number') throw new Error('Toto nie sú odporúčania.');
  if (o.verzia > VERZIA_ODPORUCANI) throw new Error('Súbor je z novšej verzie programu.');
  if (!Array.isArray(o.relacie) || !jeCasZmeny(o.vytvorene, teraz)) throw new Error('Odporúčania sú poškodené.');
  const zostava = ZOSTAVY.find((z) => z === o.zostava);
  if (!zostava) return null;
  let vynechane = Math.max(0, o.relacie.length - NAJVIAC_RELACII);
  const relacie: Odporucana[] = [];
  for (const x of o.relacie.slice(0, NAJVIAC_RELACII) as Record<string, unknown>[]) {
    const v = citajVyber(JSON.stringify({ format: 'vyber-relacii', verzia: 1, relacie: [x] })).relacie[0];
    if (!v) { vynechane++; continue; }
    const preco = PRECO.find((k) => k === x.preco), chod = CHODY.find((c) => c.id === x.chod)?.id;
    relacie.push({ ...v, ...(typeof x.poradie === 'number' && Number.isInteger(x.poradie) && x.poradie > 0 ? { poradie: x.poradie } : {}), ...(preco ? { preco } : {}), ...(chod ? { chod } : {}) });
  }
  const zoradene = relacie.map((r, i) => [r, i] as const).sort(([a, i], [b, j]) => (a.poradie ?? Infinity) - (b.poradie ?? Infinity) || i - j).map(([r]) => r);
  const koniec = Math.max(0, ...relacie.map((r) => r.do));
  return { zostava, vytvorene: (o.vytvorene as number) * 1000, platiDo: typeof o.platiDo === 'number' && Number.isInteger(o.platiDo) && o.platiDo > 0 ? o.platiDo * 1000 : koniec, relacie: zoradene, vynechane };
}
