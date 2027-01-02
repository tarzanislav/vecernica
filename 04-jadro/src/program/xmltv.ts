// SPDX-License-Identifier: Apache-2.0
import type { Druh, Poradie, Program, Relacia, Stanica } from '../../../03-data/schema/program.ts';
import { najdiKrajiny, nazovKrajiny } from './krajiny.ts';
import { jeErotika, jePreNas, jeRokVysielania, upresniDruh } from './druh.ts';
import { doplnZTextu } from './temy.ts';
import { DRUHY, najdiDruh, najdiZanre, nazovDruhu, nazovZanru, suKategorieJasne } from '../hladanie/slovnik.ts';
import { hladkaj } from '../hladanie/text.ts';
import { poradieZnacky, zaradStanicu, zoradStanice } from './stanice.ts';

/**
 * Program vo formáte XMLTV: čítanie a zápis.
 *
 * Súbor má aj 100 MB, preto sa číta jedným prechodom vlastným čítačom
 * značiek a ukladá sa len to, čo spadá do okna. Čas bez
 * pásma je UTC, pásmo je číslo alebo UTC/GMT/Z a chýbajúci koniec sa
 * doplní začiatkom ďalšej relácie stanice.
 *
 * Čítač je zhovievavý: poškodený záznam vynechá a spočíta, nikdy nespadne.
 */

export interface Nacitanie {
  program: Program;
  /** Vynechané poškodené relácie (zlý čas, bez stanice, bez názvu, neuzavreté). */
  chybne: number;
  /** Správne relácie, ktoré sa neprekrývajú s oknom. */
  mimoOkna: number;
  /** Program nie je celý: prekročil sa limit alebo súbor nemá koniec `</tv>`. */
  skratene: boolean;
}

const MINUTA = 60_000;
const DEN = 24 * 60 * MINUTA;

/** Dĺžky textov v bajtoch UTF-8. */
const NAJDLHSI_NAZOV = 300;
const NAJDLHSI_OPIS = 2000;
const NAJDLHSI_UDAJ = 1024;
const NAJVIAC_LUDI = 12;
const NAJVIAC_STANIC = 50_000;
const NAJVIAC_RELACII = 300_000;
/** Po toľkých reláciách sa uvoľní slučka, aby rozhranie nezamrzlo. */
const DAVKA = 4000;

/** Značka vlastných údajov, pre ktoré formát XMLTV nemá miesto. */
const VLASTNE = 'vecernica';

// ---------------------------------------------------------------- texty

const ENTITY: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

const jeZnakXml = (k: number) =>
  k === 9 || k === 10 || k === 13 || (k >= 0x20 && k <= 0xd7ff) || (k >= 0xe000 && k <= 0xfffd) || (k >= 0x10000 && k <= 0x10ffff);

/** Nahradí entity. Neznáma entita aj samotný znak & ostanú, ako sú. */
function bezEntit(t: string): string {
  if (!t.includes('&')) return t;
  return t.replace(/&(?:#x([0-9a-f]{1,8})|#(\d{1,8})|([a-z]{2,4}));/gi, (cele, sest?: string, des?: string, meno?: string) => {
    if (meno) return ENTITY[meno] ?? cele;
    const k = sest ? parseInt(sest, 16) : Number(des);
    return jeZnakXml(k) ? String.fromCodePoint(k) : '\ufffd';
  });
}

const konceRiadkov = (t: string) => (t.includes('\r') ? t.replace(/\r\n?/g, '\n') : t);

/** Skráti text na najviac toľko bajtov UTF-8, nikdy nie uprostred znaku. */
function orez(t: string, najviac: number): string {
  if (t.length * 3 <= najviac) return t;
  let bajty = 0;
  for (let i = 0; i < t.length; i++) {
    const k = t.charCodeAt(i);
    const par = k >= 0xd800 && k < 0xdc00 && i + 1 < t.length;
    bajty += k < 0x80 ? 1 : k < 0x800 ? 2 : par ? 4 : 3;
    if (bajty > najviac) return t.slice(0, i).trimEnd();
    if (par) i++;
  }
  return t;
}

/**
 * Text na uloženie. Výrez z veľkého súboru by v pamäti držal celý súbor,
 * preto sa spojením vytvorí samostatná kópia.
 */
function uloz(t: string, najviac: number): string {
  const v = orez(t.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '\ufffd'), najviac);
  return (' ' + v).slice(1);
}

// ---------------------------------------------------------------- čas

