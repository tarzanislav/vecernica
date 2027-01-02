// SPDX-License-Identifier: Apache-2.0
import type { Relacia } from '../../../03-data/schema/program.ts';
import { hladkaj } from '../hladanie/text.ts';

/**
 * Stav titulov: čo človek videl, rozpozeral, stiahol a čo chce vidieť, spoločné pre viac programov.
 * Každý program píše iba svoj súbor. Pri každom stave je vlastný čas zmeny, preto sa súbory
 * dajú spojiť bez toho, aby jeden prepísal druhý. Časy sú tu v sekundách od roku 1970 (UTC).
 */
export const FORMAT_TITULOV = 'stav-titulov';
export const VERZIA_TITULOV = 1;
const NAJVIAC_TITULOV = 5000;

export interface StavAno { ano: boolean; zmenene: number }
export interface Rozpozerane { /** 0 až 1 */ podiel: number; /** v sekundách */ dlzka?: number; zmenene: number }
export interface Titulok {
  /** `movie/603` alebo `tv/1396` */
  tmdb?: string;
  imdb?: string;
  /** pôvodný názov, inak názov, a rok; vždy bez čísla databázy */
  klucTitulu?: string;
  /** `klucTitulu` a časť, napríklad `dolina vetrov|2019#1x2` */
  klucCasti?: string;
  druh?: 'film' | 'serial';
  nazov?: string;
  povodny?: string;
  rok?: number;
  seria?: number;
  cast?: number;
}
export interface StavTitulu extends Titulok {
  /** platí iba pre zariadenie, ktoré súbor zapísalo */
  stiahnute?: StavAno;
  rozpozerane?: Rozpozerane;
  pozrete?: StavAno;
  chcem?: StavAno;
}
export interface SuborTitulov {
  /** osem náhodných znakov, jeden program na jednom počítači; nikdy nie názov počítača */
  zariadenie: string;
  program?: string;
  kedy?: number;
  tituly: StavTitulu[];
}
export const jeZariadenie = (x: unknown): x is string => typeof x === 'string' && /^[a-z0-9]{8}$/.test(x);

const jeText = (x: unknown): x is string => typeof x === 'string' && x.length > 0;
const jeCele = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0;
/** Zmena viac ako deň v budúcnosti je chyba hodín, inak by prebila všetky ostatné. */
export const jeCasZmeny = (x: unknown, teraz: number): x is number => jeCele(x) && x <= teraz / 1000 + 86_400;

/** Názov tak, ako je v `klucTitulu`. */
const MENA = new Map<string, string>();
function meno(nazov: string | undefined): string {
  if (!nazov) return '';
  let v = MENA.get(nazov);
  if (v === undefined) {
    // Tie isté názvy sa porovnávajú pri každej zmene znova; pamäť sa občas začne od nuly.
    if (MENA.size > 60_000) MENA.clear();
    v = hladkaj(nazov).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    MENA.set(nazov, v);
  }
  return v;
}
const druhZCisla = (tmdb: string) => (tmdb.startsWith('movie/') ? 'film' : 'serial');

/** Ako sa relácia volá pre iné programy. S `cast` je to jedna časť seriálu, inak celý titul. */
export function titulRelacie(r: Pick<Relacia, 'nazov' | 'povodny' | 'rok' | 'druh' | 'tmdb' | 'imdb' | 'seria' | 'cast'>, cast = false): Titulok {
  const klucTitulu = `${meno(r.povodny ?? r.nazov)}|${r.rok ?? ''}`, jeCast = cast && r.cast !== undefined;
  const druh = r.tmdb ? druhZCisla(r.tmdb) : r.druh === 'film' || r.druh === 'serial' ? r.druh : undefined;
  return {
    ...(r.tmdb ? { tmdb: r.tmdb } : {}), ...(r.imdb ? { imdb: r.imdb } : {}), klucTitulu, ...(jeCast ? { klucCasti: `${klucTitulu}#${r.seria ?? ''}x${r.cast}` } : {}),
    ...(druh ? { druh } : {}), nazov: r.nazov, ...(r.povodny ? { povodny: r.povodny } : {}), ...(r.rok ? { rok: r.rok } : {}),
    ...(jeCast ? { ...(r.seria !== undefined ? { seria: r.seria } : {}), cast: r.cast } : {}),
  };
}

