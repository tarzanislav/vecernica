// SPDX-License-Identifier: Apache-2.0
import type { Poradie, Relacia } from '../../../03-data/schema/program.ts';
import { ukazka } from '../../../03-data/vzorky/ukazka.ts';
import { adresaProgramuM3u, archivStanice, ChybaZdroja, citajM3u, citajXmltv, DNI_ARCHIVU, hladkaj, hhmm, jeSerial, klucCasti, kratkeNazvy, klucDna, klucTitulu, nazovDruhu, nazovKrajiny, nazovZanru, odhadReklam, odkazCsfd, odkazHistra, odkazImdb, odkazTmdb, pisXmltv, pokrytie, stanicePodlaM3u, titulZHistry } from '../../../04-jadro/index.ts';
import type { Odkaz, StanicaM3u } from '../../../04-jadro/index.ts';
import { prijmiProgram, ulozene, ulozProgram } from '../archiv.ts';
import { aplikacia, most } from '../most.ts';
import { jeTelevizor, pouziTelevizor } from '../ovladac.ts';
import { cisloHistry, nazovStanice, p, polnocDna, pripravProgram, maTitul, prepniStanicu, prepniTitul, radar, stanica, uloz, volby, zabudniUkazkove, prepniZoznamyHistry } from '../stav.ts';
import type { UpravaStanice } from '../stav.ts';
import { zalohaVolby } from '../zaloha.ts';
import { zmenaRelacie } from '../zmeny.ts';
import { nastavenie } from '../nastavenia.ts';
import { NAZOV_MOJE } from '../moje.ts';
import { mameStranky, NAZOV_STRANOK, nazvyMlciacich, nazvyZdrojov } from '../stranky.ts';
import { TEST } from '../rezim.ts';
import { trezor } from '../trezor.ts';
import { jedenDoHistry } from '../chcem.ts';
import { vyberMiesto } from '../pocasie.ts';
import { vetaStahovania } from '../stahovanie.ts';
import { chybaTitulov } from '../tituly.ts';
import { prepniOznacenie, ucelOznacenia, ukazOznacene } from '../vyber.ts';
import { h, oznam, ulozSubor, vymen, znacka } from './html.ts';
import { ikona, IKONA_DRUHU, kresba, menoKresby, prazdnyStav, triedaObrazu } from './kresba.ts';
import { nastavAktualizacii, priecinokVyberu, pripojenieHistry, stahovanieEpg } from './pocitac.ts';
import { testovaciRezim } from './testovaci-rezim.ts';
import { viacPocitacov } from './viac-pocitacov.ts';
import { cislo, denSlovom, epizoda, jeTitul, minuty, repriza, rokDiela, trvanie, riadok, vDen } from './spolocne.ts';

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
  ukazOznacene(d);
  if (jeTelevizor()) (d.querySelector<HTMLElement>('.tl.hlavne') ?? d.querySelector<HTMLElement>('.tl'))?.focus();
  return d;
}


/** Drobnosti spojené do jedného políčka, každá na vlastnom riadku. */
export function spolu(relacie: Relacia[]): void {
  if (!relacie.length) return;
  okno('spolu', 'Relácie za sebou', h('h2', {}, `${nazovStanice(relacie[0].stanica)}, ${hhmm(relacie[0].od)}–${hhmm(relacie[relacie.length - 1].do)}`), h('div', {}, relacie.map((r) => riadok(r, { stanica: false, vyhovuje: true }))));
}

