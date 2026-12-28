// SPDX-License-Identifier: Apache-2.0
import type { Druh, Relacia } from '../../../03-data/schema/program.ts';
import { hladkaj, obdobie } from '../../../04-jadro/index.ts';
import type { Obdobie, Tema } from '../../../04-jadro/index.ts';
import { most } from '../most.ts';
import { volby } from '../stav.ts';
import { h } from './html.ts';
import { KRESBY } from './kresby-data.ts';
import { VIZAZE } from './vizaze-data.ts';

const hotove = new Map<string, Element>();

/** Maľovaný obraz zvolenej vizáže, ak ho program má. */
const malba = (meno: string, trieda: string): Element | null => (most.malby.get(volby.tema)?.has(meno) ? h('img', { class: trieda, src: `/vizaz/${volby.tema}/${meno}.webp`, alt: '', 'aria-hidden': 'true', draggable: 'false' }) : null);

/** Kresba podľa mena, alebo nič, keď ju ešte nemáme či ju divák nechce. Je iba na ozdobu, čítačka ju preskočí. */
export const kresba = (meno: string | undefined): Element | null => (meno && volby.kresby && meno in KRESBY ? malba(meno, 'kr malba') ?? svg(meno, 'kr') : null);
/** Ikona stojí vždy pri slove, nikdy namiesto neho, preto ju vypínač kresieb neskryje. */
export function ikona(meno: string): Element {
  const sada = VIZAZE[volby.tema], e = malba(`ikona-${meno}`, 'ik farebna malba') ?? (sada?.ikony[meno] ? svg(`${volby.tema}/${meno}`, 'ik farebna', sada.ram + sada.ikony[meno]) : svg(`ikona-${meno}`, 'ik'));
  e.setAttribute('data-ikona', meno);
  return e;
}
/** Po zmene vizáže vymení ikony, ktoré sa pri kreslení obsahu nemenia. */
export function obnovIkony(): void { for (const e of document.querySelectorAll('[data-ikona]')) e.replaceWith(ikona(e.getAttribute('data-ikona')!)); }

function svg(meno: string, trieda: string, zapis = KRESBY[meno]): Element {
  let e = hotove.get(meno);
  if (!e) {
    e = document.importNode(new DOMParser().parseFromString(zapis, 'image/svg+xml').documentElement, true);
    e.setAttribute('class', trieda); e.setAttribute('aria-hidden', 'true');
    hotove.set(meno, e);
  }
  return e.cloneNode(true) as Element;
}

const ZANER: Record<string, string> = { scifi: 'sci-fi' };
const DRUH: Partial<Record<Druh, string>> = { film: 'film', serial: 'serial', sport: 'sport', deti: 'pre-deti', spravy: 'spravy', zabava: 'zabava', kultura: 'hudba-a-divadlo' };

/** Pri športe a kultúre povie viac názov relácie ako druh. */
const PODLA_NAZVU: [Druh, RegExp, string][] = [
  ['sport', /\b(?:lyz|biatlon|slalom|zjazdov|snowboard|skoky na lyz|beh na lyz|sev[ec]rsk[ae] kombinac)/, 'zimne-sporty'],
  ['sport', /\b(?:liga majstr|liga mistr|majstrovstv|mistrovstvi|ms|me|olymp|finale|semifinale|pohar)/, 'velky-turnaj'],
  ['kultura', /festival/, 'festival'],
];
const podlaNazvu = (r: Relacia) => { const n = hladkaj(r.nazov); return PODLA_NAZVU.filter(([d, vzor]) => d === r.druh && vzor.test(n)).map(([, , m]) => m); };

/** Kresby, ktoré sa k relácii hodia: podľa názvu, potom podľa žánrov, nakoniec podľa druhu. */
function vhodne(r: Relacia): string[] {
  const v = [...podlaNazvu(r), ...r.zanre.map((z) => ZANER[z] ?? z), DRUH[r.druh]].filter((m): m is string => m !== undefined && m in KRESBY);
  const malby = most.malby.get(volby.tema), malovane = v.filter((m) => malby?.has(m));
  return malovane.length ? malovane : v; // vedľa malieb by kreslený obrázok pôsobil cudzo
}
export const menoKresby = (r: Relacia): string | undefined => vhodne(r)[0];

/** Pre relácie vedľa seba, aby sa tá istá kresba neopakovala, kým je z čoho vyberať. */
export function rozneKresby(relacie: Relacia[]): (string | undefined)[] {
  const pouzite = new Set<string>();
  return relacie.map((r) => {
    const v = vhodne(r), m = v.find((x) => !pouzite.has(x)) ?? v[0];
    if (m) pouzite.add(m);
    return m;
  });
}

/** Ikony druhov, tém a častí dňa podľa ich mien v programe. */
export const IKONA_DRUHU: Record<Druh, string> = { film: 'film', serial: 'serial', sport: 'sport', dokument: 'dokument', deti: 'pre-deti', spravy: 'spravy', zabava: 'zabava', kultura: 'kultura' };
export const IKONA_TEMY: Record<Tema, string> = { film: 'film', komedia: 'komedia', krimi: 'krimi-a-detektivky', biografia: 'biografie', umenie: 'umelecke-a-klubove', rozpravka: 'rozpravky', deti: 'pre-deti', dokument: 'dokument', serial: 'serial', sport: 'sport', spravy: 'spravy', zabava: 'zabava' };

const CHOD: Record<string, string> = { ranajky: 'ranajky', dopoludnie: 'desiata', obed: 'obed', popoludnie: 'olovrant', vecera: 'vecera', hlavny: 'hlavny-chod', dezert: 'dezert' };
export const kresbaChodu = (chod: string) => kresba(CHOD[chod]);

const OBDOBIE: Record<Obdobie, string> = { vianoce: 'vianoce', silvester: 'silvester', 'velka-noc': 'velka-noc', leto: 'leto', dusicky: 'dusicky-a-jesen' };
/** V sviatok má večer vlastnú kresbu, inak nič. */
export const kresbaSviatku = (cas: number) => { const o = obdobie(cas); return o ? kresba(OBDOBIE[o]) : null; };
/** Obraz večerného mesta; od decembra do Troch kráľov v ňom sneží. */
export const triedaObrazu = (cas: number) => { const d = new Date(cas), den = (d.getMonth() + 1) * 100 + d.getDate(); return `obraz${den >= 1201 || den <= 106 ? ' zima' : ''}`; };

/** Miesto, kde niet čo ukázať: kresba a jedna veta. */
export const prazdnyStav = (text: string, meno = 'nic-sa-nenaslo', ...dalej: (Node | false)[]) => h('div', { class: 'prazdne' }, kresba(meno), h('p', {}, text), dalej.length > 0 && h('div', { class: 'volba' }, dalej));
