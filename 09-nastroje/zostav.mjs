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
// Vizáže: vlastné písma, obrazy a rámy.
const VIZAZ = { FONT_GOTIKA_LATIN: ['grenze-gotisch', ''], FONT_GOTIKA_EXT: ['grenze-gotisch', '-ext'], FONT_KAPITALKY_LATIN: ['cinzel', ''], FONT_KAPITALKY_EXT: ['cinzel', '-ext'], FONT_GARAMOND_LATIN: ['eb-garamond', ''], FONT_GARAMOND_EXT: ['eb-garamond', '-ext'] };
for (const [k, [balik, cast]] of Object.entries(VIZAZ)) pismo[k] = await font(balik, `${balik}-latin${cast}-wght-normal.woff2`);
for (const m of ['rukopis/scena', 'rukopis/ram', 'rukopis/linka', 'renesancia/scena', 'renesancia/scena-noc', 'renesancia/linka', 'renesancia/linka-noc']) pismo[`VIZAZ_${m.toUpperCase().replace(/\W/g, '_')}`] = `"data:image/svg+xml,${(await readFile(cesta('02-dizajn/vizaze', `${m}.svg`), 'utf8')).trim().replace(/"/g, "'").replace(/[%#<>?{}|\\^`]/g, encodeURIComponent)}"`;
const tokeny = await readFile(cesta('02-dizajn/tokeny/tokeny.css'), 'utf8');
let styl = (await transform(preStarsie(`${tokeny}\n${nahradneFarby(tokeny)}\n${await readFile(cesta('05-rozhranie/src/styl.css'), 'utf8')}\n${await readFile(cesta('02-dizajn/vizaze/vizaze.css'), 'utf8')}`), { loader: 'css', target: 'chrome68', legalComments: 'none' })).code;
const obraz = async (subor) => `data:image/webp;base64,${(await readFile(cesta('02-dizajn/obrazy', subor))).toString('base64')}`;
const obrazy = { OBRAZ_VECER: await obraz('vecer.webp'), OBRAZ_ZIMA: await obraz('zima.webp') }, pocasie = await obraz('pocasie.webp');
for (const [k, v] of Object.entries({ ...pismo, ...obrazy })) styl = styl.replaceAll(`url(${k})`, () => `url(${v})`);

// Ikony počasia nosí iba program s mostíkom, stránka bez neho sa na počasie nemá koho spýtať.
const stylPocasia = styl.replace('url(OBRAZ_POCASIE)', () => `url(${pocasie})`);
styl = styl.replace('url(OBRAZ_POCASIE)', 'none');

const sablona = await readFile(cesta('06-aplikacie/web/index.html'), 'utf8');
// Prehliadač sám zakáže stránke posielať čokoľvek von.
const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none'";
const pismaVizazi = async () => (await Promise.all(['grenze-gotisch', 'cinzel', 'eb-garamond'].map(async (b) => (await readFile(cesta('node_modules/@fontsource-variable', b, 'LICENSE'), 'utf8')).split('\n')[0]))).map((x) => `\n${x}, tá istá licencia SIL OFL 1.1`).join('');
// Licencie idú s hotovým súborom, žiada to Apache-2.0 aj licencia písma.
const oznamenia = `<!--\n${(await readFile(cesta('NOTICE'), 'utf8')).trim()}\nhttps://www.apache.org/licenses/LICENSE-2.0\n\nPísmo Sofia Sans a Sofia Sans Condensed\n${(await readFile(cesta('licencie/OFL-1.1-Sofia-Sans.txt'), 'utf8')).trim()}${await pismaVizazi()}\n-->\n`;
const ikona = (await readFile(cesta('06-aplikacie/pocitac/okno/ikony/ikona-mala.svg'), 'utf8')).replace(/\n\s*/g, '');
const zloz = (csp) => sablona
  .replace('<html', () => `${oznamenia}<html`)
  .replace('<!--CSP-->', () => (csp ? `<meta http-equiv="Content-Security-Policy" content="${CSP}">` : ''))
  .replace('<!--IKONA-->', () => `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(ikona)}">`)
  .replace('/*STYL*/', () => (csp ? styl : stylPocasia))
  .replace('/*KOD*/', () => kod);

await mkdir(cesta('10-vydania'), { recursive: true });
await writeFile(cesta('10-vydania/vecernica.html'), zloz(true));
if (vystup) await writeFile(resolve(vystup), zloz(false));
console.log(`Hotovo: 10-vydania/vecernica.html (${Math.round(zloz(true).length / 1024)} kB)`);
