// SPDX-License-Identifier: Apache-2.0
import { chybajuceStavy, citajStavTitulov, jeZariadenie, spojTituly, zapisStavTitulov } from '../../04-jadro/index.ts';
import type { StavTitulu, SuborTitulov, ZdrojTitulov } from '../../04-jadro/index.ts';
import { most } from './most.ts';
import { mojeTituly, obnovTituly, p, uloz, volby } from './stav.ts';
import { trezor } from './trezor.ts';

/**
 * Pozreté, rozpozerané, stiahnuté a chcené tituly spoločné s druhým programom v tomto počítači.
 * Každý píše do spoločného priečinka iba svoj súbor. Von nič nejde.
 */
let priecinok = '', znacka = '', zapisane = '', zapnute = true, pracuje = false, pokojDo = 0;
/** Z ktorej podoby titulov je náš súbor; kým sa nezmenila, netreba ho skladať znova. */
let podoba: unknown = null;
/** Prečo sa stav titulov z druhého programu nedá prečítať, inak nič. */
export let chybaTitulov = '';

/** Osem náhodných znakov, vzniknú raz. Do zálohy nejdú, iný počítač má mať vlastné. `nova`: to isté označenie má aj skopírovaný počítač. */
export function znackaZariadenia(nova = false): string {
  if (nova || !jeZariadenie(volby.zariadenie)) { volby.zariadenie = Array.from(crypto.getRandomValues(new Uint8Array(8)), (x) => 'abcdefghijklmnopqrstuvwxyz012345'[x % 32]).join(''); uloz(); }
  return volby.zariadenie;
}

/** Bez stiahnutého: súbory zmizli s počítačom alebo programom, pozreté ostáva pozreté. */
const lenPozerane = (z: ZdrojTitulov): ZdrojTitulov => ({ ...z, zanikol: true, tituly: z.tituly.map(({ stiahnute, ...t }) => t).filter((t) => t.pozrete || t.chcem || t.rozpozerane) });

/** Čo sme od iných programov vedeli naposledy, kým sa prečítajú znova. */
export async function nacitajTituly(): Promise<void> {
  znackaZariadenia();
  const v = await trezor.nacitajTituly();
  if (volby.spolocneTituly && Array.isArray(v)) { p.cudzieTituly = v; obnovTituly(); }
}

/** Prečíta súbory iných programov, keď sa zmenili, a zapíše náš. Vráti, či je čo prekresliť. */
export async function zosuladTituly(): Promise<boolean> {
  if (pracuje || !most.vyber?.nastaveny || Date.now() < pokojDo) return false;
  if (!volby.spolocneTituly) {
    const bolo = zapnute && p.cudzieTituly.length > 0;
    zapnute = false; znacka = '';
    if (bolo) { p.cudzieTituly = []; obnovTituly(); }
    return bolo;
  }
  if (!zapnute) { zapnute = true; p.cudzieTituly = await trezor.nacitajTituly() ?? []; }
  pracuje = true;
  try {
    if (most.vyber.priecinok !== priecinok) { priecinok = most.vyber.priecinok; znacka = ''; zapisane = ''; podoba = null; }
    const o = await most.cudzieSubory('stav-titulov', znacka);
    if (o) { znacka = o.znacka; prevezmi(o.subory); await trezor.ulozTituly(p.cudzieTituly); }
    await zapis();
    return !!o;
  } catch { pokojDo = Date.now() + 60_000; return false; /* priečinok alebo disk teraz nejde */ } finally { pracuje = false; }
}

function prevezmi(subory: unknown[]): void {
  const mame = new Map<string, ZdrojTitulov>();
  chybaTitulov = '';
  for (const x of subory) {
    try { const { vynechane, kedy, ...s } = citajStavTitulov(JSON.stringify(x), Date.now()); if (s.zariadenie !== volby.zariadenie) mame.set(s.zariadenie, { ...s, tu: true }); }
    // Pri novšej verzii alebo chybe platí posledný dobrý stav.
    catch (e) { chybaTitulov = (e as Error).message; const z = p.cudzieTituly.find((y) => y.zariadenie === (x as { zariadenie?: unknown }).zariadenie); if (z) mame.set(z.zariadenie, z); }
  }
  const chybaju = p.cudzieTituly.filter((z) => !mame.has(z.zariadenie)).map(lenPozerane).filter((z) => z.tituly.length);
  p.cudzieTituly = [...mame.values(), ...chybaju];
  obnovTituly();
}

const bezHladania = (z: ZdrojTitulov[]): StavTitulu[] => spojTituly(z).map(({ hladanie, stiahnute, stiahnuteInde, ...t }) => t);
/** Čo o tituloch hovoríme iným: čo divák označil tu, a čo sme prevzali od zariadení, ktoré už nie sú. Prevzaté má pôvodný čas. */
export function nasStavTitulov(): SuborTitulov {
  const moje = mojeTituly(), stare = p.cudzieTituly.filter((z) => z.zanikol), zariadenie = znackaZariadenia();
  return { zariadenie, program: 'vecernica', tituly: stare.length ? bezHladania([{ zariadenie, tituly: moje, tu: true }, ...stare]) : moje };
}

/** Prevezme stav, ktorý na inom počítači už nikto nepíše. Čo vieme aj inak, sa neopakuje. */
export async function prevezmiZaniknute(zdroje: SuborTitulov[]): Promise<void> {
  for (const z of zdroje) {
    const zname = [{ zariadenie: znackaZariadenia(), tituly: mojeTituly(), tu: true }, ...p.cudzieTituly, ...p.webTituly], tituly = chybajuceStavy(z.tituly, zname);
    if (!tituly.length) continue;
    const mame = p.cudzieTituly.find((x) => x.zanikol && x.zariadenie === z.zariadenie), nove: ZdrojTitulov = { zariadenie: z.zariadenie, tituly, tu: false, zanikol: true };
    if (mame) mame.tituly = bezHladania([mame, nove]); else p.cudzieTituly.push(nove);
  }
  await trezor.ulozTituly(p.cudzieTituly);
}

async function zapis(): Promise<void> {
  if (!p.zdroj.vlastny || podoba === p.tituly) return;
  const s = nasStavTitulov(), text = zapisStavTitulov(s);
  const teraz = p.tituly;
  if (text !== zapisane && (s.tituly.length || zapisane)) { await most.ulozSpolocny('stav-titulov', text); zapisane = text; }
  podoba = teraz;
}
