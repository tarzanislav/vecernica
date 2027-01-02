// SPDX-License-Identifier: Apache-2.0
import type { Stanica } from '../../../03-data/schema/program.ts';
import { kmen, prazdnyFilter } from './filter.ts';
import type { Filter, Priznak } from './filter.ts';
import { DRUHY, ZANRE } from './slovnik.ts';
import { hladkaj } from './text.ts';
import { dalsieNazvy } from '../program/stanice.ts';
import type { Katalog } from '../program/stanice.ts';

/**
 * Požiadavka napísaná bežnou vetou po slovensky alebo po česky:
 * „krimi po 20:00 nad 8, bez hororu“. Rozpoznané časti sa vrátia ako štítky
 * s pozíciou v texte, takže sa dajú jednotlivo zrušiť. Čomu nerozumieme,
 * hľadá sa v názvoch, opisoch a menách. Iný jazyk = iný modul, ktorý naplní
 * ten istý Filter.
 */
/** den = štítok menuje deň alebo dátum */
export interface Stitok { popis: string; od: number; do: number; den?: true }
/** Slovo s významom, ktoré sa použiť nedalo; divák to má vidieť, nie zistiť z výsledku. */
export interface Nevyuzite { slovo: string; od: number; do: number }
export interface Rozbor { filter: Filter; stitky: Stitok[]; nevyuzite: Nevyuzite[]; prazdny: boolean }
export interface Pomoc {
  /** názvy relácií v programe (cez hladkaj); viacslovný názov má prednosť pred významom slov */
  nazvy?: Set<string>;
  teraz?: number;
  /** odkiaľ sa berú ďalšie názvy staníc; bez neho katalóg jadra */
  katalog?: Katalog;
}

const VYPLN = '\u0001';
const PRAZDNE = new Set(('a aj alebo ale ani by ci co com cez chcem daj do i ide idu ist iny ine je ako nez kde kto len ma mam mi na nejake nejaky nejaka nejaku nebo nech nieco neco ' +
  'niekde o od po pozriet pozeranie pre prosim program programe pusti relacia relacie rok roku rokov hodin hodiny hodinu minut s so si su sa tam to u ukaz uz v ve vo vidiet z ze zo za ' +
  'ktory ktora ktore zacina zacinaju konci davaju davaji dava bezi stanici stanica stanice stanic kanal kanali este jeste jsem som ' +
  'zaner zanru hodnotenie hodnotenim hodnoteny hodnotene hodnoceny body bodov bodmi imdb tmdb csfd televizii tv tele beziace vysielane bude budu iba dnes neskoro nic asi zhruba priblizne cca').split(' '));
/** Z vynechaných slov tie, ktoré niečo znamenajú. Keď ostanú samy, povieme to. */
const VYZNAMOVE = new Set('rok roku rokov hodin hodiny hodinu hodine minut hodnotenie hodnotenim hodnoteny hodnotene hodnoceny body bodov bodmi zaner zanru dnes neskoro nic'.split(' '));

const PRIZNAKY: { id: Priznak; popis: string; vzor: RegExp; opak?: boolean }[] = [
  { id: 'nevidene', popis: 'Nevidené', vzor: /\b(co (?:som|jsem) (?:este |jeste )?nevidel\w*|nevidel\w*|neviden\w*)\b/g },
  { id: 'chcem', popis: 'Chcem vidieť', vzor: /\b(chcem vidiet|chci videt|watchlist\w*|z mojho zoznamu|moj zoznam)\b/g },
  { id: 'nevidene', popis: 'Už videné', opak: true, vzor: /\b(?:co (?:som|jsem) )?(?:uz )?(?:viden[eay]\w*|videl\w*)\b/g },
  { id: 'premiera', popis: 'Premiéra', vzor: /\b(premier\w*|novink\w*)\b/g },
  { id: 'nazivo', popis: 'Naživo', vzor: /\b(nazivo|na zivo|zive|zivy prenos|live|priamy prenos|primy prenos)\b/g },
  { id: 'povodne', popis: 'V pôvodnom znení', vzor: /\b(?:v |ve |s )?(?:povodn\w*|puvodni\w*|originaln\w*) znen\w*\b|\bv originali?[elu]?\b/g },
  { id: 'titulky', popis: 'S titulkami', vzor: /\b(titulk\w*)\b/g },
  { id: 'audiokomentar', popis: 'S audiokomentárom', vzor: /\b(audiokoment\w*|pre nevidiacich)\b/g },
  { id: 'oblubene', popis: 'Obľúbené stanice', vzor: /\b(oblubene( stanice)?|moje stanice)\b/g },
];

/** Jednotlivé športy: hľadajú sa v názve a opise športových prenosov. */
const SPORTY: [RegExp, string[]][] = [
  [/^(futbal|fotbal)\w*$/, ['futbal', 'fotbal', 'football', 'soccer']], [/^hokej\w*$/, ['hokej', 'hockey']],
  [/^tenis\w*$/, ['tenis', 'tennis']], [/^cykl(o|istik\w*|istick\w*)$/, ['cykl']], [/^biatlon\w*$/, ['biatlon']],
  [/^(lyzovan\w*|lyze)$/, ['lyz']], [/^basketbal\w*$/, ['basketbal']], [/^(hadzan\w*|hazen\w*)$/, ['hadzan', 'hazen']],
];

/** Žánre, ktoré hovoria viac než druh: „rozprávka“ je presnejšie než „pre deti“. */
const PRESNEJSIE = new Set(['priroda', 'rozpravka', 'umenie', 'cestopis', 'veda', 'biografia']);
const VYROBA: [string, string, string][] = [
  ['ceskoslovensk', 'CS', 'Československá výroba'], ['slovensk', 'SK', 'Slovenská výroba'], ['cesk', 'CZ', 'Česká výroba'], ['americk', 'US', 'Americká výroba'],
  ['britsk', 'GB', 'Britská výroba'], ['francuzsk', 'FR', 'Francúzska výroba'], ['francouzsk', 'FR', 'Francúzska výroba'], ['nemeck', 'DE', 'Nemecká výroba'],
  ['taliansk', 'IT', 'Talianska výroba'], ['italsk', 'IT', 'Talianska výroba'], ['polsk', 'PL', 'Poľská výroba'], ['madarsk', 'HU', 'Maďarská výroba'],
];

