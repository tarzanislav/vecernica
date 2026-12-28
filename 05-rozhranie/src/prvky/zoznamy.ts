// SPDX-License-Identifier: Apache-2.0
import { ChybaZdroja, citajUlozeneZoznamy, zoznamSaNezmenil } from '../../../04-jadro/index.ts';
import type { NacitanyZoznam, ZoznamHistry } from '../../../04-jadro/index.ts';
import { aplikacia, most } from '../most.ts';
import { nastavZoznamy, p, volby, zabudniUkazkove } from '../stav.ts';
import { trezor } from '../trezor.ts';
import type { MojZoznam, Uloha } from '../trezor.ts';
import { h, oznam, vymen } from './html.ts';
import { okno, prepinacZoznamov, textSuboru } from './okna.ts';

const ULOHY: [Uloha, string][] = [['chcem', 'Chcem vidieť'], ['videne', 'Videné'], ['udaje', 'Iba doplniť údaje']];

/** Podľa názvu zoznamu navrhne, na čo slúži; divák to môže zmeniť. */
function navrhUlohy(nazov: string): Uloha {
  const n = nazov.normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase();
  if (/\bne ?viden|\bchce|watchlist|to watch|pozriet|na pozeranie/.test(n)) return 'chcem';
  return /videl|viden|zhliadnut|watched|\bseen\b/.test(n) ? 'videne' : 'udaje';
}

