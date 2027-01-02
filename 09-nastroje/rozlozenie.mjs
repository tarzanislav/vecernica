// SPDX-License-Identifier: Apache-2.0
// Odmeria skutočné rozloženie domovskej stránky a šiestich zobrazení v hotovom programe na 1280 × 720 a 1920 × 1080
// a zapíše ho do 03-data/zobrazenie/rozlozenie.json. Potrebuje Playwright, ktorý nie je medzi
// závislosťami: PLAYWRIGHT=/cesta/index.mjs node --experimental-strip-types 09-nastroje/rozlozenie.mjs
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { HRANICE, SPOJ } from '../05-rozhranie/src/miery.ts';
import { priecinok, zapis } from './zobrazenie.mjs';

const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright');
const program = pathToFileURL(resolve(priecinok, '../../10-vydania/vecernica.html')).href;

/** meno: [selektor, popis]; pri opakovaných prvkoch sa zapíše prvý, ich počet na obrazovke a rozostup */
const SPOLOCNE = {
  hlavicka: ['.pas', 'pás cez celú šírku s ponukou a požiadavkou'], znak: ['.znak', 'hviezda a názov'], ponuka: ['#pohlady button', 'Domov a šesť zobrazení, zvolené je vyplnené'],
  nastroje: ['.nastroje button', 'Moje EPG, Histra, Nastavenia'], poziadavka: ['.pole', 'jeden riadok s požiadavkou, vpravo počet zhôd'],
};
const LISTA = { dni: ['#dni button', 'kalendár a dni'], oznacovanie: ['.posuvnik', 'dva posuvníky, zapnutý je najviac jeden'], skupiny: ['#skupiny button', 'skupiny staníc'], zMojhoZoznamu: ['#radar', 'čo ide z tvojho zoznamu; bez obsahu sa vynechá'] };
const PLAGATY = { plagatyNadpis: ['.uvod h3', 'Dnes večer'], plagat: ['.plagat', 'najviac päť plagátov rovnakej šírky; pri menej ako troch sa celý pás vynechá'], plagatKresba: ['.plagat .kr', 'kresba vpravo hore; majú ju všetky plagáty, alebo žiadny'] };
const ZOBRAZENIA = {
  domov: ['Domov', { ...SPOLOCNE, obraz: ['.vrchDomu', 'obraz večerného mesta; hodiny, dátum a meniny vľavo, vedľa nich počasie'], hodiny: ['.dnes .hodiny', 'hodiny'], datum: ['.dnes h2', 'deň v týždni a dátum'], ...PLAGATY, dlazdica: ['.dlazdica', 'päť dlaždíc: Práve beží, Z tvojho Chcem vidieť, Vedel si, Program v číslach, Kam ďalej'], bezi: ['.bezi2 .riadok', 'najviac šesť relácií s priebehom'], fakt: ['.fakt', 'tri zaujímavosti: z programu, zo sveta filmu, o Večernici'], cislo: ['.velkeCisla > div', 'štyri čísla dneška'], pruh: ['.pruhy li', 'hodiny vysielania podľa druhu'], odkazy: ['.odkazy .tl', 'odkazy v programe a na internete'] }],
  teraz: ['Teraz', { ...SPOLOCNE, skupiny: LISTA.skupiny, zMojhoZoznamu: LISTA.zMojhoZoznamu, ...PLAGATY, karta: ['.karta', 'stanica: hlavička, čo beží, dve ďalšie relácie'], kartaStanica: ['.karta header', 'názov stanice a hviezda na zaradenie do Môjho programu'], kartaBezi: ['.hlavna', 'práve beží: názov, údaje, priebeh, koľko ostáva'], kartaDalej: ['.karta .riadok', 'ďalšie relácie, čas vľavo'] }],
  sosovka: ['Prehľad', { ...SPOLOCNE, ...LISTA, skoky: ['.skoky .tl', 'rýchle skoky na čas'], hodiny: ['.ovladanie .volba .tl', 'koľko hodín naraz'], ...PLAGATY, casovaOs: ['.os', 'celé hodiny a čas teraz ako vyplnený štítok'], riadokStanice: ['.stanica', 'jeden riadok na stanicu'], menoStanice: ['.stanica .meno', 'názov a krajina'], draha: ['.draha', 'políčka relácií podľa času; medzera medzi políčkami je 2 body'], policko: ['.blok:not([hidden])', 'relácia'], ciaraTeraz: ['.ciara', 'zvislá čiara cez všetky riadky'] }],
  stlpce: ['Stĺpce', { ...SPOLOCNE, ...LISTA, casti: ['#casti button', 'skok na časť dňa, vpravo vedľa dní'], podrobnost: ['#hustota .tl', 'Podrobne, Stručne, vedľa skupín'], tabulka: ['.stlpce', 'posúva sa v oboch smeroch, hlavičky ostávajú'], stanica: ['.hlavicka', 'hlavička stĺpca'], castDna: ['.pas-dna', 'zvislý nápis vľavo'], polozka: ['.polozka', 'relácia'] }],
  temy: ['Témy', { ...SPOLOCNE, ...LISTA, prepinace: ['.ovladanieTem > *', 'forma, krajina, zoradenie'], register: ['.register .tl', 'témy s počtom'], tema: ['.tema', 'téma v stĺpci'], titul: ['.titul', 'titul raz, pod ním kedy a kde'] }],
  zoznam: ['Zoznam', { ...SPOLOCNE, ...LISTA, usek: ['.usek h3', 'Práve beží, potom každá hodina'], riadok: ['.usek .riadok', 'dva stĺpce, čas vľavo'] }],
  vecer: ['Jedálniček', { ...SPOLOCNE, ...LISTA, rozsah: ['.jedalnicek .prepinac button', 'večer, deň, týždeň'], chody: ['.dvojradie .volba .tl', 'ktoré chody'], jedlo: ['.jedlo', 'chod, relácia, dôvod, výmena'], chod: ['.jedlo .chod', 'názov chodu'], relacia: ['.jedloHlavne', 'názov, kedy a kde, dĺžka'], vymena: ['.vymena', 'Iné a náhrady'] }],
};
const OKNA = {
  detail: ['detail relácie', async (p) => { await p.locator('.plagat').first().click(); }, 'dialog', { zahlavie: ['.zahlavie', 'plocha druhu, kresba vpravo'], databazy: ['.databazy .tl', 'odkazy do databáz'], akcie: ['dialog > .volba .tl', 'Chcem vidieť, Videné, Označiť, Do jedálnička'] }],
  stanica: ['program jednej stanice', async (p) => { await p.locator('.stanica .meno').first().click(); }, 'dialog', { dni: ['.dniStanice button', 'dni'], bezi: ['.bezi', 'práve beží v ráme'], riadok: ['dialog .riadok', 'relácie'] }],
  oznacene: ['označené relácie', async (p) => { await p.locator('.plagat').first().click({ modifiers: ['Control'] }); await p.locator('.plagat').nth(1).click({ modifiers: ['Control'] }); await p.locator('#znacenie .dalsie').click(); }, 'dialog', { riadok: ['.radOznacene', 'relácia a Odobrať'], akcie: ['dialog .volba .tl', 'čo s nimi'], znacenie: ['#znacenie', 'posuvníky a tlačidlá v riadku nad programom'] }],
};

