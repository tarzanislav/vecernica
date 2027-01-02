// SPDX-License-Identifier: Apache-2.0
import { citajMojeStanice, citajStavTitulov, davkyTitulov, mojeStanicePreWeb, prevzatyZoznam, spojTituly, zapisMojeStanice, zosuladStanice } from '../../04-jadro/index.ts';
import type { MojeStanice, SuborTitulov } from '../../04-jadro/index.ts';
import { most } from './most.ts';
import type { KoloVymeny, ZaznamVymeny } from './most.ts';
import { odporucaniaPreWeb } from './odporucania.ts';
import { oznam } from './prvky/html.ts';
import { nahradMoje, obnovTituly, p, uloz, volby } from './stav.ts';
import { TEST } from './rezim.ts';
import { nasStavTitulov, prevezmiZaniknute, znackaZariadenia } from './tituly.ts';
import { kolko, vlastny } from './zosuladenie.ts';

/**
 * Prenos medzi počítačmi toho istého človeka. Predvolene je vypnutý. Tu sa rozhoduje, čo odíde a čo
 * s tým, čo prišlo; šifruje a posiela program pre počítač. Nikdy neodíde program od poskytovateľa,
 * zoznam jeho staníc, adresy, prihlásenia ani tokeny.
 */
const ODSTUP_TITULOV = 300, ODSTUP_STANIC = 10, ODSTUP_ODPORUCANI = 1800;
const POKOJ = 30 * 60_000;
/** Záznamy, z ktorých sa nesmie stratiť ani posledná zmena pred výpadkom prúdu. */
const VLASTNE = ['tituly-', 'moje-stanice'];
let pracuje = false, znacka = '', prevzate: string[] = [], spojene: string[] = [], davky: string[] = [], naposledyTu = Date.now(), pokojDo = 0;
let zmena: (moje: boolean) => void = () => {};
let caka = 0;
/** Zmena odíde o chvíľu, aby sa pri viacerých ťuknutiach neposielala každá zvlášť. */
const skoro = () => { clearTimeout(caka); caka = window.setTimeout(() => void kolo(), 5_000); };
/** Zoznamy staníc, ktoré na webe majú iné počítače, a náš, ktorý sme poslali naposledy. Kým sme nečítali, nič neposielame. */
let citane = false, cudzieStanice: MojeStanice[] = [], poslane: MojeStanice | null = null;
/** Z ktorej podoby titulov sú posledné dávky; kým sa nezmenila, netreba ich skladať znova. */
let podoba: unknown = null, tituly: ZaznamVymeny[] = [];

function prenosStanic(kolko: 0 | 1 | 2): void { if (volby.stanicePrenos !== kolko) { volby.stanicePrenos = kolko; uloz(); } }

/** Podľa tohto záznamu sa spozná testovacia domácnosť. V skutočnej nikdy nie je. */
const ZNAK_TESTU = 'testovaci-rezim';
/** Prečo sa tento počítač od domácnosti sám odpojil; prečíta sa raz. */
let zlaDomacnost = '';
export function preco(): string { const veta = zlaDomacnost; zlaDomacnost = ''; return veta; }

/** Testovacie údaje sa nesmú dostať medzi skutočné ani naopak. Rozhodne sa pri každom čítaní skôr, než sa z neho niečo použije. */
function inaDomacnost(cudzie: string[]): string {
  const testovacia = cudzie.some((t) => { try { return (JSON.parse(t) as { format?: unknown }).format === ZNAK_TESTU; } catch { return false; } });
  if (!TEST) return testovacia ? 'Toto je testovacia domácnosť. Pripojiť sa k nej dá iba v testovacom režime.' : '';
  return cudzie.length && !testovacia ? 'Toto nie je testovacia domácnosť. V testovacom režime sa k tvojim skutočným údajom nepripájam.' : '';
}