/** Prečíta súbor. Chybný stav alebo titul sa vynechá, zvyšok platí; vyššia verzia sa odmietne celá. */
export function citajStavTitulov(text: string, teraz: number): SuborTitulov & { vynechane: number } {
  const o = JSON.parse(text) as Record<string, unknown> | null;
  if (o?.format !== FORMAT_TITULOV || typeof o.verzia !== 'number') throw new Error('Toto nie je stav titulov.');
  if (o.verzia > VERZIA_TITULOV) throw new Error('Súbor je z novšej verzie programu.');
  if (!jeZariadenie(o.zariadenie) || !Array.isArray(o.tituly)) throw new Error('Stav titulov je poškodený.');
  const tituly: StavTitulu[] = [];
  let vynechane = 0;
  for (const x of o.tituly.slice(0, NAJVIAC_TITULOV) as Record<string, unknown>[]) {
    const t: StavTitulu = {};
    if (typeof x?.tmdb === 'string' && /^(?:movie|tv)\/\d+$/.test(x.tmdb)) t.tmdb = x.tmdb;
    if (typeof x?.imdb === 'string' && /^tt\d+$/.test(x.imdb)) t.imdb = x.imdb;
    if (jeText(x?.klucTitulu)) t.klucTitulu = x.klucTitulu;
    if (!t.tmdb && !t.imdb && !t.klucTitulu) { vynechane++; continue; }
    for (const k of ['klucCasti', 'nazov', 'povodny'] as const) if (jeText(x[k])) t[k] = x[k];
    for (const k of ['rok', 'seria', 'cast'] as const) if (jeCele(x[k])) t[k] = x[k];
    if (x.druh === 'film' || x.druh === 'serial') t.druh = x.druh;
    for (const k of ['stiahnute', 'pozrete', 'chcem'] as const) {
      const s = x[k] as Partial<StavAno> | undefined;
      if (typeof s?.ano === 'boolean' && jeCasZmeny(s.zmenene, teraz)) t[k] = { ano: s.ano, zmenene: s.zmenene };
    }
    const r = x.rozpozerane as Partial<Rozpozerane> | undefined;
    if (typeof r?.podiel === 'number' && r.podiel >= 0 && r.podiel <= 1 && jeCasZmeny(r.zmenene, teraz)) t.rozpozerane = { podiel: r.podiel, ...(typeof r.dlzka === 'number' && r.dlzka > 0 ? { dlzka: r.dlzka } : {}), zmenene: r.zmenene };
    tituly.push(t);
  }
  return { zariadenie: o.zariadenie, ...(jeText(o.program) ? { program: o.program } : {}), ...(jeCele(o.kedy) ? { kedy: o.kedy } : {}), tituly, vynechane };
}

/** Keď je titulov priveľa, vynechajú sa najstaršie zrušené, potom najstaršie. `chranene` sa zrušené vynechať nesmú. */
export function zapisStavTitulov(s: SuborTitulov, chranene: (t: StavTitulu) => boolean = () => false): string {
  let tituly = s.tituly.filter((t) => t.stiahnute || t.rozpozerane || t.pozrete || t.chcem);
  if (tituly.length > NAJVIAC_TITULOV) {
    const zmena = (t: StavTitulu) => Math.max(t.stiahnute?.zmenene ?? 0, t.rozpozerane?.zmenene ?? 0, t.pozrete?.zmenene ?? 0, t.chcem?.zmenene ?? 0);
    const zrusene = (t: StavTitulu) => !t.stiahnute?.ano && !t.pozrete?.ano && !t.chcem?.ano && !t.rozpozerane?.podiel && !chranene(t);
    const von = new Set([...tituly].sort((a, b) => Number(zrusene(b)) - Number(zrusene(a)) || zmena(a) - zmena(b)).slice(0, tituly.length - NAJVIAC_TITULOV));
    tituly = tituly.filter((t) => !von.has(t));
  }
  const hlavicka = JSON.stringify({ format: FORMAT_TITULOV, verzia: VERZIA_TITULOV, zariadenie: s.zariadenie, ...(s.program ? { program: s.program } : {}), ...(s.kedy ? { kedy: s.kedy } : {}) });
  return `${hlavicka.slice(0, -1)},"tituly":[\n${tituly.map((t) => JSON.stringify(t)).join(',\n')}\n]}\n`;
}

/* ---------- ten istý titul vo viacerých súboroch ---------- */

/** Titul spojený zo všetkých súborov. `stiahnuteInde`: má ho iné zariadenie, nie toto. */
export interface SpojenyTitul extends StavTitulu {
  stiahnuteInde?: StavAno;
  /** podľa čoho sa dá nájsť: názvy s rokom a čísla IMDb zo všetkých súborov */
  hladanie: { mena: string[]; imdb: string[] };
}
export interface ZdrojTitulov extends SuborTitulov { /** súbor je zo spoločného priečinka, teda z tohto počítača */ tu: boolean; /** zariadenie už svoj súbor nepíše, píšeme zaň my */ zanikol?: boolean }