const DNI = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** Čas `RRRRMMDDhhmmss ±hhmm` v milisekundách UTC. Koniec môže chýbať, bez pásma je UTC. */
export function casXmltv(t: string | undefined): number | null {
  const m = t?.trim().match(/^(\d{4,14})\s*(\S*)$/);
  if (!m || m[1].length % 2) return null;
  const c = m[1];
  const cast = (od: number, nahrada: number) => (c.length > od ? Number(c.slice(od, od + 2)) : nahrada);
  const rok = Number(c.slice(0, 4));
  const mesiac = cast(4, 1), den = cast(6, 1), h = cast(8, 0), min = cast(10, 0), s = cast(12, 0);
  const priestupny = (rok % 4 === 0 && rok % 100 !== 0) || rok % 400 === 0;
  if (rok < 1000 || mesiac < 1 || mesiac > 12 || den < 1 || den > DNI[mesiac - 1] + (mesiac === 2 && priestupny ? 1 : 0)
    || h > 23 || min > 59 || s > 60) return null;
  let posun = 0;
  if (!/^(|UTC|GMT|UT|Z)$/.test(m[2])) {
    const p = m[2].match(/^([+-])(\d{2}):?(\d{2})$/);
    if (!p || Number(p[2]) > 14 || Number(p[3]) > 59) return null;
    posun = (p[1] === '-' ? -1 : 1) * (Number(p[2]) * 60 + Number(p[3]));
  }
  return Date.UTC(rok, mesiac - 1, den, h, min, s) - posun * MINUTA;
}

// ---------------------------------------------------------------- čítač značiek

const LOMKA = 47, VACSI = 62, MENSI = 60, ROVNA = 61, VYKRICNIK = 33, OTAZNIK = 63;
const jeBiely = (k: number) => k === 32 || k === 10 || k === 9 || k === 13;
const jeMeno = (k: number) => (k >= 97 && k <= 122) || (k >= 65 && k <= 90) || k === 95 || k === 58 || k >= 128;

/** Prvok, ktorý nemôže byť vnútri iného údaja. Ak tam je, predchádzajúci nie je uzavretý. */
const jeHlavny = (meno: string) => meno === 'programme' || meno === 'channel' || meno === 'tv';

type Rezim = 'preskoc' | 'text' | 'aj-vnorene';

class Citac {
  readonly t: string;
  /** Kde sa číta ďalej. */
  i = 0;
  /** Vlastnosti poslednej prečítanej značky. */
  zaciatok = 0;
  meno = '';
  koncova = false;
  prazdna = false;
  poskodena = false;
  private atributy: string[] = [];

  constructor(text: string) { this.t = text; }

  /** Posunie sa na ďalšiu značku. Komentáre, CDATA, pokyny a DOCTYPE preskočí. */
  dalsia(): boolean {
    for (;;) {
      const p = this.t.indexOf('<', this.i);
      if (p < 0) return this.dokonca();
      const k = this.t.charCodeAt(p + 1);
      if (k === VYKRICNIK || k === OTAZNIK) { if (!this.preskocZvlastne(p)) return false; }
      else if (k === LOMKA || jeMeno(k)) return this.znacka(p);
      else this.i = p + 1;
    }
  }

  /** Hodnota atribútu poslednej značky. */
  atribut(meno: string): string | undefined {
    for (let i = 0; i < this.atributy.length; i += 2) {
      if (this.atributy[i] === meno) return bezEntit(this.atributy[i + 1].replace(/\r\n?|[\n\t]/g, ' '));
    }
    return undefined;
  }

  /**
   * Prečíta obsah práve otvoreného prvku až za jeho koniec. Pred neuzavretou
   * hranicou relácie sa zastaví, aby sa stratil len poškodený záznam.
   */
  obsah(rezim: Rezim): string {
    if (this.prazdna) return '';
    let v = '';
    let hlbka = 0;
    for (;;) {
      const zbieraj = rezim === 'aj-vnorene' || (rezim === 'text' && hlbka === 0);
      const p = this.t.indexOf('<', this.i);
      if (p < 0) { this.dokonca(); return v.trim(); }
      if (zbieraj && p > this.i) v += bezEntit(konceRiadkov(this.t.slice(this.i, p)));
      const k = this.t.charCodeAt(p + 1);
      if (k === VYKRICNIK && this.t.startsWith('<![CDATA[', p)) {
        const e = this.t.indexOf(']]>', p + 9);
        if (e < 0) { this.dokonca(); return v.trim(); }
        if (zbieraj) v += konceRiadkov(this.t.slice(p + 9, e));
        this.i = e + 3;
      } else if (k === VYKRICNIK || k === OTAZNIK) {
        if (!this.preskocZvlastne(p)) return v.trim();
      } else if (k === LOMKA || jeMeno(k)) {
        if (!this.znacka(p)) return v.trim();
        if (jeHlavny(this.meno)) { this.i = p; return v.trim(); }
        if (!this.koncova) { if (!this.prazdna) hlbka++; }
        else if (hlbka-- === 0) return v.trim();
      } else {
        // samotný znak < v texte
        if (zbieraj) v += '<';
        this.i = p + 1;
      }
    }
  }

  private dokonca(): false { this.i = this.t.length; return false; }

  private preskocZvlastne(p: number): boolean {
    const { t } = this;
    let e: number;
    if (t.startsWith('<!--', p)) { e = t.indexOf('-->', p + 4); this.i = e + 3; }
    else if (t.startsWith('<![CDATA[', p)) { e = t.indexOf(']]>', p + 9); this.i = e + 3; }
    else if (t.charCodeAt(p + 1) === OTAZNIK) { e = t.indexOf('?>', p + 2); this.i = e + 2; }
    else {
      // DOCTYPE môže mať v hranatých zátvorkách vlastné deklarácie
      e = t.indexOf('>', p);
      if (e >= 0 && t.slice(p, e).includes('[')) { const k = t.indexOf(']', p); e = k < 0 ? -1 : t.indexOf('>', k); }
      this.i = e + 1;
    }
    return e < 0 ? this.dokonca() : true;
  }

