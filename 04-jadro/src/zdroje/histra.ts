// SPDX-License-Identifier: Apache-2.0
/**
 * Histra (histra.net): hľadanie titulu v katalógu a čítanie vlastných zoznamov.
 * Jediné, čo vie v Histre zmeniť, je pridať titul do súkromného zoznamu
 * `ZOZNAM_V_HISTRE`, keď si to divák vyžiada (`pridajDoHistry`). Iné zoznamy nemení
 * a nič neodoberá. Token tu nie je:
 * o sieť sa stará ten, kto dodá `Siet` (miestny mostík).
 */

import type { Titul } from '../../../03-data/schema/program.ts';
import { klucNazvu } from '../hladanie/text.ts';

export interface OdpovedSiete {
  stav: number; telo: unknown; cakajMs?: number;
  /** náš vlastný denný strop, nie odmietnutie služby */
  strop?: boolean;
  /** čas, keď bola odpoveď zapamätaná; chýba pri čerstvej */
  zPamati?: number;
}
export type Siet = (cesta: string) => Promise<OdpovedSiete>;

export interface Dotaz {
  druh: 'movie' | 'show';
  nazov: string;
  povodny?: string;
  rok?: number;
  /** číslo titulu v TMDB, bez predpony movie/ alebo tv/ */
  tmdb?: number;
}

/** Chyba, ktorej text sa dá rovno ukázať používateľovi. */
export class ChybaZdroja extends Error {
  /** HTTP stav; 0 = sieť neodpovedala */
  stav: number;
  /** ako dlho treba počkať pred ďalším pokusom */
  cakajMs?: number;
  constructor(sprava: string, stav: number, cakajMs?: number) {
    super(sprava);
    this.name = 'ChybaZdroja';
    this.stav = stav;
    this.cakajMs = cakajMs;
  }
}

// ---------- spoločné pomôcky (používa ich aj tmdb.ts) ----------

export type Zaznam = Record<string, unknown>;
export const jeZaznam = (x: unknown): x is Zaznam => typeof x === 'object' && x !== null && !Array.isArray(x);
export const pole = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);

/** Text zo siete: bez riadiacich a neviditeľných znakov, s rozumnou dĺžkou. */
export function vycisti(x: unknown, najviac = 300): string {
  if (typeof x !== 'string') return '';
  const t = x.replace(/[\s\p{Cc}]+/gu, ' ').replace(/[\p{Cf}\p{Co}\p{Cn}\p{Cs}]/gu, '').trim();
  return t.length > najviac ? [...t].slice(0, najviac).join('').trim() : t;
}

/** Kladné celé číslo zapísané ako číslo alebo ako text („603“). */
export function kladne(x: unknown): number | undefined {
  const n = typeof x === 'number' ? x : typeof x === 'string' && /^\d{1,10}$/.test(x) ? Number(x) : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}

export const platneImdb = (x: unknown): string | undefined =>
  (typeof x === 'string' && /^tt\d{5,10}$/.test(x) ? x : undefined);

export function hodnotenie(x: unknown): number | undefined {
  return typeof x === 'number' && x >= 0 && x <= 10 ? Math.round(x * 10) / 10 : undefined;
}

export function rokZDatumu(x: unknown): number | undefined {
  const m = typeof x === 'string' ? x.match(/^(\d{4})/) : null;
  return m ? Number(m[1]) : undefined;
}

export { klucNazvu };

/** Názvy na hľadanie: najprv pôvodný, potom miestny, každý iba raz. */
export function nazvyNaHladanie(d: Dotaz): string[] {
  const vysledok: string[] = [];
  for (const n of [d.povodny, d.nazov]) {
    const cisty = vycisti(n, 200);
    if (cisty && !vysledok.some((v) => klucNazvu(v) === klucNazvu(cisty))) vysledok.push(cisty);
  }
  return vysledok;
}

export interface Kandidat { cislo: number; tmdb?: number; nazov: string; povodny: string; rok?: number }

const jeTenIsty = (a: Kandidat, b: Kandidat) =>
  (a.tmdb !== undefined && a.tmdb === b.tmdb) || (a.cislo > 0 && a.cislo === b.cislo);

/**
 * Presná zhoda názvu a roku ±1. Prednosť má zhoda pôvodného názvu, potom
 * bližší rok, potom titul, ktorý má Histra vo vlastnom katalógu. Ak ostanú dva
 * rovnako dobré rôzne tituly, vráti null: nesprávny odkaz je horší než žiadny. Keď program
 * rok neuvádza, katalóg nerozhoduje, dva filmy rovnakého mena sú vtedy nerozoznateľné.
 */
