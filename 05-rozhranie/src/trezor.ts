// SPDX-License-Identifier: Apache-2.0
import type { Program } from '../../03-data/schema/program.ts';
import type { NacitanyZoznam } from '../../04-jadro/index.ts';

/** Vlastný program uložený iba v tomto prehliadači (IndexedDB), ak to divák nevypne. Každý minulý deň je zvláštny záznam. */
interface Zaznam { nazov: string; program: Program }
export interface UlozenyDen extends Program { den: string }
export type Uloha = 'chcem' | 'videne' | 'udaje';
export interface MojZoznam extends NacitanyZoznam { uloha: Uloha }
export interface ZoznamyDivaka { cas: number; zoznamy: MojZoznam[] }

function databaza(): Promise<IDBDatabase> {
  return new Promise((ok, zle) => {
    const z = indexedDB.open('vecernica', 1);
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
export const trezor = {
  uloz: (z: Zaznam) => urob('readwrite', (s) => s.put(z, 'moj')),
  nacitaj: () => urob<Zaznam>('readonly', (s) => s.get('moj')),
  /** Vymaže program aj archív; zoznamy z Histry nechá. */
  zmaz: async () => { await urob('readwrite', (s) => s.delete('moj')); await urob('readwrite', (s) => s.delete(IDBKeyRange.bound('den/', 'den/~'))); },
  ulozDni: async (dni: UlozenyDen[]) => { for (const d of dni) await urob('readwrite', (s) => s.put(d, `den/${d.den}`)); },
  nacitajDni: () => urob<UlozenyDen[]>('readonly', (s) => s.getAll(IDBKeyRange.bound('den/', 'den/~'))),
  /** Zahodí dni staršie než daný dátum. */
  precisti: (najstarsi: string) => urob('readwrite', (s) => s.delete(IDBKeyRange.bound('den/', `den/${najstarsi}`, false, true))),
  ulozZoznamy: (z: ZoznamyDivaka) => urob('readwrite', (s) => s.put(z, 'zoznamy')),
  nacitajZoznamy: () => urob<ZoznamyDivaka>('readonly', (s) => s.get('zoznamy')),
  zmazZoznamy: () => urob('readwrite', (s) => s.delete('zoznamy')),
};
