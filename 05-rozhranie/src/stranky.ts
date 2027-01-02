// SPDX-License-Identifier: Apache-2.0
import type { Program } from '../../03-data/schema/program.ts';
import { DNI_ARCHIVU, klucDna, obohat, ZDROJE_STRANOK, zlozZoStranok } from '../../04-jadro/index.ts';
import type { Polozka, ZdrojStranok } from '../../04-jadro/index.ts';
import { otvorZArchivu, prijmiProgram, spojDni, ulozDen, ulozProgram } from './archiv.ts';
import { most } from './most.ts';
import { p, polnocDna, pripravProgram, uloz, volby, zabudniUkazkove } from './stav.ts';

/**
 * Program staníc, ktorý si Večernica berie sama z ich verejných stránok.
 * Najprv dnešok, aby ho bolo hneď vidieť, potom ďalšie dni a nakoniec pomaly,
 * po jednom dni, mesiac dozadu. Starý deň sa sťahuje iba raz.
 *
 * Kto má vlastné EPG, vidí iba to svoje a stránky staníc sa vtedy nečítajú, aby sa dva
 * programy nemiešali. Zapnú sa samy, iba keď jeho EPG na túto chvíľu nič nemá, a pre
 * starší deň, na ktorý divák sám ťukne.
 */
export const NAZOV_STRANOK = 'zo stránok staníc';
/** Medzi starými dňami, nech to servery ani nezbadajú. */
const ROZOSTUP = 15_000;
/** Pri prvom spustení sa po tomto čase ukáže, čo už prišlo; na najpomalší server sa nečaká. */
const PRVY_POHLAD = 2_500;

const zdroje = () => ZDROJE_STRANOK.filter((z) => most.stranky.includes(z.id));
/** Dajú sa stránky staníc vôbec čítať? */
export const mameStranky = () => most.stranky.length > 0;
/** Vlastný program diváka má prednosť; kým ho neotvorí, platia stránky staníc. */
export const zoStranok = () => most.stranky.length > 0 && (!p.zdroj.vlastny || p.zdroj.nazov === NAZOV_STRANOK);
/** Vlastné EPG má program na túto chvíľu, stránky staníc netreba. */
export const staciMojeEpg = () => p.zdroj.vlastny && !zoStranok() && p.surovy.relacie.some((r) => r.od <= Date.now() && r.do > Date.now());
export const nazvyZdrojov = () => mena(zdroje());
export const klucPosunu = (den: number) => klucDna(polnocDna(den) + 12 * 3_600_000);

interface Den { polozky: Polozka[]; cele: boolean; mlcia: ZdrojStranok[] }
/** Každá stanica má vlastný server, preto sa ich pýtame naraz; jedného vždy iba jednu vec. */
async function nacitajDen(kluc: string, kto: ZdrojStranok[], priebezne?: (polozky: Polozka[]) => void): Promise<Den> {
  const casti: Polozka[][] = kto.map(() => []);
  const caka = priebezne && setTimeout(() => priebezne(casti.flat()), PRVY_POHLAD);
  const rady = new Map<string, Promise<void>>();
  kto.forEach((z, i) => {
    const rad = z.skupina ?? z.id;
    rady.set(rad, (rady.get(rad) ?? Promise.resolve()).then(async () => {
      const html = await most.stranka(z.id, z.naraz ? klucPosunu(0) : kluc).catch(() => null);
      if (html) casti[i] = z.citaj(html, kluc);
    }));
  });
  await Promise.all(rady.values());
  clearTimeout(caka);
  const mlcia = kto.filter((_, i) => !casti[i].length);
  return { polozky: casti.flat(), cele: kto.length > 0 && !mlcia.length, mlcia };
}
/** Čo dnes neodpovedalo alebo zmenilo stránku, nechá dnes na pokoji, aby nezdržiavalo ostatné. */
let zive: ZdrojStranok[] = [], mlciace: ZdrojStranok[] = [];
const mena = (z: ZdrojStranok[]) => [...new Set(z.map((x) => x.nazov))].join(', ').replace(/, ([^,]+)$/, ' a $1');
export const nazvyMlciacich = () => mena(mlciace);

const oznacDoplnene = (kluce: string[]) => {
  const najstarsi = klucPosunu(-DNI_ARCHIVU - 5);
  volby.doplnene = [...new Set([...volby.doplnene, ...kluce])].filter((k) => k >= najstarsi).sort();
  volby.ciastocne = Object.fromEntries(Object.entries(volby.ciastocne).filter(([k]) => k >= najstarsi && !volby.doplnene.includes(k)));
  uloz();
};

/** Pridá starší deň k tomu, čo už máme, a uloží ho do archívu. */
async function pridajDen(kluc: string, den: Program): Promise<void> {
  // Koniec poslednej relácie dňa je iba odhad. Ak ju poznáme zo susedného dňa, platí tá.
  const mame = new Map(p.surovy.relacie.map((r) => [r.id, r]));
  const posledne = new Set(new Map(den.relacie.map((r) => [r.stanica, r.id])).values());
  const relacie = den.relacie.map((r) => (posledne.has(r.id) ? mame.get(r.id) ?? r : r));
  p.surovy = zoStranok() ? spojDni({ stanice: den.stanice, relacie }, p.surovy) : obohat(p.surovy, { stanice: den.stanice, relacie });
  pripravProgram();
  if (volby.archiv) await ulozDen(kluc);
}