function naseZaznamy(): ZaznamVymeny[] {
  const v: ZaznamVymeny[] = TEST ? [{ nazov: ZNAK_TESTU, obsah: JSON.stringify({ format: ZNAK_TESTU, verzia: 1, zariadenie: znackaZariadenia() }), odstup: 0 }] : [];
  if (volby.spolocneTituly) {
    if (podoba !== p.tituly) {
      tituly = davkyTitulov(nasStavTitulov(), davky).map((d) => ({ ...d, odstup: ODSTUP_TITULOV }));
      davky = tituly.map((d) => d.nazov); podoba = p.tituly;
    }
    v.push(...tituly, ...odporucaniaPreWeb().map((o) => ({ ...o, odstup: ODSTUP_ODPORUCANI })));
  }
  // Kým sme neprečítali, čo má človek inde, náš zoznam nejde nikam: mohol by tam nahradiť iný.
  if (!volby.spolocneStanice) prenosStanic(0);
  else if (volby.stanicePrenos) {
    const m = vlastny(), stanice = mojeStanicePreWeb(m.stanice);
    if (stanice.length) prenosStanic(2);
    // Prázdny zoznam znamená, že človek všetky zrušil. Bez jedinej stanice, ktorá sa dá poslať, sa neposiela nič.
    // Prevzatý zoznam posiela ten, od koho je. Čo sme poslali prví my, to posielame ďalej.
    const nas = poslane && prevzatyZoznam(m, [poslane]), posli = volby.stanicePrenos === 2 && (nas || !prevzatyZoznam(m, cudzieStanice));
    poslane = posli ? m : null;
    if (posli) v.push({ nazov: 'moje-stanice', obsah: zapisMojeStanice({ zmenene: m.zmenene, stanice }, znackaZariadenia()), odstup: ODSTUP_STANIC });
  }
  return v;
}

/** Zoznam staníc, ktorý platí z tých, čo prišli: najnovší, pri rovnakom čase od menšieho zariadenia. */
interface Ponuka { m: MojeStanice; kto: string }

/** `precitane`: služba odpovedala, takže vieme aj to, že niekde nič nie je. */
async function prevezmi({ cudzie, zmiznute, novsie }: NonNullable<KoloVymeny['udaje']>, precitane: boolean): Promise<boolean> {
  const zdroje = new Map<string, SuborTitulov>(), zaniknute: SuborTitulov[] = [];
  const inde: MojeStanice[] = [];
  let stanice: Ponuka | null = null, moje = false;
  const teraz = Date.now(), nase = znackaZariadenia();
  // Náš vlastný zoznam staníc platí aj zo záznamu, ktorý už nikto nepíše.
  const precitaj = (text: string, kam: (s: SuborTitulov) => void, platne: boolean) => {
    // Novší formát alebo poškodený záznam sa vynechá, ostatné platia.
    try {
      const o = JSON.parse(text) as { format?: unknown; zariadenie?: unknown };
      if (o.format === 'stav-titulov' && volby.spolocneTituly) kam(citajStavTitulov(text, teraz));
      if (o.format === 'moje-stanice' && volby.spolocneStanice && (platne || o.zariadenie === nase)) {
        const m = citajMojeStanice(text, teraz), kto = typeof o.zariadenie === 'string' ? o.zariadenie : '';
        if (platne && kto !== nase) inde.push(m);
        if (!stanice || m.zmenene > stanice.m.zmenene || (m.zmenene === stanice.m.zmenene && kto < stanice.kto)) stanice = { m, kto };
      }
    } catch { /* tento záznam nevieme prečítať */ }
  };
  for (const t of cudzie) precitaj(t, (s) => { const mame = zdroje.get(s.zariadenie); if (mame) mame.tituly.push(...s.tituly); else zdroje.set(s.zariadenie, s); }, true);
  for (const [, t] of zmiznute) precitaj(t, (s) => zaniknute.push(s), false);
  for (const [, t] of novsie) precitaj(t, (s) => zaniknute.push(s), true);
  p.webTituly = [...zdroje.values()].map(({ zariadenie, program, tituly: t }) => ({ zariadenie, ...(program ? { program } : {}), tituly: t, tu: false }));
  if (zaniknute.length) await prevezmiZaniknute(zaniknute);
  obnovTituly();
  const s = stanice as Ponuka | null;
  // Kým divák ťahá stanicu na iné miesto, zoznam počká na ďalšie kolo. Kým spoločný zoznam nebol, naše sa k nemu pridá.
  if (s && document.querySelector('.taha')) return false;
  cudzieStanice = inde;
  const nove = s && zosuladStanice({ ...vlastny(), prvyRaz: volby.stanicePrenos !== 2 }, s.m, s.kto < nase);
  if (volby.spolocneStanice && precitane) prenosStanic(s?.m.stanice.length || volby.stanicePrenos === 2 ? 2 : 1);
  if (nove && nahradMoje(nove.stanice, nove.zmenene)) {
    moje = true;
    document.dispatchEvent(new Event('moje-prevzate')); document.dispatchEvent(new Event('moje-zmenene'));
    oznam(`Môj program je podľa druhého počítača: ${kolko(nove.stanice.length)}.`);
  }
  // Prevzaté je už uložené, až teraz sa to smie potvrdiť.
  prevzate = zmiznute.map((x) => x[0]); spojene = novsie.map((x) => x[0]);
  zmena(moje);
  return true;
}

