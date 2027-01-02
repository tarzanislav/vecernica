// SPDX-License-Identifier: Apache-2.0
import type { Stanica } from '../../../03-data/schema/program.ts';
import { sOznacenim } from '../pripojky.ts';
import type { MojaStanica, MojeStanice } from './mojeStanice.ts';
import { nazovZKatalogu } from './stanice.ts';
import { indexStavov, najdiStav, spojTituly, zapisStavTitulov } from './stavTitulov.ts';
import type { StavTitulu, SuborTitulov, ZdrojTitulov } from './stavTitulov.ts';

/**
 * Čo z tohto počítača smie odísť na iný počítač toho istého človeka a ako sa prijaté spojí s vlastným.
 * Stanica ide von iba s trvalým označením a názvom z verejného katalógu, nikdy tak, ako ju volá
 * poskytovateľ. Šifrovanie a prenos sú vecou programu, jadro o nich nevie.
 */

/** Stanica tak, ako smie odísť, alebo nič, keď ju verejný katalóg nepozná. */
export function stanicaPreWeb(s: Stanica): Stanica | undefined {
  const id = sOznacenim(s).idStanice, nazov = id && nazovZKatalogu(id);
  return nazov ? { id, nazov, idStanice: id, poradie: s.poradie } : undefined;
}

/** Moje stanice na odoslanie: každá raz, aj keď ju divák má v HD aj SD. Ktoré sa poslať nedajú, sa vynechajú. */
export function mojeStanicePreWeb(stanice: MojaStanica[]): MojaStanica[] {
  const mame = new Set<string>();
  return stanice.flatMap(({ idStanice }) => {
    const nazov = idStanice && !mame.has(idStanice) ? nazovZKatalogu(idStanice) : undefined;
    if (!idStanice || !nazov) return [];
    mame.add(idStanice);
    return [{ stanica: idStanice, idStanice, nazovStanice: nazov }];
  });
}

const trvale = (m: MojeStanice) => m.stanice.flatMap((s) => (s.idStanice ? [s.idStanice] : []));

/**
 * Zoznam z iného počítača doplnený o naše stanice, ktoré sa poslať nedajú: bez trvalého označenia
 * a druhá verzia stanice (HD a SD), ktorá v ňom je. Ostanú za stanicou, za ktorou boli; keď tá
 * zmizla, za najbližšou predošlou, inak na začiatku.
 */
function doplnNase(nas: MojaStanica[], web: MojeStanice): MojeStanice {
  const mame = new Set<string>(), prve = new Set<string>();
  const stanice = web.stanice.filter((s) => s.idStanice && !mame.has(s.idStanice) && mame.add(s.idStanice)).map((s) => nas.find((x) => x.idStanice === s.idStanice) ?? s);
  let za = 0;
  for (const s of nas) {
    if (s.idStanice && !prve.has(s.idStanice)) {
      prve.add(s.idStanice);
      const i = stanice.findIndex((x) => x.idStanice === s.idStanice);
      if (i >= 0) za = i + 1;
    } else if (!s.idStanice || mame.has(s.idStanice)) stanice.splice(za++, 0, s);
  }
  return { zmenene: web.zmenene, stanice };
}

/**
 * Môj program po zosúladení s iným počítačom, alebo nič, keď platí náš. Platí väčšie `zmenene`, pri
 * rovnakom čase rozhodne menšie označenie zariadenia, aby oba počítače došli k rovnakému výsledku.
 *
 * Zoznamy zostavené pred prvým spojením (`zmenene` 0) sa spoja. `prvyRaz`: tento program číta zoznamy
 * z iných počítačov prvý raz, preto sa spojí aj náš zoznam s časom, inak by jeden počítač druhému
 * vymazal, čo si človek vybral. Výsledok už nemá čas 0 a je novší než náš, aby sa nespájal znova
 * a aby platil aj v spoločnom priečinku.
 */