const odmeraj = (p, casti, w, h) => p.evaluate(({ casti, w, h }) => { const okraj = document.querySelector('dialog[open]')?.getBoundingClientRect().left ?? 0; return Object.entries(casti).flatMap(([cast, [sel, popis]]) => {
  const z = [...document.querySelectorAll(sel)].filter((e) => e.checkVisibility()).map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height && r.left >= okraj);
  if (!z.length) return [];
  const o = (n) => Math.round(n * 10) / 10, r = z[0], vidno = z.filter((x) => x.top < h && x.left < w && x.bottom > 0);
  const vRade = z.filter((x) => Math.abs(x.top - r.top) < 2 && x.left > r.left + 1 && x.left < r.left + r.width * 2).sort((a, b) => a.left - b.left)[0], pod = z.filter((x) => Math.abs(x.left - r.left) < 2 && x.top > r.top + 1).sort((a, b) => a.top - b.top)[0];
  return [{ cast, x: o(r.left), y: o(r.top), sirka: o(r.width), vyska: o(r.height), ...(z.length > 1 ? { naObrazovke: vidno.length } : {}), ...(vRade ? { krokX: o(vRade.left - r.left) } : {}), ...(pod ? { krokY: o(pod.top - r.top) } : {}), popis }];
}); }, { casti, w, h });

const prehliadac = await chromium.launch();
const velkosti = {};
for (const [w, h] of [[1280, 720], [1920, 1080]]) {
  const nova = async () => {
    const k = await prehliadac.newContext({ viewport: { width: w, height: h }, timezoneId: 'Europe/Bratislava', locale: 'sk-SK', colorScheme: 'dark' });
    await k.addInitScript(() => localStorage.setItem('vecernica.volby.1', JSON.stringify({ tv: 'ano', zaciatok: 'naposledy' })));
    const p = await k.newPage(); await p.clock.setFixedTime(new Date('2026-12-26T19:05:00+01:00')); await p.goto(program); await p.waitForTimeout(700); return p;
  };
  const v = { zobrazenia: {}, okna: {} };
  const p = await nova();
  for (const [id, [nazov, casti]] of Object.entries(ZOBRAZENIA)) {
    await p.getByRole('button', { name: nazov, exact: true }).first().click(); await p.waitForTimeout(350); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(100);
    v.zobrazenia[id] = await odmeraj(p, casti, w, h);
  }
  for (const [id, [, otvor, okno, casti]] of Object.entries(OKNA)) {
    const q = await nova(); await q.evaluate(() => scrollTo(0, 0)); await otvor(q); await q.waitForTimeout(350);
    v.okna[id] = await odmeraj(q, { okno: [okno, OKNA[id][0]], ...casti }, w, h);
  }
  velkosti[`${w}x${h}`] = v;
}
await prehliadac.close();

