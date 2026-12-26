// SPDX-License-Identifier: Apache-2.0
import type { Relacia } from '../../../03-data/schema/program.ts';
import { hhmm, kalendar, odhadReklam, pozvanka, zlozVecer } from '../../../04-jadro/index.ts';
import type { Povaha } from '../../../04-jadro/index.ts';
import { h, oznam, ulozSubor, znacka } from '../prvky/html.ts';
import { cislo, denSlovom, jeChcene, jeVidene, minuty, popisPreCitacku, riadok, trvanie } from '../prvky/spolocne.ts';
import { jeZhoda, nazovStanice, okno, p, polnocDna, prepni, sitoObdobia, uloz, volby, vOkne } from '../stav.ts';

const MIN = 60_000;
const prazdne = (t: string) => h('p', { class: 'prazdne' }, t);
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
      h('header', {}, h('h3', {}, s.nazov), h('small', {}, s.krajina ?? ''),
        h('button', { class: 'hviezda', 'aria-pressed': String(obl), 'aria-label': `Obľúbená stanica ${s.nazov}`, onclick: (e: Event) => { prepni('oblubene', s.id); prekresli(e); } }, obl ? '★' : '☆')),
      h('button', { class: 'hlavna', 'data-relacia': r.id, 'aria-label': popisPreCitacku(r) },
        h('span', { class: 'v' }, h('b', {}, r.nazov), h('small', {}, znacka(r.druh), `${hhmm(r.od)}–${hhmm(r.do)}`, r.hodnotenie !== undefined && ` · ${cislo(r.hodnotenie)}`),
        h('span', { class: 'priebeh', style: `--k:${((p.teraz - r.od) / (r.do - r.od)).toFixed(3)}` }), h('span', { class: 'nastup' }, nastup(r)))),
      dalej.map((d) => riadok(d, { stanica: false }))) }];
  });
  karty.sort((a, b) => Number(b.obl) - Number(a.obl));
  return h('section', { class: 'karty', 'aria-label': 'Práve beží' }, karty.length ? karty.map((k) => k.e) : prazdne('Práve teraz požiadavke nič nevyhovuje.'));
}

const CASTI: [number, string][] = [[0, 'V noci'], [5, 'Ráno'], [9, 'Dopoludnia'], [12, 'Popoludní'], [18, 'Večer'], [22, 'Neskoro večer']];

const STLPCOV_NARAZ = 30;
let stlpcov = STLPCOV_NARAZ;

