// SPDX-License-Identifier: Apache-2.0
import type { Poradie, Stanica } from '../../../03-data/schema/program.ts';
import katalog from '../../../03-data/stanice.json' with { type: 'json' };
import pripravene from '../../../03-data/stanice-pripravene.json' with { type: 'json' };
import { hladkaj } from '../hladanie/text.ts';

/**
 * Zaradenie staníc podľa predvolenej priority: najprv Slovensko a Česko,
 * potom Poľsko a Maďarsko, potom vybrané zahraničné, ostatné sú vypnuté.
 * Stanica sa hľadá v zozname podľa názvu, až potom podľa id. Krajina z id
 * rozhoduje medzi rovnakými názvami (RTL je maďarské aj nemecké).
 */

/** Význam stanice, ktorá nie je v katalógu. Je za všetkými známymi. */
const NEZNAMY_VYZNAM = 900;

/** Záznam v katalógu staníc `03-data/stanice.json`. Pravidlá sú v `03-data/STANICE.md`. */
export interface ZaznamStanice {
  /** trvalé označenie, nikdy sa nemení ani nepoužije pre inú stanicu */
  id: string;
  nazov: string;
  /** Domovská krajina. Chýba pri medzinárodných staniciach s miestnou verziou. */
  krajina?: string;
  /** hlavný jazyk; chýba, keď ich je viac alebo nie je istý */
  jazyk?: string;
  poradie: Poradie;
  /** Krajiny, pri ktorých názov ešte označuje tú istú stanicu. */
  plati: string[];
  aliasy?: string[];
  /** Názvy, ktoré platia iba vtedy, keď je známa domovská krajina. */
  aliasyDoma?: string[];
  /** Id v XMLTV alebo v zozname staníc, ktoré sa nedá odvodiť z názvu. */
  tvgId?: string[];
  /** anténa: sieť.transport.služba, desiatkovo */
  dvb?: string[];
  zaniknuta?: boolean;
}

/** Slová za názvom, ktoré hovoria len o kvalite obrazu. */
const KVALITA = /^(hd|sd|fhd|uhd|4k|8k|full|fullhd|hevc|h26[45]|(1080|720|576)[pi]|50fps)$/;
/** Všeobecné slová, ktoré sa smú vynechať, ak sa stanica inak nenájde. */
const VSEOBECNE = /^(tv|televizia|televize|televizio|channel)$/;
const KRAJINY = 'sk|cz|pl|hu|de|at|uk|gb|usa|us';
/** Dvojpísmenové koncovky id, ktoré nie sú krajina. */
const BEZ_KRAJINY = /^(tv|eu|hd|sd)$/;

const kod = (k: string): string => {
  const v = k.toLowerCase();
  return v === 'uk' ? 'GB' : v === 'usa' ? 'US' : v === 'cs' ? 'CZ' : v.toUpperCase();
};
const jeKrajina = (s: string) => new RegExp(`^(${KRAJINY})$`).test(s);

/** Slová názvu malými písmenami bez diakritiky, „+“ je slovo plus. */
const naSlova = (t: string) => hladkaj(t).replace(/\+/g, ' plus ').split(/[^a-z0-9]+/).filter(Boolean);

interface Zaznam { id: string; poradie: Poradie; krajina?: string; vyznam: number; zaniknuta?: boolean }
/** Katalóg pripravený na hľadanie. */
export interface Katalog {
  podlaNazvu: Map<string, { doma: boolean; plati: string[]; z: Zaznam }[]>;
  podlaTvg: Map<string, Zaznam>;
  podlaDvb: Map<string, Zaznam>;
  /** id → ďalšie názvy; pri známej stanici platia aj tie, ktoré inak potrebujú krajinu */
  dalsieNazvy: Map<string, string[]>;
}

