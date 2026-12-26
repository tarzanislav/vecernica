// SPDX-License-Identifier: Apache-2.0
import type { Relacia } from '../../03-data/schema/program.ts';
import { citajZoznam, najdiVHistre, zoznamyHistry } from '../../04-jadro/index.ts';

/**
 * Spojenie s miestnym mostíkom (07-server/most.mjs). Funguje len vtedy, keď
 * je stránka otvorená z neho; inak ostane vypnuté a nič sa nikam nepýta.
 */
const miestne = location.protocol === 'http:' && /^(127\.0\.0\.1|localhost)$/.test(location.hostname);

/** Mostík odpovedá iba na požiadavky s touto hlavičkou, cudzia stránka ju poslať nemôže. */
const pytaj = (cesta: string) => fetch(cesta, { headers: { 'X-Vecernica': '1' } });
const siet = async (cesta: string, obnov = false) => (await pytaj(`/most/histra?cesta=${encodeURIComponent(cesta)}${obnov ? '&obnov=1' : ''}`)).json();
const cerstva = (cesta: string) => siet(cesta, true);

export const most = {
  histra: false,
  tmdb: false,
  epg: [] as string[],

  async pripoj(): Promise<void> {
    if (!miestne) return;
    try {
      const s = await (await pytaj('/most/stav')).json() as { histra?: boolean; tmdb?: boolean; epg?: string[] };
      this.histra = s.histra === true; this.tmdb = s.tmdb === true; this.epg = Array.isArray(s.epg) ? s.epg.map(String) : [];
    } catch { /* mostík nebeží */ }
  },

  async najdiHistru(r: Relacia): Promise<number | null> {
    const serial = r.tmdb ? r.tmdb.startsWith('tv/') : r.druh === 'serial';
    const v = await najdiVHistre(siet, { druh: serial ? 'show' : 'movie', nazov: r.nazov, povodny: r.povodny, rok: r.rok, tmdb: r.tmdb ? Number(r.tmdb.split('/')[1]) : undefined });
    return v?.cislo ?? null;
  },

  /** Divák si čerstvé zoznamy vypýtal; mostík sa aj tak opýta najviac raz za hodinu. */
  zoznamy: () => zoznamyHistry(cerstva),
  zoznam: (id: number) => citajZoznam(cerstva, id),

  async subor(nazov: string): Promise<Blob> {
    const o = await pytaj(`/most/epg/${encodeURIComponent(nazov)}`);
    if (!o.ok) throw new Error('Súbor sa nedal načítať.');
    return o.blob();
  },
};