  /** Prečíta značku, ktorá sa začína na pozícii p. Nepravda znamená koniec súboru. */
  private znacka(p: number): boolean {
    const { t } = this;
    const n = t.length;
    this.zaciatok = p;
    this.koncova = t.charCodeAt(p + 1) === LOMKA;
    this.prazdna = false;
    this.poskodena = false;
    if (this.atributy.length) this.atributy = [];
    let j = p + (this.koncova ? 2 : 1);
    j = this.koniecMena(j);
    this.meno = t.slice(p + (this.koncova ? 2 : 1), j);
    for (;;) {
      let k = t.charCodeAt(j);
      while (jeBiely(k)) k = t.charCodeAt(++j);
      if (j >= n) return this.dokonca();
      if (k === VACSI) { this.i = j + 1; return true; }
      if (k === MENSI) { this.poskodena = true; this.i = j; return true; }
      if (k === LOMKA) { this.prazdna = t.charCodeAt(++j) === VACSI; continue; }
      const a = j;
      j = this.koniecMena(j);
      if (j === a) { this.poskodena = true; j++; continue; }
      const meno = t.slice(a, j);
      while (jeBiely(t.charCodeAt(j))) j++;
      if (t.charCodeAt(j) !== ROVNA) { this.poskodena = true; continue; }
      j++;
      while (jeBiely(t.charCodeAt(j))) j++;
      const u = t[j];
      if (u !== '"' && u !== "'") { this.poskodena = true; continue; }
      const e = t.indexOf(u, j + 1);
      const hodnota = t.slice(j + 1, e < 0 ? n : e);
      const m = hodnota.indexOf('<');
      // neuzavretá úvodzovka: hodnota by siahala do ďalšej značky
      if (m >= 0) { this.poskodena = true; this.i = j + 1 + m; return true; }
      if (e < 0) return this.dokonca();
      this.atributy.push(meno, hodnota);
      j = e + 1;
    }
  }

  private koniecMena(j: number): number {
    for (;;) {
      const k = this.t.charCodeAt(j);
      if (k !== k || jeBiely(k) || k === VACSI || k === LOMKA || k === ROVNA || k === MENSI || k === 34 || k === 39) return j;
      j++;
    }
  }
}

// ---------------------------------------------------------------- jednotlivé údaje

interface Preklad { jazyk: string; text: string }

const zakladJazyka = (lang?: string) => (lang ?? '').trim().toLowerCase().split(/[-_]/)[0];
const poradieJazyka = (j: string) => (/^(sk|slk|slo)$/.test(j) ? 0 : /^(cs|cz|ces|cze)$/.test(j) ? 1 : 2);

/** Slovenčina, potom čeština, potom prvý v súbore. */
function vyberPreklad(p: Preklad[]): string | undefined {
  let v: Preklad | undefined;
  for (const x of p) if (!v || poradieJazyka(x.jazyk) < poradieJazyka(v.jazyk)) v = x;
  return v?.text;
}

const vyberPovodny = (p: Preklad[], nazov: string) =>
  (p.find((x) => /^(en|eng)$/.test(x.jazyk) && x.text !== nazov) ?? p.find((x) => !x.jazyk && x.text !== nazov))?.text;

interface Cislovanie { seria?: number; cast?: number }

/** `sezóna.diel.časť` od nuly, za lomkou môže byť celkový počet. */
function cislovanieNs(t: string): Cislovanie {
  const [s, c] = t.split('.').map((x) => x.split('/')[0].trim());
  const v: Cislovanie = {};
  if (/^\d{1,5}$/.test(s)) v.seria = Number(s) + 1;
  if (c && /^\d{1,5}$/.test(c)) v.cast = Number(c) + 1;
  return v;
}

const SERIA = '(?:seri[ae]|rada|sezon[ay]?|season|series|staffel|evad)';
const CAST = '(?:diel|dil|cast|epizod[ay]?|episode|folge|odcinek|odc|resz)';
const S_E = /\bs\s*(\d{1,4})(?:\s*[.,:-]?\s*ep?\.?\s*(\d{1,5}))?\b/;
const KRAT = /\b(\d{1,3})\s*x\s*(\d{1,5})\b/;
const SERIA_ZA = new RegExp(`\\b(\\d{1,4})\\s*\\.?\\s*${SERIA}\\b`);
const SERIA_PRED = new RegExp(`\\b${SERIA}\\s*(\\d{1,4})\\b`);
const CAST_ZA = new RegExp(`\\b(\\d{1,5})\\s*\\.?\\s*${CAST}\\b`);
const CAST_PRED = new RegExp(`\\b(?:${CAST}|ep?)\\s*\\.?\\s*(\\d{1,5})\\b`);
/** „Season 3 Episode 5“: slovo stojí pred číslom, nie za ním ako v „3. série, 5. díl“. */
const SLOVO_PRVE = new RegExp(`^\\D*\\b(?:${SERIA}|${CAST}|ep?)\\b`);

