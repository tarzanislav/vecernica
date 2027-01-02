// SPDX-License-Identifier: Apache-2.0
import type { Program, Relacia, Stanica } from '../../03-data/schema/program.ts';
import { testovacie } from '../../03-data/vzorky/testovacie.ts';
import { ukazka } from '../../03-data/vzorky/ukazka.ts';
import { casZmeny, dohladaj, dniPoziadavky, doplnRelaciu, hladkaj, indexStavov, jeUmeleckaStanica, klucCasti, najdiStav, spojTituly, titulRelacie, priradMojeStanice, rovnakaStanica, rozpoznajStanicu, klucTitulu, najdiTitul, posunDni, rozober, sito, skupinyStanice, stanicaPreWeb, vytvorIndex } from '../../04-jadro/index.ts';
import type { Chod, Index, MojaStanica, Pocasie, PolozkaHistry, Povaha, Rozbor, Skupina, SpojenyTitul, StavTitulu, Tema, Vyniknut, ZdrojTitulov } from '../../04-jadro/index.ts';
import { jeDovolene } from './nastavenia.ts';
import { KLUC_VOLIEB, TEST } from './rezim.ts';
import type { ZoznamyDivaka } from './trezor.ts';

/** Na čo je relácia označená. */
export type Ucel = 'stiahnutie' | 'zhliadnutie';
export type Oznacena = Relacia & { ucel: Ucel };
export type Zobrazenie = 'domov' | 'teraz' | 'sosovka' | 'stlpce' | 'temy' | 'zoznam' | 'vecer';
/** Vybrané stanice so všetkým, čo treba na ich vrátenie. */
export interface MojVyber { oblubene: string[]; nazvyMojich: Record<string, string>; cakajuce: Record<string, MojaStanica> }
export interface UpravaStanice { vypnuta?: boolean; nazov?: string; posun?: number; miesto?: number }

const H = 3_600_000;
/** Tituly označené v ukážke; pri vlastných údajoch sa zahodia. */
const UKAZKOVE = ['movie/13', 'movie/771', 'movie/496243', 'tv/87108'];