const HODINY: Record<string, number> = {
  jednej: 1, druhej: 2, tretej: 3, stvrtej: 4, piatej: 5, siestej: 6, siedmej: 7, osmej: 8, deviatej: 9, desiatej: 10, jedenastej: 11, dvanastej: 12,
  jedne: 1, druhe: 2, treti: 3, ctvrte: 4, pate: 5, seste: 6, sedme: 7, osme: 8, devate: 9, desate: 10, jedenacte: 11, dvanacte: 12,
};
/** Prvý pád sa používa v „štvrť na osem“. */
const HODINY4: Record<string, number> = {
  jednu: 1, dve: 2, tri: 3, styri: 4, pat: 5, sest: 6, sedem: 7, osem: 8, devat: 9, desat: 10, jedenast: 11, dvanast: 12,
  ctyri: 4, pet: 5, sedm: 7, osm: 8, deset: 10, jedenact: 11, dvanact: 12,
};
const MESIACE = ['januar', 'februar', 'mar(?:ec|ca|ci)', 'april', 'maj', 'jun', 'jul', 'august', 'septemb', 'oktob', 'novemb', 'decemb'];
const MESICE = ['led(?:en|na)', 'unor', 'brez(?:en|na)', 'dub(?:en|na)', 'kvet(?:en|na)', 'cerv(?:en|na)', 'cerven(?:ec|ce)', 'srp(?:en|na)', 'zari', 'rij(?:en|na)', 'listopad', 'prosin'];
/** Dni, ktoré si ľudia pamätajú menom; dátumy sú v kalendári stále. */
const SVIATKY: [RegExp, [number, number][], string][] = [
  [/\b(?:na )?(?:stedry|stedreho) (?:den|dna|vecer|vecera)\b/g, [[24, 12]], 'Štedrý deň'],
  [/\b(?:na|cez|o) (?:vianoce|vianociach|vanoce|vanocich)\b/g, [[24, 12], [25, 12], [26, 12]], 'Vianoce'],
  [/\bna silvestra\b/g, [[31, 12]], 'Silvester'],
  [/\bna nov(?:y|eho) rok\w*\b/g, [[1, 1]], 'Nový rok'],
  [/\bna (?:troch|tri) (?:kralov|krale)\b/g, [[6, 1]], 'Traja králi'],
];
const DESATROCIA: Record<string, number> = {
  devatdesiat: 90, osemdesiat: 80, sedemdesiat: 70, sestdesiat: 60, patdesiat: 50, devadesat: 90, osmdesat: 80, sedmdesat: 70, sedesat: 60, padesat: 50,
};
const DNI: [RegExp, number[], string][] = [
  [/pondel\w+/, [1], 'Pondelok'], [/utor(?:ok|ka|ku)|uter\w+/, [2], 'Utorok'], [/stred(?:a|u|y|e)/, [3], 'Streda'],
  [/stvrt(?:ok|ku|ka)|ctvrt(?:ek|ku)/, [4], 'Štvrtok'], [/piat(?:ok|ku|ka)|pat(?:ek|ku)/, [5], 'Piatok'],
  [/sobot\w+/, [6], 'Sobota'], [/nedel\w+/, [0], 'Nedeľa'], [/vikend\w*/, [6, 0], 'Víkend'],
];

const pis = (min: number) => `${Math.floor(min / 60) % 24}:${String(min % 60).padStart(2, '0')}`;
const desatinne = (n: number) => n.toLocaleString('sk-SK');
const doVzoru = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** „na televízii X“, „na kanáli X“ */
const DRUHOVE = '(?:(?:tv|televiz\\p{L}*|stanic\\p{L}*|kanal\\p{L}*|program\\p{L}*) )?';
/** Vzor názvu stanice aj s pádovými koncovkami. Stavia sa raz, nie pri každom písmene. */
const VZORY_STANIC = new Map<string, { presny: RegExp; sklonovany: RegExp; vZozname: RegExp }>();
function vzoryStanice(meno: string) {
  let v = VZORY_STANIC.get(meno);
  if (!v) {
    const tvary = sklonovane(meno);
    v = {
      presny: new RegExp(`(?<![\\p{L}\\d])((?:na|z|zo) )?(${spoj(meno.split(' ').map(sCislom))})(?![\\p{L}\\d])`, 'gu'),
      sklonovany: new RegExp(`(?<![\\p{L}\\d])((?:na|okrem|krome) ${DRUHOVE})(${tvary})(?![\\p{L}\\d])`, 'gu'),
      vZozname: new RegExp(`(?<![\\p{L}\\d])(?:na )?${tvary}(?![\\p{L}\\d])`, 'gu'),
    };
    if (VZORY_STANIC.size > 3000) VZORY_STANIC.clear();
    VZORY_STANIC.set(meno, v);
  }
  return v;
}
/** Medzera pred číslom nerozhoduje: „čt 1“ je ČT1, „joj24“ je JOJ 24. */
const spoj = (slova: string[]) => slova.reduce((a, b) => a + (/^\d/.test(b) ? ' *' : ' +') + b);
const sCislom = (slovo: string) => doVzoru(slovo).replace(/([a-z])(?=\d)/g, '$1 ?');
function sklonovane(meno: string): string {
  return spoj(meno.split(' ').map((s) => {
    if (s.length === 3 && /^[a-z]+$/.test(s)) return `${s}(?:k(?:a|e|y|u|ou))?`; // JOJ → na Jojke
    if (s.length < 4 || /\d/.test(s)) return sCislom(s);
    const zaklad = doVzoru(s.slice(0, -1));
    // Jojko → na Jojku, „na Jojke“ je od slova Jojka; kino → na kine
    if (s.endsWith('ko')) return `${zaklad}(?:[oau]|om)`;
    return /[aeiouy]$/.test(s) ? `${zaklad}(?:[aeiouy]|ou|om|ej|eho|ej)` : `${doVzoru(s)}(?:om|[aeiuy])?`;
  }));
}

