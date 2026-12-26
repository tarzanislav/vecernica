// SPDX-License-Identifier: Apache-2.0
import type { Program, Relacia, Stanica } from '../../../03-data/schema/program.ts';
import { klucMena, klucStanice } from '../pripojky.ts';

/**
 * Archív programu: čo sa vysielalo za posledný mesiac. Zdroje programu
 * mávajú minulosť najviac niekoľko dní, preto si ju odkladáme sami.
 */
export const DNI_ARCHIVU = 31;
const RANO = 5 * 3_600_000;

/** Televízny deň sa začína o piatej ráno. Kľúč je miestny dátum RRRR-MM-DD. */
export function klucDna(t: number): string {
  const d = new Date(t - RANO);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function rozdelNaDni(relacie: Relacia[]): Map<string, Relacia[]> {
  const v = new Map<string, Relacia[]>();
  for (const r of relacie) {
    const k = klucDna(r.od), z = v.get(k);
    if (z) z.push(r); else v.set(k, [r]);
  }
  return v;
}

/**
 * K novému programu pridá zo staršieho to, čo nový nepokrýva. Pre každú
 * stanicu platí nový program v celom svojom rozsahu, takže zrušené relácie
 * sa z neho nevrátia. Stanice sa párujú podľa označenia alebo názvu.
 */
export function pripojStarsie(novy: Program, stary: Program, odkedy: number): Program {
  const podla = new Map<string, Stanica>();
  for (const s of novy.stanice) for (const k of [`id:${klucStanice(s)}`, `meno:${klucMena(s)}`]) if (!podla.has(k)) podla.set(k, s);
  const preloz = new Map<string, string>();
  for (const s of stary.stanice) {
    const n = podla.get(`id:${klucStanice(s)}`) ?? podla.get(`meno:${klucMena(s)}`);
    if (n) preloz.set(s.id, n.id);
  }
  const rozsah = new Map<string, [number, number]>();
  for (const r of novy.relacie) {
    const x = rozsah.get(r.stanica);
    if (!x) rozsah.set(r.stanica, [r.od, r.do]); else { if (r.od < x[0]) x[0] = r.od; if (r.do > x[1]) x[1] = r.do; }
  }
  const pridane: Relacia[] = [];
  for (const r of stary.relacie) {
    const id = preloz.get(r.stanica);
    if (id === undefined || r.do <= odkedy) continue;
    const x = rozsah.get(id);
    if (x && r.do > x[0] && r.od < x[1]) continue;
    pridane.push(id === r.stanica ? r : { ...r, id: `${id}@${r.od}`, stanica: id });
  }
  return { stanice: novy.stanice, relacie: pridane.length ? [...pridane, ...novy.relacie] : novy.relacie };
}
