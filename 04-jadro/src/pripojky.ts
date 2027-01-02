// SPDX-License-Identifier: Apache-2.0
import type { Program, Relacia, Stanica, Titul } from '../../03-data/schema/program.ts';
import { klucNazvu } from './hladanie/text.ts';
import { jeIdStanice, rozpoznajStanicu } from './program/stanice.ts';

/**
 * Prípojky: jediné miesto, kde sa jadro stretáva s okolím. Jadro nevie, kto
 * mu program dodal ani kto ho zobrazí. Nový zdroj alebo nový odberateľ je
 * nový objekt týchto tvarov, v jadre sa pri tom nič nemení.
 */
export interface Okno { od: number; do: number }

/** Odkiaľ prichádza program: súbor XMLTV, anténa, služba IPTV, miestna sieť… */
export interface ZdrojProgramu {
  id: string;
  nacitaj(okno: Okno, priebeh?: (podiel: number) => void): Promise<Program>;
}

/** Databáza titulov alebo osobný zoznam. */
export interface KatalogTitulov {
  id: string;
  nazov: string;
  najdi(r: Relacia): Promise<Titul | null>;
  odkaz(r: Relacia, t?: Titul): { adresa: string; presny: boolean };
}

/** Kam program odchádza: súbor, iná aplikácia, krabička pri televízore… */
export interface OdberatelProgramu<Vysledok> {
  id: string;
  zapis(p: Program): Vysledok;
}

// ---------- spojenie viacerých zdrojov ----------

/** Trvalé označenie doplní aj staniciam zo staršieho uloženého programu. */
export const sOznacenim = (s: Stanica): Stanica => {
  if (s.idStanice || s.ukazka) return s;
  const id = rozpoznajStanicu({ nazov: s.nazov, tvgId: s.id })?.id;
  return id ? { ...s, idStanice: id } : s;
};

export const klucStanice = (s: Stanica) => s.id.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
export function klucMena(s: Stanica): string {
  // Známa stanica sa spozná aj pod iným názvom, napríklad po premenovaní.
  const znama = rozpoznajStanicu({ nazov: s.nazov, tvgId: s.id })?.id;
  return znama ? znama : `${klucNazvu(s.nazov).replace(/\b(f?hd|uhd|4k|sd|hevc)\b/g, '').replace(/\s+/g, ' ').trim()}|${s.krajina ?? ''}`;
}
const DOPLNKY = ['krajiny', 'povodny', 'podnazov', 'rok', 'opis', 'ludia', 'hodnotenie', 'dlzkaFilmu', 'seria', 'cast', 'premiera', 'nazivo', 'titulky', 'audiokomentar', 'povodneZnenie', 'tmdb', 'imdb', 'odkaz'] as const;

/**
 * Spojí programy z viacerých zdrojov do jedného. Prvý zdroj má prednosť:
 * platia jeho časy aj názvy. Ďalšie zdroje doplnia chýbajúce údaje tej istej
 * relácie, vyplnia medzery a pridajú stanice, ktoré ešte nie sú.
 */
export function spojProgramy(programy: Program[]): Program {
  const stanice: Stanica[] = [];
  const poznane = new Map<string, string>();
  const rozvrh = new Map<string, Relacia[]>();
  for (const p of programy) {
    const preloz = new Map<string, string>();
    // Dve stanice toho istého zdroja sú vždy dve, aj keď sa volajú podobne. Kľúče preto pribudnú až potom.
    const pribudli: [string, string][] = [];
    for (const s of p.stanice) {
      const kluce = [`id:${klucStanice(s)}`, `meno:${klucMena(s)}`];
      const znama = kluce.map((k) => poznane.get(k)).find((x) => x !== undefined);
      const id = znama ?? s.id;
      if (znama === undefined) { stanice.push(s); rozvrh.set(id, []); }
      for (const k of kluce) pribudli.push([k, id]);
      preloz.set(s.id, id);
    }
    for (const [k, id] of pribudli) if (!poznane.has(k)) poznane.set(k, id);
    const nove = new Map<string, Relacia[]>();
    for (const r of p.relacie) {
      const id = preloz.get(r.stanica);
      if (id === undefined || r.do <= r.od) continue;
      const mame = rozvrh.get(id)!;
      // prvá relácia, ktorá končí po začiatku tejto
      let a = 0, b = mame.length;
      while (a < b) { const m = (a + b) >> 1; if (mame[m].do <= r.od) a = m + 1; else b = m; }
      const sused = mame[a];
      if (!sused || sused.od >= r.do) {
        const z = nove.get(id);
        const x = id === r.stanica ? r : { ...r, stanica: id };
        if (z) z.push(x); else nove.set(id, [x]);
        continue;
      }
      for (let i = a; i < mame.length && mame[i].od < r.do; i++) {
        const m = mame[i];
        const rovnaka = klucNazvu(m.nazov) === klucNazvu(r.nazov) || (!!m.povodny && klucNazvu(m.povodny) === klucNazvu(r.povodny));
        if (!rovnaka || Math.abs(m.od - r.od) > 30 * 60_000) continue;
        const v = { ...m };
        for (const k of DOPLNKY) if (v[k] === undefined && r[k] !== undefined) Object.assign(v, { [k]: r[k] });
        if (!v.zanre.length) v.zanre = r.zanre;
        mame[i] = v;
        break;
      }
    }
    for (const [id, z] of nove) {
      const spolu = [...rozvrh.get(id)!, ...z].sort((x, y) => x.od - y.od);
      rozvrh.set(id, spolu.filter((r, i) => i === 0 || r.od >= spolu[i - 1].od));
    }
  }
  return { stanice, relacie: stanice.flatMap((s) => rozvrh.get(s.id)!) };
}