let bezi = false, naposledy = '';
/** Vráti, či sa podarilo načítať aspoň dnešok. */
export async function obnovZoStranok(zmena: () => void): Promise<boolean> {
  // Nové EPG od poskytovateľa treba doplniť znova, stránky sú už v pamäti mostíka.
  const hlavny = zoStranok(), tento = `${klucPosunu(0)} ${hlavny ? '' : `${p.zdroj.nazov} ${volby.epgStiahnute}`}`;
  if (bezi || !mameStranky() || naposledy === tento) return true;
  bezi = true;
  try {
    let polozky: Polozka[] = [], cele = true;
    const celeDni = new Set<string>();
    const pouzi = async () => {
      if (!polozky.length || zoStranok() !== hlavny) return;
      const novy = zlozZoStranok(polozky);
      if (!hlavny) {
        p.surovy = obohat(p.surovy, novy);
        pripravProgram();
        if (volby.archiv) await ulozProgram(celeDni, true);
        if (!document.querySelector('dialog[open]')) zmena();
        return;
      }
      zabudniUkazkove();
      // Keď jedna stanica dnes mlčí, jej program z včerajška ostane.
      await prijmiProgram(cele || !p.zdroj.vlastny ? novy : spojDni(novy, p.surovy), NAZOV_STRANOK, celeDni);
      zmena();
    };
    const prvyPohlad = (cast: Polozka[]) => {
      if (!cast.length || !zoStranok()) return;
      zabudniUkazkove();
      p.surovy = zlozZoStranok(cast); p.zdroj = { nazov: NAZOV_STRANOK, vlastny: true };
      pripravProgram(); zmena();
    };
    const prvyRaz = hlavny && !p.zdroj.vlastny;
    zive = zdroje();
    const najdalej = Math.max(...zive.map((z) => z.dniVpred));
    for (const d of [0, -1, ...Array.from({ length: najdalej }, (_, i) => i + 1)]) {
      const v = await nacitajDen(klucPosunu(d), zive.filter((z) => d <= z.dniVpred && !(d < 0 && z.bezVcerajska)), d === 0 && prvyRaz ? prvyPohlad : undefined);
      if (zoStranok() !== hlavny) return true;
      if (d === 0) { mlciace = v.mlcia; zive = zive.filter((z) => !v.mlcia.includes(z)); }
      polozky = [...polozky, ...v.polozky];
      cele &&= v.cele;
      if (v.cele && d < 0) { celeDni.add(klucPosunu(d)); oznacDoplnene([klucPosunu(d)]); }
      if (d === 0 && !v.polozky.length) return false;
      if (hlavny && (d === 0 || d === 1)) await pouzi();
    }
    await pouzi();
    naposledy = tento;
    return true;
  } finally { bezi = false; }
}

/**
 * Doplní chýbajúce dni za posledný mesiac, od najnovšieho. Čo stanica raz dala, na to sa jej už
 * nepýta. Ktorá starý deň nedá, má do zajtra pokoj a ostatné na ňu nečakajú.
 */
export async function doplnMesiac(zmena: () => void): Promise<void> {
  for (let d = -2; d >= -DNI_ARCHIVU; d--) {
    const kluc = klucPosunu(d);
    if (volby.doplnene.includes(kluc)) continue;
    if (!volby.archiv || !mameStranky() || staciMojeEpg()) return;
    const vsetky = zdroje().filter((z) => z.archiv), dnes = klucPosunu(0), maju = volby.ciastocne[kluc] ?? [];
    const kto = vsetky.filter((z) => zive.includes(z) && !maju.includes(z.id) && volby.mlcia[z.id] !== dnes);
    if (!kto.length) continue;
    const v = await nacitajDen(kluc, kto);
    for (const z of v.mlcia) volby.mlcia[z.id] = dnes;
    const dali = [...maju, ...kto.filter((z) => !v.mlcia.includes(z)).map((z) => z.id)];
    volby.ciastocne[kluc] = dali;
    if (v.polozky.length) await pridajDen(kluc, zlozZoStranok(v.polozky));
    oznacDoplnene(vsetky.every((z) => dali.includes(z.id)) ? [kluc] : []);
    if (v.polozky.length && !document.querySelector('dialog[open]')) zmena();
    await new Promise((r) => setTimeout(r, ROZOSTUP));
  }
}

/** Starý deň, na ktorý divák ťukol: najprv z archívu, inak zo stránok staníc. */
export async function otvorStaryDen(den: number): Promise<boolean> {
  const kluc = klucPosunu(den);
  if (await otvorZArchivu(kluc)) return true;
  if (!mameStranky()) return false;
  const v = await nacitajDen(kluc, zdroje().filter((z) => z.archiv));
  if (!v.polozky.length) return false;
  await pridajDen(kluc, zlozZoStranok(v.polozky));
  return true;
}
