// SPDX-License-Identifier: Apache-2.0
import type { Relacia } from '../../03-data/schema/program.ts';
import { citajStavRelacii, hhmm, klucCasti, klucStavu, klucTitulu, popisStavu } from '../../04-jadro/index.ts';
import type { SpojenyTitul, StavRelacie, StavStahovania } from '../../04-jadro/index.ts';
import { most } from './most.ts';
import { h } from './prvky/html.ts';
import { denSlovom, riadok } from './prvky/spolocne.ts';
import { nazovStanice, p } from './stav.ts';

/**
 * Čo s reláciami označenými na stiahnutie urobil program, ktorý si ich prevzal. Zapisuje to
 * do súboru vedľa našich výberov, my ho iba čítame. Kým súbor nie je, neukazuje sa nič.
 */
let stavy = new Map<string, StavRelacie>();
let kedy: number | undefined;
let chyba = '';
let nacitane: string | null = null;

export const stavStahovania = (r: Relacia): StavRelacie | undefined => stavy.get(klucStavu(r));

/** Prečíta súbor znova. Vráti, či sa niečo zmenilo. Je v tomto počítači, von nič nejde. */
export async function obnovStahovanie(): Promise<boolean> {
  if (!most.vyber?.nastaveny) return false;
  let text: string | null;
  try { text = await most.stavRelacii(); } catch { return false; }
  if (text === nacitane) return false;
  nacitane = text; stavy = new Map(); kedy = undefined; chyba = '';
  if (text === null) return true;
  try {
    const s = citajStavRelacii(text);
    stavy = new Map(s.relacie.map((r) => [klucStavu(r), r])); kedy = s.kedy;
  } catch (e) { chyba = e instanceof SyntaxError ? 'súbor je poškodený.' : (e as Error).message; }
  return true;
}

/** Titul alebo jeho časť v druhom programe. Celý seriál sa nesťahuje, preto pri časti platí iba tá. */
const stavTitulu = (r: Relacia): SpojenyTitul | undefined => p.stavy.get(klucCasti(r) ?? klucTitulu(r));
const percenta = (podiel: number) => `${Math.max(1, Math.min(99, Math.floor(podiel * 100)))}\u00a0%`;
/** Čo je s reláciou: najprv sťahovanie práve tohto vysielania, potom či titul už máme a kde divák skončil. */
function stavyRelacie(r: Relacia): { trieda: string; text: string }[] {
  const s = stavy.size ? stavStahovania(r) : undefined, t = p.stavy.size ? stavTitulu(r) : undefined, mame = !!t?.stiahnute && s?.stav !== 'stahuje';
  return [
    ...(mame ? [{ trieda: 'hotove', text: popisStavu({ stav: 'hotove' }) }] : s ? [{ trieda: s.stav, text: popisStavu(s) }] : t?.stiahnuteInde ? [{ trieda: 'hotove', text: 'stiahnuté na inom počítači' }] : []),
    ...(t?.rozpozerane ? [{ trieda: 'rozpozerane', text: `rozpozerané ${percenta(t.rozpozerane.podiel)}` }] : []),
  ];
}
export const popisStavov = (r: Relacia): string[] => stavyRelacie(r).map((x) => x.text);

/** Stav k relácii v programe, pred ostatné údaje v druhom riadku. */
export function znakStahovania(e: Element, relacie: Relacia[]): void {
  for (const x of e.querySelectorAll('.stavStahovania')) x.remove();
  if ((!stavy.size && !p.stavy.size) || relacie.length !== 1 || e.matches('.odkaz, .faktRelacia')) return;
  const znaky = stavyRelacie(relacie[0]).map((x) => h('span', { class: `stavStahovania ${x.trieda}` }, x.text));
  if (!znaky.length) return;
  const udaje = e.querySelector('.co > small:not(.aj)') ?? e.querySelector('small:not(.aj)');
  if (udaje) udaje.prepend(...znaky); else e.querySelector('b')?.after(...znaky);
}

/** Veta do detailu relácie. */
export function vetaStahovania(r: Relacia): HTMLElement | false {
  const v = stavyRelacie(r), s = stavStahovania(r);
  if (!v.length) return false;
  const veta = ({ trieda, text }: { trieda: string; text: string }) => [h('b', {}, `${text[0].toUpperCase()}${text.slice(1)}.`),
    trieda === 'nejde' && s?.dovod && ` ${s.dovod}`, trieda === 'pripravene' && ' Spusti to v programe, ktorý relácie sťahuje.', trieda === 'hotove' && !text.includes('inom') && ' Nájdeš to v programe, ktorý relácie sťahuje.', ' '];
  return h('p', { class: `stahovanieVeta ${v[0].trieda}` }, v.map(veta));
}

const PORADIE: Record<StavStahovania, number> = { nejde: 0, stahuje: 1, pripravene: 2, caka: 3, hotove: 4 };
/** Dlaždica na domovskú stránku: najprv to, čo si žiada pozornosť, hotové nakoniec od najnovšieho. */
export function obsahStahovania(naraz = 6): (HTMLElement | false)[] | false {
  if (chyba) return [h('p', {}, `Stav sťahovania sa nedá prečítať: ${chyba[0].toLowerCase()}${chyba.slice(1)}`)];
  if (!stavy.size) return false;
  const v = [...stavy.values()].sort((a, b) => PORADIE[a.stav] - PORADIE[b.stav] || (a.stav === 'hotove' ? b.od - a.od : a.od - b.od));
  const jedna = (s: StavRelacie) => {
    const r = p.podlaStanice.get(s.stanica)?.find((x) => klucStavu(x) === klucStavu(s));
    // Staršia relácia už v programe byť nemusí, vtedy stačí, čo o nej vie súbor.
    const e = r ? riadok(r, { den: true, vyhovuje: true }) : h('div', { class: 'riadok v1' }, h('span', { class: 'v' }, h('span', { class: 'kedy' }, hhmm(s.od), h('small', {}, denSlovom(s.od))), h('span', { class: 'co' }, h('b', {}, s.nazov), h('small', {}, h('span', { class: `stavStahovania ${s.stav}` }, popisStavu(s)), p.podlaStanice.has(s.stanica) && nazovStanice(s.stanica)))));
    return h('div', { class: 'radStahovania' }, e, s.stav === 'stahuje' && s.podiel !== undefined && h('span', { class: 'priebeh', style: `--k:${s.podiel.toFixed(3)}` }), s.dovod && h('small', { class: 'dovod' }, s.dovod));
  };
  return [...v.slice(0, naraz).map(jedna), v.length > naraz && h('p', { class: 'pozn' }, `Spolu ${v.length}, zvyšok je v programe, ktorý sťahuje.`), kedy !== undefined && h('p', { class: 'pozn' }, `Naposledy hlásené ${denSlovom(kedy)} o ${hhmm(kedy)}.`)];
}
