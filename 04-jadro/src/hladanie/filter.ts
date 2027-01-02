// SPDX-License-Identifier: Apache-2.0
import type { Druh, Relacia } from '../../../03-data/schema/program.ts';
import { jeProdukcia } from '../program/krajiny.ts';
import { odhadReklam } from '../program/reklamy.ts';
import { forma } from '../program/temy.ts';
import { hladkaj } from './text.ts';

/**
 * Filter je spoločná reč medzi požiadavkou a programom. Nezávisí od jazyka
 * ani od zariadenia: naplní ho veta (veta.ts), tlačidlá na diaľkovom ovládači
 * alebo iný program.
 */
export type Priznak =
  | 'premiera' | 'nazivo' | 'titulky' | 'audiokomentar' | 'povodne'
  | 'nevidene' | 'chcem' | 'oblubene' | 'bezreklam';

export interface Filter {
  druhy: Druh[];
  bezDruhov: Druh[];
  zanre: string[];
  bezZanrov: string[];
  /** musí sedieť každá skupina, zo skupiny stačí jedno slovo */
  text: string[][];
  bezTextu: string[];
  stanice: string[];
  bezStanic: string[];
  priznaky: Priznak[];
  bezPriznakov: Priznak[];
  /** krajiny výroby; stačí jedna. CS zahŕňa slovenské a české diela do roku 1992 */
  krajiny: string[];
  /** iba filmy alebo iba seriály */
  forma?: 'film' | 'serial';
  /** minúty od polnoci dňa; čas po polnoci je nad 1440 */
  zacatOd?: number;
  zacatDo?: number;
  /** ďalšie časti dňa popri zacatOd až zacatDo („ráno alebo večer“); stačí jedna */
  okna?: [number, number][];
  skoncitDo?: number;
  /** relácia, ktorá beží v tomto čase dňa (minúty od polnoci) */
  beziV?: number;
  /** relácia, ktorá beží o toľko minút od teraz; záporné číslo znamená, čo bežalo */
  beziO?: number;
  /** dni ako posun od dneška: 0 = dnes, 1 = zajtra, -1 = včera; stačí jeden */
  dni?: number[];
  /** dni v týždni, 0 = nedeľa; platí najbližší */
  dniTyzdna?: number[];
  hodnotenieOd?: number;
  dlzkaDo?: number;
  dlzkaOd?: number;
  rokOd?: number;
  rokDo?: number;
}

export const prazdnyFilter = (): Filter => ({
  druhy: [], bezDruhov: [], zanre: [], bezZanrov: [], text: [], bezTextu: [], stanice: [], bezStanic: [], priznaky: [], bezPriznakov: [], krajiny: [],
});

export interface Kontext {
  teraz: number;
  /** polnoc zvoleného dňa */
  polnoc: number;
  videne: Set<string>;
  chcem: Set<string>;
  oblubeneStanice: Set<string>;
}

const KLUCE = new WeakMap<Relacia, string>();

/** Rovnaký titul na rôznych staniciach má rovnaký kľúč. */
export function klucTitulu(r: Relacia): string {
  let v = KLUCE.get(r);
  if (v === undefined) {
    v = r.tmdb ?? r.imdb ?? `${hladkaj(r.povodny ?? r.nazov).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()}|${r.rok ?? ''}`;
    KLUCE.set(r, v);
  }
  return v;
}

/** Kľúč jednej časti seriálu; vidieť jednu časť neznamená vidieť celý seriál. */
export const klucCasti = (r: Relacia): string | undefined => (r.druh === 'serial' && r.cast !== undefined ? `${klucTitulu(r)}#${r.seria ?? ''}x${r.cast}` : undefined);

/** Je v množine titul relácie alebo jej časť? */
export const jeVMnozine = (r: Relacia, m: Set<string>): boolean => { const c = klucCasti(r); return m.has(klucTitulu(r)) || (c !== undefined && m.has(c)); };

/** Posun o celé dni so zreteľom na zmenu letného času. */
export function posunDni(polnoc: number, dni: number): number {
  const d = new Date(polnoc);
  d.setDate(d.getDate() + dni);
  return d.getTime();
}

/** Čas na hodinách v minútach od polnoci; platí aj v deň, keď sa mení letný čas. */
export const casDna = (polnoc: number, minuty: number): number => new Date(polnoc).setHours(0, minuty, 0, 0);

/** Dni, ktoré požiadavka menuje, ako posun od dneška; null, ak deň nemenuje. */
export function dniPoziadavky(f: Filter, teraz: number): number[] | null {
  const dnes = new Date(teraz).getDay();
  const v = new Set([...(f.dni ?? []), ...(f.dniTyzdna ?? []).map((d) => (d - dnes + 7) % 7)]);
  return v.size ? [...v].sort((a, b) => a - b) : null;
}

/**
 * Základ slova bez bežnej koncovky, aby „Hanksom“ našlo Hanksa. Hľadá sa
 * začiatok slova, takže výsledky vidno už počas písania.
 */
export function kmen(slovo: string): string {
  if (slovo.length < 5 || /\d/.test(slovo)) return slovo;
  const v = slovo.replace(/(?:ovou|ovej|ovho|ovi|och|ami|ymi|imi|ym|im|emu|eho|ych|om|em|ou|ej|ia|ie|iu|[aeiouy])$/, '');
  return v.length >= 3 ? v : slovo;
}

const MIN = 60_000;
const TEXTY = new WeakMap<Relacia, string>();