/** Zápis pre diváka: S01E05, 1x05, 3. série, 5. díl, samotné číslo dielu. */
function cislovanieDivak(t: string): Cislovanie {
  const h = hladkaj(t);
  const v: Cislovanie = {};
  const daj = (m: RegExpMatchArray | null) => (m?.[1] === undefined ? undefined : Number(m[1]));
  const oba = h.match(S_E) ?? h.match(KRAT);
  const pred = SLOVO_PRVE.test(h);
  const slovom = (za: RegExp, predtym: RegExp) =>
    (pred ? daj(h.match(predtym)) ?? daj(h.match(za)) : daj(h.match(za)) ?? daj(h.match(predtym)));
  const seria = daj(oba) ?? slovom(SERIA_ZA, SERIA_PRED);
  const cast = oba?.[2] !== undefined ? Number(oba[2])
    : slovom(CAST_ZA, CAST_PRED) ?? daj(h.match(/^\s*\(?(\d{1,5})(?:\s*\/\s*\d+)?\)?\s*$/));
  if (seria !== undefined) v.seria = seria;
  if (cast !== undefined) v.cast = cast;
  return v;
}

/** Hodnotenie na stupnici 0 až 10 zo zápisu 7.8/10, 78% alebo 4/5. Bez stupnice sa neháda. */
function citajHodnotenie(t: string): number | undefined {
  const m = t.replace(/,/g, '.').match(/^\s*(\d+(?:\.\d+)?)\s*(?:\/\s*(\d+(?:\.\d+)?)|%)/);
  if (!m) return undefined;
  const n = Number(m[1]);
  const max = m[2] === undefined ? 100 : Number(m[2]);
  if (!(max > 0) || n > max) return undefined;
  return max === 10 ? n : Math.round((n / max) * 1000) / 100;
}

function citajDlzku(t: string, jednotky?: string): number | undefined {
  const n = /^\d+(\.\d+)?$/.test(t) ? Number(t) : 0;
  if (!n) return undefined;
  if (jednotky === 'seconds') return Math.round(n / 60) || undefined;
  return jednotky === 'hours' ? Math.round(n * 60) : n;
}

const tmdbZTextu = (t: string) => {
  const m = t.match(/(?:^|\/)(movie|tv|series)\/(\d{1,10})(?!\d)/);
  return m ? `${m[1] === 'movie' ? 'movie' : 'tv'}/${m[2]}` : undefined;
};
const imdbZTextu = (t: string) => t.match(/(?:^|[^a-z0-9])(tt\d{5,10})(?!\d)/)?.[1];
const jeAdresa = (t: string, domena: string) => new RegExp(`^https?://(?:[a-z0-9-]+\\.)*${domena.replace('.', '\\.')}/`, 'i').test(t);

/** Údaje z vlastnej adresy `vecernica:relacia?druh=film&zaner=krimi`. */
function vlastneUdaje(t: string, co: string): [string, string][] | undefined {
  const zaciatok = `${VLASTNE}:${co}?`;
  if (!t.startsWith(zaciatok)) return undefined;
  const v: [string, string][] = [];
  for (const cast of t.slice(zaciatok.length).split('&')) {
    const r = cast.indexOf('=');
    if (r < 1) continue;
    try { v.push([cast.slice(0, r), uloz(decodeURIComponent(cast.slice(r + 1)), NAJDLHSI_UDAJ)]); } catch { /* poškodený údaj */ }
  }
  return v;
}

// ---------------------------------------------------------------- čítanie

interface Zaradenie { zanre: string[]; druh: Druh; audiokomentar: boolean; jasne: boolean }

/** Rozpracovaná relácia: druh závisí od dĺžky a tá môže byť známa až na konci. */
interface Rozpracovana { r: Relacia; koniec: number | null; kategorie: string[]; krajiny: string[]; dlzka?: number; vlastne: boolean }

interface Riadok { id: string; relacie: Rozpracovana[]; zaciatky: number[]; bezKonca: boolean }

interface UdajeStanice { nazov?: string; vlastne?: [string, string][] }

/**
 * Prečíta program XMLTV. Uloží relácie, ktoré sa prekrývajú s oknom od–do.
 * Relácie sú zoradené podľa staníc a času, pri rovnakom začiatku na tej
 * istej stanici platí prvá v súbore.
 */