export function zhodaPodlaNazvu<K extends Kandidat>(kandidati: K[], d: Dotaz): K | null {
  const povodny = klucNazvu(d.povodny);
  const miestny = klucNazvu(d.nazov);
  const vhodni: { k: K; body: number }[] = [];
  for (const k of kandidati) {
    if (d.tmdb && k.tmdb && k.tmdb !== d.tmdb) continue; // preukázateľne iný titul
    const mena = [klucNazvu(k.nazov), klucNazvu(k.povodny)];
    const meno = povodny && mena.includes(povodny) ? 0 : miestny && mena.includes(miestny) ? 1 : -1;
    if (meno < 0) continue;
    const rozdiel = d.rok === undefined ? 0 : k.rok === undefined ? 9 : Math.abs(k.rok - d.rok);
    if (rozdiel > 1) continue;
    vhodni.push({ k, body: meno * 4 + rozdiel * 2 + (d.rok === undefined || k.cislo > 0 ? 0 : 1) });
  }
  vhodni.sort((a, b) => a.body - b.body || Number(b.k.cislo > 0) - Number(a.k.cislo > 0));
  const [prvy] = vhodni;
  if (!prvy || vhodni.some((v) => v.body === prvy.body && v.k !== prvy.k && !jeTenIsty(v.k, prvy.k))) return null;
  return prvy.k;
}

export interface Sluzba { nazov: string; kluc: string }

/** Opýta sa služby. Vráti telo odpovede, null ak tam nič nie je (404, 204). */
export async function pytaj(siet: Siet, sluzba: Sluzba, cesta: string): Promise<Zaznam | unknown[] | null> {
  const { nazov, kluc } = sluzba;
  let o: OdpovedSiete;
  try {
    o = await siet(cesta);
  } catch {
    throw new ChybaZdroja(`${nazov}: služba nie je dostupná. Skontroluj pripojenie a či beží miestny mostík.`, 0);
  }
  const { stav, telo, cakajMs } = o;
  if (stav === 404 || stav === 204) return null;
  if (stav === 401) throw new ChybaZdroja(`${kluc} chýba alebo nie je platný. Zadaj ho znova.`, stav);
  if (stav === 403) throw new ChybaZdroja(`${kluc} nemá na túto akciu oprávnenie.`, stav);
  if (o.strop) throw new ChybaZdroja(`${nazov}: dnešný strop požiadaviek je vyčerpaný, aby sme server nezaťažovali. Ďalšie pôjdu zajtra.`, stav, cakajMs);
  if (stav === 429) {
    const kedy = !cakajMs ? 'o niekoľko minút' : cakajMs < 90_000 ? `o ${Math.ceil(cakajMs / 1000)} s` : cakajMs < 5_400_000 ? `o ${Math.ceil(cakajMs / 60_000)} min` : `o ${Math.ceil(cakajMs / 3_600_000)} h`;
    throw new ChybaZdroja(`${nazov}: server potrebuje pokoj. Skús to ${kedy}.`, stav, cakajMs);
  }
  // Náš mostík k vlastnej chybe pridáva vetu pre človeka.
  if (stav >= 500) throw new ChybaZdroja((jeZaznam(telo) && vycisti(telo.chyba)) || `${nazov}: služba má problém (${stav}). Skús to neskôr.`, stav, cakajMs);
  if (stav < 200 || stav >= 300) throw new ChybaZdroja(`${nazov}: služba odpovedala chybou ${stav}.`, stav);
  if (!jeZaznam(telo) && !Array.isArray(telo)) throw new ChybaZdroja(`${nazov}: odpoveď sa nedá prečítať.`, stav);
  return telo;
}

// ---------- katalóg ----------

const HISTRA: Sluzba = { nazov: 'Histra', kluc: 'Token Histry' };

function kandidatHistry(x: unknown, druh: Dotaz['druh']): Kandidat | null {
  if (!jeZaznam(x)) return null;
  const nazov = vycisti(x.title);
  const povodny = vycisti(x.original_title);
  if (!nazov && !povodny) return null;
  return {
    // Vlastné číslo Histry; 0 = Histra titul nemá, iba ho podáva z TMDB.
    cislo: typeof x.id === 'number' ? kladne(x.id) ?? 0 : 0,
    tmdb: jeZaznam(x.external_ids) ? kladne(x.external_ids.tmdb) : undefined,
    nazov: nazov || povodny,
    povodny: povodny || nazov,
    rok: rokZDatumu(druh === 'movie' ? x.release_date : x.first_air_date),
  };
}

export interface NajdenyVHistre { cislo: number; tmdb?: number; nazov: string; rok?: number }

/**
 * Nájde titul v katalógu Histry. `cislo` 0 znamená, že titul sa našiel, ale
 * Histra ho vo vlastnom katalógu nemá (presný odkaz naň sa nedá zostaviť).
 * Posiela sa iba názov.
 */