export function pripravKatalog(stanice: ZaznamStanice[]): Katalog {
  const k: Katalog = { podlaNazvu: new Map(), podlaTvg: new Map(), podlaDvb: new Map(), dalsieNazvy: new Map() };
  const vyznam = new Map(stanice.map((s, i) => [s.id, i]));
  // Zaniknutá stanica je posledná, aby jej názov mohla prevziať nová.
  for (const s of [...stanice.filter((x) => !x.zaniknuta), ...stanice.filter((x) => x.zaniknuta)]) {
    const z: Zaznam = { id: s.id, poradie: s.poradie, vyznam: vyznam.get(s.id)!, ...(s.krajina ? { krajina: s.krajina } : {}), ...(s.zaniknuta ? { zaniknuta: true } : {}) };
    const mena = [...[s.nazov, ...(s.aliasy ?? [])].map((n) => [n, false] as const), ...(s.aliasyDoma ?? []).map((n) => [n, true] as const)];
    for (const [nazov, doma] of mena) {
      const kluc = naSlova(nazov).join(''), v = k.podlaNazvu.get(kluc), nove = { doma, plati: s.plati, z };
      if (v) v.push(nove); else k.podlaNazvu.set(kluc, [nove]);
    }
    const dalsie = [...(s.aliasy ?? []), ...(s.aliasyDoma ?? [])];
    if (dalsie.length) k.dalsieNazvy.set(s.id, dalsie);
    for (const t of s.tvgId ?? []) if (!k.podlaTvg.has(t.toLowerCase())) k.podlaTvg.set(t.toLowerCase(), z);
    for (const d of s.dvb ?? []) if (!k.podlaDvb.has(d)) k.podlaDvb.set(d, z);
  }
  return k;
}
const KATALOG = pripravKatalog(katalog.stanice as unknown as ZaznamStanice[]);
/**
 * Stanice, ktoré vieme zaradiť, trvalé označenie však ešte nedostanú. Programy, ktoré si vymieňajú
 * Môj TV program, ho musia začať používať naraz, inak by jeden druhému stanicu zmazal.
 */
const PRIPRAVENE = pripravKatalog(pripravene.stanice as unknown as ZaznamStanice[]);
/** Pripravená stanica ide hneď za tú, ku ktorej patrí. */
const VYZNAM_PRIPRAVENYCH = new Map(pripravene.stanice.map((s, i) => [s.id, katalog.stanice.findIndex((x) => x.id === s.za) + (i + 1) / 1000]));

/** Verejný názov stanice s trvalým označením, aj s časovým posunom. Neznáme označenie nemá názov. */
export function nazovZKatalogu(id: string): string | undefined {
  const [, zaklad, posun] = /^(.*?)(?:\.plus(\d+))?$/.exec(id)!, nazov = NAZVY.get(zaklad);
  return nazov && posun ? `${nazov} +${posun}` : nazov;
}
const NAZVY = new Map(katalog.stanice.map((s) => [s.id, s.nazov]));

/** Ako inak ľudia volajú známu stanicu: „Dajto“, „Barrandov“. */
export const dalsieNazvy = (id: string, kde: Katalog = KATALOG): string[] => kde.dalsieNazvy.get(id) ?? [];

/** Nájde stanicu, ktorej názov aj krajina sedia. Presná krajina má prednosť. */
function najdi(kde: Katalog, kluc: string, krajina?: string): Zaznam | undefined {
  // „Prima“ na Slovensku je Prima SK, „AMC“ v Maďarsku je AMC HU
  const miestna = krajina && kde.podlaNazvu.get(kluc + krajina.toLowerCase())?.find((x) => x.z.krajina === krajina);
  if (miestna) return miestna.z;
  let najlepsi: Zaznam | undefined;
  for (const { doma, plati, z } of kde.podlaNazvu.get(kluc) ?? []) {
    if (doma && z.krajina !== krajina) continue;
    if (krajina && z.krajina === krajina) return z;
    if (!najlepsi && (!krajina || plati.includes(krajina))) najlepsi = z;
  }
  return najlepsi;
}

/** Skrátený názov platí, keď ním začína názov jedinej stanice. */
const NAJKRATSI_SKRATENY = 10;
function skrateny(kde: Katalog, kluc: string, krajina?: string): Zaznam | undefined {
  if (kluc.length < NAJKRATSI_SKRATENY) return undefined;
  const v = new Map<string, Zaznam>();
  for (const [k, z] of kde.podlaNazvu) if (k.startsWith(kluc)) for (const x of z) if (!x.doma && !x.z.zaniknuta && (!krajina || x.plati.includes(krajina))) v.set(x.z.id, x.z);
  return v.size === 1 ? [...v.values()][0] : undefined;
}

function krajinaZId(id: string): string | undefined {
  // „JOJ.sk“, „JOJ.sk@HD“
  const koncovka = id.match(/\.([a-z]{2})(?:@.*)?$/i)?.[1];
  if (koncovka && !BEZ_KRAJINY.test(koncovka.toLowerCase())) return kod(koncovka);
  const zaciatok = id.match(new RegExp(`^\\s*(${KRAJINY})[:|]`, 'i')) ?? id.match(new RegExp(`\\[(${KRAJINY})\\]`, 'i'));
  return zaciatok ? kod(zaciatok[1]) : undefined;
}