export async function citajXmltv(
  text: string,
  moznosti: { od: number; do: number; priebeh?: (podiel: number) => void },
): Promise<Nacitanie> {
  const { od: oknoOd, do: oknoDo, priebeh } = moznosti;
  const c = new Citac(text);
  const kanaly = new Map<string, UdajeStanice>();
  const riadky = new Map<string, Riadok>();
  const zaradenia = new Map<string, Zaradenie>();
  let chybne = 0, mimoOkna = 0, ulozene = 0, precitane = 0;
  let limit = false, celyKoren = false;

  const zarad = (kategorie: string[], minuty: number, maCast: boolean): Zaradenie => {
    const kluc = `${minuty}|${maCast}|${kategorie.join('|')}`;
    let v = zaradenia.get(kluc);
    if (!v) {
      if (zaradenia.size > 20_000) zaradenia.clear();
      v = {
        zanre: najdiZanre(kategorie),
        druh: najdiDruh(kategorie, minuty, maCast),
        jasne: suKategorieJasne(kategorie),
        audiokomentar: kategorie.some((k) => /audio ?(koment|descri|deskr|popis)/.test(hladkaj(k))),
      };
      zaradenia.set(kluc, v);
    }
    return v;
  };

  const citajStanicu = () => {
    const id = uloz(c.atribut('id') ?? '', NAJDLHSI_UDAJ);
    const u: UdajeStanice = {};
    if (!c.prazdna) while (c.dalsia()) {
      if (jeHlavny(c.meno)) { if (!(c.koncova && c.meno === 'channel')) c.i = c.zaciatok; break; }
      if (c.koncova) continue;
      if (c.meno === 'display-name') {
        const n = c.obsah('text');
        if (n) u.nazov ??= uloz(n, NAJDLHSI_NAZOV);
      } else if (c.meno === 'url' && c.atribut('system') === VLASTNE) {
        u.vlastne ??= vlastneUdaje(c.obsah('text'), 'stanica');
      } else c.obsah('preskoc');
    }
    if (!id.trim() || kanaly.has(id)) return;
    if (kanaly.size >= NAJVIAC_STANIC) { limit = true; return; }
    kanaly.set(id, u);
  };

  /** Dočíta zvyšok relácie. Nepravda znamená, že relácia nie je uzavretá. */
  const pouzavri = (udaj?: () => void): boolean => {
    if (c.prazdna) return true;
    while (c.dalsia()) {
      if (jeHlavny(c.meno)) {
        if (c.koncova && c.meno === 'programme') return true;
        c.i = c.zaciatok;
        return false;
      }
      if (c.koncova || c.meno === 'credits') continue;
      if (udaj) udaj(); else c.obsah('preskoc');
    }
    return false;
  };

  const citajRelaciu = () => {
    const kanal = c.atribut('channel');
    const od = casXmltv(c.atribut('start'));
    const koniec = casXmltv(c.atribut('stop'));
    if (c.poskodena || !kanal?.trim() || od === null || (koniec !== null && (koniec <= od || koniec - od > DEN))) {
      pouzavri();
      chybne++;
      return;
    }
    const idStanice = uloz(kanal, NAJDLHSI_UDAJ);
    let riadok = riadky.get(idStanice);
    if (!riadok) {
      riadok = { id: idStanice, relacie: [], zaciatky: [], bezKonca: false };
      riadky.set(riadok.id, riadok);
    }
    // začiatok relácie tesne za oknom môže byť koncom poslednej v okne
    if (od > oknoOd - DEN && od <= oknoDo + DEN) riadok.zaciatky.push(od);
    if (od >= oknoDo || (koniec ?? od + DEN) <= oknoOd) {
      if (pouzavri()) mimoOkna++; else chybne++;
      return;
    }
    if (ulozene >= NAJVIAC_RELACII) {
      limit = true;
      if (!pouzavri()) chybne++;
      return;
    }

    const nazvy: Preklad[] = [], podnazvy: Preklad[] = [], opisy: Preklad[] = [];
    const kategorie: string[] = [], ludia: string[] = [], krajiny: string[] = [];
    let ns: Cislovanie = {}, divak: Cislovanie = {};
    let rok: number | undefined, hodnotenie: number | undefined, dlzka: number | undefined;
    let tmdb: string | undefined, imdb: string | undefined;
    let premiera = false, nazivo = false, titulky = false, audiokomentar = false;
    let vlastne: [string, string][] | undefined;

    const preklad = (kam: Preklad[]) => {
      const jazyk = zakladJazyka(c.atribut('lang'));
      const t = c.obsah('text');
      if (t) kam.push({ jazyk, text: t });
    };

    const udaj = () => {
      switch (c.meno) {
        case 'title': preklad(nazvy); break;
        case 'sub-title': preklad(podnazvy); break;
        case 'desc': preklad(opisy); break;
        case 'date': {
          // Niektoré súbory sem píšu deň vysielania; rokom vzniku diela nie je.
          const t = c.obsah('text'), m = t.match(/^[1-9]\d{3}/), den = t.match(/^(\d{4})-?(\d\d)-?(\d\d)/);
          if (den && Math.abs(Date.UTC(+den[1], +den[2] - 1, +den[3], 12) - od) <= 2 * DEN) break;
          if (m) rok ??= Number(m[0]);
          break;
        }
        case 'category': {
          const t = orez(c.obsah('text'), NAJDLHSI_UDAJ);
          if (t) kategorie.push(t);
          break;
        }
        case 'country': {
          const t = orez(c.obsah('text'), NAJDLHSI_UDAJ);
          if (t && krajiny.length < 8) krajiny.push(t);
          break;
        }
        case 'actor': case 'director': case 'presenter': {
          const t = c.obsah('text');
          if (t && ludia.length < NAJVIAC_LUDI && !ludia.includes(t)) ludia.push(uloz(t, NAJDLHSI_UDAJ));
          break;
        }
        case 'episode-num': {
          const system = (c.atribut('system') ?? '').toLowerCase();
          const t = c.obsah('text');
          if (/themoviedb|tmdb/.test(system)) tmdb ??= tmdbZTextu(t);
          else if (system.includes('imdb')) imdb ??= imdbZTextu(t);
          else if (system === 'xmltv_ns' || (!system && /^[\d\s/]*\.[\d\s/]*(\.[\d\s/]*)?$/.test(t))) ns = { ...cislovanieNs(t), ...ns };
          else if (system === 'onscreen' || !system) divak = { ...cislovanieDivak(t), ...divak };
          break;
        }
        case 'url': {
          const system = c.atribut('system');
          const t = c.obsah('text');
          if (system === VLASTNE) vlastne ??= vlastneUdaje(t, 'relacia');
          else if (jeAdresa(t, 'themoviedb.org')) tmdb ??= tmdbZTextu(t);
          else if (jeAdresa(t, 'imdb.com')) imdb ??= imdbZTextu(t);
          break;
        }
        case 'star-rating': hodnotenie ??= citajHodnotenie(c.obsah('aj-vnorene')); break;
        case 'length': {
          const jednotky = c.atribut('units');
          dlzka ??= citajDlzku(c.obsah('text'), jednotky);
          break;
        }
        case 'premiere': case 'new': premiera = true; c.obsah('preskoc'); break;
        case 'live': nazivo = true; c.obsah('preskoc'); break;
        case 'subtitles': titulky = true; c.obsah('preskoc'); break;
        case 'audio-described': audiokomentar = true; c.obsah('preskoc'); break;
        default: c.obsah('preskoc');
      }
    };

    const uzavreta = pouzavri(udaj);
    const nazov = vyberPreklad(nazvy);
    if (!uzavreta || !nazov) { chybne++; return; }

    const stanica = riadok.id;
    const r: Relacia = { id: `${stanica}@${od}`, stanica, od, do: 0, nazov: uloz(nazov, NAJDLHSI_NAZOV), druh: 'zabava', zanre: [] };
    const povodny = vyberPovodny(nazvy, nazov);
    const podnazov = vyberPreklad(podnazvy);
    const opis = vyberPreklad(opisy);
    if (povodny) r.povodny = uloz(povodny, NAJDLHSI_NAZOV);
    if (podnazov) r.podnazov = uloz(podnazov, NAJDLHSI_NAZOV);
    if (rok) r.rok = rok;
    if (opis) r.opis = uloz(opis, NAJDLHSI_OPIS);
    if (ludia.length) r.ludia = ludia;
    if (hodnotenie !== undefined) r.hodnotenie = hodnotenie;
    const { seria, cast } = { ...divak, ...ns };
    if (seria !== undefined) r.seria = seria;
    if (cast !== undefined) r.cast = cast;
    if (premiera) r.premiera = true;
    if (titulky) r.titulky = true;
    if (tmdb) r.tmdb = uloz(tmdb, NAJDLHSI_UDAJ);
    if (imdb) r.imdb = uloz(imdb, NAJDLHSI_UDAJ);
    let maVlastne = false;
    for (const [k, h] of vlastne ?? []) {
      if (k === 'druh' && DRUHY.some((d) => d.id === h)) { r.druh = h as Druh; maVlastne = true; }
      else if (k === 'zaner') r.zanre.push(h);
      else if (k === 'nazivo') nazivo = true;
      else if (k === 'audiokomentar') audiokomentar = true;
      else if (k === 'povodneZnenie') r.povodneZnenie = true;
    }
    if (nazivo) r.nazivo = true;
    if (audiokomentar) r.audiokomentar = true;

    riadok.relacie.push({ r, koniec, kategorie, krajiny, dlzka, vlastne: maVlastne });
    if (koniec === null) riadok.bezKonca = true;
    ulozene++;
  };

  while (c.dalsia()) {
    if (c.meno === 'tv') { if (c.koncova || c.prazdna) celyKoren = true; continue; }
    if (c.koncova) continue;
    if (c.meno === 'channel') citajStanicu();
    else if (c.meno === 'programme') {
      citajRelaciu();
      if (++precitane % DAVKA === 0) {
        priebeh?.(Math.min(1, c.i / text.length));
        await new Promise<void>((r) => setTimeout(r, 0));
      }
    }
  }

  /** Doplní koniec, druh a žánre. Nepravda, ak relácia do programu nepatrí. */
  const dokonci = (x: Rozpracovana, zaciatky: number[], menoStanice: string): boolean => {
    const { r } = x;
    const koniec = x.koniec
      ?? prvyVacsi(zaciatky, r.od)
      // posledná relácia bez konca: pomôže len udaná dĺžka
      ?? (x.dlzka ? r.od + x.dlzka * MINUTA : null);
    if (koniec === null || koniec - r.od > DEN) { chybne++; return false; }
    if (koniec <= oknoOd) { mimoOkna++; return false; }
    r.do = koniec;
    if (!x.vlastne) {
      const z = zarad(x.kategorie, Math.round((r.do - r.od) / MINUTA), r.seria !== undefined || r.cast !== undefined);
      r.druh = z.druh;
      r.zanre = [...z.zanre];
      if (z.audiokomentar) r.audiokomentar = true;
      if (!z.jasne) upresniDruh(r, menoStanice);
    }
    const krajiny = najdiKrajiny(x.krajiny);
    if (krajiny.length) r.krajiny = krajiny;
    if (!x.vlastne) doplnZTextu(r);
    if (x.dlzka && (r.druh === 'film' || x.vlastne)) r.dlzkaFilmu = x.dlzka;
    return true;
  };

  // Ten istý rok takmer pri všetkom je rok vysielania, nie rok vzniku.
  let sRokom = 0, tohtorocne = 0;
  for (const { relacie } of riadky.values()) for (const { r, vlastne } of relacie) if (r.rok && !vlastne) { sRokom++; if (jeRokVysielania(r)) tohtorocne++; }
  if (sRokom >= 50 && tohtorocne > .9 * sRokom)
    for (const { relacie } of riadky.values()) for (const { r, vlastne } of relacie) if (!vlastne && jeRokVysielania(r)) delete r.rok;

  let spracovane = 0;
  const program: Program = { stanice: [], relacie: [] };
  for (const riadok of riadky.values()) {
    if (riadok.bezKonca) riadok.zaciatky.sort((a, b) => a - b);
    // triedenie zachová poradie v súbore pri rovnakom začiatku
    if ((spracovane += riadok.relacie.length) > DAVKA) { spracovane = 0; await new Promise<void>((r) => setTimeout(r, 0)); }
    riadok.relacie = riadok.relacie.sort((a, b) => a.r.od - b.r.od).filter((x) => dokonci(x, riadok.zaciatky, kanaly.get(riadok.id)?.nazov ?? riadok.id));
    if (!riadok.relacie.length) continue;
    const { id } = riadok;
    const u = kanaly.get(id);
    const s = zlozStanicu(id, u?.nazov ?? id.trim(), u?.vlastne);
    // Katalóg nepozná každú stanicu. Čo patrí k známej značke alebo má program v našom jazyku, vypnuté neostane.
    if (s.poradie === 4 && !u?.vlastne) {
      const relacie = riadok.relacie.map((x) => x.r);
      s.poradie = jeErotika(s.nazov, relacie) ? 4 : poradieZnacky(s.nazov) ?? (jePreNas(relacie) ? 1 : 4);
    }
    program.stanice.push(s);
  }
  program.stanice = zoradStanice(program.stanice);
  for (const s of program.stanice) {
    let posledny = NaN;
    for (const { r } of riadky.get(s.id)!.relacie) {
      if (r.od !== posledny) program.relacie.push(r);
      posledny = r.od;
    }
  }
  priebeh?.(1);
  return { program, chybne, mimoOkna, skratene: limit || !celyKoren };
}