/** Zoznamy z Histry: iba sa čítajú a ostávajú v tomto zariadení. */
export function mojeZoznamy(zmena: () => void): void {
  const stav = h('p', { class: 'stav', role: 'status' });
  const plocha = h('div', { class: 'zoznamy' });
  const ponuka = h('div', { class: 'zoznamy' });
  const subor = h('input', { id: 'histra-subor', type: 'file', accept: '.json,application/json' });
  const pocet = (n: number, a: string, b: string, c: string) => `${n.toLocaleString('sk-SK')} ${n === 1 ? a : n > 1 && n < 5 ? b : c}`;
  const tituly = (n: number) => pocet(n, 'titul', 'tituly', 'titulov');

  const pouzi = async (zoznamy: MojZoznam[], cas = Date.now()) => {
    if (zoznamy.length) zabudniUkazkove();
    nastavZoznamy({ cas, zoznamy }); zmena(); kresli();
    if (zoznamy.length) await trezor.ulozZoznamy(p.zoznamy); else await trezor.zmazZoznamy();
  };
  const pridaj = async (nove: NacitanyZoznam[]) => {
    const stare = new Map(p.zoznamy.zoznamy.map((z) => [z.zoznam.id, z]));
    for (const n of nove) stare.set(n.zoznam.id, { ...n, uloha: stare.get(n.zoznam.id)?.uloha ?? navrhUlohy(n.zoznam.nazov) });
    await pouzi([...stare.values()]);
    oznam(`Tituly z tvojich zoznamov v programe: ${p.zHistry.size}.`);
  };

  function kresli(): void {
    const { cas, zoznamy } = p.zoznamy;
    vymen(stav, zoznamy.length ? `Načítané ${new Date(cas).toLocaleString('sk-SK', { day: 'numeric', month: 'numeric', hour: 'numeric', minute: '2-digit' })}. Z nich je teraz v programe: ${p.zHistry.size}.` : 'Zatiaľ tu nie je žiadny zoznam.');
    vymen(plocha, zoznamy.map((z) => h('div', { class: 'radZoznam' },
      h('b', {}, z.zoznam.nazov), h('small', {}, tituly(z.polozky.length)),
      h('select', { id: `uloha-${z.zoznam.id}`, 'aria-label': `Na čo slúži zoznam ${z.zoznam.nazov}`, onchange: (e: Event) => { z.uloha = (e.target as HTMLSelectElement).value as Uloha; void pouzi([...zoznamy], cas); } },
        ULOHY.map(([k, n]) => h('option', { value: k, selected: z.uloha === k }, n))),
      h('button', { class: 'tl', 'aria-label': `Odobrať zoznam ${z.zoznam.nazov}`, onclick: () => void pouzi(zoznamy.filter((x) => x !== z), cas) }, 'Odobrať'))));
  }

  const nacitajPrehlad = async (e: Event) => {
    const tl = e.currentTarget as HTMLButtonElement;
    tl.disabled = true; vymen(stav, 'Čítam prehľad zoznamov…');
    try {
      const prehlad = await most.zoznamy();
      const mame = new Set(p.zoznamy.zoznamy.map((z) => z.zoznam.id));
      const vybrane = new Set<ZoznamHistry>(prehlad.filter((z) => mame.has(z.id)));
      const synchronizuj = h('button', { class: 'tl hlavne', onclick: async () => {
        synchronizuj.disabled = true;
        const nove: NacitanyZoznam[] = [];
        try {
          // Sťahujú sa iba nové a zmenené zoznamy.
          const mamUz = new Map(p.zoznamy.zoznamy.map((z) => [z.zoznam.id, z.zoznam]));
          for (const z of vybrane) {
            if (zoznamSaNezmenil(mamUz.get(z.id), z)) continue;
            vymen(stav, `Čítam zoznam ${z.nazov}…`);
            const v = await most.zoznam(z.id);
            if (v) nove.push({ ...v, zoznam: { ...v.zoznam, pocet: z.pocet, zmeneny: z.zmeneny } });
          }
          vymen(ponuka);
          await pridaj(nove);
        } catch (x) { kresli(); oznam(x instanceof ChybaZdroja ? x.message : 'Zoznam sa nepodarilo načítať.'); }
        synchronizuj.disabled = false;
      } }, 'Synchronizovať vybrané');
      kresli();
      vymen(ponuka, h('h3', {}, 'Ktoré zoznamy použiť?'), prehlad.length === 0 && h('p', {}, 'V Histre nemáš žiadny zoznam.'), prehlad.map((z) => h('label', { class: 'pamataj' },
        h('input', { type: 'checkbox', id: `vyber-${z.id}`, checked: vybrane.has(z), onchange: (x: Event) => { if ((x.target as HTMLInputElement).checked) vybrane.add(z); else vybrane.delete(z); } }), `${z.nazov} (${tituly(z.pocet)})`)), prehlad.length > 0 && synchronizuj);
    } catch (x) { kresli(); oznam(x instanceof ChybaZdroja ? x.message : 'Zoznamy sa nepodarilo načítať.'); }
    tl.disabled = false;
  };

  subor.addEventListener('change', async () => {
    const f = subor.files?.[0];
    if (!f) return;
    try {
      const z = citajUlozeneZoznamy(JSON.parse((await textSuboru(f, f.name)).replace(/^\uFEFF/, '')));
      if (!z.length) throw new Error();
      await pridaj(z);
    } catch { oznam('V súbore nie sú zoznamy z Histry.'); }
    subor.value = '';
  });

  const obsah = h('div', { hidden: !volby.zoznamyHistry });
  okno('zoznamy', 'Zoznamy z Histry', h('h2', {}, 'Zoznamy z Histry'),
    h('p', {}, 'Tituly z tvojich zoznamov sa samy nájdu v programe. Doplní sa k nim odkaz do Histry, rok, hodnotenie a dĺžka. Načítanie v Histre nič nemení a zoznamy ostávajú v tomto zariadení.'),
    prepinacZoznamov(() => { zmena(); obsah.hidden = !volby.zoznamyHistry; kresli(); }), obsah);
  vymen(obsah,
    h('div', { class: 'vklad' }, most.histra && h('button', { class: 'tl hlavne', onclick: nacitajPrehlad }, 'Načítať z Histry'),
      h('label', { for: 'histra-subor', class: `tl${most.histra ? '' : ' hlavne'}` }, 'Otvoriť uložené zoznamy'), subor, h('span', {}, 'súbor JSON')),
    !most.histra && h('p', { class: 'pozn' }, aplikacia ? 'Ak chceš načítať zoznamy priamo, pripoj Histru v Nastaveniach.' : 'Priame načítanie z Histry funguje po spustení cez spusti.cmd s tvojím tokenom.'),
    stav, ponuka, plocha);
  kresli();
}
