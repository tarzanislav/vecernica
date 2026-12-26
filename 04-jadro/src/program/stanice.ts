// SPDX-License-Identifier: Apache-2.0
import type { Poradie, Stanica } from '../../../03-data/schema/program.ts';
import { hladkaj } from '../hladanie/text.ts';

/**
 * Zaradenie staníc podľa predvolenej priority: najprv Slovensko a Česko,
 * potom Poľsko a Maďarsko, potom vybrané zahraničné, ostatné sú vypnuté.
 * Stanica sa hľadá v zozname podľa názvu, až potom podľa id. Krajina z id
 * rozhoduje medzi rovnakými názvami (RTL je maďarské aj nemecké).
 */

/** Význam stanice, ktorá nie je v zozname. Je za všetkými známymi. */
const NEZNAMY_VYZNAM = 900;

interface Zaznam {
  poradie: Poradie;
  /** Domovská krajina. Chýba pri medzinárodných staniciach s miestnou verziou. */
  krajina?: string;
  vyznam: number;
}

interface Skupina {
  poradie: Poradie;
  krajina?: string;
  /** Význam prvej stanice v skupine. */
  od: number;
  /** Koncovky krajín, pri ktorých názov ešte označuje tú istú stanicu. */
  tiez: string[];
  /**
   * V poradí obľúbenosti, jedna stanica na položku: názov a za čiarami ďalšie názvy.
   * Názov s „@SK“ platí len vtedy, keď je táto krajina známa.
   */
  stanice: string[];
}

const ZOZNAM: Skupina[] = [
  {
    poradie: 1, krajina: 'SK', od: 0, tiez: ['CZ'],
    stanice: [
      'Jednotka|STV1|STV 1|STVR 1|RTVS 1|STVR Jednotka|RTVS Jednotka',
      'Dvojka|STV2|STV 2|STVR 2|RTVS 2|STVR Dvojka|RTVS Dvojka',
      'STVR 24|RTVS 24|24',
      'STVR Šport|RTVS Šport|Šport@SK',
      'Markíza',
      'Markíza Doma|Doma',
      'Markíza Dajto|Dajto',
      'Markíza Krimi',
      'Markíza Klasik',
      'JOJ',
      'JOJ Plus',
      'WAU|JOJ WAU',
      'JOJKO|JOJ JOJKO',
      'JOJ Šport|JOJ Šport 1',
      'JOJ Šport 2',
      'JOJ 24',
      'JOJ Svet',
      'JOJ Cinema',
      'ta3',
      'TV Lux|Lux@SK',
      'Prima SK',
      'Prima Krimi SK',
      'Senzi',
    ],
  },
  {
    poradie: 1, krajina: 'CZ', od: 100, tiez: ['SK'],
    stanice: [
      'ČT1', 'ČT2', 'ČT24', 'ČT sport|ČT4',
      'ČT :D|ČT Déčko|Déčko|ČT :D / ČT art|ČT Déčko / ČT art',
      'ČT art',
      'Nova', 'Nova Cinema', 'Nova Action', 'Nova Fun', 'Nova Lady', 'Nova Gold', 'Nova Krimi',
      'Nova Sport 1|Nova Sport', 'Nova Sport 2', 'Nova Sport 3', 'Nova Sport 4', 'Nova Sport 5', 'Nova Sport 6',
      'Prima|FTV Prima', 'Prima COOL|Cool@CZ', 'Prima MAX', 'Prima KRIMI', 'Prima LOVE',
      'Prima ZOOM', 'Prima STAR', 'Prima SHOW', 'Prima SPORT',
      'CNN Prima News|CNN Prima',
      'TV Barrandov|Barrandov', 'Kino Barrandov|Barrandov Kino', 'Barrandov Krimi|Krimi Barrandov',
      'Televize Seznam|Seznam|Seznam.cz TV',
      'Óčko', 'Óčko Star', 'Šlágr|Šlágr Originál|Šlágr Muzika', 'TV Noe|Noe', 'JOJ Family',
      'CS Film', 'CS Mystery', 'CS History', 'CS Horror', 'Warner TV', 'TraLaLa',
    ],
  },
  {
    // medzinárodné stanice, ktoré majú slovenskú alebo českú verziu
    poradie: 1, od: 200, tiez: ['SK', 'CZ'],
    stanice: [
      'HBO|HBO 1', 'HBO 2', 'HBO 3', 'Cinemax|Cinemax 1', 'Cinemax 2',
      'AXN', 'AXN White', 'AXN Black', 'AMC', 'FilmBox', 'Film+', 'Film Europe',
      'Canal+ Action', 'Canal+ Sport',
      'Discovery Channel|Discovery', 'National Geographic|Nat Geo', 'Nat Geo Wild|National Geographic Wild',
      'History|History Channel', 'Viasat Explore', 'Viasat History', 'Viasat Nature', 'Spektrum',
      'Animal Planet', 'TLC', 'CBS Reality', 'Eurosport 1|Eurosport', 'Eurosport 2',
      'Sport 1', 'Sport 2', 'Arena Sport|Arena Sport 1',
      'Disney Channel|Disney', 'Cartoon Network', 'Nickelodeon', 'Nick Jr|Nick Junior',
      'Minimax', 'JimJam', 'MTV',
    ],
  },
  {
    poradie: 2, krajina: 'PL', od: 0, tiez: ['SK', 'CZ'],
    stanice: [
      'TVP1|TVP 1 Polska', 'TVP2', 'TVN', 'Polsat', 'TVN 7', 'TV4', 'TV Puls|Puls',
      'TVP Kultura', 'TVP Sport', 'TVP Info', 'TVN24',
    ],
  },
  {
    poradie: 2, krajina: 'HU', od: 100, tiez: ['SK', 'CZ'],
    stanice: [
      'M1', 'M2', 'M4 Sport|M4', 'M5', 'Duna', 'Duna World', 'RTL|RTL Klub', 'RTL Kettő|RTL II@HU|RTL 2@HU',
      'TV2', 'SuperTV2', 'Cool|RTL Cool', 'Film4', 'AMC HU', 'Hír TV',
    ],
  },
  ...([
    ['DE', 0, ['Das Erste|ARD|Das Erste ARD|ARD Das Erste', 'ZDF', 'RTL@DE|RTL Television', 'Sat.1', 'ProSieben|Pro 7', 'VOX', '3sat', 'arte', 'KiKA']],
    ['AT', 20, ['ORF 1', 'ORF 2']],
    ['GB', 30, ['BBC News|BBC World News', 'BBC One|BBC 1']],
    ['US', 40, ['CNN International', 'CNN']],
    ['GB', 50, ['Sky News']],
    ['US', 60, ['Bloomberg|Bloomberg Europe', 'CNBC|CNBC Europe']],
    ['FR', 70, ['Euronews']],
    ['DE', 80, ['DW|Deutsche Welle|DW English']],
  ] as [string, number, string[]][]).map(([krajina, od, stanice]): Skupina => ({
    poradie: 3, krajina, od, stanice,
    tiez: ['SK', 'CZ', 'DE', 'AT', 'CH', 'GB', 'US', 'FR'],
  })),
];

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