/**
 * Vlastný program diváka doplní z iného zdroja: ľudí, premiéry, odkazy a chýbajúce časy.
 * Časy a názvy ostanú jeho a stanica, ktorú nemá, sa nepridá.
 */
export function obohat(zaklad: Program, doplnok: Program): Program {
  let od = Infinity, koniec = -Infinity;
  for (const r of doplnok.relacie) { if (r.od < od) od = r.od; if (r.do > koniec) koniec = r.do; }
  // Spájajú sa iba dni, ktoré doplnok má; zvyšok veľkého programu sa neprechádza.
  const dnu: Relacia[] = [], mimo: Relacia[] = [];
  for (const r of zaklad.relacie) (r.do > od && r.od < koniec ? dnu : mimo).push(r);
  const nase = new Set(zaklad.stanice.map((s) => s.id));
  const v = spojProgramy([{ stanice: zaklad.stanice, relacie: dnu }, doplnok]);
  return { stanice: zaklad.stanice, relacie: [...mimo, ...v.relacie.filter((r) => nase.has(r.stanica))] };
}

// ---------- neutrálny formát pre iné programy ----------

export const FORMAT = 'program-stanic';
export const VERZIA = 1;

/** JSON pre ľubovoľný iný program. Časy sú celé sekundy od roku 1970 (UTC). */
export const jsonProgramu: OdberatelProgramu<string> = {
  id: 'json',
  zapis: (p) => JSON.stringify({
    format: FORMAT, verzia: VERZIA, stanice: p.stanice.map(sOznacenim),
    relacie: p.relacie.map((r) => ({ ...r, od: Math.round(r.od / 1000), do: Math.round(r.do / 1000) })),
  }),
};

const DRUHY = new Set(['film', 'serial', 'sport', 'dokument', 'deti', 'spravy', 'zabava', 'kultura']);
const jeText = (x: unknown): x is string => typeof x === 'string' && x.length > 0;

/** Prečíta neutrálny JSON. Neznáme polia sa zahodia, chybné záznamy sa vynechajú a spočítajú. */
export function citajJsonProgramu(text: string): { program: Program; vynechane: number } {
  const o = JSON.parse(text) as Record<string, unknown>;
  if (o?.format !== FORMAT || typeof o.verzia !== 'number') throw new Error('Toto nie je program staníc.');
  if (o.verzia > VERZIA) throw new Error('Súbor je z novšej verzie programu.');
  let vynechane = 0;
  const stanice: Stanica[] = [];
  for (const x of Array.isArray(o.stanice) ? o.stanice as Record<string, unknown>[] : []) {
    if (!jeText(x?.id) || !jeText(x.nazov)) { vynechane++; continue; }
    const poradie = [1, 2, 3, 4].includes(x.poradie as number) ? x.poradie as Stanica['poradie'] : 4;
    stanice.push({ id: x.id, nazov: x.nazov, poradie, ...(jeText(x.krajina) ? { krajina: x.krajina } : {}), ...(jeIdStanice(x.idStanice) ? { idStanice: x.idStanice } : {}) });
  }
  const ids = new Set(stanice.map((s) => s.id));
  const relacie: Relacia[] = [];
  const texty = ['povodny', 'podnazov', 'opis', 'tmdb', 'imdb'] as const;
  const cisla = ['rok', 'hodnotenie', 'dlzkaFilmu', 'seria', 'cast'] as const;
  const znaky = ['premiera', 'nazivo', 'titulky', 'audiokomentar', 'povodneZnenie'] as const;
  for (const x of Array.isArray(o.relacie) ? o.relacie as Record<string, unknown>[] : []) {
    if (!jeText(x?.stanica) || !ids.has(x.stanica) || !jeText(x.nazov) || !Number.isFinite(x.od) || !Number.isFinite(x.do) || (x.do as number) <= (x.od as number)) { vynechane++; continue; }
    const r: Relacia = {
      id: jeText(x.id) ? x.id : `${x.stanica}-${x.od}`, stanica: x.stanica, od: (x.od as number) * 1000, do: (x.do as number) * 1000, nazov: x.nazov,
      druh: DRUHY.has(x.druh as string) ? x.druh as Relacia['druh'] : 'zabava', zanre: Array.isArray(x.zanre) ? x.zanre.filter(jeText) : [],
    };
    for (const k of texty) if (jeText(x[k])) r[k] = x[k] as string;
    for (const k of cisla) if (Number.isFinite(x[k])) r[k] = x[k] as number;
    for (const k of znaky) if (x[k] === true) r[k] = true;
    if (Array.isArray(x.ludia)) r.ludia = x.ludia.filter(jeText);
    if (Array.isArray(x.krajiny)) r.krajiny = x.krajiny.filter((k): k is string => jeText(k) && /^[A-Z]{2,3}$/.test(k));
    relacie.push(r);
  }
  return { program: { stanice, relacie }, vynechane };
}