export async function najdiVHistre(siet: Siet, dotaz: Dotaz): Promise<NajdenyVHistre | null> {
  const kandidati: Kandidat[] = [];
  const von = (k: Kandidat): NajdenyVHistre =>
    ({ cislo: k.cislo, ...(k.tmdb ? { tmdb: k.tmdb } : {}), nazov: k.nazov, ...(k.rok ? { rok: k.rok } : {}) });
  const katalog = dotaz.druh === 'movie' ? 'movies' : 'shows';
  for (const nazov of nazvyNaHladanie(dotaz)) {
    const telo = await pytaj(siet, HISTRA, `/api/v1/catalog/${katalog}/search?q=${encodeURIComponent(nazov)}`);
    for (const x of pole(jeZaznam(telo) ? telo.results : null)) {
      const k = kandidatHistry(x, dotaz.druh);
      if (k) kandidati.push(k);
    }
    if (dotaz.tmdb) {
      const presny = kandidati.filter((k) => k.tmdb === dotaz.tmdb).sort((a, b) => b.cislo - a.cislo)[0];
      if (presny) return von(presny);
    } else {
      const zhoda = zhodaPodlaNazvu(kandidati, dotaz);
      if (zhoda) return von(zhoda);
    }
  }
  const zhoda = zhodaPodlaNazvu(kandidati, dotaz);
  return zhoda ? von(zhoda) : null;
}

/**
 * Zoznam, do ktorého program pridáva. Vytvorí ho mostík, keď ešte nie je. Štandardné
 * Chcem vidieť ostáva nedotknuté, používajú ho aj iné programy.
 */
export const ZOZNAM_V_HISTRE = 'Z TV programu – chcem vidieť';

/** Titul pre Histru: stačí číslo TMDB alebo vlastné číslo Histry. */
export interface TitulPreHistru { druh: 'movie' | 'show'; tmdb?: number; histra?: number }

/**
 * Pridá titul do zoznamu v Histre. `nepozna`: Histra ho nemá. `verejny`: pridaný je,
 * ale zoznam vidia aj iní. `neisty`: pridaný je, Histra však neuviedla, kto zoznam vidí.
 */
export async function pridajDoHistry(posli: (titul: TitulPreHistru) => Promise<OdpovedSiete>, titul: TitulPreHistru): Promise<'pridane' | 'verejny' | 'neisty' | 'nepozna'> {
  if (!kladne(titul.tmdb) && !kladne(titul.histra)) return 'nepozna';
  const telo = await pytaj(() => posli(titul), HISTRA, '');
  if (telo === null) return 'nepozna';
  return jeZaznam(telo) && telo.verejny === true ? 'verejny' : jeZaznam(telo) && telo.neisty === true ? 'neisty' : 'pridane';
}

// ---------- zoznamy ----------

/** Histra si väčší limit skráti na vlastný strop, stránkovanie s tým počíta. */
export const VELKOST_STRANKY = 500;
const NAJVIAC_POLOZIEK = 50_000;
const NAJVIAC_ZOZNAMOV = 5_000;
/**
 * Bola to posledná stránka? Strop služby nepoznáme, ale býva okrúhly. Kratšia
 * alebo neokrúhla stránka je preto posledná a ďalšia požiadavka netreba.
 */
const jePosledna = (dlzka: number) => dlzka < 20 || dlzka % 10 !== 0;
/** Slovenčinu Histra neponúka. */
const JAZYK = 'cs-CZ';

export interface ZoznamHistry { id: number; nazov: string; opis: string; pocet: number; moj: boolean; zmeneny?: string }

export type PolozkaHistry = Titul;

function zoznamZ(x: unknown): ZoznamHistry | null {
  if (!jeZaznam(x)) return null;
  const id = kladne(x.id);
  if (!id) return null;
  return {
    id,
    nazov: vycisti(x.name, 200) || `Zoznam ${id}`,
    opis: vycisti(x.description, 1000),
    pocet: kladne(x.item_count) ?? 0,
    moj: x.is_mine === true,
    zmeneny: vycisti(x.updated_at, 40) || undefined,
  };
}

function polozkaZ(x: unknown): PolozkaHistry | null {
  if (!jeZaznam(x)) return null;
  const typ = x.media_type;
  const druh = typ === 'movie' ? 'movie' : typ === 'show' || typ === 'tv' || typ === 'series' ? 'show' : null;
  const nazov = vycisti(x.title);
  const povodny = vycisti(x.original_title);
  if (!druh || (!nazov && !povodny)) return null;
  const cisla = jeZaznam(x.external_ids) ? x.external_ids : {};
  const rok = kladne(x.year);
  const dlzka = kladne(x.runtime);
  return {
    druh,
    cislo: kladne(x.media_id) ?? 0,
    nazov: nazov || povodny,
    povodny: povodny || nazov,
    rok: rok && rok > 1800 && rok < 3000 ? rok : undefined,
    tmdb: kladne(cisla.tmdb),
    imdb: platneImdb(cisla.imdb),
    hodnotenie: hodnotenie(x.rating) || undefined,
    dlzka: dlzka && dlzka < 10_000 ? dlzka : undefined,
    opis: vycisti(x.overview, 600) || undefined,
  };
}