interface Zaznam { t: StavTitulu; zdroj: ZdrojTitulov; druh?: 'film' | 'serial' }
interface Skupina { z: Zaznam[]; druhy: Set<string> }

const druhTitulu = (t: Titulok) => (t.tmdb ? druhZCisla(t.tmdb) : t.cast !== undefined ? 'serial' : t.druh);
const cast = (t: Titulok) => `#${t.seria ?? ''}x${t.cast ?? ''}`;
const klucImdb = (t: Titulok): string[] => (t.imdb ? [t.imdb + cast(t)] : []);
/** Bez roku sa podľa názvu nespája. */
function kluceMien(t: Titulok): string[] {
  const i = t.klucTitulu?.lastIndexOf('|') ?? -1, rok = t.rok ?? (Number(t.klucTitulu?.slice(i + 1)) || undefined);
  if (!rok) return [];
  return [...new Set([meno(t.nazov), meno(t.povodny), i > 0 ? t.klucTitulu!.slice(0, i) : ''].filter(Boolean))].map((m) => `${m}|${rok}${cast(t)}`);
}

/** Záznamy prepojené spoločným kľúčom, aj cez tretí záznam. Na poradí nezáleží. */
function prepojene(zaznamy: Zaznam[], kluce: (t: StavTitulu) => string[]): Zaznam[][] {
  const koren = zaznamy.map((_, i) => i), kde = new Map<string, number>();
  const najdi = (i: number): number => { while (koren[i] !== i) { koren[i] = koren[koren[i]]; i = koren[i]; } return i; };
  zaznamy.forEach(({ t }, i) => { for (const k of kluce(t)) { const j = kde.get(k); if (j === undefined) kde.set(k, i); else koren[najdi(i)] = najdi(j); } });
  const v = new Map<number, Zaznam[]>();
  zaznamy.forEach((x, i) => { const k = najdi(i), s = v.get(k); if (s) s.push(x); else v.set(k, [x]); });
  return [...v.values()];
}

/**
 * Rozdelí záznamy na tituly. Istota ide od čísla databázy k názvu: skupina sa k inému titulu pridá,
 * iba keď sedí práve jeden, inak ostane samostatná. Výsledok nezávisí od poradia súborov.
 */
function rozdel(zaznamy: Zaznam[]): Skupina[] {
  const skupiny: Skupina[] = prepojene(zaznamy.filter(({ t }) => t.tmdb), (t) => [t.tmdb! + cast(t)]).map((z) => ({ z, druhy: new Set([z[0].druh!]) }));
  const pridaj = (casti: Zaznam[][], kluce: (t: Titulok) => string[]) => {
    const kde = new Map<string, Set<Skupina>>();
    for (const s of skupiny) for (const { t } of s.z) for (const k of kluce(t)) { const m = kde.get(k); if (m) m.add(s); else kde.set(k, new Set([s])); }
    const ciele = casti.map((c) => {
      const mozne = new Set<Skupina>(), druh = c[0].druh;
      for (const { t } of c) for (const k of kluce(t)) for (const s of kde.get(k) ?? []) if (!druh || !s.druhy.size || s.druhy.has(druh)) mozne.add(s);
      return mozne.size === 1 ? [...mozne][0] : null;
    });
    casti.forEach((c, i) => {
      const s = ciele[i];
      if (!s) { skupiny.push({ z: c, druhy: new Set(c[0].druh ? [c[0].druh] : []) }); return; }
      s.z.push(...c);
      if (c[0].druh) s.druhy.add(c[0].druh);
    });
  };
  const bez = zaznamy.filter(({ t }) => !t.tmdb);
  // Záznam bez známeho druhu ide až nakoniec, inak by mohol spojiť film so seriálom.
  for (const znamy of [true, false]) {
    const v = bez.filter((x) => !!x.druh === znamy), sDruhom = (f: (t: Titulok) => string[]) => (t: Titulok) => f(t).map((k) => `${k}|${druhTitulu(t) ?? ''}`);
    pridaj(prepojene(v.filter(({ t }) => t.imdb), sDruhom(klucImdb)), klucImdb);
    pridaj(prepojene(v.filter(({ t }) => !t.imdb), sDruhom(kluceMien)), kluceMien);
  }
  return skupiny;
}

/** Novšia zmena; pri rovnakom čase abecedne väčšie zariadenie, pri rovnakom zariadení áno a väčší podiel. */
function novsi<T extends { zmenene: number }>(z: Zaznam[], ktory: (t: StavTitulu) => T | undefined, vaha: (s: T) => number): T | undefined {
  let naj: T | undefined, kto = '';
  for (const { t, zdroj } of z) {
    const s = ktory(t);
    if (s && (!naj || s.zmenene > naj.zmenene || (s.zmenene === naj.zmenene && (zdroj.zariadenie > kto || (zdroj.zariadenie === kto && vaha(s) > vaha(naj)))))) { naj = s; kto = zdroj.zariadenie; }
  }
  return naj;
}

