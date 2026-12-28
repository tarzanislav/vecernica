// SPDX-License-Identifier: Apache-2.0
// Podklady pre zariadenia, ktoré si program kreslia vlastným kódom: farby, písmo, miery,
// ovládanie a nastavenia v JSON. Číta ich zo štýlu a kódu aplikácie, nič sa neprepisuje ručne.
// Zápis: node --experimental-strip-types 09-nastroje/zobrazenie.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOMOV, KLAVESY, POSUN_OSI, SMERY, ZOBRAZENIA } from '../05-rozhranie/src/klavesy.ts';
import { NASTAVENIA } from '../05-rozhranie/src/nastavenia.ts';
import { TVARY } from '../05-rozhranie/src/prvky/html.ts';
import { nazovDruhu } from '../04-jadro/index.ts';
import { vyrataneFarby } from './starsie-prehliadace.mjs';

const koren = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const priecinok = resolve(koren, '03-data/zobrazenie');
const tokeny = readFileSync(resolve(koren, '02-dizajn/tokeny/tokeny.css'), 'utf8');
const subor = readFileSync(resolve(koren, '05-rozhranie/src/styl.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/* ---------- farby ---------- */
const FARBY = {
  pozadie: ['--bg', 'pozadie obrazovky a okien'], plocha: ['--plocha', 'jemne odlíšená plocha'], plochaVyssia: ['--vyssie', 'tlačidlá, polia a lišta nad obsahom'],
  ciara: ['--ciara', 'deliace čiary a okraje'], text: ['--text', 'hlavný text'], textTichy: ['--text2', 'vedľajší text'],
  akcent: ['--akcent', 'čas teraz, priebeh, hlavné tlačidlo a rám zameraného prvku'], naAkcente: ['--naAkcente', 'text na akcente'], akcentText: ['--akcentText', 'odkazy v texte'], akcentPlocha: ['--akcentPlocha', 'jemné zvýraznenie akcentom'],
  hlavicka: ['--pas', 'horný pás s ponukou a požiadavkou'], naHlavicke: ['--naPase', 'text v hornom páse'], hlavickaVyssia: ['--pas2', 'návrhy a prvok pod ukazovateľom v hornom páse'], hlavickaNajvyssia: ['--pas3', 'návrh pod ukazovateľom'],
  hlavickaCiara: ['--pasCiara', 'čiara pod požiadavkou'], hlavickaNapoveda: ['--pasNapoveda', 'nápoveda v prázdnej požiadavke'],
  hviezda: ['--hviezda', 'znak programu, štítok požiadavky a rám zameraného prvku v hornom páse'], naHviezde: ['--naHviezde', 'text na štítku'],
  zvolene: ['--zvolene', 'zvolené tlačidlo alebo karta'], naZvolenom: ['--naZvolenom', 'text zvoleného tlačidla'],
  jemna: ['--jemna', 'podklad pásika priebehu'], jemnejsia: ['--jemnejsia', 'prvok pod ukazovateľom'], pasHodin: ['--pasHodin', 'každá druhá hodina pod programom'],
  kresbaSvetla: ['--k3s', 'svetlá úloha kresby mimo druhov; tmavá je text, stredná akcent'], tien: ['--tien', 'tieň okna'], zaves: ['--zaves', 'stmavenie pod oknom'],
};
const DRUH = {
  plocha: ['--d', 'plocha výraznej relácie, plagátu a záhlavia detailu'], naPloche: ['--dt', 'text na ploche druhu'], syta: ['--ds', 'pásik a značka bežnej relácie'], tichaPlocha: ['--dj', 'podklad bežnej relácie'],
  kresbaTmava: ['--k1', 'úloha 1 kresby'], kresbaStredna: ['--k2', 'úloha 2 kresby'], kresbaSvetla: ['--k3', 'úloha 3 kresby'],
};
const dve = (n) => Math.round(n).toString(16).padStart(2, '0');
const hex = (rgb) => { const c = rgb.match(/[\d.]+/g).map(Number); return `#${c.slice(0, 3).map(dve).join('')}${c.length > 3 ? dve(c[3] * 255) : ''}`; };
const vyber = (mapa, farby) => Object.fromEntries(Object.entries(mapa).map(([k, [css]]) => [k, hex(farby[css])]));
const vsetky = vyrataneFarby(tokeny), nazvyTem = Object.fromEntries(NASTAVENIA.find((n) => n.id === 'tema').moznosti.map((m) => [m.hodnota, m.nazov]));
const podla = (pole) => Object.fromEntries(pole);
const temy = vsetky.cisla.map(([id, c]) => ({
  id, nazov: nazvyTem[id], zaklad: { odtien: Number(c['--h']), sytost: Number(c['--c']), akcentOdtien: Number(c['--ha']), akcentSytost: Number(c['--ca']), hviezdaOdtien: Number(c['--hb']) },
  den: vyber(FARBY, podla(vsetky.den.temy)[id]), noc: vyber(FARBY, podla(vsetky.noc.temy)[id]),
  ...(vsetky.den.druhyTem[id] ? { druhy: vsetky.den.druhyTem[id].map(([d, farby], i) => ({ id: d, den: vyber(DRUH, farby), noc: vyber(DRUH, vsetky.noc.druhyTem[id][i][1]) })) } : {}),
}));
const druhy = vsetky.den.druhy.map(([id]) => ({ id, nazov: nazovDruhu(id), znacka: TVARY[id], den: vyber(DRUH, podla(vsetky.den.druhy)[id]), noc: vyber(DRUH, podla(vsetky.noc.druhy)[id]) }));

/* ---------- písmo, odstupy a zaoblenia zo štýlu ---------- */
const pravidla = [];
{
  let i = 0;
  while (i < subor.length) {
    const a = subor.indexOf('{', i); if (a < 0) break;
    const hlava = subor.slice(i, a).trim(); let b = a + 1;
    for (let h = 1; h && b < subor.length; b++) { if (subor[b] === '{') h++; if (subor[b] === '}') h--; }
    if (!hlava.startsWith('@')) pravidla.push([hlava.split(',').map((x) => x.trim()), podla([...subor.slice(a + 1, b - 1).matchAll(/([\w-]+)\s*:\s*([^;]+)(?:;|$)/g)].map((m) => [m[1], m[2].trim()]))]);
    i = b;
  }
}
/** Zloží pravidlá presne s týmito selektormi, neskorší selektor má prednosť. */
export function styl(...selektory) {
  const v = {};
  for (const s of selektory) {
    const moje = pravidla.filter(([z]) => z.includes(s));
    if (!moje.length) throw new Error(`Štýl nemá pravidlo ${s}`);
    for (const [, d] of moje) for (const [k, x] of Object.entries(d)) {
      if (k === 'font') { const m = /^(?:(\d+) )?([\d.]+px)\/([\d.]+) (.*)$/.exec(x); if (m) Object.assign(v, { 'font-size': m[2], 'line-height': m[3], 'font-family': m[4], ...(m[1] ? { 'font-weight': m[1] } : {}) }); } else v[k] = x;
    }
  }
  return v;
}
const px = (x) => Number(/^-?[\d.]+(?=px$|$)/.exec(x)?.[0]);
const ZO_STYLU = podla([...Object.entries(FARBY).map(([k, [css]]) => [`var(${css})`, k]), ...Object.entries(DRUH).map(([k, [css]]) => [`var(${css})`, `druh.${k}`])]);
function pismo(...selektory) {
  const s = styl(...selektory), v = { velkost: 16, riadkovanie: 1.5, hrubka: 400, ...(s['font-size'] ? { velkost: px(s['font-size']) } : {}), ...(s['line-height'] ? { riadkovanie: /px/.test(s['line-height']) ? px(s['line-height']) / px(s['font-size']) : Number(s['line-height']) } : {}), ...(s['font-weight'] ? { hrubka: Number(s['font-weight']) } : {}) };
  if (/Uzka/.test(s['font-family'] ?? '')) v.uzke = true;
  if (/em$/.test(s['letter-spacing'] ?? '')) v.medzeraPismen = parseFloat(s['letter-spacing']);
  if (s['-webkit-line-clamp']) v.najviacRiadkov = Number(s['-webkit-line-clamp']); else if (s['white-space'] === 'nowrap') v.najviacRiadkov = 1;
  if (ZO_STYLU[s.color]) v.farba = ZO_STYLU[s.color];
  return v;
}
const B = '.zakladneTucne';
pravidla.push([[B], { 'font-weight': '700' }], [['.zaklad'], {}]);
const PISMO = {
  nazovProgramu: ['.znak'], ponukaZobrazeni: ['#pohlady button'], poziadavka: ['#poziadavka', '[data-tv] #poziadavka'], stitok: ['.stitok', '.navrh', '.stitok'],
  tlacidlo: ['.tl'], prepinac: ['.prepinac button'], nadpisOkna: ['h2'], nadpisCasti: ['h3', '.usek h3'], poznamka: ['.pozn'],
  plagatyNadpis: ['h3', '.uvod h3'], plagatNazov: ['.plagat b'], plagatNazovKratky: ['.plagat b', '.plagat.kratky b'], plagatNazovDlhy: ['.plagat b', '.plagat.dlhy b'], plagatUdaje: ['small', '.plagat small'],
  casNaOsi: ['.os span'], casTeraz: ['.os span', '.os b'], menoStanice: ['.meno'],
  blokNazov3: ['.blok', '.blok b', '.blok.v3 b'], blokNazov2: ['.blok', '.blok b', '.blok.v2 b'], blokNazov1: ['.blok', '.blok b'], blokNazov0: ['.blok', '.blok b', '.blok.v0 b'], blokUdaje: ['.blok', '.blok small'],
  kartaNazov3: ['.hlavna b', '.hlavna.v3 b'], kartaNazov2: ['.hlavna b'], kartaNazov1: ['.hlavna b', '.hlavna.v1 b'], kartaUdaje: ['small', '.hlavna small'], kartaNastup: ['.nastup'],
  riadokNazov3: ['.riadok b', '.riadok.v3 b'], riadokNazov2: ['.riadok b', '.riadok.v2 b'], riadokNazov1: ['.riadok b'], riadokNazov0: ['.riadok b', '.riadok.v0 b'], riadokUdaje: ['small', '.riadok small'],
  polozkaNazov3: ['.polozka', '.polozka b', '.polozka.v3 b'], polozkaNazov2: ['.polozka', '.polozka b', '.polozka.v2 b'], polozkaNazov1: ['.polozka', '.polozka b'], polozkaNazov0: ['.polozka', '.polozka b', '.polozka.v0 b'], polozkaUdaje: ['small', '.polozka small'], opis: ['.opis'],
  titulNazov: [B, '.titul b'], titulKde: ['.kde'], nadpisTemy: ['h3', '.tema h3'],
  chod: ['.chod'], jedloNazov: [B, '.jedloHlavne b'], jedloKde: ['.kde', '.jedloHlavne .kde'], jedloPreco: ['.preco'],
  krokCas: ['.krok time'], krokNazov: [B, '.krok b'], krokUdaje: ['small', '.krok small'],
};
const ZAOBLENIA = { plagat: '.plagat', karta: '.hlavna', blok3: '.blok.v3', blok2: '.blok.v2', polozka3: '.polozka.v3', krok: '.krok', riadok: '.riadok', tlacidlo: '.tl', prepinac: '.prepinac button', ponukaZobrazeni: '#pohlady button', stitok: '.stitok', okno: 'dialog', casTeraz: '.os b', priebeh: '.priebeh', posuvnik: '.posuvnik i' };
const ODSTUPY = {
  okrajObrazovkyTv: ['[data-tv] .okraj', 'padding-inline'], medziPlagatmi: ['.plagaty', 'gap'], plagatVnutri: ['.plagat', 'padding'], medziKartami: ['.karty', 'gap'], kartaVnutri: ['.hlavna', 'padding'], blokVnutri: ['.blok', 'padding'], riadokVnutri: ['.riadok', 'padding'],
  medziStlpcamiZoznamu: ['.zoznam .mriezka', 'gap'], medziTemami: ['.casti', 'gap'], jedloVnutri: ['.jedlo', 'padding'], tlacidloVnutri: ['.tl', 'padding'], oknoVnutri: ['dialog', 'padding'], medziTlacidlami: ['.volba', 'gap'],
};
const VELKOSTI = { riadokStanice: ['.draha', 'height'], menoStanice: ['.sosovka', '--meno'], menoStaniceTv: ['[data-tv] .sosovka', '--meno'], casovaOs: ['.os', 'height'], krivkaPoziadavky: ['.krivka', 'height'], priebeh: ['.priebeh', 'height'], tlacidloVyska: ['.tl', 'min-height'], ponukaVyska: ['#pohlady button', 'min-height'], riadokVyska: ['.riadok', 'min-height'], znacka: ['.znacka', 'width'], ciaraTeraz: ['.ciara', 'width'] };
/** „11px 14px 13px“ → [hore, vpravo, dole, vľavo] */
const strany = (x) => { const c = x.split(/\s+/).map(px); return c.length === 1 ? c[0] : [c[0], c[1], c[2] ?? c[0], c[3] ?? c[1]]; };
const medzery = (x) => { const c = x.split(/\s+/).map(px); return c.length === 1 ? c[0] : { zvisle: c[0], vodorovne: c[1] }; };
const zapisOdstupu = ([s, k]) => { const x = styl(s)[k]; if (x === undefined) throw new Error(`${s} nemá ${k}`); return k === 'gap' ? medzery(x) : strany(x); };

const bezCss = (mapa) => Object.fromEntries(Object.entries(mapa).map(([k, [, ucel]]) => [k, ucel]));
export const subory = {
  'tokeny.json': {
    format: 'dizajnove-tokeny', verzia: 1,
    poznamka: 'Miery sú v bodoch pre obrazovku 1280 × 720. Pre 1920 × 1080 sa všetko násobí mierkou 1,5. Farby sú #RRGGBB alebo #RRGGBBAA v sRGB. Pri písme je medzeraPismen v násobku veľkosti; keď farba chýba, platí farba plochy, na ktorej text stojí.',
    mierka: { '1280x720': 1, '1920x1080': 1.5 },
    farby: { ucel: bezCss(FARBY), hviezdaKresby: '#ffc531', temy },
    druhy: { ucel: bezCss(DRUH), znackaStvorec: 12, znackaVypln: 'evenodd', bezFarieb: { plocha: 'ciara', naPloche: 'text', syta: 'textTichy', tichaPlocha: 'plocha', kresbaTmava: 'text', kresbaStredna: 'textTichy', kresbaSvetla: 'plocha' }, zoznam: druhy },
    pisma: { zakladne: { rodina: 'Sofia Sans', nahrada: 'bezpätkové písmo systému', hrubky: [1, 1000] }, uzke: { rodina: 'Sofia Sans Condensed', nahrada: 'úzke bezpätkové písmo systému', hrubky: [1, 1000] }, cislice: 'časy a počty číslicami rovnakej šírky (tnum)' },
    pismo: Object.fromEntries(Object.entries(PISMO).map(([k, s]) => [k, pismo(...s)])),
    odstupy: Object.fromEntries(Object.entries(ODSTUPY).map(([k, x]) => [k, zapisOdstupu(x)])),
    zaoblenia: Object.fromEntries(Object.entries(ZAOBLENIA).map(([k, s]) => { const x = styl(s)['border-radius']; return [k, px(x)]; })),
    velkosti: Object.fromEntries(Object.entries(VELKOSTI).map(([k, [s, d]]) => [k, px(styl(s)[d])])),
  },
  'ovladanie.json': {
    format: 'ovladanie', verzia: 1,
    poznamka: 'Mená klávesov sú hodnoty KeyboardEvent.key, kódy sú keyCode televízorov, ktoré meno neposielajú. Kto má iný ovládač, priradí svoje tlačidlá k akciám.',
    akcie: [
      ...Object.entries(SMERY).map(([k, smer]) => ({ akcia: smer, klavesy: [k], co: 'zameria najbližší prvok v tomto smere, vzory sú vo vektory/pohyb.json' })),
      { akcia: 'ok', klavesy: ['Enter', ' '], co: 'otvorí zameraný prvok; pri zapnutom označovaní reláciu označí' },
      { akcia: 'zavri', klavesy: ['Escape'], co: 'zavrie okno; v poli s požiadavkou ju vymaže' },
      { akcia: 'spat', klavesy: KLAVESY.spat.mena, kody: KLAVESY.spat.kody, co: 'zavrie okno; bez okna zameria kartu práve otvoreného zobrazenia; druhé stlačenie nechá na zariadení' },
      { akcia: 'oznac', klavesy: KLAVESY.oznac.mena, kody: KLAVESY.oznac.kody, ovladac: 'žlté tlačidlo', co: 'označí zameranú reláciu alebo označenie zruší; mimo relácie otvorí okno označených' },
      { akcia: 'poziadavka', klavesy: KLAVESY.poziadavka.mena, co: 'prejde do poľa s požiadavkou' },
      { akcia: 'zobrazenie', klavesy: [DOMOV], zobrazenie: 'domov', co: 'otvorí domovskú stránku' },
      ...ZOBRAZENIA.map((z, i) => ({ akcia: 'zobrazenie', klavesy: [String(i + 1)], zobrazenie: z, co: 'otvorí zobrazenie' })),
    ],
    pravidla: [
      { kde: 'po otvorení zobrazenia', co: 'zameria sa relácia, ktorá práve beží na prvej stanici; v ostatných zobrazeniach prvá relácia' },
      { kde: 'sosovka', smer: 'vlavo, vpravo', co: 'predošlá alebo ďalšia relácia tej istej stanice; za okrajom sa posunie čas tak, aby bola uprostred' },
      { kde: 'sosovka', smer: 'hore, dole', co: 'relácia na susednej stanici, ktorá beží v tom istom čase; stanica bez programu sa preskočí' },
      { kde: 'sosovka, časová os', smer: 'vlavo, vpravo', minut: POSUN_OSI, co: 'posunie čas' },
      { kde: 'pole s textom', smer: 'vlavo, vpravo', co: 'pohyb v texte; na začiatku a na konci textu sa z poľa odíde' },
      { kde: 'otvorené okno', co: 'pohyb ostáva v okne; po zavretí sa zameria prvok, z ktorého sa okno otvorilo' },
      { kde: 'označovanie', co: 'posuvníky a tlačidlá sú v riadku nad programom; z programu otvorí okno označených žlté tlačidlo stlačené mimo relácie' },
    ],
  },
  'nastavenia.json': {
    format: 'nastavenia', verzia: 1,
    poznamka: 'Všetko, čo si divák môže zmeniť, s predvolenou hodnotou. Druh: volba = jedna z možností, viac = viac z možností, zapnute = áno alebo nie, cislo = číslo v rozsahu. Čo zariadenie nepodporuje, vynechá.',
    nastavenia: NASTAVENIA,
  },
};
/** Farba, nastavenie aj akcia majú vlastný riadok, aby bolo vidieť, čo sa zmenilo. */
export const zapis = (o) => `${JSON.stringify(o, null, 1).replace(/\{\n\s+"velkost"[^{}]*\}|\{\n\s+"(?:zvisle|hodnota)"[^{}]*\}|\[\n(?:\s+(?:-?[\d.]+|"[^"\n]{1,14}"),?\n)+\s*\]/g, (x) => x.replace(/\s*\n\s*/g, ' '))}\n`;

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  mkdirSync(priecinok, { recursive: true });
  for (const [meno, obsah] of Object.entries(subory)) writeFileSync(resolve(priecinok, meno), zapis(obsah));
  console.log(`Zapísané: ${Object.keys(subory).join(', ')}`);
}
