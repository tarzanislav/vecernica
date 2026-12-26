// SPDX-License-Identifier: Apache-2.0
import type { Program, Relacia, Stanica } from '../../03-data/schema/program.ts';
import { ukazka } from '../../03-data/vzorky/ukazka.ts';
import { dniPoziadavky, doplnRelaciu, hladkaj, jeUmeleckaStanica, klucTitulu, najdiTitul, posunDni, rozober, sito, skupinyStanice, vytvorIndex } from '../../04-jadro/index.ts';
import type { Chod, Index, PolozkaHistry, Povaha, Rozbor, Skupina, Tema } from '../../04-jadro/index.ts';
import type { ZoznamyDivaka } from './trezor.ts';

export type Zobrazenie = 'teraz' | 'sosovka' | 'stlpce' | 'temy' | 'zoznam' | 'vecer';
export interface UpravaStanice { vypnuta?: boolean; nazov?: string; posun?: number; miesto?: number }

const H = 3_600_000;
/** Tituly označené v ukážke; pri vlastných údajoch sa zahodia. */
const UKAZKOVE = ['movie/13', 'movie/771', 'movie/496243', 'tv/87108'];

/** Trvalé voľby diváka. Ukladajú sa len v tomto prehliadači. */
export const volby = {
  zobrazenie: 'sosovka' as Zobrazenie,
  text: '',
  lenZhody: false,
  skupina: 'vsetky' as Skupina,
  podrobne: true,
  sila: 0.78,
  tema: 'vecernica',
  /** ovládanie a veľkosť ako na televízore; auto = podľa zariadenia */
  tv: 'auto' as 'auto' | 'ano' | 'nie',
  svetlo: 'auto' as 'auto' | 'den' | 'noc',
  ukazkove: true,
  videne: UKAZKOVE.slice(0, 2),
  chcem: UKAZKOVE.slice(2),
  oblubene: [] as string[],
  histra: {} as Record<string, number>,
  /** ukazovať v programe, čo je v zoznamoch z Histry; vypnuté = na zoznamy sa nikdy nepýtame */
  zoznamyHistry: false,
  vecerOd: 1170, vecerDo: 1410, povaha: 'najlepsi' as Povaha,
  /** uchovať program a mesiac dozadu v tomto zariadení */
  archiv: true,
  temy: { obdobie: 'den' as 'den' | 'tyzden' | 'archiv', forma: '' as '' | 'film' | 'serial', produkcia: '' as '' | 'SK' | 'CZ' | 'CS', csDo: 1992, tema: '' as '' | Tema, podtema: '', zoradenie: 'cas' as 'cas' | 'hodnotenie' },
  jedalnicek: { rozsah: 'den' as 'vecer' | 'den' | 'tyzden', den: ['ranajky', 'dopoludnie', 'obed', 'popoludnie', 'vecera', 'hlavny', 'dezert'] as Chod[], tyzden: ['vecera', 'hlavny', 'dezert'] as Chod[] },
  upravy: {} as Record<string, UpravaStanice>,
};
const KLUC = 'vecernica.volby.1';
const MOZNOSTI: Partial<Record<keyof typeof volby, string[]>> = {
  zobrazenie: ['teraz', 'sosovka', 'stlpce', 'temy', 'zoznam', 'vecer'],
  tv: ['auto', 'ano', 'nie'], svetlo: ['auto', 'den', 'noc'], povaha: ['najlepsi', 'pokojny', 'pestry'],
};
/** Poškodená alebo staršia uložená voľba sa preskočí, platí predvolená. */
export function prevezmiVolby(ulozene: unknown): void {
  if (typeof ulozene !== 'object' || ulozene === null) return;
  const druh = (x: unknown) => (Array.isArray(x) ? 'pole' : x === null ? 'nic' : typeof x);
  for (const [k, v] of Object.entries(ulozene)) {
    if (!Object.keys(volby).includes(k)) continue;
    const kluc = k as keyof typeof volby, predvolena = volby[kluc];
    if (druh(v) !== druh(predvolena) || (typeof v === 'number' && !Number.isFinite(v))) continue;
    if (MOZNOSTI[kluc] && !MOZNOSTI[kluc].includes(v as string)) continue;
    if (kluc !== 'temy' && kluc !== 'jedalnicek') { (volby as Record<string, unknown>)[k] = v; continue; }
    // Skupiny volieb sa preberajú po jednej, aby novšia verzia nestratila nové položky.
    const ciel = predvolena as unknown as Record<string, unknown>;
    for (const [x, y] of Object.entries(v as object)) if (x in ciel && druh(y) === druh(ciel[x])) ciel[x] = y;
  }
}
try { prevezmiVolby(JSON.parse(localStorage.getItem(KLUC) ?? '{}')); } catch { /* bez uloženia */ }
let casovac = 0;
export function uloz(): void {
  clearTimeout(casovac);
  casovac = setTimeout(() => { try { localStorage.setItem(KLUC, JSON.stringify(volby)); } catch { /* bez uloženia */ } }, 200) as unknown as number;
}