const PODLA_KLUCA = new Map<string, { len?: string; tiez: string[]; z: Zaznam }[]>();
for (const s of ZOZNAM) s.stanice.forEach((riadok, i) => {
  for (const meno of riadok.split('|')) {
    const [nazov, len] = meno.split('@');
    const kluc = naSlova(nazov).join('');
    const z: Zaznam = { poradie: s.poradie, vyznam: s.od + i };
    if (s.krajina) z.krajina = s.krajina;
    const v = PODLA_KLUCA.get(kluc);
    const nove = { len, tiez: s.tiez, z };
    if (v) v.push(nove); else PODLA_KLUCA.set(kluc, [nove]);
  }
});

/** Nájde stanicu, ktorej názov aj krajina sedia. Presná krajina má prednosť. */
function najdi(kluc: string, krajina?: string): Zaznam | undefined {
  if (krajina === 'SK' || krajina === 'HU') {
    // „Prima“ na Slovensku je Prima SK, „AMC“ v Maďarsku je AMC HU
    const miestna = PODLA_KLUCA.get(kluc + krajina.toLowerCase());
    if (miestna) return miestna[0].z;
  }
  let najlepsi: Zaznam | undefined;
  for (const { len, tiez, z } of PODLA_KLUCA.get(kluc) ?? []) {
    if (len && len !== krajina) continue;
    if (krajina && z.krajina === krajina) return z;
    if (!najlepsi && (!krajina || tiez.includes(krajina))) najlepsi = z;
  }
  return najlepsi;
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
  const s = naSlova(n.replace(/\+1(?!\d)/g, ' '));
  while (s.length > 1 && KVALITA.test(s[s.length - 1])) s.pop();
  return { slova: s, krajina };
}

function vZozname(slova: string[], krajina?: string): { z?: Zaznam; krajina?: string } {
  let s = slova;
  let k = krajina;
  let z = najdi(s.join(''), k);
  if (z) return { z, krajina: k };
  // „AXN CZ“, „HBO CZ/SK“, „SK JOJ“
  while (s.length > 1 && jeKrajina(s[s.length - 1])) { k = krajina ?? kod(s[s.length - 1]); s = s.slice(0, -1); }
  if (s.length > 1 && jeKrajina(s[0])) { k ??= kod(s[0]); s = s.slice(1); }
  while (s.length > 1 && KVALITA.test(s[s.length - 1])) s = s.slice(0, -1);
  z = najdi(s.join(''), k);
  if (z) return { z, krajina: k };
  // „TV JOJ“, „Prima televize“; z „TV 24“ by ostalo príliš málo
  const jadro = s.filter((x) => !VSEOBECNE.test(x));
  if (jadro.length < s.length && jadro.join('').length >= 3) z = najdi(jadro.join(''), k);
  return { z, krajina: k };
}

/** Zaradí stanicu podľa názvu a id. Menší význam znamená dôležitejšiu stanicu. */
export function zaradStanicu(id: string, nazov: string): { poradie: Poradie; krajina?: string; vyznam: number } {
  const zNazvu = rozdelNazov(nazov);
  const krajinaId = krajinaZId(id);
  let v = vZozname(zNazvu.slova, krajinaId ?? zNazvu.krajina);
  if (!v.z) {
    const holeId = id.replace(/\.[a-z]{2}(?:@.*)?$/i, '').replace(/@.*$/, '');
    // číselné id nič nehovorí o názve
    if (/[a-z]/i.test(holeId)) {
      const zId = vZozname(rozdelNazov(holeId).slova, v.krajina);
      if (zId.z) v = zId;
    }
  }
  const krajina = v.z?.krajina ?? v.krajina;
  const poradie: Poradie = v.z ? v.z.poradie
    : krajina === 'SK' || krajina === 'CZ' ? 1
      : krajina === 'PL' || krajina === 'HU' ? 2 : 4;
  const vyznam = v.z ? v.z.vyznam : NEZNAMY_VYZNAM;
  return krajina ? { poradie, krajina, vyznam } : { poradie, vyznam };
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