/** Trvalé voľby diváka. Ukladajú sa len v tomto prehliadači. */
export const volby = {
  zobrazenie: 'sosovka' as Zobrazenie,
  /** čím sa program otvára: domovskou stránkou, alebo tým, čo bolo otvorené naposledy */
  zaciatok: 'domov' as 'domov' | 'naposledy',
  /** čí kalendár mien ukázať na domovskej stránke */
  meniny: 'sk' as 'sk' | 'cz' | 'obe' | 'nie',
  /** obec pre počasie, poloha je zaokrúhlená asi na 10 km; prázdna = bez počasia */
  miesto: { nazov: '', poloha: '' },
  text: '',
  lenZhody: false,
  skupina: 'vsetky' as Skupina,
  podrobne: true,
  sila: 0,
  /** koľko hodín naraz ukáže mriežka; 0 = podľa šírky okna */
  hodin: 0,
  /** veľkosť písma a farby druhov */
  pismo: 'bezne' as 'bezne' | 'vacsie' | 'velke',
  farby: 'ano' as 'ano' | 'nie',
  /** Chcem vidieť pridávať aj do Histry; kým sa divák nerozhodne, program sa opýta */
  chcemDoHistry: 'opytaj' as 'opytaj' | 'ano' | 'nie',
  /** na čo sa práve označuje */
  oznacitNa: 'stiahnutie' as Ucel,
  /** označené relácie, kým ich divák nepotvrdí */
  oznacene: [] as Oznacena[],
  /** relácie, ktoré stanica presunula alebo vyradila, v pôvodnom čase */
  zmeny: [] as Relacia[],
  /** čo má v celkovom pohľade vyniknúť */
  vyniknut: 'filmy' as Vyniknut,
  /** plagáty z písma nad programom; vypnuté = iba text */
  plagaty: true,
  /** plagáty aj v Prehľade, nielen na domovskej stránke */
  plagatyPrehlad: true,
  /** kresby pri filmoch, v jedálničku a pri oznamoch */
  kresby: true,
  tema: 'vecernica',
  /** ovládanie a veľkosť ako na televízore; auto = podľa zariadenia */
  tv: 'auto' as 'auto' | 'ano' | 'nie',
  svetlo: 'auto' as 'auto' | 'den' | 'noc' | 'zariadenie',
  ukazkove: true,
  videne: UKAZKOVE.slice(0, 2),
  chcem: UKAZKOVE.slice(2),
  /** čo divák označil ako videné alebo chcené a kedy; `videne` a `chcem` sú to isté iba ako kľúče */
  stavy: {} as Record<string, StavTitulu>,
  /** náhodná značka tohto programu v tomto počítači pre spoločné súbory; nikdy nie názov počítača */
  zariadenie: '',
  /** pozreté, stiahnuté a odporúčania mať spoločné s druhým programom v tomto počítači */
  spolocneTituly: true,
  /** Môj TV program: vybrané stanice v poradí diváka a ich názvy, aby výber prežil zmenu zdroja */
  oblubene: [] as string[],
  nazvyMojich: {} as Record<string, string>,
  /** stanice z druhého programu, ktoré tu program nemajú; v `oblubene` čakajú na svojom mieste */
  cakajuce: {} as Record<string, MojaStanica>,
  /** kedy človek zmenil Môj TV program, sekundy UTC; 0 = nikdy, -1 = skôr, než sa čas začal zapisovať */
  mojeZmenene: 0,
  /** Môj TV program na iných počítačoch: 0 = ešte sme ho nečítali, 1 = čítali, 2 = už v ňom nejaká stanica bola */
  stanicePrenos: 0,
  /** predošlý Môj TV program, keď ho nahradil zoznam z druhého programu */
  mojePredtym: { oblubene: [], nazvyMojich: {}, cakajuce: {} } as MojVyber,
  /** Môj TV program mať rovnaký aj v druhom programe, cez priečinok v tomto počítači */
  spolocneStanice: true,
  histra: {} as Record<string, number>,
  /** ukazovať v programe, čo je v zoznamoch z Histry; vypnuté = na zoznamy sa nikdy nepýtame */
  zoznamyHistry: false,
  vecerOd: 1170, vecerDo: 1410, povaha: 'najlepsi' as Povaha,
  /** uchovať program a archív v tomto zariadení */
  archiv: true,
  /** minulé dni, ktoré už máme celé zo stránok staníc */
  doplnene: [] as string[],
  /** neúplné minulé dni: ktoré stanice už deň dali */
  ciastocne: {} as Record<string, string[]>,
  /** ktorá stanica starý deň nedala a kedy; v ten deň sa jej na staré dni už nepýtame */
  mlcia: {} as Record<string, string>,
  /** ktorý stiahnutý program od poskytovateľa je už načítaný */
  epgStiahnute: 0,
  /** ktorým čítačom bolo prečítané */
  epgCitanie: 0,
  temy: { obdobie: 'den' as 'den' | 'tyzden' | 'archiv', forma: '' as '' | 'film' | 'serial', produkcia: '' as '' | 'SK' | 'CZ' | 'CS', csDo: 1992, tema: '' as '' | Tema, podtema: '', zoradenie: 'cas' as 'cas' | 'hodnotenie' },
  jedalnicek: { rozsah: 'den' as 'vecer' | 'den' | 'tyzden', den: ['ranajky', 'dopoludnie', 'obed', 'popoludnie', 'vecera', 'hlavny', 'dezert'] as Chod[], tyzden: ['vecera', 'hlavny', 'dezert'] as Chod[] },
  upravy: {} as Record<string, UpravaStanice>,
};
/** Poškodená alebo staršia uložená voľba sa preskočí, platí predvolená. */
export function prevezmiVolby(ulozene: unknown): void {
  if (typeof ulozene !== 'object' || ulozene === null) return;
  const druh = (x: unknown) => (Array.isArray(x) ? 'pole' : x === null ? 'nic' : typeof x);
  for (const [k, v] of Object.entries(ulozene)) {
    if (!Object.keys(volby).includes(k)) continue;
    const kluc = k as keyof typeof volby, predvolena = volby[kluc];
    if (druh(v) !== druh(predvolena) || (typeof v === 'number' && !Number.isFinite(v))) continue;
    if (!jeDovolene(k, v)) continue;
    if (kluc !== 'temy' && kluc !== 'jedalnicek') { (volby as Record<string, unknown>)[k] = v; continue; }
    // Skupiny volieb sa preberajú po jednej, aby novšia verzia nestratila nové položky.
    const ciel = predvolena as unknown as Record<string, unknown>;
    for (const [x, y] of Object.entries(v as object)) if (x in ciel && druh(y) === druh(ciel[x]) && jeDovolene(`${k}.${x}`, y)) ciel[x] = y;
  }
}
try {
  const ulozene = JSON.parse(localStorage.getItem(KLUC_VOLIEB) ?? '{}');
  prevezmiVolby(ulozene);
  // Zoznam zo staršej verzie zostavil človek, iba nevieme kedy.
  if (volby.oblubene.length && ulozene.mojeZmenene === undefined) volby.mojeZmenene = -1;
} catch { /* bez uloženia */ }
// Archív je v pamäti prehliadača, testovací program sa vypočíta vždy znova.
if (TEST) { volby.archiv = false; volby.ukazkove = false; for (const k of ['videne', 'chcem'] as const) volby[k] = volby[k].filter((x) => !UKAZKOVE.includes(x)); }
let casovac = 0;
let naposledyUlozene = 0, nejdeUlozit = false;
function zapisVolby(): void {
  clearTimeout(casovac); casovac = 0; naposledyUlozene = Date.now();
  try { localStorage.setItem(KLUC_VOLIEB, JSON.stringify(volby)); nejdeUlozit = false; } catch { if (!nejdeUlozit && typeof document !== 'undefined') document.dispatchEvent(new Event('nejde-ulozit')); nejdeUlozit = true; }
}
/** Prvá zmena sa zapíše hneď, aby sa nestratila pri zatvorení okna; rýchle ďalšie, napríklad písmená, naraz o chvíľu. */
export function uloz(): void {
  if (Date.now() - naposledyUlozene > 1000) { zapisVolby(); return; }
  clearTimeout(casovac);
  casovac = setTimeout(zapisVolby, 200) as unknown as number;
}
if (typeof addEventListener === 'function') addEventListener('pagehide', () => { if (casovac) zapisVolby(); });

