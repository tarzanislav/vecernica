// SPDX-License-Identifier: Apache-2.0
// Podpíše vydanie: opíše súbory v priečinku a vytvorí vecernica-vydanie.txt, ktorému program verí.
// Spúšťa ho GitHub až po potvrdení vlastníkom. Súkromný kľúč dostane v premennej PODPISOVY_KLUC.
import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const OPIS = 'vecernica-vydanie.txt';
const sha256 = (b) => createHash('sha256').update(b).digest('hex');

/** Kľúč v tvare PEM, alebo iba jeho vnútro v base64 na jednom riadku (tak ho zapíše vytvor-kluce.ps1). */
export function sukromnyKluc(text) {
  const t = (text ?? '').trim();
  if (!t) throw new Error('Chýba podpisový kľúč (premenná PODPISOVY_KLUC).');
  const k = createPrivateKey(t.startsWith('-----') ? t : { key: Buffer.from(t, 'base64'), format: 'der', type: 'pkcs8' });
  if (k.asymmetricKeyType !== 'ec' || k.asymmetricKeyDetails?.namedCurve !== 'prime256v1') throw new Error('Podpisový kľúč musí byť P-256.');
  return k;
}

/** Verejný kľúč ako súradnice X a Y, 128 šestnástkových číslic. */
export function verejnyKluc(kluc) {
  const { x, y } = createPublicKey(kluc).export({ format: 'jwk' });
  return Buffer.concat([Buffer.from(x, 'base64url'), Buffer.from(y, 'base64url')]).toString('hex');
}

/** Opis vydania. Názov súboru hovorí, pre ktoré zariadenie je: Vecernica-1.2.3-windows-x64.exe */
export function opis(priecinok, verzia, den) {
  if (!/^(0|[1-9]\d*)(\.(0|[1-9]\d*)){2}$/.test(verzia)) throw new Error('Verzia musí mať tvar 1.2.3.');
  const subory = readdirSync(priecinok).sort().flatMap((nazov) => {
    const m = nazov.match(/^Vecernica-(.+)-((?:windows|linux|macos)-(?:x64|arm64))\.[A-Za-z]+$/);
    if (!m) return [];
    if (m[1] !== verzia) throw new Error(`${nazov}: iná verzia než ${verzia}.`);
    const cesta = join(priecinok, nazov);
    return [{ nazov, zariadenie: m[2], velkost: statSync(cesta).size, sha256: sha256(readFileSync(cesta)) }];
  });
  if (!subory.length) throw new Error('V priečinku nie je žiadny súbor vydania.');
  return `${JSON.stringify({ format: 1, druh: 'vecernica-vydanie', vydane: den, verzia, subory }, null, 1)}\n`;
}

export function podpis(kluc, obsah) {
  const verejny = verejnyKluc(kluc);
  const p = sign('sha256', Buffer.from(obsah), { key: kluc, dsaEncoding: 'ieee-p1363' });
  if (!verify('sha256', Buffer.from(obsah), { key: createPublicKey(kluc), dsaEncoding: 'ieee-p1363' }, p)) throw new Error('Podpis sa nedá overiť.');
  return `podpis ${sha256(Buffer.from(verejny, 'hex'))} ${p.toString('hex')}\n\n${obsah}`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , priecinok, verzia] = process.argv;
  const kluc = sukromnyKluc(process.env.PODPISOVY_KLUC);
  const zname = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../06-aplikacie/pocitac/verejne-kluce.txt'), 'utf8');
  if (!zname.includes(verejnyKluc(kluc))) throw new Error('Program tento kľúč nepozná. Porovnaj ho s 06-aplikacie/pocitac/verejne-kluce.txt.');
  writeFileSync(join(priecinok, OPIS), podpis(kluc, opis(priecinok, verzia, new Date().toISOString().slice(0, 10))));
  console.log(`Podpísané: ${verzia}`);
}
