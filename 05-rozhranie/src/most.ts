// SPDX-License-Identifier: Apache-2.0
import type { Relacia } from '../../03-data/schema/program.ts';
import { citajZoznam, najdiVHistre, pridajDoHistry, zoznamyHistry } from '../../04-jadro/index.ts';
import type { NajdenyVHistre } from '../../04-jadro/index.ts';
import { TEST } from './rezim.ts';

/** Program pre počítač podáva stránku sám sebe, na žiadnom porte nepočúva (06-aplikacie/pocitac). */
export const aplikacia = location.hostname === 'vecernica.localhost' || location.protocol === 'vecernica:';
/**
 * Spojenie s mostíkom: v programe pre počítač je zabudovaný, inak ho podáva 07-server/most.mjs.
 * Stránka otvorená z disku mostík nemá a nič sa nikam nepýta.
 */
const mameMostik = aplikacia || (location.protocol === 'http:' && /^(127\.0\.0\.1|localhost)$/.test(location.hostname));

/** Mostík odpovedá iba na požiadavky s touto hlavičkou, cudzia stránka ju poslať nemôže. */
const pytaj = (cesta: string, telo?: string) => fetch(cesta, { method: telo === undefined ? 'GET' : 'PUT', body: telo, headers: { 'X-Vecernica': TEST ? 'test' : '1' } });
const siet = async (cesta: string, obnov = false) => (await pytaj(`/most/histra?cesta=${encodeURIComponent(cesta)}${obnov ? '&obnov=1' : ''}`)).json();
const cerstva = (cesta: string) => siet(cesta, true);

const druhHistry = (r: Relacia) => ((r.tmdb ? r.tmdb.startsWith('tv/') : r.druh === 'serial') ? 'show' : 'movie');
const tmdbCislo = (r: Relacia) => (r.tmdb ? Number(r.tmdb.split('/')[1]) : undefined);
const najdi = (r: Relacia) => najdiVHistre(siet, { druh: druhHistry(r), nazov: r.nazov, povodny: r.povodny, rok: r.rok, tmdb: tmdbCislo(r) });

/** Pošle mostíku voľbu a vráti jeho odpoveď, pri odmietnutí chybu s vetou pre človeka. */
async function nastav<T>(cesta: string, telo: string): Promise<T> {
  const o = await pytaj(cesta, telo);
  const v = await o.json() as T & { telo?: { chyba?: string } };
  if (!o.ok) throw new Error(v.telo?.chyba ?? 'Nepodarilo sa.');
  return v;
}

/** Stav aktualizácií, ako ho hlási program pre počítač. */
export interface StavAktualizacii {
  /** Prečo sa aktualizácie zisťovať nedajú. */
  prekazka: string | null;
  zapnute: boolean;
  /** Posledná úspešná kontrola. */
  overene: number | null;
  /** Stiahnutá a overená verzia, nainštaluje sa pri ďalšom spustení. */
  pripravena: string | null;
  /** Verzia, ktorú sa samočinne nainštalovať nepodarilo. */
  rucne: string | null;
}
/** Program od poskytovateľa diváka. Adresa sama sa do stránky nikdy nevráti. */
export interface StavMojhoEpg {
  adresa: boolean;
  nesifrovane: boolean;
  /** kedy sa stiahol súbor, ktorý máme */
  stiahnute: number | null;
  /** kedy poskytovateľ naposledy potvrdil, že je čerstvý */
  overene: number | null;
  chyba: string | null;
  /** pri zozname M3U: čakajú tu názvy staníc, ktoré divák má */
  stanice?: boolean;
}
/** Obec zo zoznamu v programe; `miesto` je jej zaokrúhlená poloha. */
export interface Obec { krajina: string; kraj: string; nazov: string; miesto: string }
/** Priečinok, do ktorého program ukladá relácie označené na stiahnutie. */
export interface PriecinokVyberu { priecinok: string; /** divák ho už potvrdil */ nastaveny: boolean }
/** Čo si programy odovzdávajú tak, že každý píše vlastný súbor. */
export type DruhSuboru = 'moje-stanice' | 'stav-titulov' | 'odporucania';
/** Prenos medzi počítačmi. Kód domácnosti v ňom nikdy nie je. */
export interface StavVymeny {
  stav: 'vypnuta' | 'pripaja' | 'hotova' | 'odmietnuta' | 'caka' | 'plna' | 'neznama' | 'zrusena';
  /** kedy sa naposledy podaril, sekundy UTC */
  kedy?: number | null;
  adresa?: string;
  /** má služba všetko, čo jej chceme dať? */
  odoslane?: boolean;
}
/** Náš záznam pre iné počítače; `odstup` je najkratší čas medzi dvoma zápismi v sekundách. */
export interface ZaznamVymeny { nazov: string; obsah: string; odstup: number }
export interface KoloVymeny extends StavVymeny {
  /** v tomto kole sa volala služba */
  prebehlo?: boolean;
  znacka?: string;
  /** ten istý stav používa aj iný počítač, lebo má skopírovaný disk; stránka si dá nové označenie */
  kopia?: boolean;
  /** chýba, keď sa od `znacka` nič nezmenilo; zmiznute a novsie sú dvojice meno a obsah */
  udaje?: { cudzie: string[]; zmiznute: [string, string][]; novsie: [string, string][] };
}
interface Stav { sluzba?: string | null; vymena?: StavVymeny; mojEpg?: StavMojhoEpg; vyber?: PriecinokVyberu; histra?: boolean; histraZapis?: boolean; pocasie?: boolean; malby?: Record<string, string[]>; tmdb?: boolean; epg?: string[]; stranky?: string[]; program?: { verzia: string; aktualizacie: StavAktualizacii } }
const stav = async () => await (await pytaj('/most/stav')).json() as Stav;