/** Uložené označenia, bez poškodených a starších než mesiac. */
export function oznaceneZVolieb(): Map<string, Oznacena> {
  return new Map<string, Oznacena>(volby.oznacene.filter((r) => typeof r?.stanica === 'string' && typeof r.nazov === 'string' && Number.isFinite(r.od) && Number.isFinite(r.do) && typeof r.druh === 'string' && r.do > r.od && r.od > Date.now() - 31 * 86_400_000 && Array.isArray(r.zanre) && r.zanre.every((z) => typeof z === 'string') && ['stiahnutie', 'zhliadnutie'].includes(r.ucel)).map((r) => [`${r.stanica}|${r.od}`, r] as const));
}

export const testovaciProgram = (): Program => testovacie(Date.now(), (id) => stanicaPreWeb({ id, nazov: id, idStanice: id, poradie: 1 })?.nazov);

/** Program a z neho odvodené údaje. */
export const p = {
  teraz: Date.now(),
  den: 0,
  stred: Date.now(),
  zdroj: TEST ? { nazov: 'testovacie údaje', vlastny: true } : { nazov: 'ukážka', vlastny: false },
  surovy: (TEST ? testovaciProgram() : ukazka(Date.now())) as Program,
  /** zapnuté stanice a ich relácie */
  vsetky: [] as Stanica[],
  vsetkyRelacie: [] as Relacia[],
  /** Kým si divák sám nezvolí inú skupinu, program sa otvára s jeho stanicami. */
  zacniMojim: true,
  pocasie: null as Pocasie | null,
  hodnotene: false,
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
  /** stav titulov z iných programov, ako ho naposledy zapísali */
  cudzieTituly: [] as ZdrojTitulov[],
  /** stav titulov z iných počítačov, ako naposledy prišiel */
  webTituly: [] as ZdrojTitulov[],
  /** naše a cudzie stavy spojené po tituloch */
  tituly: [] as SpojenyTitul[],
  /** to isté pri tituloch a častiach, ktoré sú v programe, podľa kľúča titulu */
  stavy: new Map<string, SpojenyTitul>(),
  nazvy: new Set<string>(),
  rozbor: rozober('') as Rozbor,
  /** dni, ktoré menuje požiadavka; null = platí zvolený deň */
  dni: null as number[] | null,
  zhody: new Set<string>(),
  /** koľko relácií vyhovuje na staniciach mimo zvolenej skupiny */
  zhodInde: 0,
  pripnute: new Set<string>(),
  /** označené relácie na odovzdanie inému programu, podľa stanice a začiatku */
  vybrane: oznaceneZVolieb(),
  /** označené relácie, ktoré stanica z programu medzitým vyradila */
  zmiznute: new Set<string>(),
  vynechane: new Set<string>(),
  /** prvé spustenie: kým program staníc nepríde, ukážka by miatla */
  uvitanie: '' as '' | 'nacitava' | 'zlyhalo',
  /** starý deň, ktorý sa práve hľadá */
  hladanyDen: null as number | null,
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
  for (const k of Object.keys(volby.stavy)) if (k === stary || k.startsWith(`${stary}#`)) { const n = novy + k.slice(stary.length); volby.stavy[n] ??= volby.stavy[k]; delete volby.stavy[k]; uloz(); }
}