/** Jedno kolo. `kedy`: okno = divák sa vrátil, hned = jeho povel, inak podľa toho, či pri programe je. */
export async function kolo(kedy: '' | 'okno' | 'hned' = ''): Promise<void> {
  if (pracuje || !most.vymena || most.vymena.stav === 'vypnuta' || !p.zdroj.vlastny || (Date.now() < pokojDo && kedy !== 'hned')) return;
  pracuje = true;
  const iba = !citane;
  try {
    const co = { prevzate, spojene }, stanicePredtym = volby.stanicePrenos;
    const v = await most.koloVymeny({ zariadenie: znackaZariadenia(), ...(iba ? {} : { zaznamy: naseZaznamy() }), ...co, vratit: VLASTNE, znacka: volby.spolocneStanice && !volby.stanicePrenos ? '' : znacka, kedy: kedy || (document.hidden || Date.now() - naposledyTu > POKOJ ? 'pokoj' : '') });
    const zla = v.udaje ? inaDomacnost(v.udaje.cudzie) : '';
    if (zla) { await most.nastavVymenu('odpoj'); await zabudniWeb(); zlaDomacnost = zla; oznam(zla); document.dispatchEvent(new Event('prenos')); return; }
    if (prevzate === co.prevzate) { prevzate = []; spojene = []; }
    const prislo = !v.udaje || v.stav === 'vypnuta' || await prevezmi(v.udaje, !!v.prebehlo && ['hotova', 'odmietnuta', 'plna'].includes(v.stav));
    if (v.udaje && prislo) { znacka = v.znacka ?? ''; citane = true; }
    if (v.kopia && prislo) {
      // Skopírovaný disk: až keď máme všetko, čo sme písali spolu, začneme písať pod vlastným označením.
      znackaZariadenia(true);
      znacka = ''; prevzate = []; spojene = []; podoba = null; davky = []; poslane = null;
      obnovTituly();
    }
    // Kým sa prevzaté nepotvrdí, nič z neho sa neposiela. Náš zoznam staníc ide až po prvom čítaní.
    if (v.kopia || spojene.length || volby.stanicePrenos !== stanicePredtym) skoro();
  } catch { pokojDo = Date.now() + 60_000; /* program neodpovedal, skúsi sa o minútu */ } finally { pracuje = false; }
  // Prvé kolo po spustení iba číta, hneď po ňom ide naše.
  if (iba && citane) return kolo(kedy);
  document.dispatchEvent(new Event('prenos'));
}

/** Prenos sa vypol. Čo divák videl a chcel vidieť na iných počítačoch, tu ostane; ich stiahnuté súbory sa prestanú ukazovať. */
export async function zabudniWeb(): Promise<void> {
  const web = p.webTituly;
  znacka = ''; prevzate = []; spojene = []; podoba = null; davky = []; p.webTituly = []; prenosStanic(0);
  citane = false; cudzieStanice = []; poslane = null;
  await prevezmiZaniknute(web);
  obnovTituly(); zmena(false);
}

export function zapniVymenu(prekresli: (moje: boolean) => void): void {
  if (!most.vymena) return;
  zmena = prekresli;
  for (const x of ['tituly-zmenene', 'moje-zmenene']) document.addEventListener(x, skoro);
  for (const x of ['pointerdown', 'keydown']) document.addEventListener(x, () => { naposledyTu = Date.now(); }, true);
  addEventListener('focus', () => { naposledyTu = Date.now(); void kolo('okno'); });
  setInterval(() => void kolo(), 20_000);
  // Po spustení sa čaká iba na vlastný program diváka, dovtedy nie je čo spájať.
  const prve = window.setInterval(() => { if (p.zdroj.vlastny) { clearInterval(prve); void kolo('okno'); } }, 500);
}
