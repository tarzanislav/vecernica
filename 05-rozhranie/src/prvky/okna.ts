// SPDX-License-Identifier: Apache-2.0
import type { Poradie, Relacia } from '../../../03-data/schema/program.ts';
import { ukazka } from '../../../03-data/vzorky/ukazka.ts';
import { archivStanice, ChybaZdroja, citajXmltv, DNI_ARCHIVU, hhmm, jeSerial, klucCasti, klucTitulu, nazovDruhu, nazovKrajiny, nazovZanru, odhadReklam, odkazCsfd, odkazHistra, odkazImdb, odkazTmdb, pisXmltv, pokrytie, titulZHistry } from '../../../04-jadro/index.ts';
import type { Odkaz } from '../../../04-jadro/index.ts';
import { prijmiProgram, ulozene, ulozProgram } from '../archiv.ts';
import { most } from '../most.ts';
import { jeTelevizor, pouziTelevizor } from '../ovladac.ts';
import { cisloHistry, nazovStanice, p, polnocDna, pripravProgram, stanica, prepni, uloz, volby, zabudniUkazkove, prepniZoznamyHistry } from '../stav.ts';
import type { UpravaStanice } from '../stav.ts';
import { trezor } from '../trezor.ts';
import { h, oznam, ulozSubor, vymen, znacka } from './html.ts';
import { cislo, denSlovom, epizoda, minuty, trvanie } from './spolocne.ts';

type Zmena = () => void;

export function okno(id: string, nazov: string, ...obsah: Parameters<typeof h>[2][]): HTMLDialogElement {
  document.getElementById(id)?.remove();
  const d = h('dialog', { id, 'aria-label': nazov }, h('button', { class: 'zavri', 'aria-label': 'Zavrieť', onclick: () => d.close() }, '×'), ...obsah);
  // Zavrie iba klik mimo okna, nie na jeho vnútorný okraj ani ťahanie myšou von.
  let mimo = false;
  const jeMimo = (e: MouseEvent) => { const r = d.getBoundingClientRect(); return e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom); };
  d.addEventListener('pointerdown', (e) => { mimo = jeMimo(e); });
  d.addEventListener('click', (e) => { if (mimo && jeMimo(e)) d.close(); });
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
  if (jeTelevizor()) d.querySelector<HTMLElement>('.tl.hlavne, .tl')?.focus();
  return d;
}