const klucPolozky = (t: PolozkaHistry) => (t.cislo ? `${t.druh}/${t.cislo}` : `${t.druh}|${t.nazov}|${t.rok ?? ''}`);

const kluce = new Map<string, string>();
/** `rovnakaStanica` s pamäťou: pýta sa pri každom načítaní programu na tie isté stovky staníc. */
function klucStanice(id: string, nazov: string): string {
  const k = `${id}\n${nazov}`, mam = kluce.get(k);
  if (mam !== undefined) return mam;
  const v = rovnakaStanica(id, nazov);
  kluce.set(k, v);
  return v;
}

/** Vybrané stanice, ktoré majú v novom zdroji iné id, nájde podľa názvu. Čo nenájde, nechá čakať. */
function prenesMoje(): void {
  const mame = new Map(p.surovy.stanice.map((s) => [s.id, s.nazov]));
  if (volby.oblubene.every((id) => mame.has(id))) return;
  const podlaKluca = new Map<string, string>();
  for (const s of p.surovy.stanice) { const k = klucStanice(s.id, s.nazov); if (!podlaKluca.has(k)) podlaKluca.set(k, s.id); }
  const obsadene = new Set(volby.oblubene);
  volby.oblubene = volby.oblubene.map((id) => {
    const nazov = volby.nazvyMojich[id];
    const nove = mame.has(id) || !nazov ? undefined : podlaKluca.get(volby.cakajuce[id]?.idStanice ?? klucStanice(id, nazov));
    if (!nove || obsadene.has(nove)) return id;
    obsadene.add(nove);
    delete volby.nazvyMojich[id]; delete volby.cakajuce[id];
    volby.nazvyMojich[nove] = nazov;
    if (volby.upravy[nove]?.vypnuta ?? true) volby.upravy[nove] = { ...volby.upravy[nove], vypnuta: false };
    return nove;
  });
  uloz();
}

