// SPDX-License-Identifier: Apache-2.0
import type { Stanica } from '../../../03-data/schema/program.ts';
import { klucNazvu } from '../hladanie/text.ts';
import { sOznacenim } from '../pripojky.ts';
import { jeIdStanice, rovnakaStanica } from './stanice.ts';
import { jeCasZmeny } from './stavTitulov.ts';

/**
 * Moje stanice: vlastný výber staníc v poradí diváka, ktorý má byť rovnaký vo viacerých programoch.
 * Každý program píše iba svoj súbor a cudzie číta. Platí zoznam, ktorý človek zmenil naposledy.
 */
export const FORMAT_STANIC = 'moje-stanice';
export const VERZIA_STANIC = 1;

export interface MojaStanica {
  /** označenie v programe, ktorý súbor zapísal; inde neplatí a stanica sa podľa neho nehľadá */
  stanica: string;
  /** trvalé označenie z katalógu staníc; chýba, keď stanicu nepoznáme */
  idStanice?: string;
  nazovStanice: string;
}
/** `zmenene` je v sekundách od roku 1970 (UTC), 0 = človek zoznam ešte nemenil. */
export interface MojeStanice { zmenene: number; stanice: MojaStanica[] }

const jeText = (x: unknown): x is string => typeof x === 'string' && x.length > 0;
/** Čas po roku 2100 je chyba hodín alebo zápisu, nie zmena. */
const jeCas = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x < 4_102_444_800;

export function zapisMojeStanice({ zmenene, stanice }: MojeStanice, zariadenie?: string): string {
  return `${JSON.stringify({ format: FORMAT_STANIC, verzia: VERZIA_STANIC, ...(zariadenie ? { zariadenie } : {}), zmenene, stanice: stanice.map(({ stanica, idStanice, nazovStanice }) => ({ stanica, ...(idStanice ? { idStanice } : {}), nazovStanice })) }, null, 1)}\n`;
}

/** Poškodený súbor sa odmietne celý. Nesmie vyzerať ako prázdny zoznam, ten by vymazal dobrý. S `teraz` sa odmietne aj zmena z budúcnosti. */
export function citajMojeStanice(text: string, teraz?: number): MojeStanice & { vynechane: number } {
  const o = JSON.parse(text) as Record<string, unknown> | null;
  if (o?.format !== FORMAT_STANIC || typeof o.verzia !== 'number') throw new Error('Toto nie sú moje stanice.');
  if (o.verzia > VERZIA_STANIC) throw new Error('Súbor je z novšej verzie programu.');
  if (!Array.isArray(o.stanice) || !jeCas(o.zmenene)) throw new Error('Zoznam staníc je poškodený.');
  if (teraz !== undefined && !jeCasZmeny(o.zmenene, teraz)) throw new Error('Zoznam má čas z budúcnosti. Skontroluj hodiny v počítači.');
  const stanice: MojaStanica[] = [], mam = new Set<string>();
  let vynechane = 0;
  for (const x of o.stanice as Record<string, unknown>[]) {
    if (!jeText(x?.stanica) || !jeText(x.nazovStanice)) { vynechane++; continue; }
    const s: MojaStanica = { stanica: x.stanica, ...(jeIdStanice(x.idStanice) ? { idStanice: x.idStanice } : {}), nazovStanice: x.nazovStanice };
    const kluc = JSON.stringify(s);
    if (!mam.has(kluc)) { mam.add(kluc); stanice.push(s); }
  }
  if (!stanice.length && vynechane) throw new Error('Zoznam staníc je poškodený.');
  return { zmenene: o.zmenene, stanice, vynechane };
}

const kluc = (s: MojaStanica) => s.idStanice ?? rovnakaStanica('', s.nazovStanice);
/** Tie isté stanice v tom istom poradí. Na označení z cudzieho programu nezáleží. */
export const rovnakeStanice = (a: MojaStanica[], b: MojaStanica[]): boolean => a.length === b.length && a.every((s, i) => kluc(s) === kluc(b[i]));

/**
 * Prvé spojenie dvoch zoznamov, ktoré vznikli každý zvlášť: stanice z Večernice v jej poradí a za
 * nimi tie, ktoré boli len v druhom programe. Druhá verzia tej istej stanice sa nestratí. Oba
 * programy takto dôjdu k rovnakému výsledku, nech začne ktorýkoľvek.
 */
