// SPDX-License-Identifier: Apache-2.0
// Zostaví celý program do jedného súboru, ktorý funguje aj bez internetu.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, transform } from 'esbuild';
import { nahradneFarby, preStarsie } from './starsie-prehliadace.mjs';

const koren = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cesta = (...c) => resolve(koren, ...c);
/** --bez-csp=cesta: rovnaký program pre obal, ktorý si bezpečnostné pravidlá stránky nastavuje sám */
const vystup = process.argv.find((a) => a.startsWith('--bez-csp='))?.slice(10);

const { outputFiles } = await build({
  entryPoints: [cesta('05-rozhranie/src/hlavna.ts')], bundle: true, write: false,
  format: 'iife', target: 'chrome68', // televízory od ročníka 2020
  charset: 'utf8', legalComments: 'none',
});
const kod = outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replaceAll('\ufffd', '\\ufffd');

const font = async (balik, subor) =>
  `data:font/woff2;base64,${(await readFile(cesta('node_modules/@fontsource-variable', balik, 'files', subor))).toString('base64')}`;
const pismo = {
  FONT_LATIN: await font('sofia-sans', 'sofia-sans-latin-wght-normal.woff2'),
  FONT_EXT: await font('sofia-sans', 'sofia-sans-latin-ext-wght-normal.woff2'),
  FONT_U_LATIN: await font('sofia-sans-condensed', 'sofia-sans-condensed-latin-wght-normal.woff2'),
  FONT_U_EXT: await font('sofia-sans-condensed', 'sofia-sans-condensed-latin-ext-wght-normal.woff2'),
};
const tokeny = await readFile(cesta('02-dizajn/tokeny/tokeny.css'), 'utf8');
let styl = (await transform(preStarsie(`${tokeny}\n${nahradneFarby(tokeny)}\n${await readFile(cesta('05-rozhranie/src/styl.css'), 'utf8')}`), { loader: 'css', target: 'chrome68', legalComments: 'none' })).code;
for (const [k, v] of Object.entries(pismo)) styl = styl.replace(`url(${k})`, () => `url(${v})`);

const sablona = await readFile(cesta('06-aplikacie/web/index.html'), 'utf8');
// Prehliadač sám zakáže stránke posielať čokoľvek von.
const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none'";
// Licencie idú s hotovým súborom, žiada to Apache-2.0 aj licencia písma.
const oznamenia = `<!--\n${(await readFile(cesta('NOTICE'), 'utf8')).trim()}\nhttps://www.apache.org/licenses/LICENSE-2.0\n\nPísmo Sofia Sans a Sofia Sans Condensed\n${(await readFile(cesta('licencie/OFL-1.1-Sofia-Sans.txt'), 'utf8')).trim()}\n-->\n`;
const zloz = (csp) => sablona
  .replace('<html', () => `${oznamenia}<html`)
  .replace('<!--CSP-->', () => (csp ? `<meta http-equiv="Content-Security-Policy" content="${CSP}">` : ''))
  .replace('/*STYL*/', () => styl)
  .replace('/*KOD*/', () => kod);

await mkdir(cesta('10-vydania'), { recursive: true });
await writeFile(cesta('10-vydania/vecernica.html'), zloz(true));
if (vystup) await writeFile(resolve(vystup), zloz(false));
console.log(`Hotovo: 10-vydania/vecernica.html (${Math.round(zloz(true).length / 1024)} kB)`);
