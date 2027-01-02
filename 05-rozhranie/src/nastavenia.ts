// SPDX-License-Identifier: Apache-2.0
import { CHODY, NAZVY_SKUPIN } from '../../04-jadro/index.ts';

/**
 * Zoznam všetkého, čo si divák môže nastaviť. Je tu raz: podľa neho sa kreslí
 * okno Nastavenia, kontrolujú uložené voľby aj zapisuje zoznam pre iné zariadenia.
 */
export interface Nastavenie {
  id: string;
  nazov: string;
  /** volba = jedna z možností, zapnute = áno alebo nie, cislo = číslo v rozsahu, viac = viac z možností */
  druh: 'volba' | 'zapnute' | 'cislo' | 'viac';
  predvolene: string | number | boolean | string[];
  moznosti?: { hodnota: string | number; nazov: string }[];
  rozsah?: { od: number; do: number; krok: number; mera?: string };
  /** kde sa mení: v okne Nastavenia, alebo priamo v zobrazení */
  kde: 'nastavenia' | 'teraz' | 'sosovka' | 'stlpce' | 'temy' | 'zoznam' | 'vecer' | 'ponuka' | 'lista' | 'oznacovanie';
  popis?: string;
}
const z = (v: [string | number, string][]) => v.map(([hodnota, nazov]) => ({ hodnota, nazov }));
const chody = z(CHODY.map((c) => [c.id, c.nazov]));

