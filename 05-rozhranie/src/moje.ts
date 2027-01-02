// SPDX-License-Identifier: Apache-2.0
import { most } from './most.ts';
import { nacitajEpg } from './prvky/okna.ts';
import { p, uloz, volby } from './stav.ts';
import { zoStranok } from './stranky.ts';

/**
 * Program od poskytovateľa diváka. Adresu pozná iba program pre počítač, ten ho raz za deň stiahne
 * a stránka si od neho vezme hotový súbor.
 */
export const NAZOV_MOJE = 'od tvojho poskytovateľa';

/** Zvýši sa, keď sa zmení čítanie súboru: uložené EPG sa potom raz prečíta znova, sťahovať ho netreba. */
const CITANIE = 2;

let nacitava = false;
/** Načíta čerstvý program, ak nejaký je. Vráti, či divák vidí svoje EPG. */
export async function obnovMojeEpg(zmena: () => void, hned = false, priebeh: (t: string) => void = () => {}): Promise<boolean> {
  if (!most.mojEpg?.adresa) return false;
  if (nacitava) return true;
  nacitava = true;
  try {
    let chyba: unknown;
    try { priebeh('Sťahujem program od poskytovateľa…'); await most.obnovEpg(hned ? 'hned' : 'denne'); } catch (e) { chyba = e; }
    const stiahnute = most.mojEpg?.stiahnute ?? 0;
    // Súbor, ktorý divák otvoril sám, nahradí až novší program od poskytovateľa.
    if (stiahnute && (stiahnute !== volby.epgStiahnute || volby.epgCitanie !== CITANIE || !p.zdroj.vlastny || zoStranok())) {
      await nacitajEpg(await most.mojProgram(), NAZOV_MOJE, priebeh, true);
      volby.epgStiahnute = stiahnute; volby.epgCitanie = CITANIE;
      uloz(); zmena();
    }
    if (chyba && hned) throw chyba;
    return stiahnute > 0 && p.zdroj.vlastny && !zoStranok();
  } finally { nacitava = false; }
}