/** Jedna stanica: čo bolo, čo beží, čo príde, a vedľa celý týždeň. */
export function programStanice(id: string, den = p.den, zmena: Zmena = () => {}): void {
  const s = stanica(id), vsetko = p.podlaStanice.get(id) ?? [];
  if (!s) return;
  const obsah = h('div', {}), dni = h('div', { class: 'prepinac dniStanice', role: 'group', 'aria-label': 'Deň' });
  const zDna = (d: number) => vsetko.filter((r) => r.od >= polnocDna(d) + 5 * 3_600_000 && r.od < polnocDna(d + 1) + 5 * 3_600_000);
  const mozne = [...p.dniData.keys()].sort((a, b) => a - b).filter((d) => d >= -7 && zDna(d).length > 2);
  const kresli = () => {
    vymen(dni, mozne.map((d) => h('button', { 'aria-pressed': String(d === den), onclick: () => { den = d; kresli(); d2.scrollTop = 0; } }, Math.abs(d) < 2 ? denSlovom(polnocDna(d) + 43_200_000) : new Date(polnocDna(d) + 43_200_000).toLocaleDateString('sk-SK', { weekday: 'short', day: 'numeric' }))));
    const z = zDna(den), bolo = z.filter((r) => r.do <= p.teraz), bezi = z.find((r) => r.od <= p.teraz && p.teraz < r.do), pride = z.filter((r) => r.od > p.teraz);
    const zoznam = (x: Relacia[]) => x.map((r) => riadok(r, { stanica: false, vyhovuje: true }));
    vymen(obsah, !z.length && prazdnyStav('Pre tento deň program tejto stanice nemáme.', 'stanica-nema-program'),
      den === 0 && bolo.length > 0 ? h('details', {}, h('summary', {}, 'Čo už dnes bolo', h('small', {}, ` ${bolo.length}`)), zoznam(bolo)) : zoznam(bolo),
      bezi && h('div', { class: 'bezi' }, h('h3', {}, 'Práve beží'), zoznam([bezi]), h('span', { class: 'priebeh', style: `--k:${((p.teraz - bezi.od) / (bezi.do - bezi.od)).toFixed(3)}` })),
      den === 0 && pride.length > 0 && h('h3', {}, 'Potom'), zoznam(pride));
    ukazOznacene(obsah);
    const vybrany = dni.querySelector<HTMLElement>('[aria-pressed=true]');
    if (vybrany) dni.scrollLeft = vybrany.offsetLeft - dni.offsetLeft - (dni.clientWidth - vybrany.offsetWidth) / 2;
  };
  if (!mozne.includes(den)) den = mozne.includes(0) ? 0 : mozne[0] ?? 0;
  const moja = h('button', { class: 'tl', 'aria-pressed': String(volby.oblubene.includes(id)), onclick: () => { moja.setAttribute('aria-pressed', String(prepniStanicu(id))); zmena(); } }, 'V Mojom programe');
  const arch = archivStanice(s);
  const d2 = okno('program-stanice', `Program stanice ${s.nazov}`, h('h2', {}, s.nazov),
    h('div', { class: 'volba' }, moja, arch && h('a', { class: 'tl', href: arch.adresa, target: '_blank', rel: 'noopener noreferrer' }, arch.nazov)), dni, obsah);
  kresli();
}