export const NASTAVENIA = [
  { id: 'zaciatok', nazov: 'Čím sa má program otvoriť', druh: 'volba', kde: 'nastavenia', predvolene: 'domov', moznosti: z([['domov', 'Domovská stránka'], ['naposledy', 'Kde som skončil']]) },
  { id: 'meniny', nazov: 'Meniny na domovskej stránke', druh: 'volba', kde: 'nastavenia', predvolene: 'sk', moznosti: z([['sk', 'Slovenské'], ['cz', 'České'], ['obe', 'Slovenské aj české'], ['nie', 'Neukazovať']]) },
  { id: 'vyniknut', nazov: 'Čo má v programe vyniknúť', druh: 'volba', kde: 'nastavenia', predvolene: 'filmy', moznosti: z([['filmy', 'Filmy a seriály'], ['spravy', 'Správy a dianie'], ['sport', 'Šport'], ['vsetko', 'Všetko rovnako']]), popis: 'Ostatné ostane v programe tichším písmom, nič sa neskryje.' },
  { id: 'plagaty', nazov: 'Večerné plagáty nad programom', druh: 'zapnute', kde: 'nastavenia', predvolene: true },
  { id: 'plagatyPrehlad', nazov: 'Plagáty aj v Prehľade (bez nich vidno viac staníc)', druh: 'zapnute', kde: 'nastavenia', predvolene: true },
  { id: 'kresby', nazov: 'Kresby pri filmoch, v jedálničku a pri oznamoch', druh: 'zapnute', kde: 'nastavenia', predvolene: true },
  { id: 'pismo', nazov: 'Veľkosť písma', druh: 'volba', kde: 'nastavenia', predvolene: 'bezne', moznosti: z([['bezne', 'Bežné'], ['vacsie', 'Väčšie'], ['velke', 'Veľké']]), popis: 'Väčšie zväčší celú obrazovku 1,14-krát, veľké 1,3-krát.' },
  { id: 'farby', nazov: 'Farby podľa druhu relácie', druh: 'volba', kde: 'nastavenia', predvolene: 'ano', moznosti: z([['ano', 'Zapnuté'], ['nie', 'Bez farieb']]) },
  { id: 'tema', nazov: 'Vizáž', druh: 'volba', kde: 'nastavenia', predvolene: 'vecernica', moznosti: z([['vecernica', 'Večernica'], ['rukopis', 'Kláštorný rukopis'], ['renesancia', 'Talianska renesancia'], ['ziara', 'Žiara'], ['sumrak', 'Súmrak'], ['les', 'Les'], ['more', 'More'], ['levandula', 'Levanduľa'], ['grafit', 'Grafit']]) },
  { id: 'svetlo', nazov: 'Režim', druh: 'volba', kde: 'nastavenia', predvolene: 'auto', moznosti: z([['auto', 'Večer sa stmaví'], ['den', 'Vždy svetlý'], ['noc', 'Vždy tmavý'], ['zariadenie', 'Podľa zariadenia']]), popis: 'Večer sa stmaví: od 18:00, v lete až po západe slnka, ráno sa rozsvieti. Ak je tmavé celé zariadenie, je tmavý aj cez deň.' },
  { id: 'tv', nazov: 'Ovládanie ako na televízore', druh: 'volba', kde: 'nastavenia', predvolene: 'auto', moznosti: z([['auto', 'Podľa zariadenia'], ['ano', 'Zapnuté'], ['nie', 'Vypnuté']]), popis: 'Väčšie písmo a šípky, ktoré idú z prvku na prvok. OK otvorí, Späť zavrie.' },
  { id: 'zoznamyHistry', nazov: 'Ukazovať, čo mám v zoznamoch Histry', druh: 'zapnute', kde: 'nastavenia', predvolene: false, popis: 'Vypnuté: program sa na tvoje zoznamy nikdy nepýta. Zapnuté: pýta sa, iba keď si ich dáš načítať.' },
  { id: 'chcemDoHistry', nazov: 'Chcem vidieť pridávať aj do Histry', druh: 'volba', kde: 'nastavenia', predvolene: 'opytaj', moznosti: z([['opytaj', 'Opýtať sa'], ['ano', 'Áno'], ['nie', 'Nie']]), popis: 'Pridá sa iba to, na čo ťukneš, do súkromného zoznamu Z TV programu – chcem vidieť. Tvoje ostatné zoznamy sa nemenia. Odobrať sa titul dá iba v Histre.' },
  { id: 'archiv', nazov: 'Uchovať program a archív v tomto zariadení', druh: 'zapnute', kde: 'nastavenia', predvolene: true },
  { id: 'zobrazenie', nazov: 'Zobrazenie', druh: 'volba', kde: 'ponuka', predvolene: 'sosovka', moznosti: z([['domov', 'Domov'], ['teraz', 'Teraz'], ['sosovka', 'Prehľad'], ['stlpce', 'Stĺpce'], ['temy', 'Témy'], ['zoznam', 'Zoznam'], ['vecer', 'Jedálniček']]) },
  { id: 'skupina', nazov: 'Skupina staníc', druh: 'volba', kde: 'lista', predvolene: 'vsetky', moznosti: z(Object.entries(NAZVY_SKUPIN)), popis: 'Ukážu sa iba skupiny, v ktorých je aspoň jedna stanica. Ak má divák Môj program, otvára sa s ním.' },
  { id: 'lenZhody', nazov: 'Len zhody', druh: 'zapnute', kde: 'lista', predvolene: false, popis: 'Vypnuté: čo požiadavke nevyhovuje, stíši sa. Zapnuté: skryje sa.' },
  { id: 'hodin', nazov: 'Koľko hodín naraz', druh: 'volba', kde: 'sosovka', predvolene: 0, moznosti: z([[0, 'Podľa šírky okna'], [2, '2 hodiny'], [4, '4 hodiny'], [6, '6 hodín']]) },
  { id: 'sila', nazov: 'Celý deň naraz', druh: 'cislo', kde: 'sosovka', predvolene: 0, rozsah: { od: 0, do: 0.78, krok: 0.78 }, popis: '0 = mriežka so stálou mierkou, 0,78 = celý deň, okolo zvoleného času podrobne a ďalej prehľadovo.' },
  { id: 'podrobne', nazov: 'Podrobne', druh: 'zapnute', kde: 'stlpce', predvolene: true, popis: 'Vypnuté: iba čas a názov.' },
  { id: 'temy.obdobie', nazov: 'Obdobie', druh: 'volba', kde: 'temy', predvolene: 'den', moznosti: z([['den', 'Zvolený deň'], ['tyzden', 'Celý týždeň'], ['archiv', 'Mesiac dozadu']]) },
  { id: 'temy.forma', nazov: 'Filmy alebo seriály', druh: 'volba', kde: 'temy', predvolene: '', moznosti: z([['', 'Všetko spolu'], ['film', 'Iba filmy'], ['serial', 'Iba seriály']]) },
  { id: 'temy.produkcia', nazov: 'Krajina výroby', druh: 'volba', kde: 'temy', predvolene: '', moznosti: z([['', 'Všetky krajiny'], ['SK', 'Slovenská'], ['CZ', 'Česká'], ['CS', 'Československá']]) },
  { id: 'temy.csDo', nazov: 'Do ktorého roku', druh: 'volba', kde: 'temy', predvolene: 1992, moznosti: z([[1992, 'do roku 1992'], [1989, 'do roku 1989']]), popis: 'Iba pri československej výrobe.' },
  { id: 'temy.zoradenie', nazov: 'Zoradenie', druh: 'volba', kde: 'temy', predvolene: 'cas', moznosti: z([['cas', 'Podľa času'], ['hodnotenie', 'Podľa hodnotenia']]) },
  { id: 'jedalnicek.rozsah', nazov: 'Na aký čas', druh: 'volba', kde: 'vecer', predvolene: 'den', moznosti: z([['vecer', 'Jeden večer'], ['den', 'Celý deň'], ['tyzden', 'Celý týždeň']]) },
  { id: 'jedalnicek.den', nazov: 'Chody na deň', druh: 'viac', kde: 'vecer', predvolene: CHODY.map((c) => c.id), moznosti: chody },
  { id: 'jedalnicek.tyzden', nazov: 'Chody na týždeň', druh: 'viac', kde: 'vecer', predvolene: ['vecera', 'hlavny', 'dezert'], moznosti: chody },
  { id: 'spolocneStanice', nazov: 'Môj TV program mať rovnaký aj v programe, ktorý relácie sťahuje', druh: 'zapnute', kde: 'nastavenia', predvolene: true, popis: 'Stanice aj ich poradie si programy odovzdajú v tom istom priečinku. Platí posledná zmena, nech ju urobíš v ktoromkoľvek.' },
  { id: 'spolocneTituly', nazov: 'Pozreté, stiahnuté a odporúčania mať spoločné s programom, ktorý relácie sťahuje', druh: 'zapnute', kde: 'nastavenia', predvolene: true, popis: 'Čo si už videl, program stlmí, a pri relácii ukáže, čo máš stiahnuté. Do iného počítača to ide, iba keď zapneš prenos medzi počítačmi.' },
  { id: 'vecerOd', nazov: 'Začiatok večera', druh: 'cislo', kde: 'vecer', predvolene: 1170, rozsah: { od: 960, do: 1380, krok: 15, mera: 'minúta od polnoci' } },
  { id: 'vecerDo', nazov: 'Koniec večera', druh: 'cislo', kde: 'vecer', predvolene: 1410, rozsah: { od: 1020, do: 1680, krok: 15, mera: 'minúta od polnoci' } },
  { id: 'oznacitNa', nazov: 'Na čo sa relácie označujú', druh: 'volba', kde: 'oznacovanie', predvolene: 'stiahnutie', moznosti: z([['stiahnutie', 'Na stiahnutie'], ['zhliadnutie', 'Na zhliadnutie']]), popis: 'Ukazuje, ktorý z dvoch posuvníkov bol zapnutý naposledy. Relácia si účel pamätá a všetky sa potvrdia naraz: na stiahnutie sa uložia ako súbor pre iný program, na zhliadnutie pribudnú v Chcem vidieť a podľa nastavenia aj v osobitnom zozname v Histre.' },
  { id: 'povaha', nazov: 'Povaha večera', druh: 'volba', kde: 'vecer', predvolene: 'najlepsi', moznosti: z([['najlepsi', 'Najlepšie hodnotené'], ['pokojny', 'Málo prepínania'], ['pestry', 'Pestrý mix']]) },
] satisfies Nastavenie[] as Nastavenie[];

/** Uložené spolu s nastaveniami, ale nie sú to nastavenia: čo divák hľadal, označil, upravil a čo je už stiahnuté. */
export const UDAJE_DIVAKA = ['text', 'ukazkove', 'videne', 'chcem', 'stavy', 'zariadenie', 'oblubene', 'nazvyMojich', 'cakajuce', 'mojeZmenene', 'stanicePrenos', 'mojePredtym', 'histra', 'upravy', 'doplnene', 'ciastocne', 'mlcia', 'epgStiahnute', 'epgCitanie', 'miesto', 'oznacene', 'zmeny', 'temy.tema', 'temy.podtema'];

export const nastavenie = (id: string): Nastavenie => NASTAVENIA.find((n) => n.id === id)!;
/** Smie mať nastavenie túto hodnotu? Čo v zozname nie je alebo nemá možnosti, sa tu neposudzuje. */
export function jeDovolene(id: string, hodnota: unknown): boolean {
  const n = nastavenie(id), mozne = n?.moznosti?.map((m) => m.hodnota) as unknown[] | undefined;
  if (!mozne) return true;
  return Array.isArray(hodnota) ? hodnota.length > 0 && hodnota.every((x) => mozne.includes(x)) : mozne.includes(hodnota);
}
