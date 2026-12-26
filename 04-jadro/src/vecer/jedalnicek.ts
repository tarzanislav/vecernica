// SPDX-License-Identifier: Apache-2.0
import type { Relacia } from '../../../03-data/schema/program.ts';
import { casDna, klucTitulu } from '../hladanie/filter.ts';
import { temyRelacie } from '../program/temy.ts';
import type { Tema } from '../program/temy.ts';

/**
 * TV jedálniček: odporúčanie na celý deň alebo týždeň naprieč stanicami.
 * Deň má chody ako jedlo. Na každý chod sa vyberie jedna relácia tak, aby
 * sa nič neprekrývalo, nič sa neopakovalo a deň nebol jednotvárny.
 */
export type Chod = 'ranajky' | 'dopoludnie' | 'obed' | 'popoludnie' | 'vecera' | 'hlavny' | 'dezert';
interface Predpis { id: Chod; nazov: string; od: number; do: number; dlzka: [number, number]; chute: Partial<Record<Tema, number>>; vecerny?: boolean }

/** Chod sa začína v okne od–do (minúty od polnoci) a má primeranú dĺžku. */
export const CHODY: Predpis[] = [
  { id: 'ranajky', nazov: 'Raňajky', od: 360, do: 540, dlzka: [10, 125], chute: { spravy: 0.25, zabava: 0.25, deti: 0.1, dokument: 0.1 } },
  { id: 'dopoludnie', nazov: 'Desiata', od: 540, do: 710, dlzka: [20, 120], chute: { dokument: 0.2, serial: 0.1, deti: 0.1, umenie: 0.1 } },
  { id: 'obed', nazov: 'Obed', od: 710, do: 850, dlzka: [20, 100], chute: { spravy: 0.1, dokument: 0.15, komedia: 0.1, serial: 0.1, zabava: 0.1 } },
  { id: 'popoludnie', nazov: 'Olovrant', od: 850, do: 1060, dlzka: [40, 200], chute: { film: 0.15, rozpravka: 0.25, dokument: 0.1, sport: 0.1, komedia: 0.1 } },
  { id: 'vecera', nazov: 'Večera', od: 1060, do: 1190, dlzka: [15, 80], chute: { spravy: 0.45, dokument: 0.1, komedia: 0.1, rozpravka: 0.05 } },
  { id: 'hlavny', nazov: 'Hlavný chod', od: 1190, do: 1310, dlzka: [75, 240], chute: { film: 0.3, komedia: 0.25, krimi: 0.2, biografia: 0.25 }, vecerny: true },
  { id: 'dezert', nazov: 'Dezert', od: 1310, do: 1470, dlzka: [20, 150], chute: { umenie: 0.25, komedia: 0.15, krimi: 0.1, serial: 0.1 }, vecerny: true },
];

export interface ZadanieJedalnicka {
  /** polnoci dní, na ktoré sa skladá */
  dni: number[];
  chody: Chod[];
  teraz: number;
  /** úprava podľa človeka: kladná je chuť, záporná nechuť; približne −1 až 1 */
  bonus?: (r: Relacia) => number;
  /** dôvod, ktorý má prednosť pred všeobecným, napríklad „je v tvojom zozname“ */
  dovod?: (r: Relacia) => string | undefined;
  pripnute?: Set<string>;
  vynechane?: Set<string>;
  umelecka?: (stanica: string) => boolean;
}
/** body = ako dobre relácia sadla do chodu; slúži na porovnanie a na vysvetlenie výberu */
export interface Jedlo { chod: Chod; relacia: Relacia | null; body: number; preco: string; ine: Relacia[] }

const MIN = 60_000;
const VYRAZNE: Tema[] = ['krimi', 'komedia', 'biografia', 'rozpravka', 'umenie', 'dokument', 'deti', 'film', 'serial', 'sport', 'spravy', 'zabava'];
const NAJMENEJ = 0.25, NAJ_KANDIDATOV = 24, SIRKA_HLADANIA = 40;

interface Kandidat { r: Relacia; body: number; tema: Tema; kluc: string; pevny: boolean }
interface Cesta { body: number; koniec: number; vyber: (Kandidat | null)[] }

const kvalita = (r: Relacia) => (r.hodnotenie === undefined ? 0.3 : Math.min(1.1, Math.max(0, (r.hodnotenie - 5) / 4)));

