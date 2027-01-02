// SPDX-License-Identifier: Apache-2.0
import type { Relacia } from '../../../03-data/schema/program.ts';
import { DNI_ARCHIVU, forma, hhmm, jeProdukcia, klucTitulu, PODTEMY, TEMY, temyRelacie } from '../../../04-jadro/index.ts';
import type { Tema } from '../../../04-jadro/index.ts';
import { h, znacka } from '../prvky/html.ts';
import { ikona, IKONA_TEMY, prazdnyStav } from '../prvky/kresba.ts';
import { cislo, denSlovom, vDen, jeVidene, popisPreCitacku, rokDiela } from '../prvky/spolocne.ts';
import { nastavenie } from '../nastavenia.ts';
import { nazovStanice, okno, p, polnocDna, sitoObdobia, uloz, volby } from '../stav.ts';

const NAHLAD = 8;
const prekresli = (e: Event) => (e.target as HTMLElement).dispatchEvent(new CustomEvent('prekresli', { bubbles: true }));
interface Titul { r: Relacia; vsetky: Relacia[] }

/** Celá ponuka rozdelená podľa toho, o čo ide. Rovnaký titul je v téme iba raz. */
export function temy(): HTMLElement {
  const v = volby.temy;
  const archiv = v.obdobie === 'archiv', tyzden = v.obdobie === 'tyzden';
  const dni = v.obdobie === 'den' && p.dni && p.dni.length > 1 ? p.dni : null;
  const o = dni ? { od: polnocDna(dni[0]) + 5 * 3_600_000, do: polnocDna(dni[dni.length - 1] + 1) + 5 * 3_600_000 } : tyzden ? { od: p.teraz, do: polnocDna(7) + 5 * 3_600_000 } : archiv ? { od: polnocDna(-DNI_ARCHIVU) + 5 * 3_600_000, do: p.teraz } : okno();
  const sito = sitoObdobia(archiv ? -DNI_ARCHIVU - 1 : Math.min(-1, p.den, ...(dni ?? [])), Math.max(8, p.den + 1, ...(dni ?? [])));
  const minulost = archiv || (dni ? dni[0] : p.den) < 0 && !tyzden;

  let bezKrajiny = 0;
  const skupiny = new Map<Tema, Map<string, Titul>>(TEMY.map((t) => [t.id, new Map()]));
  for (const r of p.relacie) {
    if (r.do <= o.od || r.od >= o.do || (archiv && r.do > p.teraz) || (!minulost && r.do <= p.teraz)) continue;
    if (v.forma && forma(r) !== v.forma) continue;
    if (!sito(r)) continue;
    if (v.produkcia && !jeProdukcia(r, v.produkcia, v.csDo)) { if (!r.krajiny?.length) bezKrajiny++; continue; }
    const kluc = klucTitulu(r);
    for (const t of temyRelacie(r, p.umelecke.has(r.stanica))) {
      const m = skupiny.get(t)!, mam = m.get(kluc);
      // Pri minulosti je zaujímavé posledné vysielanie, inak najbližšie.
      if (!mam) m.set(kluc, { r, vsetky: [r] }); else { mam.vsetky.push(r); if (minulost ? r.od > mam.r.od : r.od < mam.r.od) mam.r = r; }
    }
  }

  const nastav = <K extends keyof typeof v>(k: K, x: (typeof v)[K]) => (e: Event) => { v[k] = x; if (k === 'tema') v.podtema = ''; uloz(); prekresli(e); };
  /** Možnosti a názvy sú v zozname nastavení. */
  const zNastaveni = <K extends keyof typeof v>(k: K) => nastavenie(`temy.${k}`).moznosti!.map((m) => [m.hodnota, m.nazov] as [(typeof v)[K], string]);
  const volba = <K extends keyof typeof v>(nazov: string, k: K, moznosti = zNastaveni(k)) =>
    h('div', { class: 'prepinac', role: 'group', 'aria-label': nazov }, moznosti.map(([x, n]) => h('button', { 'aria-pressed': String(v[k] === x), onclick: nastav(k, x) }, n)));
  const porad = (a: Titul, b: Titul) => v.zoradenie === 'hodnotenie' ? (b.r.hodnotenie ?? -1) - (a.r.hodnotenie ?? -1) || a.r.od - b.r.od : minulost ? b.r.od - a.r.od : a.r.od - b.r.od;

  const plne = TEMY.filter((t) => skupiny.get(t.id)!.size > 0);
  const vybrana = plne.some((t) => t.id === v.tema) ? v.tema : '';
  /** V jednej téme je miesta dosť, preto vidno všetky časy; v prehľade tém iba koľko ich je. */
  const dalsie = (r: Relacia, vsetky: Relacia[]) => {
    if (vsetky.length < 2 || !vybrana) return false;
    const ine = vsetky.filter((x) => x !== r).sort((a, b) => (minulost ? b.od - a.od : a.od - b.od));
    return h('small', { class: 'aj' }, `aj ${ine.slice(0, 5).map((x) => `${vDen(x.od)}\u00a0${hhmm(x.od)}\u00a0${nazovStanice(x.stanica)}`).join(', ')}${ine.length > 5 ? ` a ešte ${ine.length - 5}×` : ''}`);
  };
  const polozka = ({ r, vsetky }: Titul) => h('button', { class: `titul${jeVidene(r) ? ' videne' : ''}`, 'data-relacia': r.id, 'data-druh': r.druh, 'aria-label': popisPreCitacku(r) },
    h('span', { class: 'co' }, h('b', {}, r.nazov), h('small', {}, [rokDiela(r), r.hodnotenie !== undefined && cislo(r.hodnotenie)].filter(Boolean).join(' · '))),
    h('span', { class: 'kde' }, znacka(r.druh), `${denSlovom(r.od)} ${hhmm(r.od)}, ${nazovStanice(r.stanica)}`, !vybrana && vsetky.length > 1 && h('small', {}, ` a ešte ${vsetky.length - 1}×`)), dalsie(r, vsetky));

  const casti = plne.filter((t) => !vybrana || t.id === vybrana).map((t) => {
    let z = [...skupiny.get(t.id)!.values()];
    const pod = vybrana ? PODTEMY[t.id]?.filter(([g]) => z.some((x) => x.r.zanre.includes(g))) : undefined;
    if (pod?.some(([g]) => g === v.podtema)) z = z.filter((x) => x.r.zanre.includes(v.podtema));
    z.sort(porad);
    const vidno = vybrana ? z.slice(0, 200) : z.slice(0, NAHLAD);
    return h('section', { class: 'tema', 'aria-label': t.nazov },
      h('h3', {}, ikona(IKONA_TEMY[t.id]), t.nazov, h('small', {}, String(skupiny.get(t.id)!.size))),
      !!pod?.length && volba('Druh dokumentu', 'podtema', [['', 'Všetky'], ...pod]),
      h('div', { class: 'tituly' }, vidno.map(polozka)),
      z.length > vidno.length && (vybrana ? h('p', { class: 'prazdne' }, `Zobrazených je prvých ${vidno.length} z ${z.length}. Spresni požiadavku.`)
        : h('button', { class: 'odkaz', onclick: nastav('tema', t.id) }, `Všetko z témy (${z.length})`)));
  });

  return h('section', { class: `temy${vybrana ? ' jedna' : ''}`, 'aria-label': 'Ponuka podľa tém' },
    h('div', { class: 'ovladanieTem' },
      volba('Filmy alebo seriály', 'forma'),
      h('div', { class: 'volba' }, volba('Krajina výroby', 'produkcia'),
        v.produkcia === 'CS' && h('select', { id: 'cs-do', 'aria-label': 'Do ktorého roku', onchange: (e: Event) => { v.csDo = Number((e.target as HTMLSelectElement).value); uloz(); prekresli(e); } },
          zNastaveni('csDo').map(([x, n]) => h('option', { value: String(x), selected: v.csDo === x }, n)))),
      volba('Zoradenie', 'zoradenie', [['cas', minulost ? 'Od najnovších' : 'Podľa času'], ['hodnotenie', 'Podľa hodnotenia']])),
    plne.length > 1 && h('nav', { class: 'register', 'aria-label': 'Témy' }, h('button', { class: 'tl', 'aria-pressed': String(!vybrana), onclick: nastav('tema', '') }, 'Všetky témy'),
      plne.map((t) => h('button', { class: 'tl', 'aria-pressed': String(vybrana === t.id), onclick: nastav('tema', t.id) }, ikona(IKONA_TEMY[t.id]), t.nazov, h('small', {}, String(skupiny.get(t.id)!.size))))),
    v.produkcia && bezKrajiny > 0 && h('p', { class: 'pozn' }, `Pri ${bezKrajiny.toLocaleString('sk-SK')} reláciách program krajinu neuvádza, preto tu nie sú.`),
    casti.length ? h('div', { class: 'casti' }, casti) : prazdnyStav(archiv && p.dniData.size && ![...p.dniData.keys()].some((d) => d < 0)
      ? 'Archív sa začína plniť dnes. Každý deň v ňom pribudne jeden, najviac 31.' : 'Tomuto výberu nič nevyhovuje. Skús iné obdobie alebo krajinu.'));
}
