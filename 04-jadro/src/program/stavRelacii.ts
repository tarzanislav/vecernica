// SPDX-License-Identifier: Apache-2.0
import type { Relacia } from '../../../03-data/schema/program.ts';
import { jeIdStanice } from './stanice.ts';

/**
 * Stav relácií: čo s odovzdaným výberom urobil program, ktorý relácie sťahuje.
 * Súbor píše iba on, my ho len čítame. Párom k nemu je `vyber-relacii`.
 */
export const FORMAT_STAVU = 'stav-relacii';
export const VERZIA_STAVU = 1;

const STAVY = ['caka', 'pripravene', 'stahuje', 'hotove', 'nejde'] as const;
export type StavStahovania = typeof STAVY[number];
/** Časy sú v milisekundách, v súbore celé sekundy od roku 1970 (UTC). */
export interface StavRelacie {
  stanica: string;
  idStanice?: string;
  od: number;
  do: number;
  nazov: string;
  stav: StavStahovania;
  /** 0 až 1, iba kým sa sťahuje */
  podiel?: number;
  /** prečo to nejde, veta pre človeka */
  dovod?: string;
}

const jeText = (x: unknown): x is string => typeof x === 'string' && x.length > 0;
const jeCislo = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0;
/** Dôvod je cudzí text, dlhší sa skráti. */
const NAJDLHSI_DOVOD = 200;

/** Stanica a začiatok v sekundách, podľa toho sa stav páruje s reláciou. */
export const klucStavu = (r: Pick<Relacia, 'stanica' | 'od'>): string => `${r.stanica}|${Math.round(r.od / 1000)}`;

/**
 * Neznáme polia sa preskočia. Záznam s neznámym stavom alebo bez povinného poľa sa berie,
 * ako keby v súbore nebol, a spočíta sa. Keď je relácia v súbore dvakrát, platí posledný záznam.
 */
export function citajStavRelacii(text: string): { kedy?: number; relacie: StavRelacie[]; vynechane: number } {
  const o = JSON.parse(text) as Record<string, unknown> | null;
  if (o?.format !== FORMAT_STAVU || typeof o.verzia !== 'number') throw new Error('Toto nie je stav relácií.');
  if (o.verzia > VERZIA_STAVU) throw new Error('Súbor je z novšej verzie programu.');
  const relacie = new Map<string, StavRelacie>();
  let vynechane = 0;
  for (const x of Array.isArray(o.relacie) ? o.relacie as Record<string, unknown>[] : []) {
    const stav = STAVY.find((s) => s === x?.stav);
    if (!stav || !jeText(x.stanica) || !jeText(x.nazov) || !jeCislo(x.od) || !jeCislo(x.do) || x.do <= x.od) { vynechane++; continue; }
    const r: StavRelacie = { stanica: x.stanica, ...(jeIdStanice(x.idStanice) ? { idStanice: x.idStanice } : {}), od: x.od * 1000, do: x.do * 1000, nazov: x.nazov, stav };
    if (stav === 'stahuje' && typeof x.podiel === 'number' && x.podiel >= 0 && x.podiel <= 1) r.podiel = x.podiel;
    if (stav === 'nejde' && jeText(x.dovod)) r.dovod = x.dovod.length > NAJDLHSI_DOVOD ? `${x.dovod.slice(0, NAJDLHSI_DOVOD - 1).trimEnd()}…` : x.dovod;
    relacie.set(klucStavu(r), r);
  }
  return { ...(jeCislo(o.kedy) ? { kedy: o.kedy * 1000 } : {}), relacie: [...relacie.values()], vynechane };
}

/** Stav krátko, k názvu relácie. Celých sto percent je až hotové. */
export function popisStavu({ stav, podiel }: Pick<StavRelacie, 'stav' | 'podiel'>): string {
  if (stav === 'stahuje') return podiel === undefined ? 'sťahuje sa' : `sťahuje sa ${Math.min(99, Math.floor(podiel * 100))}\u00a0%`;
  return { caka: 'čaká na stiahnutie', pripravene: 'pripravené na stiahnutie', hotove: 'stiahnuté', nejde: 'nedá sa stiahnuť' }[stav];
}