export const most = {
  histra: false,
  /** vie mostík pridať titul do nášho zoznamu v Histre? */
  histraZapis: false,
  /** vie mostík predpoveď počasia? */
  pocasie: false,
  /** maľované obrazy a ikony, ktoré program má, podľa vizáže; kreslené sú v stránke vždy */
  malby: new Map<string, Set<string>>(),
  tmdb: false,
  epg: [] as string[],
  /** stanice, ktorých stránky s programom vie mostík podať */
  stranky: [] as string[],
  /** iba v programe pre počítač */
  mojEpg: undefined as StavMojhoEpg | undefined,
  /** iba v programe pre počítač, inde súbor uloží prehliadač */
  vyber: undefined as PriecinokVyberu | undefined,

  /** iba v programe pre počítač */
  vymena: undefined as StavVymeny | undefined,
  /** adresa služby, s ktorou bola zostavená táto zostava; v zverejnenom kóde žiadna nie je */
  sluzba: '',

  async pripoj(): Promise<void> {
    if (!mameMostik) return;
    try {
      const s = await stav();
      this.histra = s.histra === true; this.histraZapis = s.histraZapis === true; this.pocasie = s.pocasie === true;
      this.malby = new Map(Object.entries(s.malby ?? {}).map(([vizaz, mena]) => [vizaz, new Set(mena.map(String))]));
      this.tmdb = s.tmdb === true; this.epg = Array.isArray(s.epg) ? s.epg.map(String) : [];
      this.stranky = Array.isArray(s.stranky) ? s.stranky.map(String) : [];
      if (aplikacia) { this.mojEpg = s.mojEpg; this.vyber = s.vyber; this.vymena = s.vymena; this.sluzba = s.sluzba ?? ''; }
    } catch { /* mostík nebeží */ }
  },

  /** Verejná stránka s programom na daný deň, alebo null, keď sa nedá získať. */
  async stranka(zdroj: string, den: string): Promise<string | null> {
    const o = await (await pytaj(`/most/stranka?zdroj=${zdroj}&den=${den}`)).json() as { stav: number; telo: unknown };
    return o.stav === 200 && typeof o.telo === 'string' ? o.telo : null;
  },

  obce: async (hladaj: string): Promise<Obec[]> => (await pytaj(`/most/obce?hladaj=${encodeURIComponent(hladaj)}`)).json(),
  /** Odpoveď služby počasia, alebo null, keď sa nedá získať. */
  async predpoved(poloha: string): Promise<unknown> {
    const o = await (await pytaj(`/most/pocasie?miesto=${encodeURIComponent(poloha)}`)).json() as { stav: number; telo: unknown };
    return o.stav === 200 ? o.telo : null;
  },

  /** Adresa odíde rovno do úschovy systému. Prázdna sťahovanie vypne. */
  async adresaEpg(adresa: string): Promise<void> { this.mojEpg = await nastav<StavMojhoEpg>('/most/moj-epg/adresa', adresa); },
  /** Stiahne program od poskytovateľa, ak je na to čas; `hned` je povel diváka. */
  async obnovEpg(kedy: 'denne' | 'hned'): Promise<void> {
    try { this.mojEpg = await nastav<StavMojhoEpg>('/most/moj-epg', kedy); } catch (e) { this.mojEpg = (await stav()).mojEpg; throw e; }
  },
  /** Názvy staníc zo zoznamu M3U, bez adries. Mostík ich odovzdá iba raz. */
  async mojeStanice(): Promise<string> { const o = await pytaj('/most/moj-epg/stanice'); return o.ok ? o.text() : ''; },
  async mojProgram(): Promise<Blob> {
    const o = await pytaj('/most/moj-epg');
    if (!o.ok) throw new Error('Program od poskytovateľa sa nedal načítať.');
    return o.blob();
  },

  /** Verzia a aktualizácie, iba v programe pre počítač. */
  program: async () => (aplikacia ? (await stav()).program : undefined),
  aktualizacie: (volba: 'zapni' | 'vypni' | 'skontroluj' | 'nainstaluj') => nastav<StavAktualizacii>('/most/aktualizacie', volba),
  /** Token odíde rovno do úschovy systému, späť sa už nikdy nevráti. Prázdny ho zmaže. */
  async token(t: string): Promise<void> { this.histra = (await nastav<{ histra: boolean }>('/most/token', t)).histra; this.histraZapis = this.histra && aplikacia; },

  /** Súhlas s ponúknutým priečinkom, alebo okno Windows na výber iného. */
  async priecinokVyberu(volba: 'potvrd' | 'zmen'): Promise<void> { this.vyber = await nastav<PriecinokVyberu>('/most/vyber/priecinok', volba); },
  /** Čo s výberom urobil program, ktorý si ho prevzal. Null, kým nič nezapísal. */
  async stavRelacii(): Promise<string | null> { const t = await (await pytaj('/most/vyber/stav')).text(); return t && t !== 'null' ? t : null; },
  /** Súbory jedného druhu od iných programov v tom istom priečinku. Null, kým sa od `znacka` nezmenili. */
  cudzieSubory: async (druh: DruhSuboru, znacka: string): Promise<{ znacka: string; subory: unknown[] } | null> => (await pytaj(`/most/vyber/subory/${druh}?znacka=${encodeURIComponent(znacka)}`)).json(),
  /** Zapíše náš súbor toho druhu. Cudzie nikdy nemeníme. */
  ulozSpolocny: async (druh: DruhSuboru, text: string): Promise<void> => { await nastav(`/most/vyber/subory/${druh}`, text); },
  /** Uloží výber do priečinka a vráti meno súboru. */
  ulozVyber: async (vyber: string): Promise<string> => (await nastav<{ subor: string }>('/most/vyber', vyber)).subor,

  /** Jedno kolo prenosu medzi počítačmi: naše záznamy dnu, cudzie von. Služby sa program opýta, iba keď je na to čas. */
  async koloVymeny(k: { zariadenie: string; zaznamy?: ZaznamVymeny[]; prevzate: string[]; spojene: string[]; vratit: string[]; znacka: string; kedy: string }): Promise<KoloVymeny> {
    const v = await nastav<KoloVymeny>('/most/vymena/kolo', JSON.stringify(k));
    this.vymena = v;
    return v;
  },
  /** Zapne alebo vypne prenos. Zakladací kód aj pozvánka idú rovno do programu a stránka si ich nepamätá. */
  async nastavVymenu(co: 'zaloz' | 'pripoj' | 'odpoj' | 'zmaz', telo: { zariadenie?: string; adresa?: string; kod?: string } = {}): Promise<void> { this.vymena = await nastav<StavVymeny>(`/most/vymena/${co}`, JSON.stringify(telo)); },
  /** Je v tomto počítači už pripojený iný program? Pýta sa iba na povel človeka. */
  async inyProgram(): Promise<boolean> { return ((await (await pytaj('/most/vymena/iny')).json()) as { iny?: boolean }).iny === true; },
  /** Pozvánka pre ďalší počítač, iba na povel človeka. */
  async pozvanka(): Promise<string> { return ((await (await pytaj('/most/vymena/pozvanka')).json()) as { pozvanka?: string }).pozvanka ?? ''; },

  async najdiHistru(r: Relacia): Promise<number | null> { return (await najdi(r))?.cislo ?? null; },

  /** Pridá titul do nášho zoznamu v Histre. `cislo` je číslo titulu v Histre, ak ho máme. `titul` povie, čo sa podľa názvu našlo. */
  async pridajDoHistry(r: Relacia, cislo?: number): Promise<{ ako: Awaited<ReturnType<typeof pridajDoHistry>>; titul: string }> {
    const druh = druhHistry(r), v: Partial<NajdenyVHistre> | null = tmdbCislo(r) || cislo ? { cislo, tmdb: tmdbCislo(r) } : await najdi(r);
    const nazov = v?.nazov ?? r.nazov, rok = v?.rok ?? r.rok, titul = rok ? `${nazov} (${rok})` : nazov;
    return { titul, ako: v ? await pridajDoHistry((t) => nastav('/most/histra/chcem-vidiet', JSON.stringify(t)), { druh, tmdb: v.tmdb, histra: v.cislo || undefined }) : 'nepozna' };
  },

  /** Divák si čerstvé zoznamy vypýtal; mostík sa aj tak opýta najviac raz za hodinu. */
  zoznamy: () => zoznamyHistry(cerstva),
  zoznam: (id: number) => citajZoznam(cerstva, id),

  async subor(nazov: string): Promise<Blob> {
    const o = await pytaj(`/most/epg/${encodeURIComponent(nazov)}`);
    if (!o.ok) throw new Error('Súbor sa nedal načítať.');
    return o.blob();
  },
};
