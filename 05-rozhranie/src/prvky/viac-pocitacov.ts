// SPDX-License-Identifier: Apache-2.0
// Nastavenia: prenos medzi počítačmi. Predvolene vypnutý, zapína ho človek a pred zapnutím vie, čo sa posiela.
import { most } from '../most.ts';
import type { StavVymeny } from '../most.ts';
import { znackaZariadenia } from '../tituly.ts';
import { kolo, preco, zabudniWeb } from '../vymena.ts';
import { h, oznam, vymen } from './html.ts';

const VETY: Record<Exclude<StavVymeny['stav'], 'vypnuta'>, string> = {
  pripaja: 'Zapnutý, čaká na prvý prenos.',
  hotova: 'Zapnutý, všetko je prenesené.',
  odmietnuta: 'Zapnutý, ale časť údajov server neprijal. Skúsi sa to znova zajtra.',
  caka: 'Zapnutý, ale služba teraz neodpovedá. Skúsi sa to znova samo.',
  plna: 'Zapnutý, ale na serveri už nie je miesto. Nové zmeny sa odtiaľto neposielajú.',
  neznama: 'Zastavený. Server tento kód už nepozná. Údaje v počítači ostali.',
  zrusena: 'Zastavený. Prenos bol zrušený na inom počítači. Údaje v tomto počítači ostali.',
};

function kedy(s: number): string {
  const min = Math.round((Date.now() / 1000 - s) / 60);
  return min < 1 ? 'Naposledy práve teraz.' : min < 60 ? `Naposledy pred ${min} min.` : `Naposledy ${new Date(s * 1000).toLocaleString('sk-SK', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })}.`;
}

type Krok = '' | 'prvy' | 'dalsi' | 'pozvanka' | 'zmazat';