const STAVY = [
  { stav: 'zamerany', kedy: 'prvok, na ktorom stojí ovládač', ako: { ram: 4, medzeraRamu: 2, farba: 'akcent', vHlavicke: 'hviezda' }, popis: 'rám zvonka; v riadkoch Prehľadu je dnu, aby neprekryl susedné políčko' },
  { stav: 'oznaceny', kedy: 'relácia vo výbere pre iný program', ako: { ramDnu: 3, farba: 'text', fajka: { priemer: 22, plocha: 'text', znak: 'pozadie', odPravehoOkraja: 5, odHornehoOkraja: 5 } }, popis: 'na plagáte s kresbou je fajka vľavo hore; v políčku užšom ako 52 bodov iba bodka s priemerom 8 vpravo dole' },
  { stav: 'zamerany a oznaceny', ako: { obidva: true }, popis: 'rám zameraného zvonka, rám označeného dnu' },
  { stav: 'videny', kedy: 'titul alebo časť, ktorú divák videl', ako: { nazovPreciarknuty: 1, farba: 'textTichy' }, popis: 'a váha o stupeň nižšia' },
  { stav: 'chceny', kedy: 'titul v zozname Chcem vidieť', ako: { predNazvom: '★' }, popis: 'a váha o stupeň vyššia; hviezda iba v Prehľade' },
  { stav: 'prave-bezi', ako: { pasikPriebehu: { vyska: 4, farba: 'akcent', podklad: 'jemna' } }, popis: 'v Prehľade namiesto pásika ide cez riadky čiara teraz a na osi je štítok s časom; bežiaca relácia sa nikdy nespojí so susednou' },
  { stav: 'skoncena', ako: { priehladnost: 0.78 }, popis: 'iba dnes' },
  { stav: 'nevyhovuje', kedy: 'zadaná požiadavka a relácia jej nevyhovuje', ako: { priehladnost: 0.56 }, popis: 'v Prehľade namiesto priehľadnosti bez plochy druhu a tichým písmom; so zapnutým Len zhody sa skryje' },
  { stav: 'zvoleny', kedy: 'zvolená karta, deň, skupina alebo prepínač', ako: { plocha: 'zvolene', text: 'naZvolenom' }, popis: 'karta zobrazenia v hlavičke má plochu naHlavicke a text hlavicka' },
];
const POLICKO = {
  vahy: {
    3: 'výrazná: vyplnená plocha druhu, zaoblenie 8, názov blokNazov3', 2: 'bežná: tichá plocha druhu, vľavo pásik 4 body v sýtej farbe druhu, zaoblenie 3, názov blokNazov2',
    1: 'tichá: bez plochy, vľavo čiara 1 bod, názov blokNazov1, bez značky druhu', 0: 'drobná: ako tichá, názov blokNazov0',
  },
  obsahPodlaSirky: [
    { do: HRANICE[0], obsah: 'iba plocha alebo pásik' }, { od: HRANICE[0], do: HRANICE[1], obsah: 'iba značka druhu' }, { od: HRANICE[1], do: HRANICE[2], obsah: 'názov na dva riadky úzkym písmom, bez podtitulu' },
    { od: HRANICE[2], do: HRANICE[3], obsah: 'názov úzkym písmom a čas' }, { od: HRANICE[3], obsah: 'názov, čas, údaje' },
  ],
  spojiSusedneUzsieAko: SPOJ, uzkePismo: 'aj v širšom políčku, keď by sa názov bežným písmom nezmestil',
};
writeFileSync(resolve(priecinok, 'rozlozenie.json'), zapis({
  format: 'rozlozenie', verzia: 1,
  poznamka: 'Namerané v hotovom programe v televíznom režime pri úvodnej polohe, v bodoch obrazovky; x a y sú od ľavého horného rohu. Pri opakovaných prvkoch je tu prvý, krokX a krokY je rozostup k ďalšiemu a naObrazovke počet viditeľných. Mená písma a farieb sú z tokeny.json. Šírky a výšky textov závisia od obsahu, záväzné sú stĺpce, riadky a rozostupy.',
  zobrazenia: Object.fromEntries(Object.entries(ZOBRAZENIA).map(([k, [n]]) => [k, n])), okna: Object.fromEntries(Object.entries(OKNA).map(([k, [n]]) => [k, n])),
  velkosti, policko: POLICKO, stavy: STAVY,
}).replace(/\{\n\s+"cast"[^{}]*\}/g, (x) => x.replace(/\s*\n\s*/g, ' ')));
console.log('Zapísané: rozlozenie.json');
