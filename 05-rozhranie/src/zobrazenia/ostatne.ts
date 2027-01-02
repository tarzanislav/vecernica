// SPDX-License-Identifier: Apache-2.0
import type { Relacia } from '../../../03-data/schema/program.ts';
import { hhmm, kalendar, klucTitulu, odhadReklam, pozvanka, zlozVecer, zviaz } from '../../../04-jadro/index.ts';
import type { Povaha } from '../../../04-jadro/index.ts';
import { jeSiroko } from '../miery.ts';
import { h, oznam, ulozSubor, vymen, znacka } from '../prvky/html.ts';
import { ikona, prazdnyStav } from '../prvky/kresba.ts';
import { cislo, denSlovom, jeChcene, jeVidene, menoStanice, minuty, popisPreCitacku, riadok, trvanie, udaje, vaha } from '../prvky/spolocne.ts';
import { jeZhoda, nazovStanice, okno, p, polnocDna, prepniStanicu, sitoObdobia, uloz, volby, vOkne } from '../stav.ts';
import { inde, uvod } from './uvod.ts';

const MIN = 60_000;
const prekresli = (e: Event) => (e.target as HTMLElement).dispatchEvent(new CustomEvent('prekresli', { bubbles: true }));

/** Oplatí sa ešte naskočiť? */
function nastup(r: Relacia): string {
  const ubehlo = (p.teraz - r.od) / MIN, ostava = Math.round((r.do - p.teraz) / MIN);
  if (ubehlo < 8) return 'práve začalo';
  if (ostava <= 10) return `končí o ${ostava} min`;
  if (ubehlo / minuty(r) < 0.2) return 'ešte stihneš';
  return `ešte ${trvanie(ostava)}`;
}

export function teraz(): HTMLElement {
  const karty = p.stanice.flatMap((s) => {
    const z = p.podlaStanice.get(s.id) ?? [];
    const i = z.findIndex((r) => r.od <= p.teraz && p.teraz < r.do);
    if (i < 0) return [];
    const r = z[i], dalej = z.slice(i + 1, i + 3);
    const sedi = [r, ...dalej].some(jeZhoda);
    if (volby.lenZhody && !sedi) return [];
    const obl = volby.oblubene.includes(s.id);
    return [{ obl, e: h('article', { class: `karta${sedi ? '' : ' mimo'}`, 'data-druh': r.druh },
      h('header', {}, h('h3', {}, menoStanice(s)),
        h('button', { class: 'hviezda', 'aria-pressed': String(obl), 'aria-label': `${s.nazov} v Mojom programe`, onclick: (e: Event) => { prepniStanicu(s.id); prekresli(e); } }, obl ? '★' : '☆')),
      h('button', { class: `hlavna v${vaha(r)}`, 'data-relacia': r.id, 'aria-label': popisPreCitacku(r) },
        h('span', { class: 'v' }, h('b', {}, zviaz(r.nazov)), h('small', {}, znacka(r.druh), [`${hhmm(r.od)}–${hhmm(r.do)}`, ...udaje(r)].join(' · ')),
        h('span', { class: 'priebeh', style: `--k:${((p.teraz - r.od) / (r.do - r.od)).toFixed(3)}` }), h('span', { class: 'nastup' }, nastup(r)))),
      dalej.map((d) => riadok(d, { stanica: false }))) }];
  });
  karty.sort((a, b) => Number(b.obl) - Number(a.obl));
  return h('div', {}, uvod(), h('section', { class: 'karty', 'aria-label': 'Práve beží' }, karty.length ? karty.map((k) => k.e) : p.rozbor.prazdny ? prazdnyStav('Na týchto staniciach sa práve nevysiela.', 'po-skonceni-vysielania') : prazdnyStav('Práve teraz požiadavke nič nevyhovuje.')), inde());
}

const CASTI: [number, string, string][] = [[0, 'V noci', 'v-noci'], [5, 'Ráno', 'rano'], [9, 'Dopoludnia', 'dopoludnie'], [12, 'Popoludní', 'popoludnie'], [18, 'Večer', 'vecer'], [22, 'Neskoro večer', 'neskoro-vecer']];

const STLPCOV_NARAZ = 30;
let stlpcov = STLPCOV_NARAZ;