export function viacPocitacov(): HTMLElement {
  const plocha = h('div', {});
  let krok: Krok = '', pracuje = false, iny = false, pozvanka = '', nepodarilo = '';
  /** čo človek napísal do polí; po neúspechu to nemusí písať znova */
  const napisane = new Map<string, string>();
  const na = (k: Krok) => { krok = k; nepodarilo = ''; napisane.clear(); if (k !== 'pozvanka') pozvanka = ''; kresli(); const polia = [...plocha.querySelectorAll('input')]; (polia.find((x) => !x.value) ?? polia[0])?.focus(); };
  const urob = async (co: () => Promise<string>) => {
    if (pracuje) return;
    pracuje = true; nepodarilo = '';
    // Pod oknom sa obrazovka nemení, dorovná sa po jeho zavretí.
    plocha.closest('dialog')?.addEventListener('close', () => document.dispatchEvent(new Event('prekresli')), { once: true });
    for (const t of plocha.querySelectorAll('button, input')) (t as HTMLButtonElement).disabled = true;
    // Prečo sa to nepodarilo, ostane v okne, kým človek neurobí niečo iné.
    try { const veta = await co(); krok = ''; pozvanka = ''; napisane.clear(); if (veta) oznam(veta); } catch (e) { nepodarilo = (e as Error).message || 'Nepodarilo sa.'; }
    pracuje = false; kresli();
  };
  const tl = (text: string, co: () => void, hlavne = false) => h('button', { class: `tl${hlavne ? ' hlavne' : ''}`, onclick: co }, text);
  const pole = (id: string, popis: string, tajne = false) => {
    const x = h('input', { id: `prenos-${id}`, type: tajne ? 'password' : 'text', autocomplete: 'off', spellcheck: 'false', 'aria-label': popis, placeholder: popis });
    x.value = napisane.get(id) ?? (id === 'adresa' ? most.sluzba : '');
    x.addEventListener('input', () => napisane.set(id, x.value));
    return x;
  };
  /** Formulár: Enter urobí to isté ako hlavné tlačidlo, prázdne pole sa zameria. */
  const formular = (polia: HTMLInputElement[], text: string, posli: () => Promise<string>, viac: string) => {
    const odosli = () => { const prazdne = polia.find((x) => !x.value.trim()); if (prazdne) prazdne.focus(); else void urob(posli); };
    for (const x of polia) x.addEventListener('keydown', (e) => { if (e.key === 'Enter') odosli(); });
    return [h('div', { class: 'volba' }, polia, tl(text, odosli, true), tl('Späť', () => na(''))), h('p', { class: 'pozn' }, viac)];
  };
  const zariadenie = znackaZariadenia();
  const zapni = async (co: 'zaloz' | 'pripoj', telo: { adresa?: string; kod: string }) => {
    await most.nastavVymenu(co, { zariadenie, ...telo });
    await kolo('hned');
    const zle = preco();
    if (zle) throw new Error(zle);
    return co === 'zaloz' ? 'Prenos medzi počítačmi je zapnutý. Pripoj ďalší počítač.' : 'Tento počítač je pripojený.';
  };

  function vypnuty() {
    if (krok === 'prvy') {
      const adresa = pole('adresa', 'Adresa služby (https://…)'), kod = pole('kod', 'Zakladací kód', true);
      return formular([adresa, kod], 'Zapnúť', () => zapni('zaloz', { adresa: adresa.value.trim(), kod: kod.value.trim() }), 'Zakladací kód sa použije iba raz. Program si ho nezapamätá a nikam inam ho nepošle.');
    }
    if (krok === 'dalsi') {
      const p = pole('pozvanka', 'Pozvánka z prvého počítača', true);
      return [iny && h('div', { class: 'volba' }, 'Iný program v tomto počítači je už pripojený.', tl('Pripojiť aj Večernicu', () => void urob(() => zapni('pripoj', { kod: '' })), true)), ...formular([p], 'Pripojiť', () => zapni('pripoj', { kod: p.value.trim() }), 'Pozvánku nájdeš na prvom počítači v tomto istom okne, pod Pripojiť ďalší počítač.')];
    }
    return [
      h('p', {}, 'Môj TV program, Videné, Chcem vidieť a odporúčania môžeš mať rovnaké na všetkých svojich počítačoch.'),
      h('div', { class: 'volba' }, tl('Zapnúť na prvom počítači', () => na('prvy')), tl('Pripojiť tento počítač k prvému', () => { iny = false; na('dalsi'); void most.inyProgram().then((x) => { iny = x; if (x && krok === 'dalsi' && !pracuje) kresli(); }, () => { /* pozvánka sa dá vložiť */ }); })),
      h('p', { class: 'pozn' }, 'Predvolene je to vypnuté. Po zapnutí idú údaje cez internet zašifrované a prečítajú ich iba tvoje počítače. Služba vidí čas, veľkosť, počet záznamov a adresu IP. Program od poskytovateľa, zoznam jeho staníc, adresy ani prihlásenia sa neposielajú nikdy.')];
  }

  function zapnuty(s: StavVymeny) {
    if (krok === 'pozvanka') {
      return [h('p', {}, 'Na druhom počítači otvor Nastavenia, Viac počítačov, Pripojiť tento počítač k prvému a vlož tento text:'),
        h('p', { class: 'cestaPriecinka', id: 'prenos-text' }, pozvanka),
        h('div', { class: 'volba' }, tl('Skopírovať', () => void navigator.clipboard.writeText(pozvanka).then(() => oznam('Pozvánka je skopírovaná.'), () => oznam('Skopírovať sa nedala, označ ju a stlač Ctrl a C.')), true), tl('Hotovo', () => na(''))),
        h('p', { class: 'pozn' }, 'Pozvánka je tajná. Kto ju má, prečíta tvoje údaje. Neposielaj ju nikomu inému.')];
    }
    if (krok === 'zmazat') {
      return [h('p', {}, 'Prenos sa natrvalo zruší na všetkých počítačoch. Údaje v počítačoch ostanú. Zašifrované údaje môžu v zálohe servera ostať ešte 7 dní.'),
        h('div', { class: 'volba' }, tl('Zmazať všetko zo servera', () => void urob(async () => { await most.nastavVymenu('zmaz'); await zabudniWeb(); return 'Na serveri je všetko zmazané a prenos je vypnutý.'; })), tl('Nechať tak', () => na(''), true))];
    }
    const stoji = s.stav === 'neznama' || s.stav === 'zrusena';
    return [
      h('p', {}, s.stav === 'hotova' && s.odoslane === false ? 'Zapnutý, posledné zmeny odídu o chvíľu.' : VETY[s.stav as keyof typeof VETY], !stoji && s.kedy ? ` ${kedy(s.kedy)}` : ''),
      h('div', { class: 'volba' },
        s.stav !== 'zrusena' && tl(stoji ? 'Skúsiť znova' : 'Preniesť teraz', () => void urob(async () => { await kolo('hned'); return ''; })),
        !stoji && tl('Pripojiť ďalší počítač', () => void most.pozvanka().then((t) => { pozvanka = t; na('pozvanka'); }, (e: Error) => { nepodarilo = e.message; kresli(); })),
        tl(s.stav === 'zrusena' ? 'Vypnúť' : 'Odpojiť tento počítač', () => void urob(async () => { await most.nastavVymenu('odpoj'); await zabudniWeb(); return 'Tento počítač je odpojený. Údaje v ňom ostali.'; })),
        !stoji && tl('Zmazať všetko zo servera', () => na('zmazat'))),
      h('p', { class: 'pozn' }, `Služba: ${(s.adresa ?? '').replace('https://', '')}. Prenáša sa Môj TV program, Videné, Chcem vidieť a odporúčania, vždy zašifrované.`)];
  }

  function kresli(): void {
    const s = most.vymena ?? { stav: 'vypnuta' as const };
    vymen(plocha, nepodarilo && h('p', { class: 'chyba', role: 'alert' }, nepodarilo), ...(s.stav === 'vypnuta' ? vypnuty() : zapnuty(s)));
  }
  kresli();
  // Kým človek nič nepíše ani nečíta pozvánku, stav sa mení sám.
  const obnov = () => { if (!plocha.isConnected) document.removeEventListener('prenos', obnov); else if (!krok && !pracuje) kresli(); };
  document.addEventListener('prenos', obnov);
  return h('fieldset', { id: 'viac-pocitacov' }, h('legend', {}, 'Viac počítačov'), plocha);
}