/** Prehľad zoznamov používateľa, bez titulov. */
export async function zoznamyHistry(siet: Siet): Promise<ZoznamHistry[]> {
  const zoznamy = new Map<number, ZoznamHistry>();
  for (let offset = 0; zoznamy.size < NAJVIAC_ZOZNAMOV;) {
    const telo = await pytaj(siet, HISTRA, `/api/v1/lists?limit=${VELKOST_STRANKY}&offset=${offset}`);
    const stranka = pole(jeZaznam(telo) ? telo.lists : telo);
    const predtym = zoznamy.size;
    for (const x of stranka) {
      const z = zoznamZ(x);
      if (z && !zoznamy.has(z.id)) zoznamy.set(z.id, z);
    }
    offset += stranka.length;
    const spolu = jeZaznam(telo) ? kladne(telo.total) : undefined;
    if (zoznamy.size === predtym || jePosledna(stranka.length) || (spolu && offset >= spolu)) break;
  }
  return [...zoznamy.values()];
}

/** Zoznam so všetkými titulmi; null, ak ho Histra nepozná. */
export async function citajZoznam(siet: Siet, id: number): Promise<{ zoznam: ZoznamHistry; polozky: PolozkaHistry[] } | null> {
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  let zoznam: ZoznamHistry | null = null;
  const polozky = new Map<string, PolozkaHistry>();
  for (let offset = 0; polozky.size < NAJVIAC_POLOZIEK;) {
    const telo = await pytaj(siet, HISTRA,
      `/api/v1/lists/${id}?extended=full&lang=${JAZYK}&limit=${VELKOST_STRANKY}&offset=${offset}`);
    if (!jeZaznam(telo)) break;
    zoznam ??= zoznamZ(telo.list);
    if (!zoznam) return null;
    const stranka = pole(telo.items);
    const predtym = polozky.size;
    for (const x of stranka) {
      const p = polozkaZ(x);
      if (!p) continue;
      const kluc = p.cislo ? `${p.druh}/${p.cislo}` : `${p.druh}|${p.nazov}|${p.povodny}|${p.rok ?? ''}`;
      if (!polozky.has(kluc)) polozky.set(kluc, p);
    }
    offset += stranka.length;
    if (polozky.size === predtym || (zoznam.pocet > 0 ? offset >= zoznam.pocet : jePosledna(stranka.length))) break;
  }
  return zoznam && { zoznam, polozky: [...polozky.values()] };
}

export interface NacitanyZoznam { zoznam: ZoznamHistry; polozky: PolozkaHistry[] }

/** Netreba zoznam čítať znova? Rozhoduje čas zmeny a počet titulov z prehľadu. */
export const zoznamSaNezmenil = (stary: ZoznamHistry | undefined, novy: ZoznamHistry): boolean =>
  !!stary && !!novy.zmeneny && stary.zmeneny === novy.zmeneny && stary.pocet === novy.pocet;

/**
 * Prečíta zoznamy uložené v súbore JSON, tvar opisuje 07-server/README.md.
 * Funguje tak aj bez tokenu a bez pripojenia.
 */
export function citajUlozeneZoznamy(obsah: unknown): NacitanyZoznam[] {
  const v: NacitanyZoznam[] = [];
  for (const z of pole(obsah).slice(0, NAJVIAC_ZOZNAMOV)) {
    if (!jeZaznam(z) || !jeZaznam(z.Info)) continue;
    const i = z.Info;
    const zoznam = zoznamZ({ id: i.Id, name: i.Name, description: i.Description, item_count: i.ItemCount, is_mine: i.IsMine, updated_at: i.UpdatedAt });
    if (!zoznam) continue;
    const polozky: PolozkaHistry[] = [];
    for (const x of pole(z.Items).slice(0, NAJVIAC_POLOZIEK)) {
      if (!jeZaznam(x)) continue;
      const ids = jeZaznam(x.Ids) ? x.Ids : {};
      const druh = x.Kind === 0 || x.Kind === 'Movie' ? 'movie' : x.Kind === 1 || x.Kind === 'Series' ? 'show' : null;
      const p = polozkaZ({
        media_type: druh, media_id: ids.Histra, title: x.Title, original_title: x.OriginalTitle, year: x.Year,
        overview: x.Overview, rating: x.Rating, runtime: x.Runtime, external_ids: { tmdb: ids.Tmdb, imdb: ids.Imdb },
      });
      if (p) polozky.push(p);
    }
    v.push({ zoznam: { ...zoznam, pocet: polozky.length }, polozky });
  }
  return v;
}
