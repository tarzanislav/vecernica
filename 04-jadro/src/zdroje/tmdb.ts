// SPDX-License-Identifier: Apache-2.0
import {
  hodnotenie, jeZaznam, kladne, klucNazvu, nazvyNaHladanie, platneImdb, pole, pytaj, rokZDatumu, vycisti, zhodaPodlaNazvu,
} from './histra.ts';
import type { Dotaz, Kandidat, Siet, Sluzba, Zaznam } from './histra.ts';

/**
 * TMDB (themoviedb.org): doplnkový zdroj. Kľúč tu nie je, pridáva ho miestny
 * mostík. Cesty sú vzhľadom na https://api.themoviedb.org/3/ a bez lomky na začiatku.
 *
 * Rozhranie ho zatiaľ nepoužíva. Pri zapojení treba do okna O programe pridať
 * predpísanú vetu a schválené logo TMDB, žiadajú to podmienky služby.
 */
export interface NajdenyVTmdb {
  /** napríklad movie/603 alebo tv/1396, rovnako ako v dátovom modeli */
  tmdb: string;
  imdb?: string;
  nazov: string;
  povodny: string;
  rok?: number;
  /** v minútach, iba pri filme */
  dlzkaFilmu?: number;
  hodnotenie?: number;
}

const TMDB: Sluzba = { nazov: 'TMDB', kluc: 'Kľúč TMDB' };
const JAZYK = 'sk-SK';
/** Koľko výsledkov s iným názvom sa overí podľa prekladov. */
const NAJVIAC_OVERENI = 2;

interface KandidatTmdb extends Kandidat { tmdb: number }

function kandidatZ(x: unknown, film: boolean): KandidatTmdb | null {
  if (!jeZaznam(x)) return null;
  const tmdb = kladne(x.id);
  const nazov = vycisti(film ? x.title : x.name);
  const povodny = vycisti(film ? x.original_title : x.original_name);
  if (!tmdb || (!nazov && !povodny)) return null;
  return {
    cislo: 0, tmdb, nazov: nazov || povodny, povodny: povodny || nazov,
    rok: rokZDatumu(film ? x.release_date : x.first_air_date),
  };
}

/** Všetky ďalšie názvy titulu z prekladov a alternatívnych názvov. */
function dalsieNazvy(detail: Zaznam): Set<string> {
  const nazvy = new Set<string>();
  const pridaj = (x: unknown) => { const k = klucNazvu(vycisti(x)); if (k) nazvy.add(k); };
  if (jeZaznam(detail.translations)) {
    for (const p of pole(detail.translations.translations)) {
      if (jeZaznam(p) && jeZaznam(p.data)) { pridaj(p.data.title); pridaj(p.data.name); }
    }
  }
  if (jeZaznam(detail.alternative_titles)) {
    for (const p of [...pole(detail.alternative_titles.titles), ...pole(detail.alternative_titles.results)]) {
      if (jeZaznam(p)) pridaj(p.title);
    }
  }
  return nazvy;
}

export async function najdiVTmdb(siet: Siet, dotaz: Dotaz): Promise<NajdenyVTmdb | null> {
  const film = dotaz.druh === 'movie';
  const typ = film ? 'movie' : 'tv';

  const detail = async (cislo: number, navyse = ''): Promise<Zaznam | null> => {
    const telo = await pytaj(siet, TMDB, `${typ}/${cislo}?language=${JAZYK}&append_to_response=external_ids${navyse}`);
    return jeZaznam(telo) ? telo : null;
  };
  const zloz = (k: KandidatTmdb, d: Zaznam | null): NajdenyVTmdb => {
    const v = (d && kandidatZ(d, film)) || k;
    const dlzka = film && d ? kladne(d.runtime) : undefined;
    const znamka = d && kladne(d.vote_count) ? hodnotenie(d.vote_average) : undefined;
    return {
      tmdb: `${typ}/${k.tmdb}`,
      imdb: d ? platneImdb(jeZaznam(d.external_ids) ? d.external_ids.imdb_id : undefined) ?? platneImdb(d.imdb_id) : undefined,
      nazov: v.nazov, povodny: v.povodny, rok: v.rok ?? k.rok, dlzkaFilmu: dlzka, hodnotenie: znamka,
    };
  };

  if (dotaz.tmdb) {
    const d = await detail(dotaz.tmdb);
    const k = d && kandidatZ(d, film);
    if (k) return zloz(k, d);
  }

  // Číslo nepoznáme alebo už v TMDB nie je: hľadá sa podľa názvu, najprv s rokom.
  const bezCisla: Dotaz = { ...dotaz, tmdb: undefined };
  const kandidati = new Map<number, KandidatTmdb>();
  const nazvy = nazvyNaHladanie(dotaz);
  for (const rok of dotaz.rok ? [dotaz.rok, undefined] : [undefined]) {
    for (const nazov of nazvy) {
      const filter = rok ? `&${film ? 'year' : 'first_air_date_year'}=${rok}` : '';
      const telo = await pytaj(siet, TMDB,
        `search/${typ}?language=${JAZYK}&include_adult=false&query=${encodeURIComponent(nazov)}${filter}`);
      for (const x of pole(jeZaznam(telo) ? telo.results : null)) {
        const k = kandidatZ(x, film);
        if (k && !kandidati.has(k.tmdb)) kandidati.set(k.tmdb, k);
      }
      const zhoda = zhodaPodlaNazvu([...kandidati.values()], bezCisla);
      if (zhoda) return zloz(zhoda, await detail(zhoda.tmdb));
    }
  }

  // České alebo iné miestne meno: TMDB titul našlo, ale po slovensky sa volá inak.
  // Uzná sa len vtedy, keď sedí rok a hľadaný názov je medzi prekladmi titulu.
  if (dotaz.rok === undefined) return null;
  const hladane = nazvy.map(klucNazvu).filter(Boolean);
  // Titul s rovnakým menom, ktorý už prešiel vyššie, bol nejednoznačný; preklad by to nerozhodol.
  const neiste = [...kandidati.values()].filter((k) => k.rok !== undefined && Math.abs(k.rok - dotaz.rok!) <= 1);
  if (neiste.some((k) => hladane.includes(klucNazvu(k.nazov)) || hladane.includes(klucNazvu(k.povodny)))) return null;
  for (const k of neiste.slice(0, NAJVIAC_OVERENI)) {
    const d = await detail(k.tmdb, ',translations,alternative_titles');
    if (!d) continue;
    const mena = dalsieNazvy(d);
    if (hladane.some((h) => mena.has(h))) return zloz(k, d);
  }
  return null;
}
