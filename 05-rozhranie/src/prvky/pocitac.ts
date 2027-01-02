// SPDX-License-Identifier: Apache-2.0
// Nastavenia, ktoré má iba program pre počítač: vlastné EPG, pripojenie Histry a aktualizácie.
import { adresaXtream } from '../../../04-jadro/index.ts';
import { most } from '../most.ts';
import type { StavAktualizacii } from '../most.ts';
import { obnovMojeEpg } from '../moje.ts';
import { h, oznam, vymen } from './html.ts';

const chyba = (e: unknown) => oznam((e as Error).message || 'Nepodarilo sa.');

export function pripojenieHistry(): HTMLElement {
  const plocha = h('div', {});
  const uloz = async (token: string, sprava: string) => {
    try { await most.token(token); oznam(sprava); } catch (e) { chyba(e); }
    kresli();
  };
  function kresli(): void {
    const token = h('input', { id: 'histra-token', type: 'password', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Token Histry', placeholder: 'Token z nastavení Histry, časť API' });
    const pripoj = () => { if (token.value.trim()) void uloz(token.value, 'Histra je pripojená.'); else token.focus(); };
    token.addEventListener('keydown', (e) => { if (e.key === 'Enter') pripoj(); });
    vymen(plocha, most.histra
      ? h('div', { class: 'volba' }, 'Histra je pripojená.', h('button', { class: 'tl', onclick: () => void uloz('', 'Histra je odpojená a token zmazaný.') }, 'Odpojiť'))
      : [h('div', { class: 'volba' }, token, h('button', { class: 'tl', onclick: pripoj }, 'Pripojiť')),
        h('p', { class: 'pozn' }, 'Token uložia zašifrovaný Windows a prečíta ho iba tvoje konto. Posiela sa iba Histre.')]);
  }
  kresli();
  return plocha;
}

/** Priečinok pre relácie na stiahnutie. S `potom` sa po potvrdení hneď doň uloží. */
export function priecinokVyberu(potom?: () => void): HTMLElement {
  const plocha = h('div', {});
  const urob = async (volba: 'potvrd' | 'zmen') => {
    for (const t of plocha.querySelectorAll('button')) t.disabled = true;
    try { await most.priecinokVyberu(volba); } catch (e) { chyba(e); }
    if (volba === 'potvrd' && most.vyber?.nastaveny) potom?.(); else kresli();
  };
  function kresli(): void {
    const s = most.vyber!;
    vymen(plocha, h('p', { class: 'cestaPriecinka' }, s.priecinok || 'Priečinok s videami sa nenašiel, vyber si iný.'),
      h('div', { class: 'volba' }, !s.nastaveny && !!s.priecinok && h('button', { class: 'tl hlavne', onclick: () => void urob('potvrd') }, 'Ukladať sem'),
        h('button', { class: 'tl', onclick: () => void urob('zmen') }, 'Vybrať iný priečinok')));
  }
  kresli();
  return plocha;
}

type Sposob = 'epg' | 'm3u' | 'xtream';
const SPOSOBY: [Sposob, string][] = [['epg', 'Adresa EPG'], ['m3u', 'Zoznam M3U'], ['xtream', 'Xtream Codes']];

/** Program od poskytovateľa, ktorý sa raz za deň stiahne sám. */
export function stahovanieEpg(o: { zmena: () => void; priebeh: (t: string) => void; adresaZoZnamu: () => string; poNacitani: () => Promise<string> }): { prvok: HTMLElement; kresli: () => void } {
  const plocha = h('div', {});
  let pracuje = false, sposob: Sposob = 'epg';
  const stiahni = async () => {
    const veta = await obnovMojeEpg(o.zmena, true, o.priebeh).then(async (ano) => (ano ? await o.poNacitani() || 'Program je načítaný.' : ''));
    o.zmena();
    if (veta) oznam(veta);
  };
  const urob = async (co: () => Promise<void>) => {
    if (pracuje) return;
    pracuje = true; kresli();
    try { await co(); } catch (e) { o.zmena(); chyba(e); }
    pracuje = false; kresli();
  };
  const nastav = (adresa: string) => urob(async () => { await most.adresaEpg(adresa); if (adresa) await stiahni(); else oznam('Adresa je zmazaná, program sa už sťahovať nebude.'); });
  function kresli(): void {
    const s = most.mojEpg!;
    if (s.adresa) {
      const kedy = s.overene && new Date(s.overene).toLocaleString('sk-SK', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
      vymen(plocha, h('p', {}, pracuje ? 'Sťahujem program od poskytovateľa, veľký súbor môže trvať aj niekoľko minút.' : kedy ? `Program sa sťahuje sám, raz za deň. Naposledy ${kedy}.` : 'Program sa ešte nestiahol.'),
        !pracuje && s.chyba && h('p', { class: 'pozn' }, s.chyba),
        h('div', { class: 'volba' }, h('button', { class: 'tl', disabled: pracuje, onclick: () => void urob(stiahni) }, 'Stiahnuť teraz'), h('button', { class: 'tl', disabled: pracuje, onclick: () => void nastav('') }, 'Prestať sťahovať')),
        s.nesifrovane && h('p', { class: 'pozn' }, 'Poskytovateľ má adresu bez šifrovania (http). V cudzej sieti, napríklad v kaviarni, by ju mohol niekto vidieť.'));
      return;
    }
    const zoZoznamu = o.adresaZoZnamu();
    const pole = (id: string, popis: string, tajne = false) => h('input', { id: `epg-${id}`, type: tajne ? 'password' : 'text', autocomplete: 'off', spellcheck: 'false', disabled: pracuje, 'aria-label': popis, placeholder: popis });
    const polia = sposob === 'xtream' ? [pole('server', 'Server, napríklad http://adresa:port'), pole('meno', 'Meno'), pole('heslo', 'Heslo', true)] : [pole('adresa', sposob === 'm3u' ? 'Adresa zoznamu staníc (M3U)' : 'Adresa programu (EPG, XMLTV)', true)];
    const zapni = () => {
      const prazdne = polia.find((x) => !x.value.trim());
      if (prazdne) { prazdne.focus(); return; }
      const [prve, meno, heslo] = polia.map((x) => x.value.trim());
      void nastav(sposob === 'xtream' ? adresaXtream(prve, meno, heslo) : prve);
    };
    for (const x of polia) x.addEventListener('keydown', (e) => { if (e.key === 'Enter') zapni(); });
    vymen(plocha,
      zoZoznamu && h('div', { class: 'volba' }, 'V tvojom zozname staníc je aj adresa programu.', h('button', { class: 'tl hlavne', disabled: pracuje, onclick: () => void nastav(zoZoznamu) }, 'Použiť ju a sťahovať raz za deň')),
      h('div', { class: 'prepinac', role: 'group', 'aria-label': 'Čo máš od poskytovateľa' }, SPOSOBY.map(([k, n]) => h('button', { 'aria-pressed': String(k === sposob), onclick: () => { sposob = k; kresli(); } }, n))),
      h('div', { class: 'volba' }, polia, h('button', { class: 'tl', disabled: pracuje, onclick: zapni }, pracuje ? 'Sťahujem…' : 'Sťahovať raz za deň')),
      h('p', { class: 'pozn' }, 'Údaje zašifrujú Windows a prečíta ich iba tvoje konto. Posielajú sa iba tvojmu poskytovateľovi. Sťahuje sa len program, nie vysielanie.'));
  }
  kresli();
  return { prvok: h('fieldset', {}, h('legend', {}, 'Program od poskytovateľa'), plocha), kresli };
}

export function nastavAktualizacii(): HTMLElement {
  const plocha = h('div', {});
  let verzia = '';
  const urob = async (volba: Parameters<typeof most.aktualizacie>[0], tl?: HTMLButtonElement) => {
    if (tl) { tl.disabled = true; if (volba === 'skontroluj') vymen(tl, 'Zisťujem…'); }
    try {
      const s = await most.aktualizacie(volba);
      kresli(s);
      if (volba === 'skontroluj' && !s.pripravena) oznam('Máš najnovšiu verziu.');
    } catch (e) { chyba(e); await nacitaj(); }
  };
  function kresli(s: StavAktualizacii): void {
    const zapnute = h('input', { type: 'checkbox', id: 'aktualizacie-zapnute', checked: s.zapnute, onchange: () => void urob(zapnute.checked ? 'zapni' : 'vypni') });
    const tlacidlo = (volba: 'skontroluj' | 'nainstaluj', text: string) => {
      const tl = h('button', { class: `tl${volba === 'nainstaluj' ? ' hlavne' : ''}`, onclick: () => void urob(volba, tl) }, text);
      return tl;
    };
    const kedy = s.overene && new Date(s.overene).toLocaleDateString('sk-SK', { day: 'numeric', month: 'long' });
    vymen(plocha, h('p', {}, `Verzia ${verzia}.`, s.pripravena ? ` Verzia ${s.pripravena} je stiahnutá a overená.` : kedy && ` Naposledy overená ${kedy}.`),
      s.prekazka ? h('p', { class: 'pozn' }, `Aktualizácie teraz nefungujú: ${s.prekazka}.`) : [
        h('label', { class: 'pamataj' }, zapnute, 'Aktualizovať automaticky'),
        h('div', { class: 'volba' }, s.pripravena ? tlacidlo('nainstaluj', 'Nainštalovať a otvoriť znova') : tlacidlo('skontroluj', 'Skontrolovať teraz')),
        s.rucne && h('p', {}, `Verziu ${s.rucne} sa nepodarilo nainštalovať. Skús to tlačidlom ešte raz, alebo si ju stiahni zo stránky projektu.`),
        h('p', { class: 'pozn' }, 'Raz za deň sa program opýta GitHubu, či vyšla nová verzia. Overí jej podpis a nainštaluje ju pri ďalšom spustení.')]);
  }
  const nacitaj = async () => {
    const s = await most.program().catch(() => undefined);
    if (s) { verzia = s.verzia; kresli(s.aktualizacie); } else vymen(plocha, h('p', { class: 'pozn' }, 'Stav aktualizácií sa nepodarilo zistiť.'));
  };
  void nacitaj();
  return h('fieldset', {}, h('legend', {}, 'Aktualizácie'), plocha);
}