/** Text relácie na hľadanie; pripraví sa raz, aby bolo písanie plynulé aj pri tisícoch relácií. */
function hladanyText(r: Relacia): string {
  let v = TEXTY.get(r);
  if (v === undefined) {
    v = ` ${hladkaj([r.nazov, r.povodny, r.podnazov, r.opis, ...(r.ludia ?? [])].filter(Boolean).join(' ')).replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
    TEXTY.set(r, v);
  }
  return v;
}

const POVODNE_V_OPISE = / (?:povodnom|puvodnim|originalnom|originalnim) znen/;

function vPriznaku(r: Relacia, p: Priznak, k: Kontext): boolean {
  return p === 'nevidene' ? !jeVMnozine(r, k.videne)
    : p === 'chcem' ? k.chcem.has(klucTitulu(r))
    : p === 'oblubene' ? k.oblubeneStanice.has(r.stanica)
    : p === 'bezreklam' ? odhadReklam(r)?.typ === 'bez-reklam'
    : p === 'povodne' ? r.povodneZnenie === true || POVODNE_V_OPISE.test(hladanyText(r))
    : r[p] === true;
}

/** Úseky, v ktorých má relácia začať (a prípadne skončiť alebo práve bežať), v skutočnom čase. */
interface Usek { od: number; do: number; koniec: number; bezi?: number }

function useky(f: Filter, k: Kontext): Usek[] | null {
  const dni = dniPoziadavky(f, k.teraz);
  const okna: [number, number][] = [...(f.okna ?? [])];
  if (f.zacatOd !== undefined || f.zacatDo !== undefined) okna.unshift([f.zacatOd ?? 300, f.zacatDo ?? 1740]);
  if (!dni && !okna.length && f.skoncitDo === undefined && f.beziV === undefined) return null;
  const ibaBezi = f.beziV !== undefined && !okna.length;
  if (!okna.length) okna.push([300, 1740]);
  const dnes = new Date(k.teraz).setHours(0, 0, 0, 0);
  return okna.flatMap(([od, doo]) => {
    let polnoci = dni?.map((d) => posunDni(dnes, d));
    if (!polnoci) {
      // „ráno“ zadané večer znamená najbližšie ráno
      const koniec = f.skoncitDo ?? (ibaBezi ? f.beziV! : doo), zajtra = posunDni(k.polnoc, 1);
      polnoci = [zajtra > k.teraz && casDna(k.polnoc, koniec) <= k.teraz ? zajtra : k.polnoc];
    }
    return polnoci.map((polnoc): Usek => ({
      od: ibaBezi ? -Infinity : casDna(polnoc, od), do: ibaBezi ? Infinity : casDna(polnoc, doo),
      koniec: f.skoncitDo === undefined || ibaBezi ? Infinity : casDna(polnoc, f.skoncitDo + 5),
      bezi: f.beziV === undefined ? undefined : casDna(polnoc, f.beziV),
    }));
  });
}

/** Pripraví filter raz a vráti skúšku pre jednotlivé relácie; čas a dni sa už nepočítajú pre každú znova. */
export function sito(f: Filter, k: Kontext): (r: Relacia) => boolean {
  const casy = useky(f, k);
  const vtedy = f.beziO === undefined ? undefined : k.teraz + f.beziO * MIN;
  const text = f.text.map((skupina) => skupina.map((s) => ` ${s}`)), bezTextu = f.bezTextu.map((s) => ` ${s}`);
  return (r) => {
    if (vtedy !== undefined && !(r.od <= vtedy && vtedy < r.do)) return false;
    if (casy && !casy.some((u) => r.od >= u.od && r.od < u.do && r.do <= u.koniec && (u.bezi === undefined || (r.od <= u.bezi && u.bezi < r.do)))) return false;
    if (f.druhy.length && !f.druhy.includes(r.druh)) return false;
    if (f.bezDruhov.includes(r.druh)) return false;
    if (f.stanice.length && !f.stanice.includes(r.stanica)) return false;
    if (f.bezStanic.includes(r.stanica)) return false;
    if (f.zanre.length && !f.zanre.some((z) => r.zanre.includes(z))) return false;
    if (f.bezZanrov.some((z) => r.zanre.includes(z))) return false;
    if (f.hodnotenieOd !== undefined && (r.hodnotenie ?? -1) < f.hodnotenieOd) return false;
    if (f.rokOd !== undefined && (r.rok ?? 0) < f.rokOd) return false;
    if (f.rokDo !== undefined && (r.rok ?? 9999) > f.rokDo) return false;
    const minut = (r.do - r.od) / MIN;
    if (f.dlzkaDo !== undefined && minut > f.dlzkaDo) return false;
    if (f.dlzkaOd !== undefined && minut < f.dlzkaOd) return false;
    if (f.forma && forma(r) !== f.forma) return false;
    if (f.krajiny.length && !f.krajiny.some((x) => jeProdukcia(r, x))) return false;
    if (!f.priznaky.every((p) => vPriznaku(r, p, k)) || f.bezPriznakov.some((p) => vPriznaku(r, p, k))) return false;
    if (text.length || bezTextu.length) {
      const kopa = hladanyText(r);
      if (!text.every((skupina) => skupina.some((s) => kopa.includes(s))) || bezTextu.some((s) => kopa.includes(s))) return false;
    }
    return true;
  };
}

export const vyhovuje = (r: Relacia, f: Filter, k: Kontext): boolean => sito(f, k)(r);
