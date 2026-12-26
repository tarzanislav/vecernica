// SPDX-License-Identifier: Apache-2.0
/**
 * Šetrnosť k cudzím serverom. Každú odpoveď si mostík zapamätá v priečinku
 * sukromne/pamat, takže tá istá otázka ide von najviac raz za čas platnosti,
 * a to pre všetky zariadenia v domácnosti spolu. Denný strop je poistka: ani
 * chyba v programe nemôže server zahltiť. Počítadlo prežije aj reštart.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const HODINA = 3_600_000;
export const DEN = 24 * HODINA;
/** Ani na výslovné želanie sa tá istá vec nepýta skôr. */
export const NAJSKOR_ZNOVA = HODINA;
/** Prestávka, keď server neodpovedá alebo hlási chybu. */
export const PO_CHYBE = 10 * 60_000;
/** Prestávka po odmietnutí pre množstvo, ak server sám čas nepovie. */
export const PO_ODMIETNUTI = HODINA;

const denPodla = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
export const doPolnoci = (t) => new Date(t).setHours(24, 0, 0, 0) - t;

export function vytvorSetrnost({ koren, teraz = Date.now }) {
  const priecinok = path.join(koren, 'sukromne', 'pamat');
  const pocitadlo = path.join(priecinok, 'pocitadlo.json');
  const bezi = new Map();
  let stav = null;

  async function zapis(subor, obsah) {
    try {
      await fs.mkdir(priecinok, { recursive: true });
      await fs.writeFile(`${subor}.nove`, JSON.stringify(obsah));
      await fs.rename(`${subor}.nove`, subor);
    } catch { /* bez zápisu platí pamäť do vypnutia */ }
  }
  async function nacitaj(subor) {
    try { return JSON.parse(await fs.readFile(subor, 'utf8')); } catch { return null; }
  }
  /** Raz za deň zahodí odpovede, ktoré už nikto nepotrebuje. */
  async function uprac() {
    try {
      for (const f of await fs.readdir(priecinok)) {
        const s = path.join(priecinok, f);
        if (s !== pocitadlo && teraz() - (await fs.stat(s)).mtimeMs > 60 * DEN) await fs.unlink(s);
      }
    } catch { /* priečinok ešte nie je */ }
  }
  /** Počítadlo dneška; nový deň začína od nuly, prestávka vyžiadaná serverom platí ďalej. */
  async function dnes() {
    if (!stav) {
      const s = await nacitaj(pocitadlo);
      stav ??= { den: String(s?.den ?? ''), pocty: { ...s?.pocty }, pauzy: { ...s?.pauzy } };
    }
    const den = denPodla(teraz());
    if (stav.den !== den) { stav.den = den; stav.pocty = {}; void uprac(); }
    return stav;
  }
  const suborPre = (meno, cesta, token) => path.join(priecinok, `${meno}-${createHash('sha256').update(`${token}\n${cesta}`).digest('hex').slice(0, 32)}.json`);

  return {
    async pocet(meno) { return (await dnes()).pocty[meno] ?? 0; },
    async pauza(meno, ms) { const s = await dnes(); s.pauzy[meno] = Math.max(s.pauzy[meno] ?? 0, teraz() + ms); await zapis(pocitadlo, s); },
    async zostavaPauza(meno) { return Math.max(0, ((await dnes()).pauzy[meno] ?? 0) - teraz()); },

    /**
     * Odpoveď z pamäti, alebo od servera cez `opytaj(etag)`. Dve rovnaké
     * otázky naraz pošlú von iba jednu požiadavku.
     */
    async odpoved({ meno, cesta, token, platnost, strop, obnov = false }, opytaj) {
      const subor = suborPre(meno, cesta, token);
      if (bezi.has(subor)) return bezi.get(subor);
      const praca = (async () => {
        const mame = await nacitaj(subor);
        const vek = mame ? teraz() - mame.cas : Infinity;
        if (vek >= 0 && vek < (obnov ? Math.min(NAJSKOR_ZNOVA, platnost) : platnost)) return { ...mame.odpoved, zPamati: mame.cas };
        // Radšej staršia odpoveď než ďalšia požiadavka, keď server chce pokoj alebo je strop plný.
        const zPamati = () => (mame ? { ...mame.odpoved, zPamati: mame.cas } : null);
        const pauza = await this.zostavaPauza(meno);
        if (pauza) return zPamati() ?? { stav: 429, telo: null, cakajMs: pauza };
        const s = await dnes();
        if ((s.pocty[meno] ?? 0) >= strop) return zPamati() ?? { stav: 429, telo: null, cakajMs: doPolnoci(teraz()), strop: true };
        s.pocty[meno] = (s.pocty[meno] ?? 0) + 1;
        await zapis(pocitadlo, s);
        const { etag, nezmenene, ...odpoved } = await opytaj(mame?.etag);
        if (nezmenene && mame) { await zapis(subor, { ...mame, cas: teraz() }); return mame.odpoved; }
        if (odpoved.stav === 200 || odpoved.stav === 404) await zapis(subor, { cas: teraz(), ...(etag ? { etag } : {}), odpoved });
        else if (odpoved.stav === 429 || odpoved.stav >= 500) return zPamati() ?? odpoved;
        return odpoved;
      })();
      bezi.set(subor, praca);
      try { return await praca; } finally { bezi.delete(subor); }
    },
  };
}