export function spojMojeStanice(vlastny: MojeStanice, cudzi: MojeStanice): MojeStanice {
  const mame = new Map<string, number>();
  for (const s of vlastny.stanice) mame.set(kluc(s), (mame.get(kluc(s)) ?? 0) + 1);
  const navyse = cudzi.stanice.filter((s) => { const n = mame.get(kluc(s)) ?? 0; mame.set(kluc(s), n - 1); return n <= 0; });
  const stanice = [...vlastny.stanice, ...navyse];
  return rovnakeStanice(stanice, cudzi.stanice) ? cudzi : { zmenene: Math.max(vlastny.zmenene, cudzi.zmenene) + 1, stanice };
}

/**
 * Čo s cudzím zoznamom. `predSpojenim`: vlastný zoznam zostavil človek skôr, než sa programy
 * spojili, čas zmeny teda nevieme. Vtedy sa zoznamy spoja, aby sa z nich nič nestratilo.
 */
export function ktoreStanicePlatia(vlastny: MojeStanice & { predSpojenim?: boolean }, cudzi: MojeStanice): 'vlastne' | 'cudzie' | 'spojit' {
  if (vlastny.predSpojenim && vlastny.stanice.length) return cudzi.stanice.length || cudzi.zmenene ? 'spojit' : 'vlastne';
  if (cudzi.zmenene !== vlastny.zmenene) return cudzi.zmenene > vlastny.zmenene ? 'cudzie' : 'vlastne';
  return !vlastny.stanice.length && cudzi.stanice.length ? 'cudzie' : 'vlastne';
}

/** Zmena človeka je vždy novšia než tá, z ktorej vyšla, aj keď sa hodiny počítačov líšia. */
export const casZmeny = (teraz: number, predosla: number): number => Math.max(Math.floor(teraz / 1000), predosla + 1);

/**
 * Ku každému záznamu nájde stanicu v programe, najprv podľa trvalého označenia, potom podľa názvu.
 * Jedna stanica sa použije raz. Čo v programe nie je, ostane `null` a čaká na svojom mieste.
 */
export function priradMojeStanice(zoznam: MojaStanica[], stanice: Stanica[]): (string | null)[] {
  const podlaId = new Map<string, Stanica[]>(), podlaNazvu = new Map<string, Stanica[]>(), oznacenie = new Map<string, string | undefined>();
  const pridaj = (kam: Map<string, Stanica[]>, k: string, s: Stanica) => { const v = kam.get(k); if (v) v.push(s); else kam.set(k, [s]); };
  for (const s of stanice) {
    const id = sOznacenim(s).idStanice;
    oznacenie.set(s.id, id);
    if (id) pridaj(podlaId, id, s);
    pridaj(podlaNazvu, rovnakaStanica(s.id, s.nazov), s);
  }
  const pouzite = new Set<string>();
  return zoznam.map((z) => {
    const volne = (v: Stanica[] | undefined) => v?.filter((s) => !pouzite.has(s.id)) ?? [];
    let v = z.idStanice ? volne(podlaId.get(z.idStanice)) : [];
    // Rovnaký názov nestačí, keď trvalé označenia hovoria o dvoch rôznych staniciach.
    if (!v.length) v = volne(podlaNazvu.get(kluc(z))).filter((s) => !z.idStanice || !oznacenie.get(s.id) || oznacenie.get(s.id) === z.idStanice);
    if (!v.length && z.idStanice) v = volne(podlaNazvu.get(rovnakaStanica('', z.nazovStanice))).filter((s) => !oznacenie.get(s.id));
    const nasla = v.find((s) => klucNazvu(s.nazov) === klucNazvu(z.nazovStanice)) ?? v[0];
    if (!nasla) return null;
    pouzite.add(nasla.id);
    return nasla.id;
  });
}

/** Nové poradie viditeľných staníc; tie, čo práve chýbajú, ostanú na svojom mieste. */
export function preusporiadaj(vsetky: string[], viditelne: string[]): string[] {
  const su = new Set(viditelne);
  let i = 0;
  return vsetky.map((id) => (su.has(id) ? viditelne[i++] : id));
}
