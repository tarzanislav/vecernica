// SPDX-License-Identifier: Apache-2.0
import type { Relacia } from '../../../03-data/schema/program.ts';
import { hhmm, klucTitulu, zviaz } from '../../../04-jadro/index.ts';
import { h, oznam } from '../prvky/html.ts';
import { cislo, jeChcene, jeTitul, jeVidene, rokDiela, vaha } from '../prvky/spolocne.ts';
import { nazovStanice, p, pocetTitulov, polnocDna, volby } from '../stav.ts';

/**
 * Týždeň na stenu: jeden list A4 na šírku, sedem stĺpcov, v každom to najlepšie z večera.
 * Pred každou reláciou je prázdny štvorček, aby si divák mohol vybrať perom.
 */
const HODINA = 3_600_000, NAJVIAC = 11, OD = 17, DO = 24.5;

export function vyberDna(den: number): Relacia[] {
  const od = polnocDna(den) + OD * HODINA, do_ = polnocDna(den) + DO * HODINA, moje = new Set(volby.oblubene);
  const body = (r: Relacia) => (jeChcene(r) ? 100 : 0) + vaha(r) * 10 + (r.hodnotenie ?? 5.5) - (jeVidene(r) ? 15 : 0);
  const videl = new Set<string>();
  return p.vsetkyRelacie
    .filter((r) => r.od >= od && r.od < do_ && r.do > p.teraz && (jeTitul(r) || r.druh === 'sport' || r.druh === 'dokument') && (jeChcene(r) || (vaha(r) >= 2 && (!moje.size || moje.has(r.stanica)))))
    .sort((a, b) => body(b) - body(a) || a.od - b.od)
    .filter((r) => { const k = klucTitulu(r); return !videl.has(k) && !!videl.add(k); })
    .slice(0, NAJVIAC).sort((a, b) => a.od - b.od);
}

export function listNaStenu(): HTMLElement | null {
  const dni = Array.from({ length: 7 }, (_, i) => [polnocDna(i) + 12 * HODINA, vyberDna(i)] as const);
  if (!dni.some(([, v]) => v.length)) return null;
  const datum = (t: number) => new Date(t).toLocaleDateString('sk-SK', { day: 'numeric', month: 'numeric' });
  const moja = volby.oblubene.length > 0;
  return h('section', { id: 'stena' },
    h('header', {}, h('h1', {}, 'Týždeň v televízii'), h('p', {}, `${datum(dni[0][0])} až ${datum(dni[6][0])}, ${moja ? 'Môj program' : 'všetky stanice'}, od ${OD}:00${pocetTitulov('chcem') ? '. ★ je z tvojho Chcem vidieť' : ''}`)),
    h('div', { class: 'dniSteny' }, dni.map(([t, v]) => h('section', {}, h('h2', {}, new Date(t).toLocaleDateString('sk-SK', { weekday: 'long' }), h('small', {}, datum(t))),
      v.length ? v.map((r) => h('div', { class: `navrhSteny${vaha(r) === 3 || jeChcene(r) ? ' hlavny' : ''}`, 'data-druh': r.druh }, h('i', {}), h('b', {}, h('time', {}, hhmm(r.od)), ' ', jeChcene(r) && '★ ', zviaz(r.nazov)),
        h('small', {}, [nazovStanice(r.stanica), r.druh === 'serial' ? [r.seria && `${r.seria}. s.`, r.cast && `${r.cast}. č.`].filter(Boolean).join(' ') : rokDiela(r), r.druh !== 'serial' && r.hodnotenie !== undefined && cislo(r.hodnotenie)].filter(Boolean).join(' · ')))) : h('p', {}, 'Program zatiaľ nemáme.')))));
}

export function vytlacTyzden(): void {
  const list = listNaStenu(), koren = document.documentElement, svetlo = koren.dataset.svetlo;
  if (!list) { oznam('Na tento týždeň zatiaľ nie je program.'); return; }
  // Na papier vždy denné farby, aj keď je na obrazovke noc.
  koren.dataset.svetlo = 'den'; koren.classList.add('tlaciStenu'); document.body.append(list);
  const uprac = () => { list.remove(); koren.classList.remove('tlaciStenu'); if (svetlo) koren.dataset.svetlo = svetlo; else delete koren.dataset.svetlo; };
  addEventListener('afterprint', uprac, { once: true });
  try { print(); } catch { uprac(); oznam('Tlač tu nie je dostupná.'); }
}