/** Prvý začiatok neskorší než čas t v zoradenom zozname. */
function prvyVacsi(z: number[], t: number): number | null {
  let a = 0, b = z.length;
  while (a < b) {
    const s = (a + b) >> 1;
    if (z[s] > t) b = s; else a = s + 1;
  }
  return a < z.length ? z[a] : null;
}

function zlozStanicu(id: string, nazov: string, vlastne?: [string, string][]): Stanica {
  const udaje = new Map(vlastne);
  const poradie = Number(udaje.get('poradie'));
  if (poradie === 1 || poradie === 2 || poradie === 3 || poradie === 4) {
    const s: Stanica = { id, nazov, poradie: poradie as Poradie };
    const krajina = udaje.get('krajina');
    if (krajina) s.krajina = krajina;
    if (udaje.has('ukazka')) s.ukazka = true;
    return s;
  }
  const z = zaradStanicu(id, nazov);
  return { id, nazov, ...(z.krajina ? { krajina: z.krajina } : {}), poradie: z.poradie, ...(z.idStanice ? { idStanice: z.idStanice } : {}) };
}

// ---------------------------------------------------------------- zápis

/** Odstráni znaky, ktoré XML 1.0 zakazuje, aj osamelé polovice znakov. */
const cisty = (t: string) => t.replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '');

