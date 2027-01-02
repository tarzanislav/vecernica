// SPDX-License-Identifier: Apache-2.0
import { citajMojeStanice, ktoreStanicePlatia, spojMojeStanice, zapisMojeStanice } from '../../04-jadro/index.ts';
import type { MojeStanice } from '../../04-jadro/index.ts';
import { most } from './most.ts';
import { oznam } from './prvky/html.ts';
import { znackaZariadenia } from './tituly.ts';
import { mojeStanice, nahradMoje, p, volby } from './stav.ts';

/**
 * Môj TV program má byť rovnaký aj v druhom programe na tomto počítači. Každý píše do spoločného
 * priečinka iba svoj súbor a platí zoznam, ktorý človek zmenil naposledy. Von nič nejde.
 */
let priecinok = '', znacka = '', zapisane = '', cudzi: MojeStanice | null = null;
let pracuje = false, pokojDo = 0;
/** Prečo sa zoznam z druhého programu nedá prečítať, inak nič. */
export let chybaZosuladenia = '';

export const vlastny = () => ({ zmenene: Math.max(0, volby.mojeZmenene), stanice: mojeStanice(), predSpojenim: volby.mojeZmenene < 0 });
export const kolko = (n: number) => `${n} ${n === 1 ? 'stanica' : n > 1 && n < 5 ? 'stanice' : 'staníc'}`;

/** Zo zoznamov od iných programov vyberie ten, ktorý človek zmenil naposledy. */
function najnovsi(zoznamy: unknown[]): MojeStanice | null {
  let naj: MojeStanice | null = null;
  chybaZosuladenia = '';
  for (const x of zoznamy) {
    try {
      const s = citajMojeStanice(JSON.stringify(x), Date.now());
      if (!naj || s.zmenene > naj.zmenene || (s.zmenene === naj.zmenene && s.stanice.length > 0 && !naj.stanice.length)) naj = s;
    } catch (e) { chybaZosuladenia = (e as Error).message; }
  }
  return naj;
}

/** Pozrie sa, či sa zoznam v niektorom programe nezmenil. `zmena` prekreslí program. */
export async function zosuladMoje(zmena: () => void): Promise<void> {
  // Kým divák ťahá stanicu na iné miesto alebo program ešte nie je skutočný, nič sa nemení.
  if (pracuje || !most.vyber?.nastaveny || !volby.spolocneStanice || !p.zdroj.vlastny || Date.now() < pokojDo || document.querySelector('.taha')) return;
  pracuje = true;
  try {
    if (most.vyber.priecinok !== priecinok) { priecinok = most.vyber.priecinok; znacka = ''; zapisane = ''; cudzi = null; }
    const o = await most.cudzieSubory('moje-stanice', znacka);
    if (o) { znacka = o.znacka; cudzi = najnovsi(o.subory); }
    const ako = cudzi ? ktoreStanicePlatia(vlastny(), cudzi) : 'vlastne';
    // Prvý raz sa oba zoznamy spoja, potom platí ten, ktorý človek zmenil naposledy. Predošlý ostane odložený.
    const novy = cudzi && ako === 'spojit' ? spojMojeStanice(vlastny(), cudzi) : ako === 'cudzie' ? cudzi : null;
    if (novy && nahradMoje(novy.stanice, novy.zmenene)) {
      zmena(); document.dispatchEvent(new Event('moje-prevzate'));
      oznam(`Môj program je ${ako === 'spojit' ? 'spojený s druhým programom' : 'podľa druhého programu'}: ${kolko(novy.stanice.length)}.`);
    }
    const v = vlastny(), text = zapisMojeStanice(v, znackaZariadenia());
    if (text !== zapisane && (v.stanice.length || v.zmenene)) { await most.ulozSpolocny('moje-stanice', text); zapisane = text; }
  } catch { pokojDo = Date.now() + 60_000; /* priečinok alebo disk teraz nejde, skúsi sa o minútu */ } finally { pracuje = false; }
}
