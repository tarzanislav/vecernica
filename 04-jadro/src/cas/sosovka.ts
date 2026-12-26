// SPDX-License-Identifier: Apache-2.0
/**
 * Časová šošovka: prevod času na vodorovnú polohu.
 *
 * Okolo zvoleného stredu plynie čas takmer rovnomerne a s veľkou mierkou,
 * smerom ku krajom sa plynulo zhusťuje. Celý deň sa tak zmestí na jednu
 * obrazovku a najbližšie hodiny ostanú čitateľné.
 *
 * Použitá krivka je asinh((t - stred) / k): pri strede lineárna, ďaleko od
 * neho logaritmická, vždy rastúca a s presnou inverznou funkciou.
 */
export interface Sosovka {
  od: number;
  do: number;
  stred: number;
  /** 0 = rovnomerná mriežka, 1 = najsilnejšie priblíženie */
  sila: number;
}

const MINUTA = 60_000;

function mierka(sila: number): number {
  return 20 * MINUTA * 2 ** ((1 - sila) * 6);
}

function krivka(s: Sosovka, t: number): number {
  const d = t - s.stred;
  return s.sila <= 0 ? d : Math.asinh(d / mierka(s.sila));
}

/** Vráti polohu 0 až 1. Časy mimo okna sa oseknú na okraj. */
export function naPolohu(s: Sosovka, t: number): number {
  const a = krivka(s, s.od);
  const b = krivka(s, s.do);
  return Math.min(1, Math.max(0, (krivka(s, t) - a) / (b - a)));
}

/** Presný opak funkcie naPolohu. */
export function naCas(s: Sosovka, poloha: number): number {
  const a = krivka(s, s.od);
  const b = krivka(s, s.do);
  const u = a + Math.min(1, Math.max(0, poloha)) * (b - a);
  return s.sila <= 0 ? s.stred + u : s.stred + Math.sinh(u) * mierka(s.sila);
}

/** Celé hodiny, ktorých popisky sa zmestia vedľa seba. */
export function hodiny(s: Sosovka, sirka: number, minRozostup = 46): number[] {
  const vysledok: { t: number; x: number; vaha: number }[] = [];
  const h = new Date(s.od);
  h.setMinutes(0, 0, 0);
  const vsetky: { t: number; x: number; vaha: number }[] = [];
  for (let t = h.getTime(); t <= s.do; t += 60 * MINUTA) {
    if (t < s.od) continue;
    const hod = new Date(t).getHours();
    const vaha = hod % 6 === 0 ? 0 : hod % 3 === 0 ? 1 : hod % 2 === 0 ? 2 : 3;
    vsetky.push({ t, x: naPolohu(s, t) * sirka, vaha });
  }
  for (const v of [...vsetky].sort((a, b) => a.vaha - b.vaha || a.t - b.t)) {
    if (vysledok.every((w) => Math.abs(w.x - v.x) >= minRozostup)) vysledok.push(v);
  }
  return vysledok.map((v) => v.t).sort((a, b) => a - b);
}