/** Pridá stanicu na koniec Môjho programu alebo ju z neho odoberie. */
export function vyberStanice(ids: string[], vybrat: boolean): void {
  const zmena = new Set(ids);
  zmenilMoje();
  volby.oblubene = vybrat ? [...volby.oblubene, ...ids.filter((id) => !volby.oblubene.includes(id))] : volby.oblubene.filter((id) => !zmena.has(id));
  for (const s of p.surovy.stanice) if (zmena.has(s.id)) {
    if (!vybrat) { delete volby.nazvyMojich[s.id]; continue; }
    volby.nazvyMojich[s.id] = s.nazov;
    if (volby.upravy[s.id]?.vypnuta ?? s.poradie === 4) volby.upravy[s.id] = { ...volby.upravy[s.id], vypnuta: false };
  }
  uloz(); pripravProgram();
}

/** Človek zmenil Môj TV program. V ukážke sú stanice vymyslené, tá sa nepočíta. */
export function zmenilMoje(): void {
  if (!p.zdroj.vlastny) return;
  volby.mojeZmenene = casZmeny(Date.now(), Math.max(0, volby.mojeZmenene));
  if (typeof document !== 'undefined') setTimeout(() => document.dispatchEvent(new Event('moje-zmenene')));
}

/** Môj TV program v podobe pre iné programy. Čo tu program nemá, sa vracia tak, ako prišlo. */
export function mojeStanice(): MojaStanica[] {
  const mame = new Map(p.surovy.stanice.map((s) => [s.id, s]));
  return volby.oblubene.filter((id) => mame.has(id) || !ukazkove.has(id)).map((id) => {
    if (volby.cakajuce[id]) return volby.cakajuce[id];
    const s = mame.get(id), nazov = s?.nazov ?? volby.nazvyMojich[id] ?? id;
    const idStanice = s?.idStanice ?? rozpoznajStanicu({ nazov, tvgId: id })?.id;
    return { stanica: id, ...(idStanice ? { idStanice } : {}), nazovStanice: nazov };
  });
}

const vyberDivaka = (): MojVyber => ({ oblubene: volby.oblubene, nazvyMojich: volby.nazvyMojich, cakajuce: volby.cakajuce });
/** Nahradí Môj TV program zoznamom z druhého programu a doterajší odloží. Vráti, či sa niečo zmenilo. */
export function nahradMoje(zoznam: MojaStanica[], zmenene: number): boolean {
  const predtym = vyberDivaka(), podla = priradMojeStanice(zoznam, p.surovy.stanice), pred = JSON.stringify(mojeStanice());
  volby.oblubene = []; volby.nazvyMojich = {}; volby.cakajuce = {}; volby.mojeZmenene = zmenene;
  zoznam.forEach((z, i) => {
    // Vlastná stanica, ktorá tu práve chýba, sa z druhého programu vráti pod svojím označením.
    const znama = podla[i] ?? (predtym.oblubene.includes(z.stanica) && !predtym.cakajuce[z.stanica] && predtym.nazvyMojich[z.stanica] === z.nazovStanice ? z.stanica : null), id = znama ?? `~${i + 1}`;
    volby.oblubene.push(id); volby.nazvyMojich[id] = z.nazovStanice;
    if (!znama) volby.cakajuce[id] = z;
  });
  const zmena = JSON.stringify(mojeStanice()) !== pred;
  if (zmena) {
    if (predtym.oblubene.length) volby.mojePredtym = predtym;
    zapniMoje();
  }
  uloz();
  if (zmena) pripravProgram();
  return zmena;
}
/** Vybraná stanica musí byť v programe zapnutá. */
function zapniMoje(): void {
  const moje = new Set(volby.oblubene);
  for (const s of p.surovy.stanice) if (moje.has(s.id) && (volby.upravy[s.id]?.vypnuta ?? s.poradie === 4)) volby.upravy[s.id] = { ...volby.upravy[s.id], vypnuta: false };
}
/** Vymení Môj TV program za odložený. Je to zmena človeka, preto platí aj pre druhý program. */
export function vratMoje(): void {
  const teraz = vyberDivaka();
  Object.assign(volby, volby.mojePredtym); volby.mojePredtym = teraz;
  zapniMoje(); zmenilMoje(); uloz(); pripravProgram();
}