export function detail(r: Relacia, zmena: Zmena, hladaj: (t: string) => void): HTMLDialogElement {
  const kluc = klucTitulu(r), cast = klucCasti(r);
  const titul = jeTitul(r);
  const rek = odhadReklam(r);
  const ine = (p.podlaTitulu.get(kluc) ?? []).filter((x) => x.id !== r.id && x.do > p.teraz).slice(0, 6);
  const bezi = r.od <= p.teraz && p.teraz < r.do, bolo = r.do <= p.teraz;
  const uzIslo = (p.podlaTitulu.get(kluc) ?? []).filter((x) => x.id !== r.id && x.do <= p.teraz).sort((a, b) => b.od - a.od);
  const archiv = archivStanice(stanica(r.stanica)), zmena0 = zmenaRelacie(r);
  const naraz = titul && !bolo ? radar().find((x) => klucTitulu(x) !== kluc && Math.min(x.do, r.do) - Math.max(x.od, r.od) >= 5 * 60_000) : undefined;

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
    // Program pre počítač otvára adresy sám, kartu vopred netreba.
    const karta = aplikacia ? null : window.open('about:blank', '_blank');
    if (karta) karta.opener = null;
    let sprava = 'V Histre sa titul nenašiel. Prepojiť ho môžeš ručne nižšie.';
    try {
      const c = await most.najdiHistru(r);
      if (c) {
        volby.histra[kluc] = c; uloz(); kresliOdkazy(); zamerajHistru();
        const adresa = odkazHistra(r, c).adresa;
        if (aplikacia) location.assign(adresa); else if (karta) karta.location.replace(adresa); else oznam('Nájdené, ťukni na Histru ešte raz.');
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
  const prepinac = (nazov: string | (string | Element)[], zapnute: boolean, akcia: () => void) =>
    h('button', { class: 'tl', 'aria-pressed': String(zapnute), onclick: (e: Event) => { akcia(); const b = e.currentTarget as HTMLElement; b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); zmena(); } }, nazov);
  const t = p.zHistry.get(kluc);
  const vZoznamoch = t ? p.zoznamy.zoznamy.filter((z) => z.polozky.some((x) => x.druh === t.druh && (x.cislo ? x.cislo === t.cislo : x.nazov === t.nazov && x.rok === t.rok))).map((z) => z.zoznam.nazov) : [];
  const riadokUdaj = (k: string, v: string | Node[] | false | undefined | null) => !!v && v.length > 0 && h('div', {}, h('dt', {}, k), h('dd', {}, v));

  const d = okno('detail', r.nazov,
    h('div', { class: 'zahlavie', 'data-druh': r.druh }, kresba(menoKresby(r)), (r.druh !== 'zabava' || r.zanre.length > 0) && h('p', { class: 'druhRelacie' }, ikona(IKONA_DRUHU[r.druh]), [r.druh !== 'zabava' && nazovDruhu(r.druh), ...r.zanre.map(nazovZanru)].filter(Boolean).join(', ')),
      h('h2', {}, r.nazov), h('p', {}, [r.povodny && r.povodny !== r.nazov && r.povodny, rokDiela(r), epizoda(r)].filter(Boolean).join(' · '))),
    h('p', { class: 'kedy' }, h('b', {}, `${denSlovom(r.od)} ${hhmm(r.od)}–${hhmm(r.do)}`), ' ', h('button', { class: 'odkaz', 'data-stanica': r.stanica }, nazovStanice(r.stanica)),
      bezi && h('span', { class: 'priebeh', style: `--k:${((p.teraz - r.od) / (r.do - r.od)).toFixed(3)}` })),
    zmena0 && h('p', { class: 'zmizla' }, `Stanica zmenila čas, pôvodne ${vDen(zmena0.povodna.od)} ${hhmm(zmena0.povodna.od)}.`),
    naraz && h('p', { class: 'zmizla' }, `V tom istom čase ide ${naraz.nazov}, ${hhmm(naraz.od)}, ${nazovStanice(naraz.stanica)}. Máš to v Chcem vidieť.`),
    vetaStahovania(r),
    r.opis && h('p', {}, r.opis),
    titul && databazy,
    r.odkaz && h('div', { class: 'volba' }, h('a', { class: 'tl', href: r.odkaz, target: '_blank', rel: 'noopener noreferrer' }, bolo && ikona('da-sa-pozriet-uz-teraz-v-archive'), bolo ? 'Pozrieť na stránke stanice' : 'Stránka relácie')),
    bolo && archiv && !r.odkaz && h('div', { class: 'volba' }, h('a', { class: 'tl', href: archiv.adresa, target: '_blank', rel: 'noopener noreferrer', onclick: () => { navigator.clipboard?.writeText(r.nazov).then(() => oznam('Názov je skopírovaný, v archíve ho stačí vložiť.'), () => {}); } }, ikona('da-sa-pozriet-uz-teraz-v-archive'), archiv.nazov), h('small', {}, 'Či je relácia ešte dostupná, ukáže archív.')),
    h('div', { class: 'volba' },
      titul && prepinac([ikona('chcem-vidiet'), 'Chcem vidieť'], maTitul('chcem', kluc), () => { if (prepniTitul('chcem', r)) void jedenDoHistry(r); }),
      cast !== undefined && prepinac('Videná časť', maTitul('videne', cast), () => prepniTitul('videne', r, true)),
      titul && prepinac(cast === undefined ? 'Videné' : 'Videný celý seriál', maTitul('videne', kluc), () => prepniTitul('videne', r)),
      prepinac('Označiť na stiahnutie', ucelOznacenia(r) === 'stiahnutie', () => { prepniOznacenie(r, 'stiahnutie'); }),
      !bolo && prepinac('Do jedálnička', p.pripnute.has(r.id), () => { if (!p.pripnute.delete(r.id)) p.pripnute.add(r.id); })),
    h('dl', {},
      riadokUdaj('Hodnotenie', r.hodnotenie !== undefined && cislo(r.hodnotenie)),
      riadokUdaj('Výroba', r.krajiny?.map(nazovKrajiny).join(', ')),
      riadokUdaj('V zoznamoch', vZoznamoch.join(', ')),
      riadokUdaj('Dĺžka', `${trvanie(minuty(r))}${rek ? rek.typ === 'reklamy' ? `, film asi ${trvanie(minuty(r) - rek.minuty)}, zvyšok sú reklamy` : rek.typ === 'strih' ? `, film je asi o ${rek.minuty} min dlhší, môže byť skrátený` : ', bez reklám' : ''}`),
      riadokUdaj('Dá sa pozerať', ([[r.nazivo, 'nazivo', 'naživo'], [r.premiera, 'premiera', 'premiéra'], [repriza(r), 'repriza', 'repríza'], [r.titulky, 'titulky', 's titulkami'], [r.audiokomentar, 'komentar-pre-nevidiacich', 's audiokomentárom']] as const)
        .filter(([ano]) => ano).map(([, i, n]) => h('span', { class: 'znakRelacie' }, ikona(i), n))),
      !!r.ludia?.length && h('div', {}, h('dt', {}, 'Účinkujú'), h('dd', {}, r.ludia.slice(0, 8).map((m, i) => [i > 0 && ', ', h('button', { class: 'odkaz', onclick: () => { d.close(); hladaj(m); } }, m)])))),
    ine.length > 0 && h('div', { class: 'ine' }, h('h3', {}, r.druh === 'serial' ? 'Ďalšie vysielania' : 'Nestíhaš? Ide aj inokedy'),
      h('ul', {}, ine.map((x) => h('li', {}, `${denSlovom(x.od)} ${hhmm(x.od)}, ${nazovStanice(x.stanica)}`)))),
    titul && uzIslo.length > 0 && h('div', { class: 'ine' }, h('h3', {}, `Za posledný mesiac už išlo ${uzIslo.length}×`),
      h('ul', {}, uzIslo.slice(0, 4).map((x) => h('li', {}, `${denSlovom(x.od)} ${hhmm(x.od)}, ${nazovStanice(x.stanica)}`)))),
    titul && h('details', {}, nadpisPrepojenia,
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

/** Posledný otvorený zoznam staníc, iba kým je stránka otvorená: názvy a adresa programu z prvého riadka. */
const otvoreny = { zoznam: [] as StanicaM3u[], adresa: '' };

/** Zapne iba stanice, ktoré divák naozaj má. Zo zoznamu sa prečítajú len názvy, adresy vysielania nie. */
function zapniPodlaM3u(text: string): string {
  Object.assign(otvoreny, { zoznam: citajM3u(text), adresa: adresaProgramuM3u(text) });
  return zapniStanice(otvoreny.zoznam);
}
function zapniStanice(zoznam: StanicaM3u[]): string {
  if (!zoznam.length) throw new Error('V zozname nie sú žiadne stanice.');
  if (!p.zdroj.vlastny) throw new Error('Najprv otvor súbor s programom, potom zoznam staníc.');
  const { mame, dospeli, bezProgramu } = stanicePodlaM3u(p.surovy.stanice, zoznam);
  if (!mame.size) throw new Error('Stanice zo zoznamu sa v programe nenašli.');
  for (const s of p.surovy.stanice) volby.upravy[s.id] = { ...volby.upravy[s.id], vypnuta: !mame.has(s.id) && !volby.oblubene.includes(s.id) };
  uloz(); pripravProgram();
  return [`Zapnuté sú stanice z tvojho zoznamu: ${mame.size}.`, dospeli.size && `Stanice pre dospelých ostali vypnuté: ${dospeli.size}.`, bezProgramu.length && `Bez programu: ${bezProgramu.slice(0, 5).join(', ')}${bezProgramu.length > 5 ? ` a ďalšie (${bezProgramu.length - 5})` : ''}.`].filter(Boolean).join(' ');
}

export async function nacitajEpg(s: Blob, meno: string, priebeh: (t: string) => void, naPozadi = false): Promise<string> {
  priebeh('Čítam súbor…');
  const text = await textSuboru(s, meno);
  if (/^\s*#EXTM3U/.test(text.slice(0, 200)) || /\.m3u8?$/i.test(meno)) return zapniPodlaM3u(text);
  const v = await citajXmltv(text, { od: polnocDna(-DNI_ARCHIVU), do: polnocDna(10), priebeh: (k) => priebeh(`Čítam program… ${Math.round(k * 100)} %`) });
  if (!v.program.relacie.length) throw new Error('V súbore nie je program na najbližšie dni ani za posledný mesiac.');
  const ibaMinule = !p.zdroj.vlastny && !v.program.relacie.some((r) => r.do > p.teraz);
  zabudniUkazkove();
  if (/<tv[^>]*generator-info-name="Vecernica"/.test(text.slice(0, 600))) for (const st of v.program.stanice) if (volby.upravy[st.id]?.posun) volby.upravy[st.id].posun = 0; // posun je už v časoch
  // Keď sa program obnovil sám, divákovi sa nesmie pod rukami prehodiť deň ani výber.
  if (!naPozadi) { p.den = 0; p.pripnute.clear(); p.vynechane.clear(); }
  await prijmiProgram({ ...v.program, stanice: kratkeNazvy(v.program.stanice) }, meno);
  // Známe sú iba stanice z našich končín. Súbor bez nich by inak ostal prázdny.
  const nezname = !p.vsetky.length && p.surovy.stanice.every((st) => volby.upravy[st.id]?.vypnuta === undefined);
  if (nezname) {
    for (const st of p.surovy.stanice.slice(0, 200)) volby.upravy[st.id] = { ...volby.upravy[st.id], vypnuta: false };
    uloz(); pripravProgram();
  }
  const minule = [...p.dniData.keys()].filter((d) => d < 0);
  if (!naPozadi && ibaMinule && minule.length) p.den = Math.max(...minule);
  return nezname ? 'Program je načítaný. Stanice nepoznáme, preto sú zapnuté všetky; vybrať si ich môžeš nižšie.' : 'Program je načítaný.';
}

const sklonujDni = (n: number) => `${n} ${n === 1 ? 'deň' : n > 1 && n < 5 ? 'dni' : 'dní'}`;
const SKUPINY: [Poradie, string][] = [[1, 'Slovensko a Česko'], [2, 'Poľsko a Maďarsko'], [3, 'Vybrané zahraničné'], [4, 'Ostatné']];

export function mojeEpg(zmena: Zmena): void {
  const stavText = h('p', { class: 'stav', role: 'status' });
  const tabulka = h('div', { class: 'stanice' });
  const udaje = h('p', { class: 'pozn' });
  const hladanie = h('input', { id: 'epg-hladaj', type: 'search', placeholder: 'Nájsť stanicu', 'aria-label': 'Nájsť stanicu' });
  const subor = h('input', { id: 'epg-subor', type: 'file', accept: '.xml,.xmltv,.gz,.m3u,.m3u8' });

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
    vymen(stavText, p.zdroj.nazov === NAZOV_STRANOK ? `Program sa berie sám zo stránok ${nazvyZdrojov()}: ${n} staníc, v archíve ${sklonujDni(ulozene.size)}. Raz za deň sa obnoví.${nazvyMlciacich() && ` Dnes sa nepodarilo načítať: ${nazvyMlciacich()}.`}` : p.zdroj.vlastny ? `${p.zdroj.nazov === NAZOV_MOJE ? 'Program' : 'Tvoj program'} ${p.zdroj.nazov}: zapnutých ${n} z ${spolu} staníc, ${p.vsetkyRelacie.length.toLocaleString('sk-SK')} relácií, z minulosti ${sklonujDni([...p.dniData.keys()].filter((d) => d < 0).length)}.` : `Teraz beží ukážkový program s vymyslenými stanicami (${spolu}).`);
    const k = pokrytie(p.surovy.relacie);
    vymen(udaje, p.zdroj.vlastny && p.zdroj.nazov !== NAZOV_STRANOK && k.titulov > 0 && [`Z ${k.titulov.toLocaleString('sk-SK')} filmov a seriálov má tvoj program pri ${k.zaner} % žáner, pri ${k.rok} % rok, pri ${k.krajina} % krajinu výroby a pri ${k.hodnotenie} % hodnotenie.`, k.krajina < 50 || k.hodnotenie < 50 ? ' Chýbajúce doplnia tvoje zoznamy z Histry.' : '']);
    const q = hladkaj(hladanie.value).trim();
    const otvorene = new Map([...tabulka.querySelectorAll('details')].map((x) => [x.dataset.poradie, x.open]));
    const zamerane = document.activeElement?.id ?? '';
    const poradie = new Map(p.vsetky.map((s, i) => [s.id, i]));
    vymen(tabulka, SKUPINY.map(([por, nazov]) => {
      const z = p.surovy.stanice.filter((s) => s.poradie === por && (!q || hladkaj(`${s.nazov} ${s.id} ${volby.upravy[s.id]?.nazov ?? ''}`).includes(q)))
        .sort((a, b) => (poradie.get(a.id) ?? 1e6) - (poradie.get(b.id) ?? 1e6));
      if (!z.length) return null;
      const zapnute = z.filter((s) => !vypnuta(s.id, s.poradie)).length;
      return h('details', { open: !!q || (otvorene.get(String(por)) ?? por === 1), 'data-poradie': por }, h('summary', {}, nazov, h('small', {}, ` zapnuté ${zapnute} z ${z.length}`)),
        por === 4 && h('p', { class: 'pozn' }, 'Stanice, ktoré Večernica nepozná. Zapni si tie, ktoré pozeráš.'),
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

  const stahovanie = most.mojEpg && stahovanieEpg({ zmena: () => { zmena(); kresli(); }, priebeh: (t) => vymen(stavText, t), adresaZoZnamu: () => otvoreny.adresa, poNacitani: async () => {
    if (most.mojEpg?.stanice) otvoreny.zoznam = citajM3u(await most.mojeStanice());
    return otvoreny.zoznam.length ? zapniStanice(otvoreny.zoznam) : '';
  } });
  const otvor = async (f: Blob, meno: string) => {
    try { const sprava = await nacitajEpg(f, meno, (t) => vymen(stavText, t)); zmena(); kresli(); oznam(sprava); } catch (e) { kresli(); oznam((e as Error).message || 'Súbor sa nedal prečítať.'); }
    stahovanie?.kresli(); // zoznam M3U mohol priniesť adresu programu
  };
  subor.addEventListener('change', () => { const f = subor.files?.[0]; if (f) void otvor(f, f.name); });
  hladanie.addEventListener('input', kresli);
  const zapamataj = h('input', { type: 'checkbox', id: 'epg-pamataj', checked: volby.archiv, onchange: async () => {
    volby.archiv = zapamataj.checked; uloz();
    if (!volby.archiv) { await trezor.zmaz(); ulozene.clear(); } else if (p.zdroj.vlastny) await ulozProgram();
  } });

  const d = okno('epg', 'Moje súkromné EPG', h('h2', {}, 'Moje súkromné EPG'),
    h('p', {}, mameStranky() ? 'Bez nastavenia vidíš program, ktorý stanice zverejňujú samy. Ak máš vlastný program od poskytovateľa, pridaj si ho tu, ostane iba v tomto zariadení.' : 'Súbor sa číta iba v tomto zariadení a nikam sa neposiela. Z neho si vyskladáš vlastný zoznam staníc.'),
    h('div', { class: 'vklad' }, h('label', { for: 'epg-subor', class: 'tl hlavne' }, 'Otvoriť program (XMLTV)'), subor, h('span', {}, 'alebo ho sem pretiahni')),
    h('p', { class: 'pozn' }, 'Rovnako otvoríš aj svoj zoznam staníc (M3U): zapnú sa iba stanice, ktoré naozaj máš. Prečítajú sa z neho len názvy, adresy vysielania s menom a heslom nie.'),
    stahovanie?.prvok,
    most.epg.length > 0 && h('div', { class: 'volba' }, most.epg.map((n) => h('button', { class: 'tl', onclick: async () => { try { await otvor(await most.subor(n), n); } catch { oznam('Súbor sa nedal načítať.'); } } }, n))),
    stavText, udaje,
    h('div', { class: 'volba' },
      h('button', { class: 'tl', onclick: () => ulozSubor('moje-epg.xml', pisXmltv({ stanice: p.vsetky, relacie: p.vsetkyRelacie }), 'application/xml') }, 'Uložiť môj zoznam ako XMLTV'),
      h('button', { class: 'tl', onclick: async (e: Event) => {
        const b = e.currentTarget as HTMLElement;
        if (p.zdroj.vlastny && b.dataset.iste !== '1') { b.dataset.iste = '1'; vymen(b, 'Naozaj vymazať aj archív?'); return; }
        await trezor.zmaz(); ulozene.clear(); volby.upravy = {}; uloz(); p.surovy = ukazka(p.teraz); p.zdroj = { nazov: 'ukážka', vlastny: false }; p.den = 0; volby.doplnene = []; uloz(); pripravProgram(); zmena(); kresli(); oznam('Program aj archív sú vymazané.'); if (most.stranky.length) location.reload(); } }, most.stranky.length ? 'Vymazať program aj archív' : 'Vymazať a vrátiť ukážku')),
    h('label', { class: 'pamataj' }, zapamataj, 'Uchovať program a archív, iba v tomto zariadení'),
    hladanie, tabulka);
  d.addEventListener('dragover', (e) => { e.preventDefault(); d.classList.add('nad'); });
  d.addEventListener('dragleave', () => d.classList.remove('nad'));
  d.addEventListener('drop', (e) => { e.preventDefault(); d.classList.remove('nad'); const f = e.dataTransfer?.files[0]; if (f) void otvor(f, f.name); });
  kresli();
}

/** Kalendár: posledný mesiac a najbližšie dni na jednej obrazovke, starší deň cez dátum. */
export function kalendarDni(vyber: (den: number) => void): void {
  const posledny = Math.max(0, ...p.dniData.keys());
  const prvy = -DNI_ARCHIVU - ((new Date(polnocDna(-DNI_ARCHIVU)).getDay() + 6) % 7);
  const bunky: HTMLElement[] = [];
  for (let d = prvy; d <= posledny || bunky.length % 7; d++) {
    const t = new Date(polnocDna(d) + 43_200_000);
    const n = p.dniData.get(d) ?? 0;
    bunky.push(h('button', { class: 'denKal', disabled: n < 1 && !(d < 0 && mameStranky()), 'aria-current': d === 0 ? 'date' : undefined, 'aria-pressed': String(d === p.den),
      'aria-label': `${t.toLocaleDateString('sk-SK', { weekday: 'long', day: 'numeric', month: 'long' })}${n ? '' : ', bez programu'}`, onclick: () => { k.close(); vyber(d); } },
      String(t.getDate()), (t.getDate() === 1 || d === prvy) && h('small', {}, t.toLocaleDateString('sk-SK', { month: 'short' }))));
  }
  const starsi = h('input', { id: 'starsi-den', type: 'date', min: '2010-01-01', max: klucDna(polnocDna(prvy - 1) + 43_200_000), onchange: () => {
    const [r, m, d] = starsi.value.split('-').map(Number);
    if (!starsi.checkValidity() || !d) return;
    k.close(); vyber(Math.round((new Date(r, m - 1, d, 12).getTime() - polnocDna(0) - 43_200_000) / 86_400_000));
  } });
  const minule = ulozene.size;
  const k = okno('kalendar', 'Kalendár programu', h('h2', {}, 'Kalendár programu'),
    h('p', {}, minule ? `V archíve je ${sklonujDni(minule)}. Každý deň pribudne ďalší a nič sa nemaže.` : mameStranky() ? 'Starší program sa načíta, keď naň ťukneš.' : 'Archív sa začína plniť dnes. Staršie dni pridáš otvorením súboru, ktorý ich obsahuje.'),
    h('div', { class: 'kalendar' }, ['Po', 'Ut', 'St', 'Št', 'Pi', 'So', 'Ne'].map((x) => h('span', { 'aria-hidden': 'true' }, x)), bunky),
    (mameStranky() || minule > DNI_ARCHIVU) && h('p', { class: 'volba' }, h('label', { for: 'starsi-den' }, 'Ešte starší deň'), starsi));
}

/** Prepínač zoznamov z Histry je v Nastaveniach aj v okne Histra. */
export function prepinacZoznamov(zmena: Zmena): HTMLElement {
  const v = h('input', { type: 'checkbox', id: 'histra-zapnute', checked: volby.zoznamyHistry, onchange: () => { prepniZoznamyHistry(v.checked); zmena(); } });
  return h('label', { class: 'pamataj' }, v, nastavenie('zoznamyHistry').nazov);
}

export function vzhlad(pouzi: () => void): void {
  const prekresli = () => document.dispatchEvent(new Event('prekresli'));
  const skupina = (kluc: 'zaciatok' | 'meniny' | 'chcemDoHistry' | 'tema' | 'svetlo' | 'tv' | 'vyniknut' | 'pismo' | 'farby') => h('fieldset', {}, h('legend', {}, nastavenie(kluc).nazov), h('div', { class: 'volba' }, nastavenie(kluc).moznosti!.map(({ hodnota: id, nazov: n }) =>
    h('label', { class: 'prep', 'data-tema': kluc === 'tema' ? id : undefined }, h('input', { type: 'radio', name: kluc, value: id, checked: volby[kluc] === id, onchange: () => { (volby as Record<string, unknown>)[kluc] = id; uloz(); pouzi(); pouziTelevizor(); if (kluc === 'vyniknut' || kluc === 'meniny' || kluc === 'tema') prekresli(); } }), kluc === 'tema' && h('i', {}), n))));
  const zaskrtni = (kluc: 'plagaty' | 'plagatyPrehlad' | 'kresby' | 'spolocneStanice' | 'spolocneTituly') => h('label', { class: 'pamataj' }, h('input', { type: 'checkbox', id: kluc, checked: volby[kluc], onchange: (e: Event) => { volby[kluc] = (e.target as HTMLInputElement).checked; uloz(); prekresli(); } }), nastavenie(kluc).nazov);
  const pozn = (kluc: string) => h('p', { class: 'pozn' }, nastavenie(kluc).popis);
  const n = okno('vzhlad', 'Nastavenia', h('h2', {}, 'Nastavenia'),
    TEST ? testovaciRezim() : h('fieldset', {}, h('legend', {}, 'Odkiaľ sa berie program'), h('div', { class: 'volba' }, h('button', { class: 'tl', onclick: () => { n.close(); mojeEpg(() => document.dispatchEvent(new Event('prekresli'))); } }, aplikacia ? 'Vlastné EPG, M3U alebo Xtream Codes' : 'Vlastné EPG alebo M3U'))),
    skupina('zaciatok'), skupina('meniny'),
    most.pocasie && h('fieldset', {}, h('legend', {}, 'Počasie'), h('div', { class: 'volba' }, volby.miesto.nazov && h('span', {}, volby.miesto.nazov), h('button', { class: 'tl', onclick: () => { n.close(); vyberMiesto(); } }, volby.miesto.nazov ? 'Zmeniť alebo vypnúť' : 'Vybrať obec'))),
    skupina('vyniknut'),
    pozn('vyniknut'), zaskrtni('plagaty'), zaskrtni('plagatyPrehlad'), zaskrtni('kresby'),
    skupina('pismo'),
    skupina('farby'),
    skupina('tema'), skupina('svetlo'), pozn('svetlo'),
    skupina('tv'), pozn('tv'),
    !TEST && h('fieldset', {}, h('legend', {}, 'Histra'), aplikacia && pripojenieHistry(), prepinacZoznamov(() => document.dispatchEvent(new Event('prekresli'))),
      pozn('zoznamyHistry')),
    aplikacia && !TEST && [skupina('chcemDoHistry'), pozn('chcemDoHistry')],
    most.vyber && h('fieldset', {}, h('legend', {}, 'Relácie na stiahnutie'), h('p', {}, 'Čo označíš na stiahnutie, uloží sa ako súbor do tohto priečinka a vezme si to odtiaľ program, ktorý relácie sťahuje.'), priecinokVyberu(), zaskrtni('spolocneStanice'), pozn('spolocneStanice'), zaskrtni('spolocneTituly'), pozn('spolocneTituly'),
      chybaTitulov && h('p', { class: 'pozn' }, `Stav titulov z druhého programu sa nedá prečítať. ${chybaTitulov}`)),
    most.vymena && viacPocitacov(),
    most.vymena && !TEST && testovaciRezim(),
    aplikacia && nastavAktualizacii(),
    !TEST && zalohaVolby(() => { n.close(); pouzi(); pouziTelevizor(); prekresli(); }),
    h('button', { class: 'tl', onclick: oProgrameOkno }, 'O programe a licenciách'));
}

function oProgrameOkno(): void {
  okno('o-programe', 'O programe', h('div', { class: `titulny ${triedaObrazu(p.teraz)}` }), h('h2', {}, 'Večernica'),
    h('p', {}, 'Copyright 2026 tarzanislav. Program je šírený pod licenciou Apache License 2.0, bez záruky.'),
    h('p', {}, 'Písma Sofia Sans, Copyright 2019 The Sofia Sans Project Authors, Grenze Gotisch, Copyright 2020 The Grenze Gotisch Project Authors, Cinzel, Copyright 2020 The Cinzel Project Authors, a EB Garamond, Copyright 2017 The EB Garamond Project Authors, licencia SIL Open Font License 1.1. Celý text je na začiatku súboru programu.'),
    h('p', {}, 'Kresby, ikony a obrazy vznikli podľa zadania autora s pomocou nástroja umelej inteligencie.'),
    h('p', {}, 'Meniny a sviatky: slovenská a česká Wikipédia, licencia CC BY-SA 4.0.', most.pocasie && ' Počasie: Open-Meteo.com, licencia CC BY 4.0. Obce: Wikidata, CC0.'),
    most.stranky.length > 0 && h('p', {}, `Program staníc pochádza z verejných stránok ${nazvyZdrojov()} a patrí im. Číta sa priamo v tomto počítači a nikam sa neposiela.`),
    h('p', { class: 'pozn' }, 'Program nie je spojený so stanicami ani s databázami titulov, na ktoré odkazuje.'));
}