export function detail(r: Relacia, zmena: Zmena, hladaj: (t: string) => void): HTMLDialogElement {
  const kluc = klucTitulu(r), cast = klucCasti(r);
  const jeTitul = r.druh === 'film' || r.druh === 'serial' || !!r.tmdb;
  const rek = odhadReklam(r);
  const ine = (p.podlaTitulu.get(kluc) ?? []).filter((x) => x.id !== r.id && x.do > p.teraz).slice(0, 6);
  const bezi = r.od <= p.teraz && p.teraz < r.do, bolo = r.do <= p.teraz;
  const uzIslo = (p.podlaTitulu.get(kluc) ?? []).filter((x) => x.id !== r.id && x.do <= p.teraz).sort((a, b) => b.od - a.od);
  const archiv = archivStanice(stanica(r.stanica));

  const odkaz = (nazov: string, o: Odkaz, trieda = 'tl') =>
    h('a', { class: trieda, href: o.adresa, target: '_blank', rel: 'noopener noreferrer', title: o.presny ? 'Otvorí stránku titulu' : 'Otvorí hľadanie' }, nazov, !o.presny && h('small', {}, 'hľadať'));
  const databazy = h('div', { class: 'databazy' });
  const kresliOdkazy = () => {
    const c = cisloHistry(kluc);
    const a = odkaz('Histra', odkazHistra(r, c), 'tl hlavne');
    if (!c) a.addEventListener('click', () => { navigator.clipboard?.writeText(r.povodny ?? r.nazov).then(() => oznam('Názov je skopírovaný, v Histre ho stačí vložiť.'), () => {}); });
    // Histry sa pýtame až po ťuknutí, nie pri každom otvorení okna.
    const najst = !c && most.histra && h('button', { class: 'tl hlavne', onclick: () => void najdi(najst as HTMLButtonElement) }, 'Histra', h('small', {}, 'nájsť'));
    vymen(databazy, najst || a, odkaz('TMDB', odkazTmdb(r)), odkaz('IMDb', odkazImdb(r)), odkaz('ČSFD', odkazCsfd(r)));
    vymen(nadpisPrepojenia, c ? 'Titul je prepojený s Histrou' : 'Prepojiť titul s Histrou');
    zrus.hidden = !volby.histra[kluc];
  };
  /** Karta sa otvorí hneď pri ťuknutí, inak by ju prehliadač zablokoval. */
  const najdi = async (tl: HTMLButtonElement) => {
    tl.disabled = true;
    const karta = window.open('about:blank', '_blank');
    if (karta) karta.opener = null;
    let sprava = 'V Histre sa titul nenašiel. Prepojiť ho môžeš ručne nižšie.';
    try {
      const c = await most.najdiHistru(r);
      if (c) {
        volby.histra[kluc] = c; uloz(); kresliOdkazy(); zamerajHistru();
        if (karta) karta.location.replace(odkazHistra(r, c).adresa); else oznam('Nájdené, ťukni na Histru ešte raz.');
        return;
      }
    } catch (x) { if (x instanceof ChybaZdroja) sprava = x.message; }
    karta?.close(); tl.disabled = false; oznam(sprava);
  };
  const zamerajHistru = () => databazy.querySelector<HTMLElement>('a')?.focus({ preventScroll: true });
  const zrus = h('button', { class: 'tl', hidden: !volby.histra[kluc], onclick: () => { delete volby.histra[kluc]; uloz(); kresliOdkazy(); oznam('Prepojenie je zrušené.'); } }, 'Zrušiť prepojenie');
  const nadpisPrepojenia = h('summary', {});
  const vloz = h('input', { id: 'histra-odkaz', type: 'text', inputmode: 'url', placeholder: 'https://histra.net/movie/…', 'aria-label': 'Adresa titulu v Histre' });
  kresliOdkazy();
  const prepinac = (nazov: string, zapnute: boolean, akcia: () => void) =>
    h('button', { class: 'tl', 'aria-pressed': String(zapnute), onclick: (e: Event) => { akcia(); const b = e.currentTarget as HTMLElement; b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); zmena(); } }, nazov);
  const t = p.zHistry.get(kluc);
  const vZoznamoch = t ? p.zoznamy.zoznamy.filter((z) => z.polozky.some((x) => x.druh === t.druh && (x.cislo ? x.cislo === t.cislo : x.nazov === t.nazov && x.rok === t.rok))).map((z) => z.zoznam.nazov) : [];
  const riadokUdaj = (k: string, v: string | false | undefined | null) => v && h('div', {}, h('dt', {}, k), h('dd', {}, v));

  const d = okno('detail', r.nazov,
    h('div', { class: 'zahlavie', 'data-druh': r.druh }, h('p', {}, znacka(r.druh), [nazovDruhu(r.druh), ...r.zanre.map(nazovZanru)].join(', ')),
      h('h2', {}, r.nazov), h('p', {}, [r.povodny && r.povodny !== r.nazov && r.povodny, r.rok, epizoda(r)].filter(Boolean).join(' · '))),
    h('p', { class: 'kedy' }, h('b', {}, `${denSlovom(r.od)} ${hhmm(r.od)}–${hhmm(r.do)}`), ` ${nazovStanice(r.stanica)}`,
      bezi && h('span', { class: 'priebeh', style: `--k:${((p.teraz - r.od) / (r.do - r.od)).toFixed(3)}` })),
    r.opis && h('p', {}, r.opis),
    jeTitul && databazy,
    bolo && archiv && h('div', { class: 'volba' }, h('a', { class: 'tl', href: archiv.adresa, target: '_blank', rel: 'noopener noreferrer', onclick: () => { navigator.clipboard?.writeText(r.nazov).then(() => oznam('Názov je skopírovaný, v archíve ho stačí vložiť.'), () => {}); } }, archiv.nazov), h('small', {}, 'Či je relácia ešte dostupná, ukáže archív.')),
    h('div', { class: 'volba' },
      jeTitul && prepinac('Chcem vidieť', volby.chcem.includes(kluc), () => prepni('chcem', kluc)),
      cast !== undefined && prepinac('Videná časť', volby.videne.includes(cast), () => prepni('videne', cast)),
      jeTitul && prepinac(cast === undefined ? 'Videné' : 'Videný celý seriál', volby.videne.includes(kluc), () => prepni('videne', kluc)),
      !bolo && prepinac('Do jedálnička', p.pripnute.has(r.id), () => { if (!p.pripnute.delete(r.id)) p.pripnute.add(r.id); })),
    h('dl', {},
      riadokUdaj('Hodnotenie', r.hodnotenie !== undefined && cislo(r.hodnotenie)),
      riadokUdaj('Výroba', r.krajiny?.map(nazovKrajiny).join(', ')),
      riadokUdaj('V zoznamoch', vZoznamoch.join(', ')),
      riadokUdaj('Dĺžka', `${trvanie(minuty(r))}${rek ? rek.typ === 'reklamy' ? `, film asi ${trvanie(minuty(r) - rek.minuty)}, zvyšok sú reklamy` : rek.typ === 'strih' ? `, film je asi o ${rek.minuty} min dlhší, môže byť skrátený` : ', bez reklám' : ''}`),
      riadokUdaj('Dá sa pozerať', [r.nazivo && 'naživo', r.premiera && 'premiéra', r.titulky && 's titulkami', r.audiokomentar && 's audiokomentárom'].filter(Boolean).join(', ')),
      !!r.ludia?.length && h('div', {}, h('dt', {}, 'Účinkujú'), h('dd', {}, r.ludia.slice(0, 8).map((m, i) => [i > 0 && ', ', h('button', { class: 'odkaz', onclick: () => { d.close(); hladaj(m); } }, m)])))),
    ine.length > 0 && h('div', { class: 'ine' }, h('h3', {}, r.druh === 'serial' ? 'Ďalšie vysielania' : 'Nestíhaš? Ide aj inokedy'),
      h('ul', {}, ine.map((x) => h('li', {}, `${denSlovom(x.od)} ${hhmm(x.od)}, ${nazovStanice(x.stanica)}`)))),
    jeTitul && uzIslo.length > 0 && h('div', { class: 'ine' }, h('h3', {}, `Za posledný mesiac už išlo ${uzIslo.length}×`),
      h('ul', {}, uzIslo.slice(0, 4).map((x) => h('li', {}, `${denSlovom(x.od)} ${hhmm(x.od)}, ${nazovStanice(x.stanica)}`)))),
    jeTitul && h('details', {}, nadpisPrepojenia,
      h('p', {}, 'Vlož adresu titulu z Histry. Odvtedy ťa tlačidlo Histra privedie rovno naň.'),
      h('div', { class: 'volba' }, vloz, h('button', { class: 'tl', onclick: () => {
        const c = titulZHistry(vloz.value);
        if (!c) { oznam('Toto nevyzerá ako adresa titulu v Histre.'); return; }
        if ((c.druh === 'show') !== jeSerial(r)) { oznam(c.druh === 'show' ? 'Toto je adresa seriálu, ale v programe je film.' : 'Toto je adresa filmu, ale v programe je seriál.'); return; }
        volby.histra[kluc] = c.cislo; vloz.value = ''; uloz(); kresliOdkazy(); oznam('Prepojené.');
      } }, 'Prepojiť'), zrus)));
  return d;
}

