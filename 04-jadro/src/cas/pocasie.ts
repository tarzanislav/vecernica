// SPDX-License-Identifier: Apache-2.0
/**
 * Počasie zo služby Open-Meteo (údaje CC BY 4.0) v neutrálnom tvare. Sieť tu nie je,
 * odpoveď služby dodá mostík. Rozdelenie kódov WMO 4677 je prevzaté, pozri
 * LICENCIE-TRETICH-STRAN.md.
 */
export const NAZVY_POCASIA = {
  jasno: 'jasno', takmerJasno: 'takmer jasno', polojasno: 'polojasno', zamracene: 'zamračené', hmla: 'hmla', namraza: 'mrznúca hmla',
  mrholenie: 'mrholenie', mrznuceMrholenie: 'mrznúce mrholenie', dazd: 'dážď', silnyDazd: 'silný dážď', mrznuciDazd: 'mrznúci dážď',
  sneh: 'sneženie', silneSnezenie: 'husté sneženie', snehoveZrnka: 'snehové zrná', prehanky: 'prehánky', silnePrehanky: 'silné prehánky',
  snehovePrehanky: 'snehové prehánky', burka: 'búrka', burkaKrupy: 'búrka s krúpami',
};
export type StavPocasia = keyof typeof NAZVY_POCASIA;

/** `zrazky` je pravdepodobnosť zrážok v percentách. */
export interface HodinaPocasia { cas: number; teplota: number; stav: StavPocasia; noc: boolean; zrazky?: number }
export interface DenPocasia { cas: number; stav: StavPocasia; najviac: number; najmenej: number; vychod?: number; zapad?: number; zrazky?: number }
export interface Pocasie {
  teplota: number; stav: StavPocasia; noc: boolean;
  pocitovo?: number; vietor?: number;
  hodiny: HodinaPocasia[]; dni: DenPocasia[];
}

const KODY: Record<number, StavPocasia> = {
  0: 'jasno', 1: 'takmerJasno', 2: 'polojasno', 3: 'zamracene', 45: 'hmla', 48: 'namraza', 51: 'mrholenie', 53: 'mrholenie', 55: 'mrholenie', 56: 'mrznuceMrholenie', 57: 'mrznuceMrholenie',
  61: 'dazd', 63: 'dazd', 65: 'silnyDazd', 66: 'mrznuciDazd', 67: 'mrznuciDazd', 71: 'sneh', 73: 'sneh', 75: 'silneSnezenie', 77: 'snehoveZrnka',
  80: 'prehanky', 81: 'prehanky', 82: 'silnePrehanky', 85: 'snehovePrehanky', 86: 'snehovePrehanky', 95: 'burka', 96: 'burkaKrupy', 99: 'burkaKrupy',
};
/** Služba posiela iba kódy z tabuľky vyššie, ostatné z WMO 4677 dostanú najbližší hrubý stav. */
export function stavPocasia(kod: number): StavPocasia {
  if (KODY[kod]) return KODY[kod];
  const v = (od: number, po: number) => kod >= od && kod <= po;
  if (v(4, 12) || kod === 28 || v(30, 35) || v(40, 49)) return 'hmla';
  if ([13, 17, 19, 27, 29, 89, 90].includes(kod) || v(91, 99)) return 'burka';
  if ([22, 26].includes(kod) || v(36, 39) || v(68, 79) || v(83, 88)) return 'sneh';
  if ([20, 21].includes(kod) || v(23, 25) || v(50, 67) || v(80, 82)) return 'dazd';
  return 'zamracene';
}

type Zaznam = Record<string, unknown>;
const zaznam = (x: unknown): Zaznam => (typeof x === 'object' && x !== null && !Array.isArray(x) ? x as Zaznam : {});
const pole = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const cislo = (x: unknown): number | undefined => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
/** Služba dostane pokyn posielať časy ako sekundy UTC. */
const cas = (x: unknown): number | undefined => { const n = cislo(x); return n && n > 0 ? n * 1000 : undefined; };
/** Celé stupne; -0 sa ukáže ako 0. */
const stupne = (x: number) => Math.round(Math.max(-99, Math.min(99, x))) + 0;

/** Percentá na desiatky, presnejšia predpoveď nie je. */
const percenta = (x: unknown): number | undefined => { const n = cislo(x); return n === undefined ? undefined : Math.round(Math.max(0, Math.min(100, n)) / 10) * 10; };

/** Odpoveď služby, alebo null, keď v nej chýba to hlavné. */
export function citajPocasie(odpoved: unknown): Pocasie | null {
  const o = zaznam(odpoved), t = zaznam(o.current), teplota = cislo(t.temperature_2m), kod = cislo(t.weather_code);
  if (teplota === undefined || kod === undefined) return null;
  const h = zaznam(o.hourly), d = zaznam(o.daily);
  const dni = pole(d.time).flatMap((x, i): DenPocasia[] => {
    const c = cas(x), k = cislo(pole(d.weather_code)[i]), a = cislo(pole(d.temperature_2m_max)[i]), b = cislo(pole(d.temperature_2m_min)[i]);
    return c === undefined || k === undefined || a === undefined || b === undefined ? [] : [{ cas: c, stav: stavPocasia(k), najviac: stupne(a), najmenej: stupne(b), vychod: cas(pole(d.sunrise)[i]), zapad: cas(pole(d.sunset)[i]), zrazky: percenta(pole(d.precipitation_probability_max)[i]) }];
  });
  const vNoci = (c: number) => { const den = dni.findLast((x) => x.cas <= c); return !!den?.vychod && !!den.zapad && (c < den.vychod || c >= den.zapad); };
  const hodiny = pole(h.time).flatMap((x, i): HodinaPocasia[] => {
    const c = cas(x), k = cislo(pole(h.weather_code)[i]), a = cislo(pole(h.temperature_2m)[i]);
    return c === undefined || k === undefined || a === undefined ? [] : [{ cas: c, teplota: stupne(a), stav: stavPocasia(k), noc: vNoci(c), zrazky: percenta(pole(h.precipitation_probability)[i]) }];
  });
  const pocitovo = cislo(t.apparent_temperature), vietor = cislo(t.wind_speed_10m);
  return { teplota: stupne(teplota), stav: stavPocasia(kod), noc: vNoci(cas(t.time) ?? 0), pocitovo: pocitovo === undefined ? undefined : stupne(pocitovo), vietor: vietor === undefined || vietor < 0 ? undefined : Math.round(vietor), hodiny, dni };
}
