// SPDX-License-Identifier: Apache-2.0
/**
 * Verejný vstup jadra. Iné projekty používajú iba to, čo je tu; zvyšok sa
 * môže meniť. Jadro nemá závislosti, nepotrebuje obrazovku, sieť ani súbory.
 */
/**
 * Verzia tohto vstupu. `verzia` stúpne, keď niečo zmizne alebo zmení význam,
 * `doplnok`, keď niečo pribudne. Zoznam zmien je v 04-jadro/ZMENY.md.
 */
export const ROZHRANIE_JADRA = { verzia: 1, doplnok: 1 } as const;

export type { Druh, Poradie, Program, Relacia, Stanica, Titul } from '../03-data/schema/program.ts';

// prípojky, spojenie zdrojov, neutrálny formát
export * from './src/pripojky.ts';
export { citajXmltv, pisXmltv } from './src/program/xmltv.ts';
export { ZDROJE_STRANOK, zlozZoStranok } from './src/zdroje/stranky.ts';
export type { Polozka, ZdrojStranok } from './src/zdroje/stranky.ts';

// stanice
export type { StanicaM3u } from './src/program/m3u.ts';
export { adresaProgramuM3u, adresaXtream, citajM3u, stanicePodlaM3u } from './src/program/m3u.ts';
export { jeIdStanice, dalsieNazvy, kratkeNazvy, pripravKatalog, rovnakaStanica, rozpoznajStanicu, zaradStanicu, zoradStanice } from './src/program/stanice.ts';
export type { HladanaStanica, Katalog, RozpoznanaStanica, ZaznamStanice } from './src/program/stanice.ts';
export { NAZVY_SKUPIN, skupinyStanice } from './src/program/skupiny.ts';
export type { Skupina } from './src/program/skupiny.ts';

// hľadanie: neutrálny filter a veta po slovensky a po česky
export { casDna, dniPoziadavky, jeVMnozine, klucCasti, klucTitulu, posunDni, prazdnyFilter, sito, vyhovuje } from './src/hladanie/filter.ts';
export type { Filter, Kontext, Priznak } from './src/hladanie/filter.ts';
export { bezStitku, rozober } from './src/hladanie/veta.ts';
export type { Nevyuzite, Rozbor, Stitok } from './src/hladanie/veta.ts';

// témy, krajina výroby, archív
export { forma, jeUmeleckaStanica, PODTEMY, TEMY, temyRelacie } from './src/program/temy.ts';
export type { Forma, Tema } from './src/program/temy.ts';
export { bezPodtitulu, zviaz } from './src/program/sadzba.ts';
export { dohladaj, citajVyber, FORMAT_VYBERU, najviacNaraz, VERZIA_VYBERU, zapisVyber, zlozVyber } from './src/program/vyber.ts';
export type { Epizoda, Vybrana } from './src/program/vyber.ts';
export { citajStavRelacii, FORMAT_STAVU, klucStavu, popisStavu, VERZIA_STAVU } from './src/program/stavRelacii.ts';
export type { StavRelacie, StavStahovania } from './src/program/stavRelacii.ts';
export { casZmeny, citajMojeStanice, FORMAT_STANIC, ktoreStanicePlatia, preusporiadaj, priradMojeStanice, rovnakeStanice, spojMojeStanice, VERZIA_STANIC, zapisMojeStanice } from './src/program/mojeStanice.ts';
export type { MojaStanica, MojeStanice } from './src/program/mojeStanice.ts';
export { citajStavTitulov, FORMAT_TITULOV, indexStavov, jeZariadenie, najdiStav, spojTituly, titulRelacie, VERZIA_TITULOV, zapisStavTitulov } from './src/program/stavTitulov.ts';
export type { IndexStavov, Rozpozerane, SpojenyTitul, StavAno, StavTitulu, SuborTitulov, Titulok, ZdrojTitulov } from './src/program/stavTitulov.ts';
export { citajOdporucania, dovodOdporucania, FORMAT_ODPORUCANI, VERZIA_ODPORUCANI, zapisOdporucania } from './src/program/odporucania.ts';
export { chybajuceStavy, davkyTitulov, mojeStanicePreWeb, prevzatyZoznam, stanicaPreWeb, zosuladStanice } from './src/program/preWeb.ts';
export type { Navrhnuta, Odporucana, Odporucania, PrecoKod, Zostava } from './src/program/odporucania.ts';
export { strety, zmenyProgramu } from './src/program/zmeny.ts';
export type { Stret, ZmenaProgramu } from './src/program/zmeny.ts';
export { vahaRelacie, vahyDna } from './src/program/vaha.ts';
export type { Vaha, Vyniknut } from './src/program/vaha.ts';
export { jeProdukcia, najdiKrajiny, nazovKrajiny } from './src/program/krajiny.ts';
export { DNI_ARCHIVU, klucDna, pripojStarsie, rozdelNaDni } from './src/program/archiv.ts';

