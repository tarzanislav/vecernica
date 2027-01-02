// SPDX-License-Identifier: Apache-2.0
import { CHODY, dovodOdporucania, klucTitulu, stanicaPreWeb, zapisOdporucania } from '../../04-jadro/index.ts';
import type { Navrhnuta, Zostava } from '../../04-jadro/index.ts';
import type { Relacia } from '../../03-data/schema/program.ts';
import { most } from './most.ts';
import { jeChcene } from './prvky/spolocne.ts';
import { p, polnocDna, volby } from './stav.ts';
import { znackaZariadenia } from './tituly.ts';
import { zlozPlan } from './zobrazenia/jedalnicek.ts';
import { vyberDna } from './zobrazenia/stena.ts';
import { vyberVecera } from './zobrazenia/uvod.ts';

/**
 * Večerné plagáty, jedálniček a týždeň pre druhý program v tomto počítači. Vyberá sa zo staníc
 * Môjho programu, bez neho zo všetkých, a nezáleží na tom, čo má divák práve na obrazovke.
 */
const DNI = [0, 1, 2, 3, 4, 5, 6];
const navrh = (relacia: Relacia): Navrhnuta => ({ relacia, preco: dovodOdporucania(relacia, { chcene: jeChcene(relacia), pripnute: p.pripnute.has(relacia.id) }) });
/** Najprv chcené, potom podľa hodnotenia. Číslo hovorí, čo je dôležitejšie, poradie v súbore ostáva podľa času. */
function sPoradim(v: Navrhnuta[]): Navrhnuta[] {
  const vaha = ({ relacia: r }: Navrhnuta) => (jeChcene(r) ? 100 : 0) + (r.hodnotenie ?? 5.5);
  const poradie = new Map([...v].sort((a, b) => vaha(b) - vaha(a) || a.relacia.od - b.relacia.od).map((x, i) => [x, i + 1]));
  return v.map((x) => ({ ...x, poradie: poradie.get(x) }));
}

function zostavy(): Record<Zostava, Navrhnuta[]> {
  const moje = new Set(volby.oblubene), nase = p.vsetky.filter((s) => moje.has(s.id)), stanice = nase.length ? nase : p.vsetky, su = new Set(stanice.map((s) => s.id));
  const dni = DNI.filter((d) => (p.dniData.get(d) ?? 0) > 0), chody = CHODY.map((c) => c.id);
  const plan = zlozPlan(p.vsetkyRelacie.filter((r) => su.has(r.stanica) && r.do > p.teraz), dni, chody);
  return {
    plagaty: sPoradim(vyberVecera(stanice, undefined, undefined, 0).relacie.map(navrh)),
    jedalnicek: plan.flat().flatMap((x) => (x.relacia ? [{ ...navrh(x.relacia), chod: x.chod }] : [])),
    tyzden: sPoradim(dni.flatMap((d) => vyberDna(d)).filter((r, i, v) => v.findIndex((y) => klucTitulu(y) === klucTitulu(r)) === i).map(navrh)),
  };
}

/** Čo práve odporúčame a odkedy. Čas vytvorenia sa mení, iba keď sa zmenil obsah. */
interface Platna { obsah: string; vytvorene: number; navrhy: Navrhnuta[] }
const platne = new Map<Zostava, Platna>(), zapisane = new Map<Zostava, Platna>();
let naposledy = 0, podoba = '', tituly: unknown = null, pokojDo = 0, priecinok = '';

/** Prepočíta zostavy po zmene programu alebo zoznamov, inak raz za desať minút. */
function prepocitaj(): void {
  const teraz = [p.surovy.relacie.length, volby.oblubene.join(), polnocDna(0), p.pripnute.size, p.vynechane.size].join('|');
  if (teraz === podoba && tituly === p.tituly && Date.now() - naposledy < 10 * 60_000) return;
  podoba = teraz; tituly = p.tituly; naposledy = Date.now();
  for (const [zostava, navrhy] of Object.entries(zostavy()) as [Zostava, Navrhnuta[]][]) {
    const obsah = zapisOdporucania(zostava, 0, navrhy, p.vsetky);
    if (obsah === platne.get(zostava)?.obsah || (!navrhy.length && !platne.has(zostava))) continue;
    platne.set(zostava, { obsah, vytvorene: Date.now(), navrhy });
  }
}

/** Zapíše zostavy, ktoré sa zmenili, do spoločného priečinka. */
export async function odovzdajOdporucania(): Promise<void> {
  if (!most.vyber?.nastaveny || !volby.spolocneTituly || !p.zdroj.vlastny || Date.now() < pokojDo) return;
  prepocitaj();
  if (priecinok !== most.vyber.priecinok) { priecinok = most.vyber.priecinok; zapisane.clear(); }
  try {
    for (const [zostava, x] of platne) {
      if (zapisane.get(zostava) === x) continue;
      await most.ulozSpolocny('odporucania', zapisOdporucania(zostava, x.vytvorene, x.navrhy, p.vsetky, { zariadenie: znackaZariadenia() }));
      zapisane.set(zostava, x);
    }
  } catch { pokojDo = Date.now() + 60_000; /* priečinok teraz nejde */ }
}

/** To isté pre iný počítač: iba stanice s trvalým označením a pod verejným názvom. */
export function odporucaniaPreWeb(): { nazov: string; obsah: string }[] {
  prepocitaj();
  const verejne = new Map(p.vsetky.flatMap((s) => { const v = stanicaPreWeb(s); return v ? [[s.id, v] as const] : []; })), stanice = [...verejne.values()];
  return [...platne].flatMap(([zostava, x]) => {
    const navrhy = x.navrhy.flatMap((n) => { const s = verejne.get(n.relacia.stanica); return s ? [{ ...n, relacia: { ...n.relacia, stanica: s.id } }] : []; });
    return navrhy.length ? [{ nazov: `odporucania-${zostava}`, obsah: zapisOdporucania(zostava, x.vytvorene, navrhy, stanice, { zariadenie: znackaZariadenia() }) }] : [];
  });
}