/** Stanice vedľa seba, deň rozdelený na pásy, aby sa dala porovnať rovnaká časť dňa. */
export function stlpce(): HTMLElement {
  const o = okno();
  const vsetky = p.stanice.map((s) => ({ s, z: vOkne(s.id, o).filter((r) => (p.den !== 0 || r.do > p.teraz) && (!volby.lenZhody || jeZhoda(r))) })).filter((x) => x.z.length);
  const v = vsetky.slice(0, stlpcov);
  if (!v.length) return h('section', {}, prazdnyStav('Požiadavke v tomto dni nič nevyhovuje.'));
  const pasy = new Map<string, { nazov: string; kratko: string; iny: string; ikona: string; od: number; bunky: Relacia[][] }>();
  v.forEach(({ z }, i) => z.forEach((r) => {
    const bezi = r.od <= p.teraz && p.teraz < r.do;
    const hod = new Date(r.od).getHours();
    const cast = CASTI.findLast(([od]) => hod >= od)!;
    const den = new Date(r.od).setHours(0, 0, 0, 0);
    const kluc = bezi ? 'teraz' : `${den}|${cast[0]}`;
    const iny = !bezi && p.den === 0 && den > polnocDna(0) ? denSlovom(r.od) : '', kratko = bezi ? 'Práve beží' : cast[1];
    if (!pasy.has(kluc)) pasy.set(kluc, { ikona: bezi ? 'teraz' : cast[2], kratko, iny, nazov: iny ? `${kratko}, ${iny}` : kratko, od: bezi ? 0 : den + cast[0] * 3_600_000, bunky: v.map(() => []) });
    pasy.get(kluc)!.bunky[i].push(r);
  }));
  const zoradene = [...pasy.values()].sort((a, b) => a.od - b.od);
  const polozka = (r: Relacia) => {
    const bezi = r.od <= p.teraz && p.teraz < r.do, podrobnosti = udaje(r);
    return h('button', { class: `polozka v${vaha(r)}${jeZhoda(r) ? '' : ' mimo'}${jeVidene(r) ? ' videne' : ''}`, 'data-relacia': r.id, 'data-druh': r.druh, 'aria-label': popisPreCitacku(r) },
      h('span', { class: 'v' }, h('time', {}, hhmm(r.od)),
      h('span', {}, h('b', {}, zviaz(r.nazov)), bezi && h('span', { class: 'priebeh', style: `--k:${((p.teraz - r.od) / (r.do - r.od)).toFixed(3)}` }),
        (volby.podrobne || vaha(r) === 3) && podrobnosti.length > 0 && h('small', {}, r.druh !== 'zabava' && znacka(r.druh), podrobnosti.join(' · ')),
        volby.podrobne && r.opis && vaha(r) > 0 && h('span', { class: 'opis' }, r.opis))));
  };
  const useky = zoradene.map((x) => [h('h3', { class: 'pas-dna' }, h('span', {}, x.nazov)), x.bunky.map((b) => h('div', { class: `bunka${x.od === 0 ? ' teraz' : ''}` }, b.map(polozka)))] as const);
  const mriezka = h('div', { class: 'stlpce', tabindex: 0, 'aria-label': 'Program po staniciach', style: `--n:${v.length}` },
    h('div', { class: 'roh' }), v.map(({ s }) => h('h3', { class: `hlavicka${v.length > 5 && s.nazov.length > 14 ? ' dlha' : ''}${v.length > 5 && s.nazov.length > 18 ? ' prilis' : ''}`, title: s.nazov }, menoStanice(s))), useky.map(([a, b]) => [a, b]));
  const skoc = (i: number) => () => mriezka.scrollTo({ top: i === 0 ? 0 : useky[i][0].offsetTop - (mriezka.firstElementChild as HTMLElement).offsetHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  const podrobnost = () => ([['Podrobne', true], ['Stručne', false]] as const).map(([n, hodnota]) => h('button', { class: 'tl', 'aria-pressed': String(volby.podrobne === hodnota), onclick: () => { volby.podrobne = hodnota; uloz(); document.dispatchEvent(new CustomEvent('prekresli')); } }, n));
  // Na šírku sú časti dňa pri dňoch a podrobnosť pri skupinách, program tak začína o dva riadky vyššie.
  const siroko = jeSiroko(), prvyIny = zoradene.findIndex((x) => x.iny);
  if (siroko) {
    vymen(document.getElementById('casti')!, zoradene.map((x, i) => [i === prvyIny && h('small', { 'aria-hidden': 'true' }, `${x.iny}:`), h('button', { 'aria-label': `Prejsť na ${x.nazov}`, onclick: skoc(i) }, x.kratko)]));
    vymen(document.getElementById('hustota')!, podrobnost());
  }
  return h('section', {},
    !siroko && h('div', { class: 'ovladanie' },
      h('div', { class: 'skoky', role: 'group', 'aria-label': 'Časť dňa' }, zoradene.map((x, i) => h('button', { class: 'tl', onclick: skoc(i) }, ikona(x.ikona), x.nazov))),
      h('div', { class: 'volba' }, podrobnost())),
    mriezka,
    vsetky.length > v.length && h('button', { class: 'tl viac', onclick: (e: Event) => { stlpcov += STLPCOV_NARAZ; prekresli(e); } }, `Ďalšie stanice (${vsetky.length - v.length})`));
}

export function zoznam(): HTMLElement {
  // Požiadavka môže menovať viac dní („zajtra a pozajtra“, „posledný týždeň“); zoznam ich ukáže všetky naraz.
  const dni = p.dni && p.dni.length > 1 ? p.dni : null, minule = !!dni && dni[dni.length - 1] < 0;
  const o = dni ? { od: polnocDna(dni[0]), do: polnocDna(dni[dni.length - 1] + 2) } : okno();
  const sedi = dni ? sitoObdobia(dni[0], dni[dni.length - 1]) : jeZhoda;
  const odkedy = Math.max(o.od, dni ? (dni[0] < 0 ? 0 : p.teraz) : p.den === 0 ? p.teraz : 0);
  const v = p.relacie.filter((r) => r.do > odkedy && r.od < o.do && sedi(r)).sort((a, b) => a.od - b.od || (b.hodnotenie ?? 0) - (a.hodnotenie ?? 0));
  const useky = new Map<string, Relacia[]>();
  // Ten istý film na viacerých miestach je v zozname raz, ostatné časy stoja pod ním.
  const aj = new Map<string, Relacia[]>(), prvy = new Map<string, Relacia>();
  const ibaRaz = (r: Relacia) => {
    if (r.druh !== 'film') return true;
    const k = klucTitulu(r), uz = prvy.get(k);
    if (!uz) { prvy.set(k, r); return true; }
    aj.set(uz.id, [...(aj.get(uz.id) ?? []), r]);
    return false;
  };
  for (const r of minule ? v.slice(-300) : v.slice(0, 300)) {
    if (!minule && !ibaRaz(r)) continue;
    const hod = new Date(r.od).getHours();
    const cast = r.od <= p.teraz ? 'Práve beží' : `${hod}:00`;
    const k = dni && dni.length > 2 ? denSlovom(r.od - 5 * 3_600_000) : cast === 'Práve beží' && r.do > p.teraz ? cast : `${cast === 'Práve beží' ? CASTI.findLast(([od]) => hod >= od)![1] : cast}${new Date(r.od).setHours(0, 0, 0, 0) === polnocDna(p.den) && !dni ? '' : `, ${denSlovom(r.od)}`}`;
    if (!useky.has(k)) useky.set(k, []);
    useky.get(k)!.push(r);
  }
  return h('section', { class: 'zoznam', 'aria-label': 'Výsledky podľa času' }, v.length
    ? [(minule ? [...useky].reverse() : [...useky]).map(([k, z]) => h('div', { class: 'usek' }, h('h3', {}, k), h('div', { class: 'mriezka' }, z.map((r) => riadok(r, { vyhovuje: true, aj: aj.get(r.id) }))))), v.length > 300 && h('p', { class: 'pozn' }, `Zobrazených je ${minule ? 'posledných' : 'prvých'} 300 z ${v.length}. Spresni požiadavku.`)]
    : prazdnyStav('Nič nevyhovuje. Skús iný deň alebo zruš jeden zo štítkov.'));
}

const POVAHY: [Povaha, string][] = [['najlepsi', 'Najlepšie hodnotené'], ['pokojny', 'Málo prepínania'], ['pestry', 'Pestrý mix']];

export function vecer(): HTMLElement {
  const zaklad = p.den === 0 && p.teraz > polnocDna(0) + volby.vecerDo * MIN ? polnocDna(1) : polnocDna(p.den);
  const od = zaklad + volby.vecerOd * MIN, doo = zaklad + volby.vecerDo * MIN;
  const mozne = p.relacie.filter((r) => r.do > od && r.od < doo && (jeZhoda(r) || p.pripnute.has(r.id)));
  const v = zlozVecer(mozne, {
    od, do: doo, povaha: volby.povaha, pripnute: p.pripnute, vynechane: p.vynechane,
    bonus: (r) => (jeChcene(r) ? 60 : 0) + (jeVidene(r) ? -80 : 0) + (volby.oblubene.includes(r.stanica) ? 10 : 0),
  });
  const cas = (id: string, popis: string, kluc: 'vecerOd' | 'vecerDo', a: number, b: number) => {
    const s = h('select', { id, 'aria-label': popis, onchange: (e: Event) => { volby[kluc] = Number((e.target as HTMLSelectElement).value); if (volby.vecerDo <= volby.vecerOd + 30) volby.vecerDo = volby.vecerOd + 60; uloz(); prekresli(e); } });
    for (let m = a; m <= b; m += 15) s.append(h('option', { value: String(m), selected: m === volby[kluc] }, `${Math.floor(m / 60) % 24}:${String(m % 60).padStart(2, '0')}`));
    return s;
  };
  const spolu = v.relacie.reduce((s, r) => s + minuty(r), 0);
  const kroky = v.relacie.flatMap((r, i) => {
    const pred = v.relacie[i - 1];
    const medzera = Math.round((r.od - (pred?.do ?? od)) / MIN);
    const rek = odhadReklam(r);
    return [medzera >= 5 && h('li', { class: 'medzera' }, `${trvanie(medzera)} voľna`),
      h('li', { class: 'krok', 'data-druh': r.druh, style: `--m:${minuty(r)}` },
        h('time', {}, hhmm(r.od)),
        h('button', { class: 'obsah', 'data-relacia': r.id, 'aria-label': popisPreCitacku(r) }, h('b', {}, r.nazov),
          h('small', {}, znacka(r.druh), [nazovStanice(r.stanica), trvanie(minuty(r)), r.hodnotenie !== undefined && cislo(r.hodnotenie), rek?.typ === 'reklamy' && `z toho asi ${rek.minuty} min reklám`, jeChcene(r) ? 'je v tvojom zozname' : r.hodnotenie === undefined && 'vyplní čas, hodnotenie nepoznáme'].filter(Boolean).join(' · '))),
        h('span', { class: 'akcie' },
          h('button', { class: 'tl', 'aria-pressed': String(p.pripnute.has(r.id)), onclick: (e: Event) => { if (!p.pripnute.delete(r.id)) p.pripnute.add(r.id); prekresli(e); } }, p.pripnute.has(r.id) ? 'Pripnuté' : 'Pripnúť'),
          h('button', { class: 'tl', onclick: (e: Event) => { p.pripnute.delete(r.id); p.vynechane.add(r.id); prekresli(e); } }, 'Iné')))];
  });
  return h('section', { class: 'vecer', 'aria-label': 'Skladač večera' },
    h('div', { class: 'zadanie' }, h('h2', {}, `Večer, ${denSlovom(od)}`),
      h('p', {}, 'Mám čas od ', cas('vecer-od', 'Začiatok večera', 'vecerOd', 960, 1380), ' do ', cas('vecer-do', 'Koniec večera', 'vecerDo', 1020, 1680), '.'),
      h('div', { class: 'volba', role: 'group', 'aria-label': 'Povaha večera' }, POVAHY.map(([id, n]) => h('button', { class: 'tl', 'aria-pressed': String(volby.povaha === id), onclick: (e: Event) => { volby.povaha = id; uloz(); prekresli(e); } }, n))),
      !p.rozbor.prazdny && h('small', {}, 'Skladá len z relácií, ktoré vyhovujú požiadavke.'),
      p.vynechane.size > 0 && h('button', { class: 'odkaz', onclick: (e: Event) => { p.vynechane.clear(); prekresli(e); } }, `Vrátiť vynechané (${p.vynechane.size})`)),
    v.relacie.length ? h('div', { class: 'plan' }, h('ol', {}, kroky),
      h('p', { class: 'sucet' }, `Spolu ${trvanie(spolu)} pozerania, ${trvanie(v.volne)} voľna.`),
      h('div', { class: 'volba' },
        h('button', { class: 'tl hlavne', onclick: async () => { try { await navigator.clipboard.writeText(pozvanka(v.relacie, nazovStanice)); oznam('Pozvánka je skopírovaná. Vlož ju do správy.'); } catch { oznam('Kopírovanie sa nepodarilo.'); } } }, 'Kopírovať pozvánku'),
        h('button', { class: 'tl', onclick: () => ulozSubor('vecer.ics', kalendar(v.relacie, nazovStanice, Date.now()), 'text/calendar') }, ikona('kalendar'), 'Do kalendára')))
      : prazdnyStav('Do tohto času sa nič nezmestí. Rozšír čas alebo zruš časť požiadavky.'));
}