export function spojTituly(zdroje: ZdrojTitulov[]): SpojenyTitul[] {
  const zaznamy = zdroje.flatMap((zdroj) => zdroj.tituly.map((t): Zaznam => ({ t, zdroj, druh: druhTitulu(t) })));
  return rozdel(zaznamy).map(({ z }) => {
    // Údaje titulu sú z prvého zariadenia podľa abecedy, ktoré ich má, aby boli vždy rovnaké.
    const poradie = [...z].sort((a, b) => (a.zdroj.zariadenie < b.zdroj.zariadenie ? -1 : a.zdroj.zariadenie > b.zdroj.zariadenie ? 1 : 0));
    const v: SpojenyTitul = { hladanie: { mena: [...new Set(z.flatMap(({ t }) => kluceMien(t)))].sort(), imdb: [...new Set(z.flatMap(({ t }) => klucImdb(t)))].sort() } };
    for (const k of ['tmdb', 'imdb', 'klucTitulu', 'klucCasti', 'druh', 'nazov', 'povodny', 'rok', 'seria', 'cast'] as const) {
      const x = poradie.find(({ t }) => t[k] !== undefined)?.t[k];
      if (x !== undefined) Object.assign(v, { [k]: x });
    }
    const ano = (s: StavAno) => Number(s.ano);
    const pozrete = novsi(z, (t) => t.pozrete, ano), chcem = novsi(z, (t) => t.chcem, ano), rozpozerane = novsi(z, (t) => t.rozpozerane, (s) => s.podiel);
    if (pozrete) v.pozrete = pozrete;
    if (chcem) v.chcem = chcem;
    // Čo človek medzitým dopozeral, už rozpozerané nie je.
    if (rozpozerane?.podiel && !(pozrete?.ano && pozrete.zmenene >= rozpozerane.zmenene)) v.rozpozerane = rozpozerane;
    const stiahnute = novsi(z.filter((x) => x.zdroj.tu && x.t.stiahnute?.ano), (t) => t.stiahnute, ano), inde = novsi(z.filter((x) => !x.zdroj.tu && x.t.stiahnute?.ano), (t) => t.stiahnute, ano);
    if (stiahnute) v.stiahnute = stiahnute; else if (inde) v.stiahnuteInde = inde;
    return v;
  });
}

/* ---------- stav pri relácii v programe ---------- */

export interface IndexStavov { tmdb: Map<string, SpojenyTitul>; imdb: Map<string, SpojenyTitul[]>; mena: Map<string, SpojenyTitul[]>; /** je medzi nimi aj jedna časť seriálu? */ casti: boolean }
export function indexStavov(tituly: SpojenyTitul[]): IndexStavov {
  const x: IndexStavov = { tmdb: new Map(), imdb: new Map(), mena: new Map(), casti: tituly.some((t) => t.cast !== undefined) };
  const pridaj = (kam: Map<string, SpojenyTitul[]>, k: string, t: SpojenyTitul) => { const v = kam.get(k); if (v) v.push(t); else kam.set(k, [t]); };
  for (const t of tituly) {
    if (t.tmdb) x.tmdb.set(t.tmdb + cast(t), t);
    for (const k of t.hladanie.imdb) pridaj(x.imdb, k, t);
    for (const k of t.hladanie.mena) pridaj(x.mena, k, t);
  }
  return x;
}

/** Stav titulu z programu. Platia tie isté pravidlá ako medzi súbormi, neistá zhoda sa vynechá. */
export function najdiStav(x: IndexStavov, t: Titulok): SpojenyTitul | undefined {
  const presne = t.tmdb && x.tmdb.get(t.tmdb + cast(t));
  if (presne) return presne;
  const druh = druhTitulu(t), sedi = (v: SpojenyTitul[] | undefined) => (v ?? []).filter((s) => !(t.tmdb && s.tmdb) && (!druh || !druhTitulu(s) || druhTitulu(s) === druh));
  const jeden = (v: SpojenyTitul[]) => (v.length === 1 ? v[0] : undefined);
  const podlaImdb = sedi(klucImdb(t).flatMap((k) => x.imdb.get(k) ?? []));
  if (podlaImdb.length) return jeden(podlaImdb);
  return jeden([...new Set(sedi(kluceMien(t).flatMap((k) => x.mena.get(k) ?? [])))]);
}