/** Rozdelí názov na slová samotnej stanice a krajinu, ak je v názve uvedená. */
function rozdelNazov(nazov: string): { slova: string[]; krajina?: string } {
  let krajina: string | undefined;
  let n = nazov.normalize('NFC');
  // „SK: “, „CZ|“, „[SK] “, „CZ/SK | “, „|HU| “
  const predpona = new RegExp(`^\\s*[\\[(|]?\\s*(${KRAJINY})(?:\\s*/\\s*(?:${KRAJINY}))?\\s*[\\])|:▎┃•-]+\\s*`, 'i');
  for (let m = n.match(predpona); m && m[0].length < n.length; m = n.match(predpona)) {
    krajina ??= kod(m[1]);
    n = n.slice(m[0].length);
  }
  n = n.replace(new RegExp(`[\\[(]\\s*(${KRAJINY})\\s*[\\])]`, 'gi'), (_, k: string) => { krajina ??= kod(k); return ' '; });
  const s = naSlova(n.replace(POSUN, ' '));
  while (s.length > 1 && KVALITA.test(s[s.length - 1])) s.pop();
  return { slova: s, krajina };
}

function vZozname(kde: Katalog, slova: string[], krajina?: string): { z?: Zaznam; krajina?: string; kluc?: string } {
  let s = slova;
  let k = krajina;
  let z = najdi(kde, s.join(''), k);
  if (z) return { z, krajina: k, kluc: s.join('') };
  // „AXN CZ“, „HBO CZ/SK“, „SK JOJ“
  while (s.length > 1 && jeKrajina(s[s.length - 1])) { k = krajina ?? kod(s[s.length - 1]); s = s.slice(0, -1); }
  if (s.length > 1 && jeKrajina(s[0])) { k ??= kod(s[0]); s = s.slice(1); }
  while (s.length > 1 && KVALITA.test(s[s.length - 1])) s = s.slice(0, -1);
  z = najdi(kde, s.join(''), k);
  if (z) return { z, krajina: k, kluc: s.join('') };
  // „TV JOJ“, „Prima televize“; z „TV 24“ by ostalo príliš málo
  const jadro = s.filter((x) => !VSEOBECNE.test(x));
  if (jadro.length < s.length && jadro.join('').length >= 3) z = najdi(kde, jadro.join(''), k);
  // „Cartoon Net“: dodávatelia dlhé názvy skracujú
  z ??= skrateny(kde, s.join(''), k);
  return { z, krajina: k, kluc: jadro.join('') };
}

/** Neznáma stanica známej značky („Filmbox+ Emotion“) patrí tam, kde jej sestry. Označenie nedostane. */
export function poradieZnacky(nazov: string, kde: Katalog = KATALOG): Poradie | undefined {
  const { slova } = rozdelNazov(nazov);
  for (let n = slova.length - 1; n > 0; n--) {
    const kluc = slova.slice(0, n).join('');
    if (kluc.length < 4 || (n === 1 && kluc.length < 6)) return undefined;
    const z = kde.podlaNazvu.get(kluc)?.find((x) => !x.doma)?.z;
    if (z) return z.poradie;
  }
  return undefined;
}

/** „Markíza HD“ je pre diváka Markíza. Prípona ostane iba tam, kde by dve stanice mali rovnaký názov. */
export function kratkeNazvy(stanice: Stanica[]): Stanica[] {
  const bez = (n: string) => n.replace(/(?:\s+(?:full ?hd|fhd|uhd|hd|sd|4k))+$/i, '').trim() || n;
  const pocet = new Map<string, number>();
  for (const s of stanice) { const n = bez(s.nazov).toLowerCase(); pocet.set(n, (pocet.get(n) ?? 0) + 1); }
  return stanice.map((s) => { const n = bez(s.nazov); return n !== s.nazov && pocet.get(n.toLowerCase()) === 1 ? { ...s, nazov: n } : s; });
}

/** Časový posun v názve: „JOJ +1“, „JOJ+1 HD“, „Nova +2h“. Plus tesne za názvom býva jeho súčasťou, preto tam iba +1. */
const POSUN = /\s\+\s?(\d{1,2})\s?h?(?=\s|$)|\+(1)(?!\d)/i;
const posunNazvu = (nazov: string): number => { const m = POSUN.exec(nazov); return m ? Number(m[1] ?? m[2]) : 0; };

/** Čo o stanici vie jej dodávateľ. Číslo v jeho zozname sa neberie, je iba dočasné. */
export interface HladanaStanica {
  nazov: string;
  tvgId?: string;
  dvb?: string;
  /** krajina celého zoznamu alebo skupiny, ak ju dodávateľ uvádza */
  krajina?: string;
}
export interface RozpoznanaStanica { id: string; podla: 'tvgId' | 'dvb' | 'nazov' }