/** Program a z neho odvodené údaje. */
export const p = {
  teraz: Date.now(),
  den: 0,
  stred: Date.now(),
  zdroj: { nazov: 'ukážka', vlastny: false },
  surovy: ukazka(Date.now()) as Program,
  /** zapnuté stanice a ich relácie */
  vsetky: [] as Stanica[],
  vsetkyRelacie: [] as Relacia[],
  /** to isté iba pre zvolenú skupinu */
  stanice: [] as Stanica[],
  relacie: [] as Relacia[],
  skupiny: new Map<string, Set<Skupina>>(),
  podlaId: new Map<string, Relacia>(),
  /** dni, z ktorých máme program, ako posun od dneška */
  dniData: new Map<number, number>(),
  umelecke: new Set<string>(),
  podlaStanice: new Map<string, Relacia[]>(),
  podlaTitulu: new Map<string, Relacia[]>(),
  /** zoznamy z Histry uložené v tomto zariadení */
  zoznamy: { cas: 0, zoznamy: [] } as ZoznamyDivaka,
  index: null as Index | null,
  zHistry: new Map<string, PolozkaHistry>(),
  zoZoznamov: { chcem: new Set<string>(), videne: new Set<string>() },
  nazvy: new Set<string>(),
  rozbor: rozober('') as Rozbor,
  /** dni, ktoré menuje požiadavka; null = platí zvolený deň */
  dni: null as number[] | null,
  zhody: new Set<string>(),
  pripnute: new Set<string>(),
  vynechane: new Set<string>(),
};

export const polnocDna = (den: number) => posunDni(new Date(p.teraz).setHours(0, 0, 0, 0), den);

/** Dnešok je plávajúce okno od pred dvoch hodín, ostatné dni idú od piatej do piatej. */
export function okno(den = p.den): { od: number; do: number } {
  if (den === 0) {
    const od = new Date(p.teraz - 2 * H).setMinutes(0, 0, 0);
    return { od, do: Math.max(od + 24 * H, polnocDna(1) + 5 * H) };
  }
  return { od: polnocDna(den) + 5 * H, do: polnocDna(den + 1) + 5 * H };
}

export const stanica = (id: string) => p.vsetky.find((s) => s.id === id);
export const nazovStanice = (id: string) => stanica(id)?.nazov ?? id;
export const vOkne = (id: string, o = okno()) => (p.podlaStanice.get(id) ?? []).filter((r) => r.do > o.od && r.od < o.do);

/** Vlastné údaje nahrádzajú ukážku, preto s ňou zmiznú aj jej značky. */
export function zabudniUkazkove(): void {
  if (!volby.ukazkove) return;
  volby.ukazkove = false;
  volby.videne = volby.videne.filter((k) => !UKAZKOVE.includes(k));
  volby.chcem = volby.chcem.filter((k) => !UKAZKOVE.includes(k));
  uloz();
}

export function nastavZoznamy(z: ZoznamyDivaka): void {
  p.zoznamy = z;
  p.index = volby.zoznamyHistry && z.zoznamy.length ? vytvorIndex(z.zoznamy.flatMap((x) => x.polozky)) : null;
  pripravProgram();
}

/** Zapne alebo vypne zoznamy z Histry v programe. Uložené zoznamy ostanú, kým ich divák neodoberie. */
export function prepniZoznamyHistry(zapnute: boolean): void {
  volby.zoznamyHistry = zapnute; uloz();
  nastavZoznamy(p.zoznamy);
}

