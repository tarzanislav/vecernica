// SPDX-License-Identifier: Apache-2.0
// Vymyslený program na porovnanie jadier v rôznych jazykoch. Vzniká výpočtom, takže je vždy rovnaký.
import { klucCasti, klucTitulu } from '../04-jadro/index.ts';

const MIN = 60_000;
/** Generátor mulberry32 (Tommy Ettinger). */
const nahodne = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const SLOVA = 'Tajomstvo Návrat Posledný Zlatá Modrá Čierny Dom Rieka Hora Mesto Príbeh Láska Noc Hviezda Cesta Kráľ Princezná Drak Les Ostrov Záhada Prípad Komisár Vražda Stopa Tieň Búrka Oheň Ľad Škola Sused Doktor Želva Řeka Úsvit Kůň Štěstí Zločin Łódź Książę Őszi Über Straße Ærø'.split(' ');
const MENA = 'Ján Mária Zuzana Jiří Věra Ondřej Ľubomír Żaneta László Jürgen'.split(' ');
const PRIEZVISKA = 'Vymyslený Kováč Svoboda Dvořák Němec Hájek Szabó Müller'.split(' ');
const ZANRE = ['krimi', 'komedia', 'drama', 'scifi', 'horor', 'triler', 'akcny', 'romanticky', 'animovany', 'historicky', 'biografia', 'umenie', 'rozpravka', 'priroda', 'cestopis'];
/** Vymyslené mená. Vzory si berú aj iné projekty, preto v nich nesmie byť meno skutočnej stanice (stráži to test). */
const STANICE = [['javor', 'Javor', 'SK'], ['dolina', 'Dolina', 'CZ'], ['kino', 'Kinosál', 'CZ'], ['cajka', 'Čajka', 'SK'], ['lipka', 'Lipka', 'SK'], ['art', 'Klub Art', 'CZ'], ['breza', 'Breza 7', 'SK'], ['sova', 'SOVA', 'SK']];
const KRAJINY = [['SK'], ['CZ'], ['CS'], ['US'], ['GB', 'US'], ['CZ', 'SK'], ['FR'], ['CS']];
/** Hranice častí dňa: relácia, ktorá sa začne presne na nich, odhalí chybu o minútu. */
const HRANY = [300, 540, 720, 1080, 1200, 1320, 1440];