function hladaj(s: HladanaStanica, kde: Katalog): { z?: Zaznam; krajina?: string; podla?: RozpoznanaStanica['podla']; nejasne?: boolean } {
  const tvgId = s.tvgId ?? '', zNazvu = rozdelNazov(s.nazov);
  const v = vZozname(kde, zNazvu.slova, krajinaZId(tvgId) ?? zNazvu.krajina ?? s.krajina);
  const rovnomenne = v.kluc ? (kde.podlaNazvu.get(v.kluc) ?? []).map((x) => x.z) : [];
  // číselné id nič nehovorí o názve
  const holeId = tvgId.replace(/\.[a-z]{2}(?:@.*)?$/i, '').replace(/@.*$/, '');
  const zId = kde.podlaTvg.get(tvgId.toLowerCase()) ?? (/[a-z]/i.test(holeId) ? vZozname(kde, rozdelNazov(holeId).slova, v.krajina).z : undefined);
  const zDvb = s.dvb ? kde.podlaDvb.get(s.dvb) : undefined;
  // Názov vidí divák, preto pri spore platí on. Rovnomenné stanice rozlíši id alebo anténa.
  const sedi = (x?: Zaznam) => x && (!v.z || v.z.id === x.id || (!v.krajina && rovnomenne.some((y) => y.id === x.id)));
  if (sedi(zId)) return { z: zId, krajina: v.krajina, podla: 'tvgId' };
  if (sedi(zDvb)) return { z: zDvb, krajina: v.krajina, podla: 'dvb' };
  const nejasne = !v.krajina && new Set(rovnomenne.filter((x) => !x.zaniknuta).map((x) => x.id)).size > 1;
  return { z: v.z, krajina: v.krajina, podla: 'nazov', nejasne };
}

/** Trvalé označenie stanice podľa katalógu, alebo nič, keď ju nepoznáme alebo názov patrí viacerým staniciam. */
export function rozpoznajStanicu(s: HladanaStanica, kde: Katalog = KATALOG): RozpoznanaStanica | undefined {
  const { z, podla, nejasne } = hladaj(s, kde), posun = posunNazvu(s.nazov);
  return z && podla && !nejasne ? { id: posun ? `${z.id}.plus${posun}` : z.id, podla } : undefined;
}

/** Tvar trvalého označenia: krajina, bodka, skrátený názov a prípadný časový posun. */
export const jeIdStanice = (x: unknown): x is string => typeof x === 'string' && /^[a-z]{2}\.[a-z0-9]+(?:\.plus[1-9]\d?)?$/.test(x);

/** Rovnaká stanica má v každom zdroji rovnaký kľúč, aj keď sa volá trochu inak alebo má iné id. */
export function rovnakaStanica(id: string, nazov: string): string {
  const posun = posunNazvu(nazov);
  return rozpoznajStanicu({ nazov, tvgId: id })?.id ?? rozdelNazov(nazov).slova.join('') + (posun ? `plus${posun}` : '');
}

/** Zaradí stanicu podľa názvu a id. Menší význam znamená dôležitejšiu stanicu. */
export function zaradStanicu(id: string, nazov: string): { poradie: Poradie; krajina?: string; vyznam: number; idStanice?: string } {
  const v = hladaj({ nazov, tvgId: id }, KATALOG);
  const c = v.z ? undefined : hladaj({ nazov, tvgId: id }, PRIPRAVENE);
  if (c?.z && !c.nejasne) return { poradie: c.z.poradie, vyznam: VYZNAM_PRIPRAVENYCH.get(c.z.id)!, ...(c.z.krajina ? { krajina: c.z.krajina } : {}) };
  const krajina = v.z?.krajina ?? v.krajina;
  const poradie: Poradie = v.z ? v.z.poradie
    : krajina === 'SK' || krajina === 'CZ' ? 1
      : krajina === 'PL' || krajina === 'HU' ? 2 : 4;
  const idStanice = rozpoznajStanicu({ nazov, tvgId: id })?.id;
  return { poradie, vyznam: v.z ? v.z.vyznam : NEZNAMY_VYZNAM, ...(krajina ? { krajina } : {}), ...(idStanice ? { idStanice } : {}) };
}

/**
 * Zoradí stanice podľa poradia (aj keď ho divák zmenil), významu a názvu.
 * Vstup nemení.
 */
export function zoradStanice(s: Stanica[]): Stanica[] {
  return s
    .map((stanica) => ({
      stanica,
      vyznam: zaradStanicu(stanica.id, stanica.nazov).vyznam,
      // čísla doplnené nulami, aby Šport 2 bol pred Šport 10
      kluc: hladkaj(stanica.nazov).replace(/\d+/g, (d) => d.padStart(6, '0')),
    }))
    .sort((a, b) =>
      a.stanica.poradie - b.stanica.poradie
      || a.vyznam - b.vyznam
      || (a.kluc < b.kluc ? -1 : a.kluc > b.kluc ? 1 : 0)
      || (a.stanica.id < b.stanica.id ? -1 : a.stanica.id > b.stanica.id ? 1 : 0))
    .map((x) => x.stanica);
}