/** Titul teraz poznáme presnejšie: jeho značky sa presunú pod nový kľúč. */
function premenuj(stary: string, novy: string): void {
  for (const zoznam of [volby.videne, volby.chcem]) {
    const i = zoznam.indexOf(stary);
    if (i >= 0) { if (zoznam.includes(novy)) zoznam.splice(i, 1); else zoznam[i] = novy; uloz(); }
    zoznam.forEach((k, j) => { if (k.startsWith(`${stary}#`)) { zoznam[j] = novy + k.slice(stary.length); uloz(); } });
  }
}

const klucPolozky = (t: PolozkaHistry) => (t.cislo ? `${t.druh}/${t.cislo}` : `${t.druh}|${t.nazov}|${t.rok ?? ''}`);

/** Premietne úpravy staníc (vypnutie, názov, posun, poradie) do programu. */
export function pripravProgram(): void {
  const u = volby.upravy;
  const poradie = new Map(p.surovy.stanice.map((s, i) => [s.id, u[s.id]?.miesto ?? i]));
  p.vsetky = p.surovy.stanice
    .filter((s) => !(u[s.id]?.vypnuta ?? s.poradie === 4))
    .map((s) => (u[s.id]?.nazov ? { ...s, nazov: u[s.id].nazov! } : s))
    .sort((a, b) => poradie.get(a.id)! - poradie.get(b.id)!);
  p.podlaStanice = new Map(p.vsetky.map((s) => [s.id, []]));
  p.podlaTitulu = new Map();
  p.podlaId = new Map();
  p.dniData = new Map();
  p.umelecke = new Set(p.vsetky.filter(jeUmeleckaStanica).map((s) => s.id));
  const zaciatokDneska = polnocDna(0) + 5 * H;
  p.vsetkyRelacie = [];
  p.zHistry = new Map();
  p.zoZoznamov = { chcem: new Set(), videne: new Set() };
  const ulohy = { chcem: new Set<string>(), videne: new Set<string>() };
  for (const z of p.zoznamy.zoznamy) if (z.uloha !== 'udaje') for (const t of z.polozky) ulohy[z.uloha].add(klucPolozky(t));
  for (const r0 of p.surovy.relacie) {
    const zoznam = p.podlaStanice.get(r0.stanica);
    if (!zoznam) continue;
    const posun = (u[r0.stanica]?.posun ?? 0) * H;
    let r = posun ? { ...r0, od: r0.od + posun, do: r0.do + posun } : r0;
    const t0 = p.index && najdiTitul(p.index, r);
    if (t0) {
      const stary = klucTitulu(r);
      r = doplnRelaciu(r, t0);
      const novy = klucTitulu(r);
      if (stary !== novy) premenuj(stary, novy);
      if (!p.zHistry.has(novy)) {
        p.zHistry.set(novy, t0);
        const kp = klucPolozky(t0);
        if (ulohy.videne.has(kp)) p.zoZoznamov.videne.add(novy);
        else if (ulohy.chcem.has(kp)) p.zoZoznamov.chcem.add(novy);
      }
    }
    zoznam.push(r); p.vsetkyRelacie.push(r); p.podlaId.set(r.id, r);
    const den = Math.floor((r.od - zaciatokDneska) / (24 * H));
    p.dniData.set(den, (p.dniData.get(den) ?? 0) + 1);
    const k = klucTitulu(r);
    const t = p.podlaTitulu.get(k);
    if (t) t.push(r); else p.podlaTitulu.set(k, [r]);
  }
  for (const z of p.podlaStanice.values()) z.sort((a, b) => a.od - b.od);
  p.nazvy = new Set();
  for (const [r] of p.podlaTitulu.values()) { const n = hladkaj(r.nazov).replace(/[^\p{L}\d]+/gu, ' ').trim(); if (n.includes(' ')) p.nazvy.add(n); }
  vyberSkupinu();
}