const naText = (t: string) =>
  cisty(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r/g, '&#13;');
const naAtribut = (t: string) =>
  naText(t).replace(/"/g, '&quot;').replace(/\n/g, '&#10;').replace(/\t/g, '&#9;');

/** Čas v UTC s pásmom +0000: platí v každej krajine aj pri zmene letného času. */
function naCasXmltv(ms: number): string | null {
  if (!Number.isFinite(ms) || Math.abs(ms) > 8.64e15) return null;
  const iso = new Date(ms).toISOString();
  return iso.length === 24 ? `${iso.slice(0, 19).replace(/\D/g, '')} +0000` : null;
}

const naVlastne = (co: string, udaje: [string, string][]) =>
  `<url system="${VLASTNE}">${naText(`${VLASTNE}:${co}?${udaje.map(([k, h]) => `${k}=${encodeURIComponent(cisty(h))}`).join('&')}`)}</url>`;

const jeCislo = (n: number | undefined, od: number): n is number => Number.isInteger(n) && n! >= od && n! <= 99_999;

/**
 * Zapíše program ako XMLTV. Poradie prvkov je podľa opisu formátu. Čo formát
 * nepozná (náš druh a žánre, naživo, poradie stanice), ide do adresy
 * `vecernica:`, ktorú iné programy preskočia.
 */
export function pisXmltv(p: Program): string {
  const v: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE tv SYSTEM "xmltv.dtd">',
    '<tv generator-info-name="Vecernica">',
  ];
  for (const s of p.stanice) {
    const u: [string, string][] = [['poradie', String(s.poradie)]];
    if (s.krajina) u.push(['krajina', s.krajina]);
    if (s.ukazka) u.push(['ukazka', '1']);
    v.push(
      `  <channel id="${naAtribut(s.id)}">`,
      `    <display-name>${naText(s.nazov)}</display-name>`,
      `    ${naVlastne('stanica', u)}`,
      '  </channel>',
    );
  }
  for (const r of p.relacie) {
    const od = naCasXmltv(r.od);
    const koniec = naCasXmltv(r.do);
    if (!od || !koniec) continue;
    const pis = (riadok: string) => v.push(`    ${riadok}`);
    const prvok = (meno: string, t: string | undefined) => { if (t) pis(`<${meno}>${naText(t)}</${meno}>`); };
    v.push(`  <programme start="${od}" stop="${koniec}" channel="${naAtribut(r.stanica)}">`);
    pis(`<title>${naText(r.nazov)}</title>`);
    // druhý názov bez jazyka sa číta ako pôvodný; jazyk nepoznáme, tak ho netvrdíme
    prvok('title', r.povodny);
    prvok('sub-title', r.podnazov);
    prvok('desc', r.opis);
    // model nerozlišuje úlohy, preto sú všetci zapísaní rovnako
    if (r.ludia?.length) pis(`<credits>${r.ludia.map((m) => `<actor>${naText(m)}</actor>`).join('')}</credits>`);
    if (jeCislo(r.rok, 1000) && r.rok <= 9999) pis(`<date>${r.rok}</date>`);
    pis(`<category lang="sk">${naText(nazovDruhu(r.druh))}</category>`);
    for (const z of r.zanre) pis(`<category lang="sk">${naText(nazovZanru(z))}</category>`);
    if (r.audiokomentar) pis('<category lang="sk">Audiokomentár</category>');
    if (r.dlzkaFilmu && r.dlzkaFilmu > 0) pis(`<length units="minutes">${r.dlzkaFilmu}</length>`);
    if (r.tmdb && /^(movie|tv)\/\d{1,10}$/.test(r.tmdb)) pis(`<url system="themoviedb.org">https://www.themoviedb.org/${r.tmdb}</url>`);
    if (r.imdb && /^tt\d{5,10}$/.test(r.imdb)) pis(`<url system="imdb.com">https://www.imdb.com/title/${r.imdb}/</url>`);
    const u: [string, string][] = [['druh', r.druh], ...r.zanre.map((z): [string, string] => ['zaner', z])];
    if (r.nazivo) u.push(['nazivo', '1']);
    if (r.audiokomentar) u.push(['audiokomentar', '1']);
    if (r.povodneZnenie) u.push(['povodneZnenie', '1']);
    pis(naVlastne('relacia', u));
    for (const k of r.krajiny ?? []) pis(`<country lang="sk">${naText(nazovKrajiny(k))}</country>`);
    const maSeriu = jeCislo(r.seria, 0) && r.seria <= 9999;
    const maCast = jeCislo(r.cast, 0);
    if (maSeriu || maCast) {
      const dve = (n: number) => String(n).padStart(2, '0');
      pis(`<episode-num system="onscreen">${maSeriu ? `S${dve(r.seria!)}` : ''}${maCast ? `E${dve(r.cast!)}` : ''}</episode-num>`);
      // séria 0 (špeciály) sa v číslovaní od nuly zapísať nedá
      if (r.seria || r.cast) pis(`<episode-num system="xmltv_ns">${maSeriu && r.seria ? r.seria - 1 : ''}.${maCast && r.cast ? r.cast - 1 : ''}.</episode-num>`);
    }
    if (r.premiera) pis('<premiere />');
    if (r.titulky) pis('<subtitles />');
    if (r.hodnotenie !== undefined && r.hodnotenie >= 0 && r.hodnotenie <= 10) pis(`<star-rating><value>${r.hodnotenie}/10</value></star-rating>`);
    v.push('  </programme>');
  }
  v.push('</tv>', '');
  return v.join('\n');
}
