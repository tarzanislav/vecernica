// SPDX-License-Identifier: Apache-2.0
import { h, oznam, ulozSubor } from './prvky/html.ts';
import { oznaceneZVolieb, p, prevezmiVolby, pripravProgram, uloz, volby, zmenilMoje } from './stav.ts';

/**
 * Záloha do súboru, ktorý ostáva u diváka: stanice a ich poradie, zoznamy, označené relácie
 * a nastavenia. Token Histry ani adresa programu od poskytovateľa v nej nie sú, tie drží systém.
 */
export const FORMAT_ZALOHY = 'vecernica-zaloha', VERZIA_ZALOHY = 1;
/** Platí iba pre toto zariadenie a jeho archív. */
const NEZALOHOVAT = ['doplnene', 'ciastocne', 'mlcia', 'epgStiahnute', 'epgCitanie', 'ukazkove', 'text', 'zmeny', 'mojeZmenene', 'stanicePrenos', 'mojePredtym', 'zariadenie'];
const NAJVIAC = 8 * 1024 * 1024;

export function zapisZalohu(kedy: number): string {
  const v = Object.fromEntries(Object.entries(volby).filter(([k]) => !NEZALOHOVAT.includes(k)));
  return JSON.stringify({ format: FORMAT_ZALOHY, verzia: VERZIA_ZALOHY, vytvorene: new Date(kedy).toISOString(), volby: v }, null, 1);
}

const texty = (x: unknown) => Array.isArray(x) && x.every((y) => typeof y === 'string');
const mapa = (x: unknown, druh: string) => typeof x === 'object' && x !== null && !Array.isArray(x) && Object.values(x).every((y) => typeof y === druh && y !== null);
/** Zoznamy a mapy sa pred prevzatím overia aj vnútri, súbor mohol niekto prepísať. */
const OVER: Record<string, (x: unknown) => boolean> = {
  videne: texty, chcem: texty, stavy: (x) => mapa(x, 'object') && Object.values(x as object).every((t) => ['pozrete', 'chcem'].every((k) => t[k] === undefined || (typeof t[k]?.ano === 'boolean' && Number.isInteger(t[k].zmenene)))), oblubene: texty, nazvyMojich: (x) => mapa(x, 'string'),
  cakajuce: (x) => mapa(x, 'object') && Object.values(x as object).every((s) => typeof s.stanica === 'string' && typeof s.nazovStanice === 'string' && ['undefined', 'string'].includes(typeof s.idStanice)),
  histra: (x) => mapa(x, 'number'),
  upravy: (x) => mapa(x, 'object') && Object.values(x as object).every((u) => ['undefined', 'boolean'].includes(typeof u.vypnuta) && ['undefined', 'string'].includes(typeof u.nazov) && ['posun', 'miesto'].every((k) => u[k] === undefined || Number.isFinite(u[k]))),
  oznacene: Array.isArray, miesto: (x) => mapa(x, 'string') && 'nazov' in (x as object) && 'poloha' in (x as object),
};
/** Prevezme zálohu. Čo v nej chýba alebo je chybné, ostane tak, ako je teraz. */
export function prevezmiZalohu(text: string): void {
  let o: { format?: unknown; verzia?: unknown; volby?: unknown };
  try { o = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { throw new Error('Toto nie je záloha Večernice.'); }
  if (o?.format !== FORMAT_ZALOHY || typeof o.volby !== 'object' || o.volby === null) throw new Error('Toto nie je záloha Večernice.');
  if (typeof o.verzia !== 'number' || o.verzia > VERZIA_ZALOHY) throw new Error('Záloha je z novšej Večernice. Najprv ju aktualizuj.');
  prevezmiVolby(Object.fromEntries(Object.entries(o.volby).filter(([k, v]) => !NEZALOHOVAT.includes(k) && (OVER[k]?.(v) ?? true))));
  // Záloha zo staršej verzie nemá časy zmien, platia v nej iba zoznamy videných a chcených.
  if (!('stavy' in o.volby) && ('videne' in o.volby || 'chcem' in o.volby)) volby.stavy = {};
  p.vybrane = oznaceneZVolieb(); p.zacniMojim = true;
  if (Array.isArray((o.volby as Record<string, unknown>).oblubene)) zmenilMoje();
  uloz(); pripravProgram();
}

export function zalohaVolby(hotovo: () => void): HTMLElement {
  const subor = h('input', { id: 'zaloha-subor', type: 'file', accept: '.json,application/json', hidden: true });
  subor.addEventListener('change', async () => {
    const s = subor.files?.[0]; subor.value = '';
    if (!s) return;
    try {
      if (s.size > NAJVIAC) throw new Error('Toto nie je záloha Večernice.');
      prevezmiZalohu(await s.text()); hotovo(); oznam('Záloha je načítaná.');
    } catch (e) { oznam((e as Error).message); }
  });
  const den = new Date(p.teraz), dva = (n: number) => String(n).padStart(2, '0');
  return h('fieldset', {}, h('legend', {}, 'Záloha'), h('div', { class: 'volba' },
    h('button', { class: 'tl', onclick: () => void ulozSubor(`vecernica-zaloha-${den.getFullYear()}-${dva(den.getMonth() + 1)}-${dva(den.getDate())}.json`, zapisZalohu(Date.now()), 'application/json') }, 'Uložiť do súboru'),
    h('button', { class: 'tl', onclick: () => subor.click() }, 'Načítať zo súboru'), subor),
    h('p', { class: 'pozn' }, 'Môj program, zoznamy, označené relácie a nastavenia. Súbor ostáva u teba, token Histry ani adresa tvojho EPG v ňom nie sú. Načítaním sa terajšie nastavenia nahradia.'));
}
