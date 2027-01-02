// SPDX-License-Identifier: Apache-2.0
import type { Program } from '../../03-data/schema/program.ts';
import { DNI_ARCHIVU, klucDna, pripojStarsie, rozdelNaDni, spojProgramy, zoradStanice } from '../../04-jadro/index.ts';
import { p, polnocDna, pripravProgram, volby } from './stav.ts';
import { TEST } from './rezim.ts';
import { zoStranok } from './stranky.ts';
import { trezor } from './trezor.ts';
import { zapamatajZmeny } from './zmeny.ts';

/** Minulé dni uložené v tomto zariadení, aj tie staršie, ktoré sa otvárajú až na požiadanie. */
export const ulozene = new Set<string>();
const hranica = () => polnocDna(-DNI_ARCHIVU);

/**
 * Nový program spojí s tým, čo už máme, a uloží; minulé dni zvlášť, aby sa neprepisovali všetky.
 * `celeDni` sú minulé dni, ktoré máme celé; ak sú dané, útržky susedných dní sa do archívu nedostanú.
 */
export async function prijmiProgram(novy: Program, nazov: string, celeDni?: Set<string>): Promise<void> {
  if (TEST) return; // medzi testovacie údaje sa skutočný program dostať nesmie
  const pokryte = new Set(novy.relacie.map((r) => klucDna(r.od)));
  if (p.zdroj.vlastny && p.zdroj.nazov === nazov) zapamatajZmeny(p.surovy.relacie, novy.relacie);
  p.surovy = p.zdroj.vlastny ? pripojStarsie(novy, p.surovy, hranica()) : novy;
  p.zdroj = { nazov, vlastny: true };
  pripravProgram();
  if (volby.archiv) await ulozProgram(celeDni ?? pokryte, celeDni !== undefined);
}

export async function ulozProgram(zmenene: Set<string> = new Set(), ibaTie = false): Promise<void> {
  const dnes = klucDna(p.teraz);
  const dni = rozdelNaDni(p.surovy.relacie);
  const minule = [...dni].filter(([k]) => k < dnes && (zmenene.has(k) || (!ibaTie && !ulozene.has(k))));
  const dalej = [...dni].filter(([k]) => k >= dnes).flatMap(([, r]) => r);
  await trezor.uloz({ nazov: p.zdroj.nazov, program: { stanice: p.surovy.stanice, relacie: dalej } });
  await trezor.ulozDni(minule.map(([den, relacie]) => ({ den, stanice: p.surovy.stanice, relacie })));
  for (const [k] of minule) ulozene.add(k);
}

/** Uloží do archívu jeden starý deň, ostatného sa nedotkne. */
export async function ulozDen(den: string): Promise<void> {
  const relacie = p.surovy.relacie.filter((r) => klucDna(r.od) === den);
  await trezor.ulozDni([{ den, stanice: p.surovy.stanice, relacie }]);
  ulozene.add(den);
}

/** Po štarte: najprv dnešok, potom na pozadí celý mesiac dozadu. */
export async function obnovProgram(zmena: () => void): Promise<void> {
  if (!volby.archiv) return;
  const z = await trezor.nacitaj();
  if (!z?.program?.relacie.length) return;
  p.surovy = z.program; p.zdroj = { nazov: z.nazov, vlastny: true };
  pripravProgram(); zmena();
  for (const den of await trezor.zoznamDni()) ulozene.add(den);
  // Do pamäte ide posledný mesiac, starší deň sa otvorí po ťuknutí v kalendári.
  const dni = await trezor.nacitajDni(klucDna(hranica()));
  if (dni.length) {
    // Stanice sa medzi dňami môžu líšiť, preto sa každý deň páruje zvlášť.
    const nove = p.surovy;
    const mame = new Set(nove.relacie.map((r) => r.id));
    const minule = dni.flatMap((d) => { const v = pripojStarsie(nove, d, hranica()).relacie; return v.slice(0, v.length - nove.relacie.length); });
    p.surovy = { stanice: nove.stanice, relacie: [...minule.filter((r) => !mame.has(r.id)), ...nove.relacie] };
    pripravProgram(); zmena();
  }
  if (!zoStranok()) await ulozProgram(); // dni, ktoré medzičasom prešli do minulosti
}

/** Dni zo stránok nemajú vždy tie isté stanice, preto treba po spojení obnoviť ich poradie. Vlastné EPG si drží svoje. */
export function spojDni(...programy: Program[]): Program {
  const v = spojProgramy(programy);
  return zoStranok() ? { ...v, stanice: zoradStanice(v.stanice) } : v;
}

/** Pridá k programu jeden starší deň z archívu. */
export async function otvorZArchivu(den: string): Promise<boolean> {
  const d = ulozene.has(den) ? await trezor.nacitajDen(den) : null;
  if (!d?.relacie.length) return false;
  p.surovy = spojDni(p.surovy, d);
  pripravProgram();
  return true;
}