/** Zúži program na zvolenú skupinu staníc. */
export function vyberSkupinu(): void {
  const obl = new Set(volby.oblubene);
  p.skupiny = new Map(p.vsetky.map((s) => [s.id, skupinyStanice(s, p.podlaStanice.get(s.id) ?? [], obl)]));
  if (!p.vsetky.some((s) => p.skupiny.get(s.id)!.has(volby.skupina))) volby.skupina = 'vsetky';
  p.stanice = p.vsetky.filter((s) => p.skupiny.get(s.id)!.has(volby.skupina));
  const ids = new Set(p.stanice.map((s) => s.id));
  p.relacie = volby.skupina === 'vsetky' ? p.vsetkyRelacie : p.vsetkyRelacie.filter((r) => ids.has(r.stanica));
  prepocitaj();
}

const kontext = (den: number) => ({
  teraz: p.teraz, polnoc: polnocDna(den),
  videne: new Set([...volby.videne, ...p.zoZoznamov.videne]), chcem: new Set([...volby.chcem, ...p.zoZoznamov.chcem]), oblubeneStanice: new Set(volby.oblubene),
});

export function prepocitaj(): void {
  p.rozbor = rozober(volby.text, p.vsetky, { nazvy: p.nazvy, teraz: p.teraz });
  p.dni = dniPoziadavky(p.rozbor.filter, p.teraz);
  if (p.dni && !p.dni.includes(p.den)) p.den = p.dni[0];
  p.zhody = new Set();
  if (p.rozbor.prazdny) return;
  const o = okno();
  const sedi = sito(p.rozbor.filter, kontext(p.den));
  for (const r of p.relacie) if (r.do > o.od && r.od < o.do && sedi(r)) p.zhody.add(r.id);
}

/** Vyhovuje relácia požiadavke v dlhšom období? Každý deň sa posudzuje zvlášť, aby „večer“ platilo pre každý. */
export function sitoObdobia(odDna: number, poDen: number): (r: Relacia) => boolean {
  if (p.rozbor.prazdny) return () => true;
  const dni = new Map<number, (r: Relacia) => boolean>();
  const zaciatok = polnocDna(0) + 5 * H, zaklad = kontext(0);
  for (let d = odDna; d <= poDen; d++) dni.set(d, sito(p.rozbor.filter, { ...zaklad, polnoc: polnocDna(d) }));
  return (r) => dni.get(Math.floor((r.od - zaciatok) / (24 * H)))?.(r) ?? false;
}

export const jeZhoda = (r: Relacia) => p.rozbor.prazdny || p.zhody.has(r.id);

export function prepni(zoznam: 'videne' | 'chcem' | 'oblubene', kluc: string): boolean {
  const i = volby[zoznam].indexOf(kluc);
  if (i >= 0) volby[zoznam].splice(i, 1); else volby[zoznam].push(kluc);
  uloz();
  if (zoznam === 'oblubene') vyberSkupinu();
  return i < 0;
}

/** Tituly zo zoznamu na pozretie, ktoré sa budú vysielať. */
export function radar(): Relacia[] {
  const v: Relacia[] = [];
  for (const k of new Set([...volby.chcem, ...p.zoZoznamov.chcem])) {
    const r = (p.podlaTitulu.get(k) ?? []).filter((x) => x.od > p.teraz - 10 * 60_000).sort((a, b) => a.od - b.od)[0];
    if (r) v.push(r);
  }
  return v.sort((a, b) => a.od - b.od);
}

/** Tituly zo zoznamu na pozretie, ktoré za posledný mesiac išli a najbližšie sa už neopakujú. */
export function zmeskane(): Relacia[] {
  const v: Relacia[] = [];
  for (const k of new Set([...volby.chcem, ...p.zoZoznamov.chcem])) {
    const z = p.podlaTitulu.get(k) ?? [];
    if (!z.length || z.some((x) => x.do > p.teraz) || p.zoZoznamov.videne.has(k) || volby.videne.includes(k)) continue;
    v.push(z.reduce((a, b) => (b.od > a.od ? b : a)));
  }
  return v.sort((a, b) => b.od - a.od);
}

/** Číslo titulu v Histre: zadané ručne, nájdené cez mostík alebo zo zoznamu. */
export const cisloHistry = (kluc: string): number | undefined => volby.histra[kluc] || p.zHistry.get(kluc)?.cislo || undefined;