/* ------------------------------------------------------------ súkromné EPG */

const NAJVIAC_ROZBALENE = 512 * 1024 * 1024;
/** Rozbalí gzip po častiach a prestane, keď je obsah podozrivo veľký. */
async function rozbal(s: Blob): Promise<Blob> {
  const kusy: Uint8Array<ArrayBuffer>[] = [];
  let spolu = 0;
  const citac = s.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  for (;;) {
    let kus;
    try { kus = await citac.read(); } catch { throw new Error('Súbor .gz je poškodený.'); }
    if (kus.done) return new Blob(kusy);
    spolu += kus.value.length;
    if (spolu > NAJVIAC_ROZBALENE) { void citac.cancel(); throw new Error('Rozbalený súbor je priveľký.'); }
    kusy.push(kus.value as Uint8Array<ArrayBuffer>);
  }
}

/** Prečíta textový súbor v kódovaní, ktoré si sám hlási (staršie programy bývajú vo windows-1250). */
export async function textSuboru(s: Blob, meno: string): Promise<string> {
  if (/\.(zip|7z|rar)$/i.test(meno)) throw new Error('Archív najprv rozbaľ. Program číta .xml, .xmltv a .xml.gz.');
  const zaciatok = new Uint8Array(await s.slice(0, 2).arrayBuffer());
  let telo: Blob = s;
  if (zaciatok[0] === 0x1f && zaciatok[1] === 0x8b) {
    if (typeof DecompressionStream === 'undefined') throw new Error('Toto zariadenie nevie rozbaliť .gz. Otvor rozbalený súbor .xml.');
    telo = await rozbal(s);
  }
  const bajty = new Uint8Array(await telo.slice(0, 200).arrayBuffer());
  const kodovanie = bajty[0] === 0xff && bajty[1] === 0xfe ? 'utf-16le' : bajty[0] === 0xfe && bajty[1] === 0xff ? 'utf-16be'
    : new TextDecoder('latin1').decode(bajty).match(/<\?xml[^>]*\bencoding\s*=\s*["']([\w.:-]+)["']/i)?.[1] ?? 'utf-8';
  let dekoder: TextDecoder;
  try { dekoder = new TextDecoder(kodovanie); } catch { dekoder = new TextDecoder(); }
  return dekoder.decode(await telo.arrayBuffer());
}

export async function nacitajEpg(s: Blob, meno: string, priebeh: (t: string) => void): Promise<string> {
  priebeh('Čítam súbor…');
  const text = await textSuboru(s, meno);
  const v = await citajXmltv(text, { od: polnocDna(-DNI_ARCHIVU), do: polnocDna(10), priebeh: (k) => priebeh(`Čítam program… ${Math.round(k * 100)} %`) });
  if (!v.program.relacie.length) throw new Error('V súbore nie je program na najbližšie dni ani za posledný mesiac.');
  const ibaMinule = !p.zdroj.vlastny && !v.program.relacie.some((r) => r.do > p.teraz);
  zabudniUkazkove();
  if (/<tv[^>]*generator-info-name="Vecernica"/.test(text.slice(0, 600))) for (const st of v.program.stanice) if (volby.upravy[st.id]?.posun) volby.upravy[st.id].posun = 0; // posun je už v časoch
  p.den = 0; p.pripnute.clear(); p.vynechane.clear();
  await prijmiProgram(v.program, meno);
  // Známe sú iba stanice z našich končín. Súbor bez nich by inak ostal prázdny.
  const nezname = !p.vsetky.length && p.surovy.stanice.every((st) => volby.upravy[st.id]?.vypnuta === undefined);
  if (nezname) {
    for (const st of p.surovy.stanice.slice(0, 200)) volby.upravy[st.id] = { ...volby.upravy[st.id], vypnuta: false };
    uloz(); pripravProgram();
  }
  const minule = [...p.dniData.keys()].filter((d) => d < 0);
  if (ibaMinule && minule.length) p.den = Math.max(...minule);
  return nezname ? 'Program je načítaný. Stanice nepoznáme, preto sú zapnuté všetky; vybrať si ich môžeš nižšie.' : 'Program je načítaný.';
}

const sklonujDni = (n: number) => `${n} ${n === 1 ? 'deň' : n > 1 && n < 5 ? 'dni' : 'dní'}`;
const SKUPINY: [Poradie, string][] = [[1, 'Slovensko a Česko'], [2, 'Poľsko a Maďarsko'], [3, 'Vybrané zahraničné'], [4, 'Ostatné']];

export function mojeEpg(zmena: Zmena): void {
  const stavText = h('p', { class: 'stav', role: 'status' });
  const tabulka = h('div', { class: 'stanice' });
  const udaje = h('p', { class: 'pozn' });
  const hladanie = h('input', { id: 'epg-hladaj', type: 'search', placeholder: 'Nájsť stanicu', 'aria-label': 'Nájsť stanicu' });
  const subor = h('input', { id: 'epg-subor', type: 'file', accept: '.xml,.xmltv,.gz' });

  const uprav = (id: string, u: UpravaStanice) => { volby.upravy[id] = { ...volby.upravy[id], ...u }; uloz(); pripravProgram(); zmena(); };
  const vypnuta = (id: string, por: Poradie) => volby.upravy[id]?.vypnuta ?? por === 4;

  const posunMiesto = (id: string, o: number) => {
    const zor = p.vsetky.map((s) => s.id);
    const i = zor.indexOf(id), j = i + o;
    if (i < 0 || j < 0 || j >= zor.length) return;
    [zor[i], zor[j]] = [zor[j], zor[i]];
    zor.forEach((x, n) => { volby.upravy[x] = { ...volby.upravy[x], miesto: n }; });
    p.surovy.stanice.filter((s) => !zor.includes(s.id)).forEach((s, n) => { volby.upravy[s.id] = { ...volby.upravy[s.id], miesto: zor.length + n }; });
    uloz(); pripravProgram(); zmena(); kresli();
  };

  function kresli(): void {
    const n = p.vsetky.length, spolu = p.surovy.stanice.length;
    vymen(stavText, p.zdroj.vlastny ? `Tvoj program ${p.zdroj.nazov}: zapnutých ${n} z ${spolu} staníc, ${p.vsetkyRelacie.length.toLocaleString('sk-SK')} relácií, z minulosti ${sklonujDni([...p.dniData.keys()].filter((d) => d < 0).length)}.` : `Teraz beží ukážkový program s vymyslenými stanicami (${spolu}).`);
    const k = pokrytie(p.surovy.relacie);
    vymen(udaje, p.zdroj.vlastny && k.titulov > 0 && [`Z ${k.titulov.toLocaleString('sk-SK')} filmov a seriálov má tvoj program pri ${k.zaner} % žáner, pri ${k.rok} % rok, pri ${k.krajina} % krajinu výroby a pri ${k.hodnotenie} % hodnotenie.`, k.krajina < 50 || k.hodnotenie < 50 ? ' Chýbajúce doplnia tvoje zoznamy z Histry.' : '']);
    const q = hladanie.value.toLowerCase();
    const otvorene = new Map([...tabulka.querySelectorAll('details')].map((x) => [x.dataset.poradie, x.open]));
    const zamerane = document.activeElement?.id ?? '';
    const poradie = new Map(p.vsetky.map((s, i) => [s.id, i]));
    vymen(tabulka, SKUPINY.map(([por, nazov]) => {
      const z = p.surovy.stanice.filter((s) => s.poradie === por && (!q || `${s.nazov} ${s.id} ${volby.upravy[s.id]?.nazov ?? ''}`.toLowerCase().includes(q)))
        .sort((a, b) => (poradie.get(a.id) ?? 1e6) - (poradie.get(b.id) ?? 1e6));
      if (!z.length) return null;
      const zapnute = z.filter((s) => !vypnuta(s.id, s.poradie)).length;
      return h('details', { open: !!q || (otvorene.get(String(por)) ?? por === 1), 'data-poradie': por }, h('summary', {}, nazov, h('small', {}, ` ${zapnute} z ${z.length}`)),
        h('p', { class: 'volba' }, h('button', { class: 'odkaz', onclick: () => { z.forEach((s) => { volby.upravy[s.id] = { ...volby.upravy[s.id], vypnuta: false }; }); uprav(z[0].id, {}); kresli(); } }, 'Zapnúť všetky'),
          h('button', { class: 'odkaz', onclick: () => { z.forEach((s) => { volby.upravy[s.id] = { ...volby.upravy[s.id], vypnuta: true }; }); uprav(z[0].id, {}); kresli(); } }, 'Vypnúť všetky')),
        z.slice(0, 120).map((s) => {
          const u = volby.upravy[s.id] ?? {}, vyp = vypnuta(s.id, s.poradie), id = `st-${s.id.replace(/[^\w-]/g, '_')}`;
          return h('div', { class: `radStanice${vyp ? ' vyp' : ''}` },
            h('input', { type: 'checkbox', id, checked: !vyp, 'aria-label': `Zobraziť ${s.nazov}`, onchange: (e: Event) => { uprav(s.id, { vypnuta: !(e.target as HTMLInputElement).checked }); kresli(); } }),
            h('input', { type: 'text', id: `${id}-n`, value: u.nazov ?? s.nazov, 'aria-label': `Názov stanice ${s.nazov}`, onchange: (e: Event) => { const t = (e.target as HTMLInputElement).value.trim(); uprav(s.id, { nazov: t && t !== s.nazov ? t : undefined }); } }),
            h('select', { id: `${id}-p`, 'aria-label': `Posun času ${s.nazov}`, onchange: (e: Event) => uprav(s.id, { posun: Number((e.target as HTMLSelectElement).value) }) },
              [-3, -2, -1, 0, 1, 2, 3].map((x) => h('option', { value: String(x), selected: x === (u.posun ?? 0) }, x === 0 ? '0 h' : `${x > 0 ? '+' : '−'}${Math.abs(x)} h`))),
            h('span', { class: 'sipky' }, h('button', { class: 'tl', id: `${id}-hore`, disabled: vyp, 'aria-label': `${s.nazov} vyššie`, onclick: () => posunMiesto(s.id, -1) }, '↑'), h('button', { class: 'tl', id: `${id}-dole`, disabled: vyp, 'aria-label': `${s.nazov} nižšie`, onclick: () => posunMiesto(s.id, 1) }, '↓')));
        }), z.length > 120 && h('p', {}, `A ďalších ${z.length - 120}. Nájdi ich hľadaním.`));
    }));    if (zamerane && tabulka.isConnected) document.getElementById(zamerane)?.focus({ preventScroll: true });

  }

  const otvor = async (f: Blob, meno: string) => {
    try { const sprava = await nacitajEpg(f, meno, (t) => vymen(stavText, t)); zmena(); kresli(); oznam(sprava); } catch (e) { kresli(); oznam((e as Error).message || 'Súbor sa nedal prečítať.'); }
  };
  subor.addEventListener('change', () => { const f = subor.files?.[0]; if (f) void otvor(f, f.name); });
  hladanie.addEventListener('input', kresli);
  const zapamataj = h('input', { type: 'checkbox', id: 'epg-pamataj', checked: volby.archiv, onchange: async () => {
    volby.archiv = zapamataj.checked; uloz();
    if (!volby.archiv) { await trezor.zmaz(); ulozene.clear(); } else if (p.zdroj.vlastny) await ulozProgram();
  } });

  const d = okno('epg', 'Moje súkromné EPG', h('h2', {}, 'Moje súkromné EPG'),
    h('p', {}, 'Súbor sa číta iba v tomto zariadení a nikam sa neposiela. Z neho si vyskladáš vlastný zoznam staníc.'),
    h('div', { class: 'vklad' }, h('label', { for: 'epg-subor', class: 'tl hlavne' }, 'Otvoriť program (XMLTV)'), subor, h('span', {}, 'alebo ho sem pretiahni')),
    most.epg.length > 0 && h('div', { class: 'volba' }, most.epg.map((n) => h('button', { class: 'tl', onclick: async () => { try { await otvor(await most.subor(n), n); } catch { oznam('Súbor sa nedal načítať.'); } } }, n))),
    stavText, udaje,
    h('div', { class: 'volba' },
      h('button', { class: 'tl', onclick: () => ulozSubor('moje-epg.xml', pisXmltv({ stanice: p.vsetky, relacie: p.vsetkyRelacie }), 'application/xml') }, 'Uložiť môj zoznam ako XMLTV'),
      h('button', { class: 'tl', onclick: async (e: Event) => {
        const b = e.currentTarget as HTMLElement;
        if (p.zdroj.vlastny && b.dataset.iste !== '1') { b.dataset.iste = '1'; vymen(b, 'Naozaj vymazať aj archív?'); return; }
        await trezor.zmaz(); ulozene.clear(); volby.upravy = {}; uloz(); p.surovy = ukazka(p.teraz); p.zdroj = { nazov: 'ukážka', vlastny: false }; p.den = 0; pripravProgram(); zmena(); kresli(); oznam('Vlastný program je vymazaný.'); } }, 'Vymazať a vrátiť ukážku')),
    h('label', { class: 'pamataj' }, zapamataj, `Uchovať program a ${DNI_ARCHIVU} dní dozadu, iba v tomto zariadení`),
    hladanie, tabulka);
  d.addEventListener('dragover', (e) => { e.preventDefault(); d.classList.add('nad'); });
  d.addEventListener('dragleave', () => d.classList.remove('nad'));
  d.addEventListener('drop', (e) => { e.preventDefault(); d.classList.remove('nad'); const f = e.dataTransfer?.files[0]; if (f) void otvor(f, f.name); });
  kresli();
}

/** Kalendár: posledný mesiac a najbližšie dni na jednej obrazovke. */
export function kalendarDni(vyber: (den: number) => void): void {
  const posledny = Math.max(0, ...p.dniData.keys());
  const prvy = -DNI_ARCHIVU - ((new Date(polnocDna(-DNI_ARCHIVU)).getDay() + 6) % 7);
  const bunky: HTMLElement[] = [];
  for (let d = prvy; d <= posledny || bunky.length % 7; d++) {
    const t = new Date(polnocDna(d) + 43_200_000);
    const n = p.dniData.get(d) ?? 0;
    bunky.push(h('button', { class: 'denKal', disabled: n < 1, 'aria-current': d === 0 ? 'date' : undefined, 'aria-pressed': String(d === p.den),
      'aria-label': `${t.toLocaleDateString('sk-SK', { weekday: 'long', day: 'numeric', month: 'long' })}${n ? '' : ', bez programu'}`, onclick: () => { k.close(); vyber(d); } },
      String(t.getDate()), (t.getDate() === 1 || d === prvy) && h('small', {}, t.toLocaleDateString('sk-SK', { month: 'short' }))));
  }
  const minule = [...p.dniData.keys()].filter((d) => d < 0).length;
  const k = okno('kalendar', 'Kalendár programu', h('h2', {}, 'Kalendár programu'),
    h('p', {}, minule ? `V archíve je ${sklonujDni(minule)}. Každý deň pribudne ďalší, najviac ${DNI_ARCHIVU}.` : 'Archív sa začína plniť dnes. Staršie dni pridáš otvorením súboru, ktorý ich obsahuje.'),
    h('div', { class: 'kalendar' }, ['Po', 'Ut', 'St', 'Št', 'Pi', 'So', 'Ne'].map((x) => h('span', { 'aria-hidden': 'true' }, x)), bunky));
}

const TEMY = [['vecernica', 'Večernica'], ['ziara', 'Žiara'], ['sumrak', 'Súmrak'], ['les', 'Les'], ['more', 'More'], ['levandula', 'Levanduľa'], ['grafit', 'Grafit']];

/** Prepínač zoznamov z Histry je v Nastaveniach aj v okne Histra. */
export function prepinacZoznamov(zmena: Zmena): HTMLElement {
  const v = h('input', { type: 'checkbox', id: 'histra-zapnute', checked: volby.zoznamyHistry, onchange: () => { prepniZoznamyHistry(v.checked); zmena(); } });
  return h('label', { class: 'pamataj' }, v, 'Ukazovať, čo mám v zoznamoch Histry');
}

export function vzhlad(pouzi: () => void): void {
  const skupina = (nazov: string, v: string[][], kluc: 'tema' | 'svetlo' | 'tv') => h('fieldset', {}, h('legend', {}, nazov), h('div', { class: 'volba' }, v.map(([id, n]) =>
    h('label', { class: 'prep', 'data-tema': kluc === 'tema' ? id : undefined }, h('input', { type: 'radio', name: kluc, value: id, checked: volby[kluc] === id, onchange: () => { (volby as Record<string, unknown>)[kluc] = id; uloz(); pouzi(); pouziTelevizor(); } }), kluc === 'tema' && h('i', {}), n))));
  okno('vzhlad', 'Nastavenia', h('h2', {}, 'Nastavenia'), skupina('Farebná téma', TEMY, 'tema'), skupina('Režim', [['auto', 'Podľa zariadenia'], ['den', 'Deň'], ['noc', 'Noc']], 'svetlo'),
    skupina('Ovládanie ako na televízore', [['auto', 'Podľa zariadenia'], ['ano', 'Zapnuté'], ['nie', 'Vypnuté']], 'tv'), h('p', { class: 'pozn' }, 'Väčšie písmo a šípky, ktoré idú z prvku na prvok. OK otvorí, Späť zavrie.'),
    h('fieldset', {}, h('legend', {}, 'Histra'), prepinacZoznamov(() => document.dispatchEvent(new Event('prekresli'))),
      h('p', { class: 'pozn' }, 'Vypnuté: program sa na tvoje zoznamy nikdy nepýta. Zapnuté: pýta sa, iba keď si ich dáš načítať.')),
    h('button', { class: 'tl', onclick: oProgrameOkno }, 'O programe a licenciách'));
}

function oProgrameOkno(): void {
  okno('o-programe', 'O programe', h('h2', {}, 'Večernica'),
    h('p', {}, 'Copyright 2026 tarzanislav. Program je šírený pod licenciou Apache License 2.0, bez záruky.'),
    h('p', {}, 'Písmo Sofia Sans, Copyright 2019 The Sofia Sans Project Authors, licencia SIL Open Font License 1.1. Celý text je na začiatku súboru programu.'),
    h('p', { class: 'pozn' }, 'Program nie je spojený so stanicami ani s databázami titulov, na ktoré odkazuje.'));
}
