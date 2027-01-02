// SPDX-License-Identifier: Apache-2.0
import type { Program } from '../../03-data/schema/program.ts';
import type { NacitanyZoznam, ZdrojTitulov } from '../../04-jadro/index.ts';
import { DATABAZA } from './rezim.ts';

/** Program uložený iba v tomto zariadení (IndexedDB), ak to divák nevypne. Každý minulý deň je zvláštny záznam a ostáva natrvalo. */
interface Zaznam { nazov: string; program: Program }
export interface UlozenyDen extends Program { den: string }
export type Uloha = 'chcem' | 'videne' | 'udaje';
export interface MojZoznam extends NacitanyZoznam { uloha: Uloha }
export interface ZoznamyDivaka { cas: number; zoznamy: MojZoznam[] }

function databaza(): Promise<IDBDatabase> {
  return new Promise((ok, zle) => {
    const z = indexedDB.open(DATABAZA, 1);
    z.onupgradeneeded = () => z.result.createObjectStore('epg');
    z.onsuccess = () => ok(z.result);
    z.onerror = () => zle(z.error);
  });
}
async function urob<T>(rezim: IDBTransactionMode, akcia: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  try {
    const db = await databaza();
    return await new Promise<T>((ok, zle) => {
      const t = db.transaction('epg', rezim);
      const z = akcia(t.objectStore('epg'));
      t.oncomplete = () => { db.close(); ok(z.result); };
      t.onerror = () => { db.close(); zle(t.error); };
    });
  } catch { return null; }
}
/** Deň archívu sa ukladá stlačený, zaberie asi štvrtinu. Starší prehliadač ho uloží tak, ako je. */
interface Zabaleny { den: string; gz: ArrayBuffer }
const cezPrud = (telo: BlobPart, prud: ReadableWritablePair<Uint8Array, BufferSource>) => new Response(new Blob([telo]).stream().pipeThrough(prud));
async function zabal(d: UlozenyDen): Promise<UlozenyDen | Zabaleny> {
  return typeof CompressionStream === 'undefined' ? d : { den: d.den, gz: await cezPrud(JSON.stringify(d), new CompressionStream('gzip')).arrayBuffer() };
}
async function rozbal(z: UlozenyDen | Zabaleny | null | undefined): Promise<UlozenyDen | null> {
  if (!z || !('gz' in z)) return z ?? null;
  try { return await cezPrud(z.gz, new DecompressionStream('gzip')).json() as UlozenyDen; } catch { return null; }
}

export const trezor = {
  uloz: (z: Zaznam) => urob('readwrite', (s) => s.put(z, 'moj')),
  nacitaj: () => urob<Zaznam>('readonly', (s) => s.get('moj')),
  /** Vymaže program aj archív; zoznamy z Histry nechá. */
  zmaz: async () => { await urob('readwrite', (s) => s.delete('moj')); await urob('readwrite', (s) => s.delete(IDBKeyRange.bound('den/', 'den/~'))); },
  ulozDni: async (dni: UlozenyDen[]) => { for (const d of dni) { const z = await zabal(d); await urob('readwrite', (s) => s.put(z, `den/${d.den}`)); } },
  /** Dni od daného dátumu. Staršie ostávajú v archíve a otvárajú sa po jednom. */
  nacitajDni: async (od: string) => {
    const v = await urob<(UlozenyDen | Zabaleny)[]>('readonly', (s) => s.getAll(IDBKeyRange.bound(`den/${od}`, 'den/~')));
    return (await Promise.all((v ?? []).map(rozbal))).filter((d): d is UlozenyDen => d !== null);
  },
  nacitajDen: async (den: string) => rozbal(await urob<UlozenyDen | Zabaleny>('readonly', (s) => s.get(`den/${den}`))),
  zoznamDni: async () => ((await urob<IDBValidKey[]>('readonly', (s) => s.getAllKeys(IDBKeyRange.bound('den/', 'den/~')))) ?? []).map((k) => String(k).slice(4)),
  /** Stav titulov z iných programov, aby sa nestratil, keď ich súbor zmizne. */
  ulozTituly: (z: ZdrojTitulov[]) => urob('readwrite', (s) => s.put(z, 'tituly')),
  nacitajTituly: () => urob<ZdrojTitulov[]>('readonly', (s) => s.get('tituly')),
  ulozZoznamy: (z: ZoznamyDivaka) => urob('readwrite', (s) => s.put(z, 'zoznamy')),
  nacitajZoznamy: () => urob<ZoznamyDivaka>('readonly', (s) => s.get('zoznamy')),
  zmazZoznamy: () => urob('readwrite', (s) => s.delete('zoznamy')),
};
