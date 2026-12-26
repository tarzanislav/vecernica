// SPDX-License-Identifier: Apache-2.0
/**
 * Verejný vstup jadra. Iné projekty používajú iba to, čo je tu; zvyšok sa
 * môže meniť. Jadro nemá závislosti, nepotrebuje obrazovku, sieť ani súbory.
 */
export type { Druh, Poradie, Program, Relacia, Stanica, Titul } from '../03-data/schema/program.ts';

// prípojky, spojenie zdrojov, neutrálny formát
export * from './src/pripojky.ts';
export { citajXmltv, pisXmltv } from './src/program/xmltv.ts';

// stanice
export { zaradStanicu, zoradStanice } from './src/program/stanice.ts';
export { NAZVY_SKUPIN, skupinyStanice } from './src/program/skupiny.ts';
export type { Skupina } from './src/program/skupiny.ts';

// hľadanie: neutrálny filter a veta po slovensky a po česky
export { casDna, dniPoziadavky, jeVMnozine, klucCasti, klucTitulu, posunDni, prazdnyFilter, sito, vyhovuje } from './src/hladanie/filter.ts';
export type { Filter, Kontext, Priznak } from './src/hladanie/filter.ts';
export { bezStitku, rozober } from './src/hladanie/veta.ts';
export type { Rozbor, Stitok } from './src/hladanie/veta.ts';

// témy, krajina výroby, archív
export { forma, jeUmeleckaStanica, PODTEMY, TEMY, temyRelacie } from './src/program/temy.ts';
export type { Forma, Tema } from './src/program/temy.ts';
export { jeProdukcia, najdiKrajiny, nazovKrajiny } from './src/program/krajiny.ts';
export { DNI_ARCHIVU, klucDna, pripojStarsie, rozdelNaDni } from './src/program/archiv.ts';

// tituly
export { doplnRelaciu, najdiTitul, vytvorIndex } from './src/program/parovanie.ts';
export { odhadReklam } from './src/program/reklamy.ts';
export { pokrytie } from './src/program/pokrytie.ts';
export type { Pokrytie } from './src/program/pokrytie.ts';
export { archivStanice, odkazCsfd, odkazHistra, odkazImdb, odkazTmdb } from './src/program/odkazy.ts';

// večer a časová os
export { zlozVecer } from './src/vecer/skladac.ts';
export type { Povaha, Vecer, Zadanie } from './src/vecer/skladac.ts';
export { CHODY, zlozJedalnicek } from './src/vecer/jedalnicek.ts';
export type { Chod, Jedlo, ZadanieJedalnicka } from './src/vecer/jedalnicek.ts';
export { kalendar, pozvanka } from './src/vecer/vystup.ts';
export { hodiny, naCas, naPolohu } from './src/cas/sosovka.ts';

// pomôcky, ktoré potrebuje každé rozhranie
export type { Sosovka } from './src/cas/sosovka.ts';
export { nazovDruhu, nazovZanru } from './src/hladanie/slovnik.ts';
export { hladkaj } from './src/hladanie/text.ts';
export { jeSerial, titulZHistry } from './src/program/odkazy.ts';
export type { Odkaz } from './src/program/odkazy.ts';
export type { Index } from './src/program/parovanie.ts';
export { hhmm } from './src/vecer/vystup.ts';
export { ChybaZdroja, citajUlozeneZoznamy, citajZoznam, najdiVHistre, zoznamSaNezmenil, zoznamyHistry } from './src/zdroje/histra.ts';
export type { NacitanyZoznam, PolozkaHistry, ZoznamHistry } from './src/zdroje/histra.ts';