export function velkyProgram(seed = 20270327) {
  const n = nahodne(seed), z = (pole) => pole[Math.floor(n() * pole.length)];
  const polnoc = new Date(2027, 2, 27).getTime(), teraz = new Date(2027, 2, 27, 18, 0).getTime();
  const stanice = STANICE.map(([id, nazov, krajina]) => ({ id, nazov, krajina, poradie: 1 }));
  const relacie = [];
  for (const st of stanice) {
    let t = new Date(2027, 2, 26, 4, 0).getTime(); // od piatka 4:00 do pondelka 6:00
    const koniec = new Date(2027, 2, 29, 6, 0).getTime();
    while (t < koniec) {
      const druh = z(['film', 'film', 'film', 'serial', 'serial', 'sport', 'dokument', 'dokument', 'deti', 'spravy', 'zabava', 'kultura']);
      let doo = t + (druh === 'film' ? 70 + Math.floor(n() * 25) * 5 : druh === 'spravy' ? 10 + Math.floor(n() * 5) * 5 : 20 + Math.floor(n() * 15) * 5) * MIN;
      const den = new Date(t), hrana = HRANY.map((m) => new Date(den.getFullYear(), den.getMonth(), den.getDate(), 0, m).getTime()).find((h) => h > t + 10 * MIN && h < doo + 25 * MIN);
      if (hrana && n() < 0.6) doo = hrana + (n() < 0.25 ? -MIN : n() < 0.25 ? MIN : 0);
      const r = { id: String(relacie.length), stanica: st.id, od: t, do: doo, nazov: n() < 0.12 ? 'Zlatá hora' : `${z(SLOVA)} ${z(SLOVA).toLowerCase()}`, druh, zanre: [] };
      const zanrov = druh === 'film' || druh === 'serial' ? 1 + Math.floor(n() * 2) : n() < 0.3 ? 1 : 0;
      while (r.zanre.length < zanrov) { const g = z(ZANRE); if (!r.zanre.includes(g)) r.zanre.push(g); }
      if (n() < 0.7) r.rok = z([1959, 1968, 1974, 1985, 1989, 1990, 1992, 1993, 1999, 2000, 2009, 2010, 2024, 2025, 2026]);
      if (n() < 0.65) r.hodnotenie = z([5, 6.4, 6.9, 7, 7.1, 7.4, 7.5, 7.9, 8, 8.1, 9]);
      if (n() < 0.6) r.krajiny = z(KRAJINY);
      if (n() < 0.4) r.opis = `${z(SLOVA)} ${z(SLOVA).toLowerCase()} ${z(SLOVA).toLowerCase()}.`;
      if (n() < 0.35) r.ludia = [`${z(MENA)} ${z(PRIEZVISKA)}`];
      if (n() < 0.15) r.povodny = `${z(SLOVA)} ${z(SLOVA)}`;
      if (n() < 0.1) r.tmdb = `${druh === 'serial' ? 'tv' : 'movie'}/${1000 + Math.floor(n() * 60)}`;
      if (druh === 'serial' && n() < 0.8) { r.seria = 1 + Math.floor(n() * 3); r.cast = 1 + Math.floor(n() * 12); }
      if (druh === 'film' && n() < 0.6) r.dlzkaFilmu = Math.round((doo - t) / MIN) - Math.floor(n() * 30) + 6;
      for (const [p, k] of [['premiera', 0.1], ['nazivo', 0.08], ['titulky', 0.25], ['audiokomentar', 0.08]]) if (n() < k) r[p] = true;
      relacie.push(r);
      t = doo;
    }
  }
  const tituly = [...new Set(relacie.map(klucTitulu))], casti = [...new Set(relacie.map(klucCasti).filter(Boolean))];
  return { stanice, relacie, kontext: { teraz, polnoc, videne: [...tituly.filter((_, i) => i % 13 === 0), ...casti.filter((_, i) => i % 5 === 0)], chcem: tituly.filter((_, i) => i % 17 === 1), oblubeneStanice: ['dolina', 'sova'] } };
}

export const VETY = ['', 'film', 'film nad 7', 'film po 20:00 nad 8', 'film o 20:15', 'čo ide o 20:30', 'teraz', 'o 2 hodiny', 'bez hororu a krimi', 'krimi alebo komédia', 'na Čajke alebo Lipke', 'film bez Čajky', 'okrem Javora a Doliny',
  'nevidené', 'nevidené seriály', 'chcem vidieť', 'moje stanice', 'premiéra', 'bez titulkov', 'naživo', 's audiokomentárom', 'bez reklám', 'film do 22:00', 'film do 21:55', 'film do polnoci', 'pred deviatou ráno', 'pred 9:00', 'film pred 18:00', 'film ktorý ide o 21:30', 'seriál beží o 18:00', 'po polnoci', 'film do 100 minút', 'film dlhší ako 2 hodiny', 'celovečerný film',
  '90. roky', 'film starší ako 1990', 'od roku 2000', 'do roku 1989', 'dnes', 'zajtra', 'včera', 'zajtra a pozajtra', 'včera večer film', 'zajtra ráno', 'zajtra večer', 'zajtra po 20:00', 'v nedeľu film', 'cez víkend večer', 'v pondelok', '28. 3.', '28. marca film',
  'ráno', 'dopoludnia', 'popoludní', 'večer', 'neskoro večer', 'v noci', 'ráno alebo večer', 'dopoludnia alebo v noci', 'o pol ôsmej', 'po pol deviatej', 'medzi 18 a 20', 'slovenský film', 'český film', 'československá komédia', 'československý film do roku 1989', 'iba seriály', 'iba filmy večer',
  'umelecký film', 'životopisný', 'rozprávky', 'prírodopisný dokument', 'tajomstvo', 'tajomstvo alebo návrat', 'film bez tajomstva', 'Vymysleným', 'Müller', 'les', 'lesa', 'dom', 'książę', 'straße', 'Zlatá hora', 'dobrý film večer', 'krátke', 'minulý týždeň', 'posledný týždeň film', 'pre deti ráno', 'šport naživo'];