const menoStanice = (nazov: string) => hladkaj(nazov).trim().replace(/\s+/g, ' ');

export function rozober(text: string, stanice: Stanica[] = [], pomoc: Pomoc = {}): Rozbor {
  text = text.normalize('NFC'); // pozície štítkov platia pre text v tomto tvare
  const f = prazdnyFilter();
  const stitky: (Stitok & { zapor?: number })[] = [];
  let t = hladkaj(text);
  const povodny = t;

  // ---- zápor: „bez hororu, krimi a drámy“ platí pre celý zoznam
  const SL = '[\\p{L}\\d][\\p{L}\\d-]*';
  const SPOJKA = '(?:a|ani|alebo|nebo|ci)';
  const zapory: { od: number; do: number; slova: number }[] = [];
  for (const m of povodny.matchAll(new RegExp(
    `(?<![\\p{L}\\d])(?:bez|okrem|krome|nie|ne|nic|nechcem|nechci|ziadn\\p{L}*|zadn\\p{L}*)\\s+(?:(?:je|na|v|vo|ve|s|so|se|o|z|zo|ze|od|pre|pro)\\s+)*(${SL}(?:(?:\\s*,\\s*${SL})*\\s+${SPOJKA}\\s+(?:na\\s+)?${SL})*)`, 'gu'))) {
    zapory.push({ od: m.index, do: m.index + m[0].length, slova: m.index + m[0].length - m[1].length });
  }
  const BEZ_ZAPORU = { od: -1, do: -1, slova: -1 };
  const zaporNa = (od: number) => { const i = zapory.findIndex((z) => od < z.do && od >= z.od); return i < 0 ? undefined : i; };

  /** Zakryje časť textu, aby sa nečítala dvakrát. */
  const zakry = (od: number, dlzka: number) => { t = t.slice(0, od) + VYPLN.repeat(dlzka) + t.slice(od + dlzka); };
  const pocetDni = () => (f.dni?.length ?? 0) + (f.dniTyzdna?.length ?? 0);
  const vezmi = (vzor: RegExp, spracuj: (m: RegExpMatchArray, zapor: boolean) => string | null, moznyZapor = false) => {
    for (const m of [...t.matchAll(vzor)]) {
      const od = m.index!;
      const zapor = moznyZapor ? zaporNa(od + m[0].search(/\S+$/)) : undefined;
      const dni = pocetDni();
      const popis = spracuj(m, zapor !== undefined);
      if (popis === null) continue;
      if (popis) stitky.push({ popis: zapor === undefined ? popis : `bez: ${popis}`, od, do: od + m[0].length, zapor, ...(pocetDni() > dni && { den: true as const }) });
      zakry(od, m[0].length);
    }
  };

  // ---- celé názvy: viacslovný názov relácie alebo stanice nie je opis
  if (pomoc.nazvy?.size) {
    const sl = [...t.matchAll(/[\p{L}\d]+/gu)];
    for (let i = 0; i < sl.length; i++) for (let n = Math.min(7, sl.length - i); n >= 2; n--) {
      const od = sl[i].index, doo = sl[i + n - 1].index + sl[i + n - 1][0].length;
      const usek = t.slice(od, doo).replace(/[^\p{L}\d]+/gu, ' ');
      if (!pomoc.nazvy.has(usek) || t.slice(od, doo).includes(VYPLN)) continue;
      let zapor = zaporNa(od);
      // „Nie je čas zomrieť“ je názov, nie zápor
      if (zapor !== undefined && zapory[zapor].od >= od) { zapory[zapor] = BEZ_ZAPORU; zapor = undefined; }
      if (zapor === undefined) f.text.push([usek]); else f.bezTextu.push(usek);
      stitky.push({ popis: `${zapor === undefined ? '' : 'bez: '}„${text.slice(od, doo)}“`, od, do: doo, zapor });
      zakry(od, doo - od);
      i += n - 1;
      break;
    }
  }
  const jeBezneSlovo = (s: string) => [...DRUHY, ...ZANRE].some((d) => d.vzor.test(s)) || PRAZDNE.has(s);
  /** Konce už nájdených staníc: po „na Jednotke alebo“ nasleduje ďalšia stanica. */
  const konceStanic = new Set<number>();
  const vlastneMena = new Set(stanice.map((s) => menoStanice(s.nazov)));
  /** Názov stanice a jej ďalšie názvy z katalógu. Dlhší má prednosť, pri rovnakých vlastný názov. */
  const zoradene = stanice.flatMap((s) => {
    const meno = menoStanice(s.nazov);
    const dalsie = [...(s.idStanice ? dalsieNazvy(s.idStanice, pomoc.katalog) : []), s.nazov.replace(/^(?:tv|telev[ií]zia|televize) (?=\S{3})/i, '')].map((nazov) => ({ s, nazov, meno: menoStanice(nazov), dalsi: true }));
    return [{ s, nazov: s.nazov, meno, dalsi: false }, ...dalsie.filter((x, i) => !vlastneMena.has(x.meno) && dalsie.findIndex((y) => y.meno === x.meno) === i)];
  }).filter((x) => x.meno.length >= 2).sort((a, b) => b.meno.length - a.meno.length || Number(a.dalsi) - Number(b.dalsi));
  const hladajStanice = (viacslovne: boolean) => {
    // Stanica, ktorej začiatok vo vete vôbec nie je, sa ani neskúša.
    const ich = zoradene.filter((x) => x.meno.includes(' ') === viacslovne && t.includes(/^[a-z]{0,3}/.exec(x.meno)![0]));
    const pridaj = (s: Stanica) => (m: RegExpMatchArray, zapor: boolean) => { (zapor ? f.bezStanic : f.stanice).push(s.id); konceStanic.add(m.index! + m[0].length); return s.nazov; };
    const napisane = (m: RegExpMatchArray) => { const koniec = m.index! + m[0].length; return text.slice(koniec - m[2].length, koniec); };
    for (const { s, nazov, meno, dalsi } of ich) {
      const vzory = vzoryStanice(meno), bezne = jeBezneSlovo(meno);
      // Presný názov stačí sám; krátke alebo bežné slovo potrebuje „na“, skloňovaný tvar tiež.
      const isty = !bezne && (meno.length >= 4 || /\d/.test(meno) || (meno.length === 3 && nazov === nazov.toUpperCase()));
      if (isty) {
        vezmi(vzory.presny, (m, zapor) => {
          const n = napisane(m);
          // „nová komédia“ nie je stanica Nova: diakritika navyše znamená iné slovo
          if (!m[1] && n.toLowerCase() !== nazov.toLowerCase() && hladkaj(n) !== n.toLowerCase()) return null;
          // „film doma“ nie je Markíza Doma: jednoslovný ďalší názov bez „na“ platí, len keď je napísaný ako meno
          if (!m[1] && dalsi && /^[a-z]+$/.test(meno) && (n !== nazov || !/\p{L}/u.test(povodny.slice(0, m.index!)))) return null;
          return pridaj(s)(m, zapor);
        }, true);
      }
      // „niečo na šport“ nie je kanál Šport
      vezmi(vzory.sklonovany, (m, zapor) => (dalsi && bezne && !/ \p{L}/u.test(m[1]) && !/^\p{Lu}/u.test(napisane(m)) ? null : pridaj(s)(m, zapor)), true);
      // „bez Markízy“: za názvom už nenasleduje slovo, ktoré by z neho robilo prídavné meno („bez novej komédie“)
      vezmi(vzory.vZozname, (m, zapor) => (zapor && !(dalsi && bezne) && /^\s*(?:$|[,.;\u0001]|(?:a|ani|alebo|nebo|ci)\s)/.test(t.slice(m.index! + m[0].length)) ? pridaj(s)(m, zapor) : null), true);
    }
    // „na Jednotke, Dvojke alebo JOJ“: ďalšie stanice v zozname už predložku nemajú
    for (let naslo = konceStanic.size > 0; naslo;) {
      naslo = false;
      for (const { s, meno, dalsi } of ich) vezmi(vzoryStanice(meno).vZozname, (m, zapor) => {
        const spoj = /\u0001(?:\s*,\s*|\s+(?:a|aj|alebo|nebo|ci|ani)\s+)$/.exec(t.slice(0, m.index!));
        if (!spoj || !konceStanic.has(spoj.index + 1) || (dalsi && jeBezneSlovo(meno))) return null;
        naslo = true;
        return pridaj(s)(m, zapor);
      }, true);
    }
  };
  hladajStanice(true);

  // ---- dni a dátumy
  const dnesok = new Date(pomoc.teraz ?? Date.now()).setHours(12, 0, 0, 0);
  const denVTyzdni = (new Date(dnesok).getDay() + 6) % 7; // pondelok = 0
  const oDni = (...n: number[]) => { f.dni = [...new Set([...(f.dni ?? []), ...n])].sort((a, b) => a - b); };
  const rad = (od: number, doo: number) => Array.from({ length: doo - od + 1 }, (_, i) => od + i);
  /** Najbližší taký dátum k dnešku ako posun v dňoch. */
  const posunDatumu = (d: number, mes: number, rok?: number): number | null => {
    if (d < 1 || d > 31 || mes < 1 || mes > 12) return null;
    const roky = rok ? [rok] : [-1, 0, 1].map((x) => new Date(dnesok).getFullYear() + x);
    const casy = roky.map((r) => new Date(r, mes - 1, d, 12)).filter((x) => x.getMonth() === mes - 1).map((x) => x.getTime()).sort((a, b) => Math.abs(a - dnesok) - Math.abs(b - dnesok));
    return casy.length ? Math.round((casy[0] - dnesok) / 86_400_000) : null;
  };
  vezmi(/\b(predvcerom|predvcirem|predevcirem)\b/g, () => { oDni(-2); return 'Predvčerom'; });
  vezmi(/\b(vcera|vcerajsi\w*)\b/g, () => { oDni(-1); return 'Včera'; });
  vezmi(/\bpred (?:(\d{1,2}) (?:dnami|dni|dny)|(tyzdnom|tydnem)|(\d) tyzdnami)\b/g, (m) => { const n = m[1] ? Number(m[1]) : m[2] ? 7 : Number(m[3]) * 7; oDni(-n); return `pred ${n} dňami`; });
  vezmi(/\b(?:za |cez )?(?:posledn\w* mesiac|mesiac dozadu|mesic zpet|posledn\w* mesic)\b/g, () => { oDni(...rad(-31, -1)); return 'Posledný mesiac'; });
  vezmi(/\b(?:za |cez )?(?:posledn\w* (?:tyzden|tyden)|(?:tyzden|tyden) (?:dozadu|zpet|spat))\b/g, () => { oDni(...rad(-7, -1)); return 'Posledný týždeň'; });
  vezmi(/\b(?:cez |v |ve )?(tento|tenhle|tomto|buduc\w*|pristi\w*|minul\w*) (?:tyzdn\w*|tyzden|tydn\w*|tyden)\b/g, (m) => {
    const kedy = /^t/.test(m[1]) ? 0 : /^minul/.test(m[1]) ? -7 : 7;
    oDni(...rad(kedy ? kedy - denVTyzdni : 0, kedy + 6 - denVTyzdni));
    return kedy === 0 ? 'Tento týždeň' : kedy < 0 ? 'Minulý týždeň' : 'Budúci týždeň';
  });
  for (const [vzor, dni, popis] of DNI) {
    const zensky = popis.endsWith('a') || popis === 'Nedeľa';
    vezmi(new RegExp(`\\b(?:(?:v|vo|ve|cez|o) )?(minul|buduc|pristi)\\w* (?:${vzor.source})\\b`, 'g'), (m) => {
      if (m[1] === 'minul') oDni(...dni.map((d) => (dni.length > 1 ? (d + 6) % 7 - 7 - denVTyzdni : -(((denVTyzdni - (d + 6) % 7 + 7) % 7) || 7))));
      else oDni(...dni.map((d) => 7 - denVTyzdni + (d + 6) % 7));
      return `${m[1] === 'minul' ? `minul${zensky ? 'á' : 'ý'}` : `budúc${zensky ? 'a' : 'i'}`} ${popis.toLowerCase()}`;
    });
  }
  vezmi(/(?<![\w:.])([0-3]?\d)\. ?([01]?\d)\.(?: ?(20\d{2}))?(?![\w:])/g, (m) => {
    const n = posunDatumu(Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : undefined);
    if (n === null) return null;
    oDni(n);
    return `${Number(m[1])}. ${Number(m[2])}.`;
  });
  for (const mena of [MESIACE, MESICE]) mena.forEach((mes, i) => vezmi(new RegExp(`(?<![\\w:.])([0-3]?\\d)\\.? (?:${mes})\\w*(?: (20\\d{2}))?\\b`, 'g'), (m) => {
    const n = posunDatumu(Number(m[1]), i + 1, m[2] ? Number(m[2]) : undefined);
    if (n === null) return null;
    oDni(n);
    return `${Number(m[1])}. ${i + 1}.`;
  }));
  for (const [vzor, datumy, popis] of SVIATKY) vezmi(vzor, () => { oDni(...datumy.map(([d, mes]) => posunDatumu(d, mes)!)); return popis; });

  // ---- krajina výroby a forma
  vezmi(/\b(slovensk|cesk)\w* (?:stanic|kanal|televiz)\w*\b/g, (m) => {
    const z = stanice.filter((x) => x.krajina === (m[1] === 'cesk' ? 'CZ' : 'SK'));
    if (!z.length) return null;
    f.stanice.push(...z.map((x) => x.id));
    return m[1] === 'cesk' ? 'České stanice' : 'Slovenské stanice';
  });
  for (const [vzor, kod, popis] of VYROBA) {
    vezmi(new RegExp(`\\b(?:(?:iba|len|jen|pouze) )?${vzor}(?:y|a|e|eho|ej|emu|ych|u|ou)(?: (?:produkci\\w*|tvorb\\w*|vyrob\\w*))?\\b(?! (?:stanic|kanal|dabing|titulk|televiz))`, 'g'), (_, zapor) => {
      if (zapor) return null;
      if (!f.krajiny.includes(kod)) f.krajiny.push(kod);
      return popis;
    }, true);
  }
  vezmi(/\b(?:iba|len|jen|pouze) (film|serial)\w*\b/g, (m) => { f.forma = m[1] as 'film' | 'serial'; return m[1] === 'film' ? 'Iba filmy' : 'Iba seriály'; });
  vezmi(/\bcelovecern\w*(?: film\w*)?\b/g, () => { f.forma = 'film'; f.dlzkaOd ??= 70; return 'Celovečerný film'; });

  // ---- dĺžka
  const TRVANIE = '(?:(\\d{1,3}(?:[.,]\\d)?) ?(min\\w*|hod(?!ine\\b|inou\\b)\\w*|h\\b)|(pol ?hodin\\w*|poldruha hodiny|jeden a pol hodiny|dv(?:e|och|ou) hodin\\w*|tr(?:i|och) hodin\\w*|hodin[ayu]))';
  const trvanie = (c?: string, jednotka?: string, slovo?: string) => {
    if (c) return Math.round(Number(c.replace(',', '.')) * (jednotka!.startsWith('min') ? 1 : 60));
    return /^pol ?hod/.test(slovo!) ? 30 : /^(poldruha|jeden a)/.test(slovo!) ? 90 : slovo!.startsWith('dv') ? 120 : slovo!.startsWith('tr') ? 180 : 60;
  };
  /** „do 22 hodín“ je čas na hodinách, nie dĺžka: taký dlhý program nie je. */
  const NAJDLHSIE = 300;
  vezmi(new RegExp(`\\b(?:najviac|maximalne|max\\.?|kratsi\\w*(?: ako| nez)?|menej ako|do) ${TRVANIE}(?![\\w:])`, 'g'), (m) => { const n = trvanie(m[1], m[2], m[3]); if (n > NAJDLHSIE) return null; f.dlzkaDo = n; return `najviac ${n} min`; });
  vezmi(new RegExp(`\\b(?:aspon|nad|minimalne|viac ako|dlhsi\\w*(?: ako| nez)?|delsi\\w*(?: nez)?) ${TRVANIE}(?![\\w:])`, 'g'), (m) => { f.dlzkaOd = trvanie(m[1], m[2], m[3]); return `aspoň ${f.dlzkaOd} min`; });
  vezmi(new RegExp(`\\b(?:o|za) ${TRVANIE}(?![\\w:])`, 'g'), (m) => { f.beziO = trvanie(m[1], m[2], m[3]); return `o ${f.beziO} min`; });
  vezmi(/\bpred (?:(\d{1,3}|dvom[ai]|dvema) (hodin|minut)ami|(pol ?hodin|hodin)ou)\b/g, (m) => {
    const n = m[3] ? (m[3] === 'hodin' ? 60 : 30) : (Number(m[1]) || 2) * (m[2] === 'hodin' ? 60 : 1);
    f.beziO = -n;
    return `pred ${n} min`;
  });
  /** „film na 2 hodiny“, „asi 90 minút“: s reklamami býva dlhší, preto pätina hore aj dole. */
  const okoloDlzky = (n: number) => {
    if (n < 10 || n > NAJDLHSIE) return null;
    f.dlzkaOd = Math.round(n * 0.8); f.dlzkaDo = Math.round(n * 1.2);
    return n % 60 ? `okolo ${n} min` : `okolo ${n / 60} h`;
  };
  vezmi(new RegExp(`\\b(?:(?:tak |asi |zhruba |priblizne )?na|okolo|kolem|asi|zhruba|priblizne|cca) ${TRVANIE}(?![\\w:])`, 'g'), (m) => (m[3] === 'hodiny' ? null : okoloDlzky(trvanie(m[1], m[2], m[3]))));
  vezmi(new RegExp(`(?<!\\b(?:od|po|pred|medzi|mezi|v|ve|o|az|a) )\\b(?!hodin[ayu])${TRVANIE}(?![\\w:])`, 'g'), (m) => okoloDlzky(trvanie(m[1], m[2], m[3])));
  vezmi(/\b(?:(\d{1,3})[ -]?(minutov|hodinov)|(polhodinov|hodinov|dvojhodinov|dvouhodinov|trojhodinov|trihodinov))[a-z]+\b/g, (m) => okoloDlzky(m[1] ? Number(m[1]) * (m[2] === 'minutov' ? 1 : 60) : m[3].startsWith('pol') ? 30 : m[3].startsWith('dv') ? 120 : m[3].startsWith('tr') ? 180 : 60));

  // ---- roky
  vezmi(/\b(?:do|od|nad|pre) \d{1,2} rok(?:ov|y|u)\b/g, () => ''); // vek divákov, nie rok výroby
  vezmi(new RegExp(`\\b(?:z )?((?:19|20)\\d0|\\d0|(?:${Object.keys(DESATROCIA).join('|')})\\w*)(?:\\.|-?t\\w+)? (?:rok(?:y|ov|och)|let\\w*)\\b`, 'g'), (m) => {
    const slovo = Object.keys(DESATROCIA).find((k) => m[1].startsWith(k));
    const n = slovo ? DESATROCIA[slovo] : Number(m[1]);
    const r = n >= 1900 ? n : n >= 30 ? 1900 + n : 2000 + n;
    f.rokOd = r; f.rokDo = r + 9;
    return `roky ${r}–${r + 9}`;
  });
  vezmi(/\b(starsi\w*|novsi\w*|mladsi\w*)(?: ako| nez)?(?: rok(?:u)?)? ((?:19|20)\d{2})(?![:.\d])/g, (m) => {
    const r = Number(m[2]);
    if (m[1].startsWith('star')) { f.rokDo = r - 1; return `pred rokom ${r}`; }
    f.rokOd = r + 1; return `po roku ${r}`;
  });
  vezmi(/\b(?:(pred|po|od|do|z|zo) )?(?:rok(?:u|om|em)? )?((?:19[1-9]|20[0-4])\d)(?![:.]?\d)/g, (m) => {
    const r = Number(m[2]);
    if (m[1] === 'pred') { f.rokDo = r - 1; return `pred rokom ${r}`; }
    if (m[1] === 'do') { f.rokDo = r; return `do roku ${r}`; }
    if (m[1] === 'od') { f.rokOd = r; return `od roku ${r}`; }
    if (m[1] === 'po') { f.rokOd = r + 1; return `po roku ${r}`; }
    f.rokOd = r; f.rokDo = r;
    return `rok ${r}`;
  });

  // ---- hodnotenie
  const VIAC = '(?:nad|aspon|minimalne|min\\.?|viac ako|vic nez|lepsi\\w* (?:ako|nez)|od|vyse)';
  const znamka = (x: string) => { const n = Number(x.replace(',', '.')); f.hodnotenieOd = n > 10 ? n / 10 : n; return `hodnotenie od ${desatinne(f.hodnotenieOd)}`; };
  vezmi(new RegExp(`\\b(?:(?:hodnoten\\w*|s hodnotenim) )?${VIAC} (\\d{1,2}(?:[.,]\\d)?) ?(?:%|percent\\w*|bod\\w*|\\*|/ ?10\\b)`, 'g'), (m) => znamka(m[1]));
  vezmi(new RegExp(`\\bhodnoten\\w* (?:${VIAC} )?(10|\\d(?:[.,]\\d)?)(?![\\d:.])`, 'g'), (m) => znamka(m[1]));
  vezmi(/\b(?:nad|aspon|minimalne|viac ako|vic nez|lepsi\w* (?:ako|nez)) (10|\d(?:[.,]\d)?)(?![\d:.])/g, (m) => znamka(m[1]));
  vezmi(/(?<![\w:.])(\d(?:[.,]\d)?) ?\/ ?10\b/g, (m) => znamka(m[1]));
  vezmi(/\b(?:naj|nej)lep(?:si\w*|e|sie)(?: (?:hodnoten|hodnocen)\w*)?\b|\b(?:dobr(?:y|a|e|u|ych|eho|ej)|kvalitn\w*)(?: (?:hodnoten|hodnocen)\w*)?\b/g, () => { f.hodnotenieOd ??= 7.5; return `hodnotenie od ${desatinne(f.hodnotenieOd)}`; });

  // ---- čas
  const rannaVeta = /\b(rano|rana|dopoludnia|dopoledne|doobeda)\b/.test(t);
  const ZLOMOK = '(?:pol|pul|(?:tri ?)?stvrte? na|(?:tri ?)?ctvrte? na)';
  const H = `(${ZLOMOK} (?:\\d{1,2}|${[...Object.keys(HODINY), ...Object.keys(HODINY4)].sort((a, b) => b.length - a.length).join('|')})|\\d{1,2}|${Object.keys(HODINY).join('|')})(?:[:.](\\d{2}))?(?:\\.? ?h(?:od\\w*)?\\b)?(?: (vecer|rano|poobede|popoludni|odpoledne|v noci))?`;
  /** „pol ôsmej“ = 7:30, „štvrť na osem“ = 7:15, „trištvrte na osem“ = 7:45; výsledok v minútach */
  const naMinuty = (h: string): { min: number; zlomok: boolean } => {
    const z = /^(?:(pol|pul)|(tri ?)?[sc]tvrte? na) (.+)$/.exec(h), slovo = z ? z[3] : h;
    return { min: (HODINY[slovo] ?? HODINY4[slovo] ?? Number(slovo)) * 60 - (!z ? 0 : z[1] ? 30 : z[2] ? 15 : 45), zlomok: !!z };
  };
  /** Hodina 5 až 11 bez spresnenia je v televíznom programe večerná: „po 8“ = po 20:00. */
  const cas = (h: string, m?: string, cast?: string): number | null => {
    const { min, zlomok } = naMinuty(h);
    const minut = Number(m ?? 0);
    if (min > 1440 || minut > 59) return null;
    const ranne = cast ? /^(rano|v noci)$/.test(cast) : rannaVeta || h.startsWith('0');
    const poobede = !ranne && min < 720 && (zlomok || (min >= 60 && (min >= 300 || (!!cast && cast !== 'v noci'))));
    const v = min + (poobede ? 720 : 0) + minut;
    return v < 300 ? v + 1440 : v;
  };
  const rozsah = (m: RegExpMatchArray) => {
    const od = cas(m[1], m[2], m[3]);
    if (od === null) return null;
    const { min } = naMinuty(m[4]);
    if (min > 1440) return null;
    const doo = [min, min + 720, min + 1440, min + 2160].filter((_, i) => i === 0 || min < 720 || i === 2).map((x) => x + Number(m[5] ?? 0)).find((x) => x > od);
    if (doo === undefined) return null;
    f.zacatOd = od; f.zacatDo = doo;
    return `začne ${pis(od)}–${pis(doo)}`;
  };
  vezmi(new RegExp(`\\b(?:medzi|mezi|od) ${H} ?(?:a|do|-|–) ?${H}(?![\\w:])`, 'g'), rozsah);
  vezmi(/\b(\d{1,2})[:.](\d{2})()? ?(?:-|–|do|az) ?(\d{1,2})[:.](\d{2})\b/g, rozsah);
  vezmi(/\bpred polnoc\w*/g, () => { f.zacatDo = 1440; return 'začne pred polnocou'; });
  vezmi(/\bdo polnoci\b/g, () => { f.skoncitDo = 1440; return 'skončí do polnoci'; });
  vezmi(/\bpo polnoci\b/g, () => { f.zacatOd = 1440; f.zacatDo = 1740; return 'Po polnoci'; });
  vezmi(new RegExp(`\\b(?:po|od) ${H}(?![\\w:])`, 'g'), (m) => { const c = cas(m[1], m[2], m[3]); if (c === null) return null; f.zacatOd = c; return `od ${pis(c)}`; });
  vezmi(new RegExp(`\\bpred ${H}(?![\\w:])`, 'g'), (m) => { const c = cas(m[1], m[2], m[3]); if (c === null) return null; f.zacatDo = c; return `začne pred ${pis(c)}`; });
  vezmi(new RegExp(`\\bdo ${H}(?![\\w:])`, 'g'), (m) => { const c = cas(m[1], m[2], m[3]); if (c === null) return null; f.skoncitDo = c; return `skončí do ${pis(c)}`; });
  const okoloCasu = (c: number | null, popis = c === null ? '' : `okolo ${pis(c)}`) => { if (c === null) return null; f.zacatOd = c - 30; f.zacatDo = c + 45; return popis; };
  vezmi(/\b(?:okolo|kolem) polnoc\w*/g, () => okoloCasu(1440, 'okolo polnoci'));
  vezmi(/\b(?:okolo|kolem) (?:obed\w*|poludni\w*|poledn\w*)|\bna (?:obed|poludnie|poledne)\b/g, () => okoloCasu(720, 'okolo poludnia'));
  vezmi(new RegExp(`\\b(?:(?:okolo|kolem)(?: o)?|(?:asi|zhruba|priblizne|cca) o) ${H}(?![\\w:])`, 'g'), (m) => okoloCasu(cas(m[1], m[2], m[3])));
  vezmi(new RegExp(`\\b((?:ide|bezi|davaju|davaji|dava|bude) )?(?:o|v|ve) ${H}(?![\\w:])`, 'g'), (m) => {
    const c = cas(m[2], m[3], m[4]);
    if (c === null) return null;
    if (m[1]) { f.beziV = c; return `beží o ${pis(c)}`; }
    return okoloCasu(c);
  });
  vezmi(/(?<![\w:.])([01]?\d|2[0-4])[:.]([0-5]\d)(?![\w:.])/g, (m) => okoloCasu(cas(m[1], m[2])));

  // ---- deň
  const presnyCas = f.zacatOd !== undefined || f.zacatDo !== undefined;
  const okno = (vzor: RegExp, popis: string, od: number, doo: number) => vezmi(vzor, () => {
    if (f.beziV !== undefined) return popis;
    // „ráno alebo večer“ sú dve časti dňa; pri zadanej hodine ju časť dňa iba spresňuje
    if (!presnyCas && f.zacatOd !== undefined) { f.okna = [...(f.okna ?? []), [od, doo]]; return popis; }
    f.zacatOd ??= od; f.zacatDo ??= Math.max(doo, f.zacatOd + 60);
    return popis;
  });
  vezmi(/\b(pozajtra|pozitri)\b/g, () => { oDni(2); return 'Pozajtra'; });
  vezmi(/\b(zajtra|zitra)\b/g, () => { oDni(1); return 'Zajtra'; });
  for (const [vzor, dni, popis] of DNI) vezmi(new RegExp(`\\b(?:(?:v|vo|ve|cez|o|na) )?(?:(?:tento|tuto|tuhle|tenhle|najblizs\\w*) )?(?:${vzor.source})\\b`, 'g'), () => { f.dniTyzdna = [...new Set([...(f.dniTyzdna ?? []), ...dni])]; return popis; });
  vezmi(/\b(teraz|prave( teraz)?|ted|prave ted)\b/g, () => { f.beziO = 0; return 'Teraz'; });
  okno(/\bneskoro (?:vecer|v noci)\b|\bpozde vecer\b/g, 'Neskoro večer', 1320, 1560);
  okno(/\b(rano|rana)\b/g, 'Ráno', 300, 540);
  okno(/\b(dopoludnia|dopoledne|doobeda)\b/g, 'Dopoludnia', 540, 720);
  okno(/\b(popoludni|poobede|odpoledne)\b/g, 'Popoludní', 720, 1080);
  okno(/\b((dnes )?vecer(a|ny|ne|na)?)\b/g, 'Večer', 1080, 1440);
  okno(/\b(v noci|nocn\w*)\b/g, 'V noci', 1320, 1740);
  vezmi(/\bdnes\b/g, () => { oDni(0); return 'Dnes'; });
  vezmi(/\b(kratk\w*)\b/g, () => { f.dlzkaDo ??= 60; return 'Krátke'; });

  // ---- vlastnosti
  vezmi(/\b(?:pre|pro) (?:(?:celu|celou) )?rodinu\b|\bs (?:celou )?rodinou\b/g, () => { f.zanre.push('rodinny', 'rozpravka', 'animovany'); return 'Pre celú rodinu'; });
  vezmi(/\bbez (?:reklam\w*|prerusen\w*)\b/g, () => { f.priznaky.push('bezreklam'); return 'Bez reklám'; });
  for (const p of PRIZNAKY) vezmi(p.vzor, (_, zapor) => {
    const ciel = zapor !== !!p.opak ? f.bezPriznakov : f.priznaky;
    if (!ciel.includes(p.id)) ciel.push(p.id);
    return p.popis;
  }, true);
  vezmi(/\b(?:sci fi|science fiction)\b/g, (_, zapor) => { (zapor ? f.bezZanrov : f.zanre).push('scifi'); return 'Sci-fi'; }, true);
  hladajStanice(false);
  const DIELO = '(?=[ \\u0001]+(?:[a-z]+(?:y|e|a|ych) )?(?:film|serial|komedi|dram|krimi|horor|triler|dokument|sci|western|rozpravk|pohadk))';
  const tentoRok = new Date(pomoc.teraz ?? Date.now()).getFullYear();
  vezmi(new RegExp(`\\bnov(?:y|e|a|ych|sie|si)${DIELO}`, 'g'), () => { const r = tentoRok - 2; f.rokOd ??= r; return `od roku ${r}`; });
  // „starý film“: aspoň 35 rokov, zaokrúhlené na desaťročie
  vezmi(new RegExp(`\\bstar(?:y|e|a|ych|sie|si)${DIELO}`, 'g'), (_, zapor) => { const r = Math.floor((tentoRok - 35) / 10) * 10; if (zapor) f.rokOd ??= r + 1; else f.rokDo ??= r; return `staré, do roku ${r}`; }, true);
  // Program farbu obrazu neuvádza. Do polovice 60. rokov bola väčšina filmov čiernobiela, štítok to priznáva.
  vezmi(/\b(?:cierno ?-?biel|cerno ?-?bil)\w*\b/g, (_, zapor) => { if (zapor) f.rokOd ??= 1966; else f.rokDo ??= 1965; return 'asi čiernobiele, do roku 1965'; }, true);

  // ---- zápor je spracovaný, jeho slová sa už nečítajú
  for (const z of zapory) {
    if (z.od < 0) continue;
    const dlzka = z.slova - z.od;
    t = t.slice(0, z.od) + t.slice(z.od, z.slova).replace(/\S/g, VYPLN) + t.slice(z.od + dlzka);
  }

  // ---- zvyšné slová
  const nevyuzite: Nevyuzite[] = [];
  let predoslyText: { skupina: string[]; koniec: number } | null = null;
  for (const m of [...t.matchAll(/[\p{L}\d][\p{L}\d'-]*/gu)]) {
    const s = m[0];
    const od = m.index!;
    if (PRAZDNE.has(s) || s.length < 2) {
      if (VYZNAMOVE.has(s) || /^\d$/.test(s)) nevyuzite.push({ slovo: text.slice(od, od + s.length), od, do: od + s.length });
      continue;
    }
    const minus = t[od - 1] === '-' && (od < 2 || /\s/.test(t[od - 2]));
    const zapor = zaporNa(od);
    const nie = minus || zapor !== undefined;
    const sport = SPORTY.find(([v]) => v.test(s));
    const zaner = ZANRE.find((z) => z.vzor.test(s));
    const druh = sport || (zaner && PRESNEJSIE.has(zaner.id)) ? undefined : DRUHY.find((d) => d.vzor.test(s));
    let popis: string;
    if (sport) {
      popis = `„${text.slice(od, od + s.length)}“`;
      if (nie) f.bezTextu.push(...sport[1]); else { if (!f.druhy.includes('sport')) f.druhy.push('sport'); f.text.push(sport[1]); }
    } else if (druh) { (nie ? f.bezDruhov : f.druhy).push(druh.id); popis = druh.nazov; }
    else if (zaner) { (nie ? f.bezZanrov : f.zanre).push(zaner.id); popis = zaner.nazov; }
    else {
      const k = kmen(s);
      popis = `„${text.slice(od, od + s.length)}“`;
      if (nie) f.bezTextu.push(k);
      else if (predoslyText && /^\s*(alebo|nebo|ci)\s*$/.test(povodny.slice(predoslyText.koniec, od))) { predoslyText.skupina.push(k); predoslyText.koniec = od + s.length; }
      else { predoslyText = { skupina: [k], koniec: od + s.length }; f.text.push(predoslyText.skupina); }
    }
    stitky.push({ popis: nie ? `bez: ${popis}` : popis, od: minus ? od - 1 : od, do: od + s.length, zapor });
  }
  stitky.sort((a, b) => a.od - b.od);
  // Zápor, ku ktorému sa nič nenašlo („nič dnes“), nesmie zmiznúť potichu.
  zapory.forEach((z, i) => {
    if (z.od < 0 || stitky.some((s) => s.zapor === i)) return;
    const slovo = /^\S+/.exec(text.slice(z.od, z.do))![0];
    if (!stitky.some((s) => s.od <= z.od && z.od < s.do)) nevyuzite.push({ slovo, od: z.od, do: z.od + slovo.length });
  });
  nevyuzite.sort((a, b) => a.od - b.od);

  // Štítok zo záporu: jediný si vezme aj „bez“, zo zoznamu sa odoberie iba on.
  zapory.forEach((z, i) => {
    const v = stitky.filter((s) => s.zapor === i);
    const od = v.map((s) => Math.max(s.od, z.slova)), doo = v.map((s) => s.do);
    v.forEach((s, j) => {
      if (v.length === 1) s.od = z.od;
      else if (j === 0) { s.od = od[0]; s.do = od[1]; }
      else s.od = doo[j - 1];
    });
  });
  return { filter: f, stitky: stitky.map(({ popis, od, do: d, den }) => ({ popis, od, do: d, ...(den && { den }) })), nevyuzite, prazdny: stitky.length === 0 };
}

/** Odstráni jeden štítok z pôvodného textu. */
export function bezStitku(text: string, s: Stitok): string {
  text = text.normalize('NFC');
  return (text.slice(0, s.od) + text.slice(s.do)).replace(/\s*,\s*(?=,|$)/g, '').replace(/^\s*,\s*/, '').replace(/\s{2,}/g, ' ').trim();
}