function kandidati(relacie: Relacia[], polnoc: number, c: Predpis, z: ZadanieJedalnicka, uzBolo: Set<string>): Kandidat[] {
  const v: Kandidat[] = [], zaciatok = casDna(polnoc, c.od), koniec = casDna(polnoc, c.do);
  for (const r of relacie) {
    const dlzka = (r.do - r.od) / MIN;
    if (r.od < zaciatok || r.od >= koniec || dlzka < 5 || r.do <= z.teraz) continue;
    const pevny = z.pripnute?.has(r.id) ?? false;
    const kluc = klucTitulu(r);
    if (!pevny && (z.vynechane?.has(r.id) || r.od < z.teraz - 10 * MIN)) continue;
    const temy = temyRelacie(r, z.umelecka?.(r.stanica));
    const tema = VYRAZNE.find((t) => temy.includes(t))!;
    // Správy a počasie sa opakujú každý deň, pri ostatnom je opakovanie na závadu.
    const opakovane = uzBolo.has(kluc) && r.druh !== 'spravy' ? 0.7 : 0;
    // Desivé cez deň a pre najmenších neskoro večer nepatrí.
    const nevhodne = c.vecerny ? (r.druh === 'deti' ? 0.7 : 0) : r.zanre.some((g) => g === 'horor' || g === 'triler') ? 0.6 : r.zanre.includes('krimi') && c.od < 700 ? 0.2 : 0;
    const chut = Math.max(0, ...temy.map((t) => c.chute[t] ?? 0));
    const mimo = dlzka < c.dlzka[0] || dlzka > c.dlzka[1] ? 0.35 : 0;
    const body = kvalita(r) + chut - mimo - opakovane - nevhodne + (r.premiera ? 0.08 : 0) + (z.bonus?.(r) ?? 0) + (pevny ? 100 : 0);
    // Radšej voľný chod než vybrať niečo iba preto, aby tam niečo bolo.
    if (body >= NAJMENEJ) v.push({ r, body, tema, kluc, pevny });
  }
  return v.sort((a, b) => b.body - a.body || a.r.od - b.r.od).slice(0, NAJ_KANDIDATOV);
}

const desatinne = (n: number) => n.toLocaleString('sk-SK', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function vysvetli(k: Kandidat, ostatni: Kandidat[], z: ZadanieJedalnicka): string {
  const vlastny = z.dovod?.(k.r);
  if (vlastny) return vlastny;
  if (k.pevny) return 'Pripol si to.';
  const h = k.r.hodnotenie;
  if (h !== undefined) {
    if (!ostatni.some((o) => (o.r.hodnotenie ?? 0) > h) && h >= 7) return `Najlepšie hodnotené v tomto čase (${desatinne(h)}).`;
    if (h >= 7.5) return `Vysoko hodnotené (${desatinne(h)}) a časom sem zapadá.`;
    return `Zapadá časom, hodnotenie ${desatinne(h)}.`;
  }
  if (k.r.druh === 'spravy') return 'Prehľad dňa v čase, keď ho býva treba.';
  if (k.r.premiera) return 'Premiéra; hodnotenie ešte nepoznáme.';
  return 'Vybrané podľa času a druhu, hodnotenie nepoznáme.';
}

/** Vráti jedálniček pre každý deň; chod bez vhodnej relácie ostane prázdny. */
export function zlozJedalnicek(relacie: Relacia[], z: ZadanieJedalnicka): Jedlo[][] {
  const predpisy = CHODY.filter((c) => z.chody.includes(c.id));
  const uzBolo = new Set<string>();
  let vcera = new Map<Chod, Tema>();
  return z.dni.map((polnoc) => {
    const okolo = relacie.filter((r) => r.od >= polnoc && r.od < polnoc + 1600 * MIN); // iba hrubý výber, chody majú vlastné časy
    const ponuka = predpisy.map((c) => kandidati(okolo, polnoc, c, z, uzBolo));
    let cesty: Cesta[] = [{ body: 0, koniec: 0, vyber: [] }];
    predpisy.forEach((c, i) => {
      const dalsie: Cesta[] = [];
      for (const s of cesty) {
        dalsie.push({ body: s.body, koniec: s.koniec, vyber: [...s.vyber, null] });
        for (const k of ponuka[i]) {
          if (k.r.od < s.koniec - 2 * MIN) continue;
          let trest = vcera.get(c.id) === k.tema && k.tema !== 'spravy' ? 0.15 : 0, opakuje = false;
          for (const x of s.vyber) {
            if (!x) continue;
            if (x.kluc === k.kluc) opakuje = true;
            if (x.tema === k.tema) trest += 0.18;
          }
          if (opakuje && !k.pevny) continue;
          dalsie.push({ body: s.body + k.body - trest, koniec: k.r.do, vyber: [...s.vyber, k] });
        }
      }
      cesty = dalsie.sort((a, b) => b.body - a.body).slice(0, SIRKA_HLADANIA);
    });
    const { vyber } = cesty[0];
    vcera = new Map();
    return predpisy.map((c, i): Jedlo => {
      const k = vyber[i];
      if (k) { vcera.set(c.id, k.tema); uzBolo.add(k.kluc); }
      const predtym = vyber.slice(0, i).findLast((x) => x)?.r.do ?? 0, potom = vyber.slice(i + 1).find((x) => x)?.r.od ?? Infinity;
      const pouzite = new Set(vyber.map((x) => x?.kluc));
      const ine: Relacia[] = [];
      for (const o of ponuka[i]) {
        if (pouzite.has(o.kluc) || o.r.od < predtym - 2 * MIN || o.r.do > potom + 2 * MIN || ine.some((x) => klucTitulu(x) === o.kluc)) continue;
        ine.push(o.r);
        if (ine.length === 2) break;
      }
      return { chod: c.id, relacia: k?.r ?? null, body: k?.body ?? 0, preco: k ? vysvetli(k, ponuka[i], z) : 'Nič výnimočné, dopraj si voľno.', ine };
    });
  });
}