// tituly
export { doplnRelaciu, najdiTitul, vytvorIndex } from './src/program/parovanie.ts';
export { odhadReklam } from './src/program/reklamy.ts';
export { pokrytie } from './src/program/pokrytie.ts';
export type { Pokrytie } from './src/program/pokrytie.ts';
export { archivStanice, DATABAZY, odkazCsfd, odkazHistra, odkazImdb, odkazTmdb } from './src/program/odkazy.ts';

// večer a časová os
export { zlozVecer } from './src/vecer/skladac.ts';
export type { Povaha, Vecer, Zadanie } from './src/vecer/skladac.ts';
export { CHODY, zlozJedalnicek } from './src/vecer/jedalnicek.ts';
export type { Chod, Jedlo, ZadanieJedalnicka } from './src/vecer/jedalnicek.ts';
export { plagatyVecera } from './src/vecer/plagaty.ts';
export type { ZadaniePlagatov } from './src/vecer/plagaty.ts';
export { kalendar, pozvanka } from './src/vecer/vystup.ts';
export { hodiny, naCas, naPolohu } from './src/cas/sosovka.ts';
export { najblizsi } from './src/cas/pohyb.ts';
export { obdobie, velkaNoc } from './src/cas/sviatky.ts';
export { slnkoSvieti, vecerPreOci } from './src/cas/slnko.ts';
export { meniny } from './src/cas/meniny.ts';
export type { KalendarMien, MeninyDna } from './src/cas/meniny.ts';
export { citajPocasie, NAZVY_POCASIA, stavPocasia } from './src/cas/pocasie.ts';
export type { DenPocasia, HodinaPocasia, Pocasie, StavPocasia } from './src/cas/pocasie.ts';
export { cislaProgramu, zaujimavostiProgramu } from './src/program/cisla.ts';
export type { CislaProgramu, ZaujimavostProgramu } from './src/program/cisla.ts';
export { zaujimavost } from './src/program/zaujimavosti.ts';
export type { Oblast, Zaujimavost } from './src/program/zaujimavosti.ts';
export type { Obdobie } from './src/cas/sviatky.ts';
export type { Obdlznik, Smer } from './src/cas/pohyb.ts';

// pomôcky, ktoré potrebuje každé rozhranie
export type { Sosovka } from './src/cas/sosovka.ts';
export { nazovDruhu, nazovZanru } from './src/hladanie/slovnik.ts';
export { hladkaj } from './src/hladanie/text.ts';
export { jeSerial, titulZHistry } from './src/program/odkazy.ts';
export type { Odkaz } from './src/program/odkazy.ts';
export type { Index } from './src/program/parovanie.ts';
export { hhmm } from './src/vecer/vystup.ts';
export { ZOZNAM_V_HISTRE, ChybaZdroja, citajUlozeneZoznamy, citajZoznam, najdiVHistre, pridajDoHistry, zoznamSaNezmenil, zoznamyHistry } from './src/zdroje/histra.ts';
export type { NacitanyZoznam, NajdenyVHistre, PolozkaHistry, TitulPreHistru, ZoznamHistry } from './src/zdroje/histra.ts';
