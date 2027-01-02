// SPDX-License-Identifier: Apache-2.0
import type { Program, Relacia } from '../schema/program.ts';

/**
 * Program pre testovací režim. Tituly sú vymyslené a rozpis je daný iba dňom, preto ho dva počítače aj dva rôzne
 * programy ukážu rovnaký a zhoda sa dá porovnať pohľadom. Pravidlo je opísané v 03-data/ROZHRANIE.md.
 */
const STANICE = ['sk.jednotka', 'sk.dvojka', 'sk.joj', 'sk.ta3', 'cz.ct1', 'cz.ct2'];
const FILMY: [nazov: string, rok: number][] = [
  ['Zlatá lipa', 1999], ['Strážca majáka', 1987], ['Modrá záhrada', 2005], ['Tichý prístav', 2001], ['Kalná voda', 2008], ['Lipový med', 2012],
  ['Papierová loď', 1994], ['Sneh na moste', 1978], ['Siedmy výťah', 2016], ['Hodinár z Dolnej', 1965], ['Vlak do Nikam', 2021], ['Dva dáždniky', 1983],
];

/** `nazov` dá stanici meno z katalógu podľa jej trvalého označenia. */
export function testovacie(teraz: number, nazov: (id: string) => string | undefined, dozadu = 1, dopredu = 6): Program {
  const dnes = new Date(teraz), relacie: Relacia[] = [];
  if (dnes.getHours() < 5) dnes.setDate(dnes.getDate() - 1);
  STANICE.forEach((stanica, s) => {
    for (let i = -dozadu; i <= dopredu; i++) {
      const [r, m, d] = [dnes.getFullYear(), dnes.getMonth(), dnes.getDate() + i], den = Date.UTC(r, m, d) / 86_400_000;
      for (let k = 0; k < 12; k++) {
        const od = new Date(r, m, d, 5 + 2 * k).getTime(), [film, rok] = FILMY[(k + 2 * s + den) % 12];
        relacie.push({ id: `${stanica}@${od}`, stanica, od, do: new Date(r, m, d, 7 + 2 * k).getTime(), nazov: film, rok, druh: 'film', zanre: [], krajiny: [] });
      }
    }
  });
  return { stanice: STANICE.map((id) => ({ id, nazov: nazov(id) ?? id, idStanice: id, krajina: id.startsWith('cz') ? 'CZ' : 'SK', poradie: 1 })), relacie };
}