/** Stanice vedľa seba, deň rozdelený na pásy, aby sa dala porovnať rovnaká časť dňa. */
export function stlpce(): HTMLElement {
  const o = okno();
  const vsetky = p.stanice.map((s) => ({ s, z: vOkne(s.id, o).filter((r) => (p.den !== 0 || r.do > p.teraz) && (!volby.lenZhody || jeZhoda(r))) })).filter((x) => x.z.length);
  const v = vsetky.slice(0, stlpcov);
  if (!v.length) return h('section', {}, prazdne('Požiadavke v tomto dni nič nevyhovuje.'));
  const pasy = new Map<string, { nazov: string; od: number; bunky: Relacia[][] }>();
  v.forEach(({ z }, i) => z.forEach((r) => {
    const bezi = r.od <= p.teraz && p.teraz < r.do;
    const hod = new Date(r.od).getHours();
    const cast = CASTI.findLast(([od]) => hod >= od)!;
    const den = new Date(r.od).setHours(0, 0, 0, 0);
    const kluc = bezi ? 'teraz' : `${den}|${cast[0]}`;
    if (!pasy.has(kluc)) pasy.set(kluc, { nazov: bezi ? 'Práve beží' : p.den === 0 && den > polnocDna(0) ? `${cast[1]}, ${denSlovom(r.od)}` : cast[1], od: bezi ? 0 : den + cast[0] * 3_600_000, bunky: v.map(() => []) });
    pasy.get(kluc)!.bunky[i].push(r);
  }));
  const zoradene = [...pasy.values()].sort((a, b) => a.od - b.od);
  const polozka = (r: Relacia) => {
    const bezi = r.od <= p.teraz && p.teraz < r.do;
    return h('button', { class: `polozka${jeZhoda(r) ? '' : ' mimo'}${jeVidene(r) ? ' videne' : ''}`, 'data-relacia': r.id, 'data-druh': r.druh, 'aria-label': popisPreCitacku(r) },
      h('span', { class: 'v' }, h('time', {}, hhmm(r.od)),
      h('span', {}, h('b', {}, r.nazov), bezi && h('span', { class: 'priebeh', style: `--k:${((p.teraz - r.od) / (r.do - r.od)).toFixed(3)}` }),
        volby.podrobne && h('span', { class: 'viac' }, r.opis && h('span', { class: 'opis' }, r.opis),
          h('small', {}, znacka(r.druh), [r.rok, r.hodnotenie !== undefined && cislo(r.hodnotenie), r.premiera && 'premiéra', r.nazivo && 'naživo', r.titulky && 'titulky'].filter(Boolean).join(' · '))))));
  };
  const useky = zoradene.map((x) => [h('h3', { class: 'pas-dna' }, h('span', {}, x.nazov)), x.bunky.map((b) => h('div', { class: `bunka${x.od === 0 ? ' teraz' : ''}` }, b.map(polozka)))] as const);
  const mriezka = h('div', { class: 'stlpce', tabindex: 0, 'aria-label': 'Program po staniciach', style: `--n:${v.length}` },
    h('div', { class: 'roh' }), v.map(({ s }) => h('h3', { class: 'hlavicka' }, s.nazov, h('small', {}, s.krajina ?? ''))), useky.map(([a, b]) => [a, b]));
  return h('section', {},
    h('div', { class: 'ovladanie' },
      h('div', { class: 'skoky', role: 'group', 'aria-label': 'Časť dňa' }, zoradene.map((x, i) => h('button', { class: 'tl', onclick: () => mriezka.scrollTo({ top: i === 0 ? 0 : useky[i][0].offsetTop - 46, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }) }, x.nazov))),
      h('div', { class: 'volba' }, ([['Podrobne', true], ['Stručne', false]] as const).map(([n, hodnota]) => h('button', { class: 'tl', 'aria-pressed': String(volby.podrobne === hodnota), onclick: (e: Event) => { volby.podrobne = hodnota; uloz(); prekresli(e); } }, n)))),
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
  for (const r of minule ? v.slice(-300) : v.slice(0, 300)) {
    const hod = new Date(r.od).getHours();
    const cast = r.od <= p.teraz ? 'Práve beží' : hod < 5 ? 'V noci' : hod < 9 ? 'Ráno' : hod < 12 ? 'Dopoludnia' : hod < 18 ? 'Popoludní' : 'Večer';
    const k = dni && dni.length > 2 ? denSlovom(r.od - 5 * 3_600_000) : cast === 'Práve beží' && r.do > p.teraz ? cast : `${cast === 'Práve beží' ? CASTI.findLast(([od]) => hod >= od)![1] : cast}, ${denSlovom(r.od)}`;
    if (!useky.has(k)) useky.set(k, []);
    useky.get(k)!.push(r);
  }
  return h('section', { class: 'zoznam', 'aria-label': 'Výsledky podľa času' }, v.length
    ? [(minule ? [...useky].reverse() : [...useky]).map(([k, z]) => h('div', { class: 'usek' }, h('h3', {}, k), h('div', { class: 'mriezka' }, z.map((r) => riadok(r, { vyhovuje: true }))))), v.length > 300 && prazdne(`Zobrazených je ${minule ? 'posledných' : 'prvých'} 300 z ${v.length}. Spresni požiadavku.`)]
    : prazdne('Nič nevyhovuje. Skús iný deň alebo zruš jeden zo štítkov.'));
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
        h('button', { class: 'tl', onclick: () => ulozSubor('vecer.ics', kalendar(v.relacie, nazovStanice, Date.now()), 'text/calendar') }, 'Do kalendára')))
      : prazdne('Do tohto času sa nič nezmestí. Rozšír čas alebo zruš časť požiadavky.'));
}