type ZoznamTitulov = 'videne' | 'chcem';
const POLE = { videne: 'pozrete', chcem: 'chcem' } as const;

/** Staršie označenie pozná iba kľúč: číslo databázy alebo názov s rokom, prípadne aj časť. */
function titulZKluca(kluc: string): StavTitulu {
  const [, titul, seria, cast] = /^(.*?)(?:#(\d*)x(\d+))?$/s.exec(kluc)!, i = titul.lastIndexOf('|');
  const je = /^(?:movie|tv)\/\d+$/.test(titul) ? { tmdb: titul } : /^tt\d+$/.test(titul) ? { imdb: titul } : { klucTitulu: titul, ...(cast ? { klucCasti: kluc } : {}), ...(Number(titul.slice(i + 1)) ? { rok: Number(titul.slice(i + 1)) } : {}) };
  return { ...je, ...(seria ? { seria: Number(seria) } : {}), ...(cast ? { cast: Number(cast) } : {}) };
}
/** Čo videl a chce vidieť divák tohto programu. Kde čas zmeny nepoznáme, je 1 a prebije ho každá neskoršia zmena. */
export function mojeTituly(): StavTitulu[] {
  if (volby.ukazkove) return [];
  return [...new Set([...Object.keys(volby.stavy), ...volby.videne, ...volby.chcem])].map((k) => {
    const t = volby.stavy[k] ?? titulZKluca(k), stary = (z: ZoznamTitulov) => (volby[z].includes(k) ? { ano: true, zmenene: 1 } : undefined);
    const pozrete = t.pozrete ?? stary('videne'), chcem = t.chcem ?? stary('chcem');
    return { ...t, ...(pozrete ? { pozrete } : {}), ...(chcem ? { chcem } : {}) };
  });
}

/** Spojí naše označenia so stavom z iných programov a nájde ich tituly v programe. */
export function obnovTituly(): void {
  const moje = mojeTituly();
  p.stavy = new Map();
  // Program z tohto počítača čítame z priečinka, cez web od neho ide to isté neskôr.
  const cudzie = [...p.cudzieTituly, ...p.webTituly.filter((z) => !p.cudzieTituly.some((x) => x.tu && !x.zanikol && x.zariadenie === z.zariadenie))];
  p.tituly = moje.length || cudzie.length ? spojTituly([{ zariadenie: volby.zariadenie, tituly: moje, tu: true }, ...cudzie]) : [];
  if (!p.tituly.length) return;
  const x = indexStavov(p.tituly);
  for (const [k, relacie] of p.podlaTitulu) {
    const s = najdiStav(x, titulRelacie(relacie[0]));
    if (s) p.stavy.set(k, s);
    if (!x.casti || relacie[0].druh !== 'serial') continue;
    for (const r of relacie) { const c = klucCasti(r); if (c === undefined || p.stavy.has(c)) continue; const y = najdiStav(x, titulRelacie(r, true)); if (y) p.stavy.set(c, y); }
  }
}

/** Je titul alebo časť videná či chcená? Zmena človeka v ktoromkoľvek programe má prednosť pred zoznamom z Histry. */
export function maTitul(z: ZoznamTitulov, kluc: string): boolean {
  const s = p.stavy.get(kluc)?.[POLE[z]];
  return s ? s.ano : volby[z].includes(kluc) || p.zoZoznamov[z].has(kluc);
}
export function mnozinaTitulov(z: ZoznamTitulov): Set<string> {
  const v = new Set([...volby[z], ...p.zoZoznamov[z]]);
  for (const [k, t] of p.stavy) { const s = t[POLE[z]]; if (s?.ano) v.add(k); else if (s) v.delete(k); }
  return v;
}
/** Koľko titulov je v zozname, aj tých, ktoré sa teraz nevysielajú. Bez zoznamov z Histry. */
export const pocetTitulov = (z: ZoznamTitulov): number => (volby.ukazkove ? volby[z].length : p.tituly.filter((t) => t[POLE[z]]?.ano).length);

/** Označí titul alebo jednu časť, druhý raz označenie zruší. Vráti, či je teraz označený. */
export function prepniTitul(z: ZoznamTitulov, r: Relacia, cast = false): boolean {
  const kluc = (cast && klucCasti(r)) || klucTitulu(r), ano = !maTitul(z, kluc), i = volby[z].indexOf(kluc);
  if (ano && i < 0) volby[z].push(kluc); else if (!ano && i >= 0) volby[z].splice(i, 1);
  if (!volby.ukazkove) {
    const predosla = Math.max(p.stavy.get(kluc)?.[POLE[z]]?.zmenene ?? 0, volby.stavy[kluc]?.[POLE[z]]?.zmenene ?? 0);
    volby.stavy[kluc] = { ...volby.stavy[kluc], ...titulRelacie(r, cast), [POLE[z]]: { ano, zmenene: casZmeny(Date.now(), predosla) } };
  }
  uloz(); obnovTituly();
  if (typeof document !== 'undefined') setTimeout(() => document.dispatchEvent(new Event('tituly-zmenene')));
  return ano;
}

const ukazkove = new Set<string>();
/** Označené relácie idú za programom: keď stanica film posunie, posunie sa aj označenie. */
function dorovnajOznacene(): void {
  const nove = new Map<string, Oznacena>();
  p.zmiznute = new Set();
  let zmena = false;
  for (const [k, r] of p.vybrane) {
    const nasla = dohladaj(r, p.podlaStanice.get(r.stanica) ?? []);
    const { opis, ludia, ...v } = nasla ? { ...nasla, ucel: r.ucel } : r;
    const kluc = `${v.stanica}|${v.od}`;
    if (nasla === null) p.zmiznute.add(k);
    if (nasla && (kluc !== k || v.do !== r.do)) zmena = true;
    if (!nove.has(kluc)) nove.set(kluc, v);
  }
  p.vybrane = nove;
  if (zmena) { volby.oznacene = [...nove.values()]; uloz(); }
}

/** Premietne úpravy staníc (vypnutie, názov, posun, poradie) do programu. */
export function pripravProgram(): void {
  prenesMoje();
  const u = volby.upravy;
  const poradie = new Map(p.surovy.stanice.map((s, i) => [s.id, u[s.id]?.miesto ?? i]));
  p.vsetky = p.surovy.stanice
    .filter((s) => !(u[s.id]?.vypnuta ?? s.poradie === 4))
    .map((s) => (u[s.id]?.nazov ? { ...s, nazov: u[s.id].nazov! } : s))
    .sort((a, b) => poradie.get(a.id)! - poradie.get(b.id)!);
  p.podlaStanice = new Map(p.vsetky.map((s) => [s.id, []]));
  // Čo divák označil v ukážke, v skutočnom programe nič neznamená.
  if (!p.zdroj.vlastny) for (const s of p.surovy.stanice) ukazkove.add(s.id);
  else for (const [k, r] of [...p.vybrane]) if (ukazkove.has(r.stanica) && !poradie.has(r.stanica)) p.vybrane.delete(k);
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
  if (p.zdroj.vlastny) dorovnajOznacene();
  p.hodnotene = p.vsetkyRelacie.some((r) => r.hodnotenie !== undefined);
  obnovTituly();
  p.nazvy = new Set();
  for (const [r] of p.podlaTitulu.values()) { const n = hladkaj(r.nazov).replace(/[^\p{L}\d]+/gu, ' ').trim(); if (n.includes(' ')) p.nazvy.add(n); }
  vyberSkupinu();
}

/** Zúži program na zvolenú skupinu staníc. */
export function vyberSkupinu(): void {
  const obl = new Set(volby.oblubene);
  p.skupiny = new Map(p.vsetky.map((s) => [s.id, skupinyStanice(s, p.podlaStanice.get(s.id) ?? [], obl)]));
  const ma = (k: Skupina) => p.vsetky.some((s) => p.skupiny.get(s.id)!.has(k));
  if (p.zacniMojim && ma('oblubene')) volby.skupina = 'oblubene';
  if (!ma(volby.skupina)) volby.skupina = 'vsetky';
  p.stanice = p.vsetky.filter((s) => p.skupiny.get(s.id)!.has(volby.skupina));
  if (volby.skupina === 'oblubene') { const miesto = new Map(volby.oblubene.map((id, i) => [id, i])); p.stanice.sort((a, b) => miesto.get(a.id)! - miesto.get(b.id)!); }
  const ids = new Set(p.stanice.map((s) => s.id));
  p.relacie = volby.skupina === 'vsetky' ? p.vsetkyRelacie : p.vsetkyRelacie.filter((r) => ids.has(r.stanica));
  prepocitaj();
}

const kontext = (den: number) => ({
  teraz: p.teraz, polnoc: polnocDna(den),
  videne: mnozinaTitulov('videne'), chcem: mnozinaTitulov('chcem'), oblubeneStanice: new Set(volby.oblubene),
});

export function prepocitaj(): void {
  p.rozbor = rozober(volby.text, p.vsetky, { nazvy: p.nazvy, teraz: p.teraz });
  p.dni = dniPoziadavky(p.rozbor.filter, p.teraz);
  if (p.dni && !p.dni.includes(p.den)) p.den = p.dni[0];
  p.zhody = new Set();
  p.zhodInde = 0;
  if (p.rozbor.prazdny) return;
  const o = okno();
  const sedi = sito(p.rozbor.filter, kontext(p.den));
  const vyhovuje = (r: Relacia) => r.do > o.od && r.od < o.do && sedi(r);
  for (const r of p.relacie) if (vyhovuje(r)) p.zhody.add(r.id);
  if (volby.skupina === 'oblubene') p.zhodInde = p.vsetkyRelacie.filter(vyhovuje).length - p.zhody.size;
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

/** Pridá stanicu do Môjho programu alebo ju odoberie. Vráti, či v ňom teraz je. */
export function prepniStanicu(id: string): boolean {
  const ano = !volby.oblubene.includes(id);
  vyberStanice([id], ano);
  return ano;
}

/** Tituly zo zoznamu na pozretie, ktoré sa budú vysielať. */
export function radar(): Relacia[] {
  const v: Relacia[] = [];
  for (const k of mnozinaTitulov('chcem')) {
    const r = (p.podlaTitulu.get(k) ?? []).filter((x) => x.od > p.teraz - 10 * 60_000).sort((a, b) => a.od - b.od)[0];
    if (r) v.push(r);
  }
  return v.sort((a, b) => a.od - b.od);
}

/** Tituly zo zoznamu na pozretie, ktoré za posledný mesiac išli a najbližšie sa už neopakujú. */
export function zmeskane(): Relacia[] {
  const v: Relacia[] = [];
  for (const k of mnozinaTitulov('chcem')) {
    const z = p.podlaTitulu.get(k) ?? [];
    if (!z.length || z.some((x) => x.do > p.teraz) || maTitul('videne', k)) continue;
    v.push(z.reduce((a, b) => (b.od > a.od ? b : a)));
  }
  return v.sort((a, b) => b.od - a.od);
}

/** Číslo titulu v Histre: zadané ručne, nájdené cez mostík alebo zo zoznamu. */
export const cisloHistry = (kluc: string): number | undefined => volby.histra[kluc] || p.zHistry.get(kluc)?.cislo || undefined;
