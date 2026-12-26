// SPDX-License-Identifier: Apache-2.0
import type { Program } from '../../03-data/schema/program.ts';
import { DNI_ARCHIVU, klucDna, pripojStarsie, rozdelNaDni } from '../../04-jadro/index.ts';
import { p, polnocDna, pripravProgram, volby } from './stav.ts';
import { trezor } from './trezor.ts';

/** Koľko minulých dní je uložených v tomto zariadení. */
export const ulozene = new Set<string>();
const hranica = () => polnocDna(-DNI_ARCHIVU);

/** Nový program spojí s tým, čo už máme, a uloží; minulé dni zvlášť, aby sa neprepisovali všetky. */
export async function prijmiProgram(novy: Program, nazov: string): Promise<void> {
  const pokryte = new Set(novy.relacie.map((r) => klucDna(r.od)));
  p.surovy = p.zdroj.vlastny ? pripojStarsie(novy, p.surovy, hranica()) : novy;
  p.zdroj = { nazov, vlastny: true };
  pripravProgram();
  if (volby.archiv) await ulozProgram(pokryte);
}

export async function ulozProgram(zmenene: Set<string> = new Set()): Promise<void> {
  const dnes = klucDna(p.teraz);
  const dni = rozdelNaDni(p.surovy.relacie);
  const minule = [...dni].filter(([k]) => k < dnes && (zmenene.has(k) || !ulozene.has(k)));
  const dalej = [...dni].filter(([k]) => k >= dnes).flatMap(([, r]) => r);
  await trezor.uloz({ nazov: p.zdroj.nazov, program: { stanice: p.surovy.stanice, relacie: dalej } });
  await trezor.ulozDni(minule.map(([den, relacie]) => ({ den, stanice: p.surovy.stanice, relacie })));
  for (const [k] of minule) ulozene.add(k);
}

/** Po štarte: najprv dnešok, potom na pozadí celý mesiac dozadu. */
export async function obnovProgram(zmena: () => void): Promise<void> {
  if (!volby.archiv) return;
  const z = await trezor.nacitaj();
  if (!z?.program?.relacie.length) return;
  p.surovy = z.program; p.zdroj = { nazov: z.nazov, vlastny: true };
  pripravProgram(); zmena();
  await trezor.precisti(klucDna(hranica()));
  const dni = (await trezor.nacitajDni()) ?? [];
  dni.forEach((d) => ulozene.add(d.den));
  if (dni.length) {
    // Stanice sa medzi dňami môžu líšiť, preto sa každý deň páruje zvlášť.
    const nove = p.surovy;
    const mame = new Set(nove.relacie.map((r) => r.id));
    const minule = dni.flatMap((d) => { const v = pripojStarsie(nove, d, hranica()).relacie; return v.slice(0, v.length - nove.relacie.length); });
    p.surovy = { stanice: nove.stanice, relacie: [...minule.filter((r) => !mame.has(r.id)), ...nove.relacie] };
    pripravProgram(); zmena();
  }
  await ulozProgram(); // dni, ktoré medzičasom prešli do minulosti
}