export function zosuladStanice(nas: MojeStanice & { prvyRaz?: boolean }, web: MojeStanice, webJeMensi: boolean): MojeStanice | null {
  const nase = [...new Set(trvale(nas))], jeho = [...new Set(trvale(web))];
  // Prázdny zoznam, ktorý človek nikdy nemenil, nie je zmazaný zoznam a nikomu nič nevymaže.
  if (web.zmenene === 0 && !jeho.length) return null;
  if (nas.prvyRaz || (nas.zmenene === 0 && jeho.length)) {
    const [prve, druhe] = web.zmenene > 0 || webJeMensi ? [jeho, nase] : [nase, jeho], navyse = druhe.filter((t) => !prve.includes(t));
    const stanice = [...prve, ...navyse].map((t) => [...web.stanice, ...nas.stanice].find((s) => s.idStanice === t)!);
    const spolu = doplnNase(nas.stanice, { zmenene: 0, stanice }), ine = JSON.stringify(spolu.stanice) !== JSON.stringify(nas.stanice);
    spolu.zmenene = Math.max(1, web.zmenene + (navyse.length ? 1 : 0), nas.zmenene + (ine ? 1 : 0));
    return ine || spolu.zmenene !== nas.zmenene ? spolu : null;
  }
  const rovnake = nase.length === jeho.length && nase.every((t, i) => t === jeho[i]);
  const plati = web.zmenene > nas.zmenene || (web.zmenene === nas.zmenene && !rovnake && webJeMensi);
  return plati ? doplnNase(nas.stanice, web) : null;
}

/**
 * Náš zoznam je v jednom zo zoznamov iných počítačov, s tým istým časom aj stanicami: prevzali sme ho. Znova sa
 * neposiela. Náš katalóg nemusí poznať všetky jeho stanice a skrátený zoznam s tým istým časom by ich ostatným zmazal.
 */
export function prevzatyZoznam(nas: MojeStanice, cudzie: MojeStanice[]): boolean {
  const kluc = (z: MojeStanice) => [z.zmenene, ...new Set(trvale(z))].join(), nase = kluc(nas);
  return cudzie.some((z) => kluc(z) === nase);
}

/* ---------- stav titulov ---------- */

/** Dohodnutý strop jedného záznamu: počet titulov a bajty pred šifrovaním. */
const DAVKA_TITULOV = 250, DAVKA_BAJTOV = 92 * 1024;
const DAVKA = 'tituly-';
/** Kde titul patrí. Závisí iba od neho samého, preto jeho zmena zmení jedinú dávku. */
function miesto(t: StavTitulu): number {
  let h = 0x811c9dc5;
  for (const z of `${t.tmdb ?? t.imdb ?? t.klucTitulu}#${t.seria ?? ''}x${t.cast ?? ''}`) h = Math.imul(h ^ z.codePointAt(0)!, 0x01000193);
  // Posledné zamiešanie, aby sa podobné názvy rozdelili rovnomerne.
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
}

/**
 * Rozdelí stav titulov do dávok, každá je sama úplný súbor. Preplnená sa rozdelí na dve a naspäť sa
 * už nespájajú, aby sa pri strope nedelili dookola. `doterajsie` sú názvy dávok, ktoré už existujú.
 */
export function davkyTitulov(s: SuborTitulov, doterajsie: string[] = []): { nazov: string; obsah: string }[] {
  const von: { nazov: string; obsah: string }[] = [], bajty = new TextEncoder();
  const rozdel = (tituly: { m: number; t: StavTitulu }[], cesta: string): void => {
    if (!tituly.length) return;
    const nazov = DAVKA + cesta;
    if (cesta.length === 32 || (tituly.length <= DAVKA_TITULOV && !doterajsie.some((d) => d.length > nazov.length && d.startsWith(nazov)))) {
      const obsah = zapisStavTitulov({ ...s, tituly: tituly.map((x) => x.t) });
      if (bajty.encode(obsah).length <= DAVKA_BAJTOV) { von.push({ nazov, obsah }); return; }
      if (cesta.length === 32) return;
    }
    for (const bit of [0, 1]) rozdel(tituly.filter((x) => ((x.m >>> (31 - cesta.length)) & 1) === bit), cesta + bit);
  };
  rozdel(s.tituly.map((t) => ({ m: miesto(t), t })), '');
  return von;
}

/**
 * Čo z titulov zariadenia, ktoré už nie je, nevie nikto iný. Program si to nechá a píše za neho ďalej,
 * s pôvodným časom. Stiahnuté sa nepreberá, súbory zmizli s počítačom.
 */
export function chybajuceStavy(zaniknute: StavTitulu[], ostatne: ZdrojTitulov[]): StavTitulu[] {
  const x = indexStavov(spojTituly(ostatne));
  return zaniknute.flatMap(({ stiahnute, ...t }) => {
    const mame = najdiStav(x, t), v: StavTitulu = { ...t };
    for (const k of ['pozrete', 'chcem', 'rozpozerane'] as const) if (v[k] && (mame?.[k]?.zmenene ?? -1) >= v[k]!.zmenene) delete v[k];
    return v.pozrete || v.chcem || v.rozpozerane ? [v] : [];
  });
}
