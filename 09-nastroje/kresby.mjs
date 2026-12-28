// SPDX-License-Identifier: Apache-2.0
// Prevezme hárky kresieb (SVG) do programu: skontroluje ich, rozreže na jednotlivé kresby
// a pevné farby nahradí triedami, aby kresby poslúchali farebnú tému aj nočný režim.
//   node 09-nastroje/kresby.mjs hárok.svg …   prevezme nové hárky
//   node 09-nastroje/kresby.mjs               iba znova zloží súbor pre program
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const koren = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PRIECINOK = resolve(koren, '02-dizajn/kresby'), VYSTUP = resolve(koren, '05-rozhranie/src/prvky/kresby-data.ts');

/** Farba na hárku → úloha v kresbe. Čierna sú ikony, tie majú farbu písma. */
const ULOHY = { '#0b3a40': '1', '#e8704a': '2', '#f6c9a8': '3', '#ffc531': '4', '#000000': '0', '#000': '0' };
const ZNACKY = new Set(['g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon']);
const VLASTNOSTI = new Set(['d', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'points', 'width', 'height', 'transform', 'fill-rule', 'clip-rule', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit']);

/** Malý čítač SVG: iba značky a vlastnosti, ktoré poznáme. Čokoľvek iné je chyba, nie varovanie. */
function strom(svg) {
  const text = svg.replace(/^\ufeff/, '').replace(/<\?xml[^>]*\?>/, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<(title|desc|metadata)\b[^>]*>[\s\S]*?<\/\1>/g, '');
  const vrch = { deti: [] }, zasobnik = [vrch];
  const zvysok = text.replace(/<(\/?)([\w:-]+)((?:\s+[\w:-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/g, (_, koniec, znacka, vlastnosti, sam) => {
    if (koniec) { if (zasobnik.pop().znacka !== znacka) throw new Error(`Zle uzavretá značka ${znacka}`); return ''; }
    const u = { znacka, v: Object.fromEntries([...vlastnosti.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((m) => [m[1], m[2] ?? m[3]])), deti: [] };
    zasobnik.at(-1).deti.push(u);
    if (!sam) zasobnik.push(u);
    return '';
  });
  if (zvysok.trim() || zasobnik.length !== 1 || vrch.deti.length !== 1 || vrch.deti[0].znacka !== 'svg') throw new Error(`Neznámy zápis: ${zvysok.trim().slice(0, 60)}`);
  return vrch.deti[0];
}

const cisla = (t, miest = 2) => t.replace(/-?\d*\.\d{3,}/g, (x) => String(Number(Number(x).toFixed(miest))));

function zapis(u, dedene = {}) {
  if (!ZNACKY.has(u.znacka)) throw new Error(`Nedovolená značka <${u.znacka}>`);
  const triedy = [], v = [];
  const farby = { ...dedene };
  for (const [k, x] of Object.entries(u.v)) {
    if (k === 'id' || ((k === 'fill-opacity' || k === 'stroke-opacity' || k === 'opacity') && Number(x) === 1)) continue;
    if (k === 'fill' || k === 'stroke') { farby[k] = x.toLowerCase(); continue; }
    if (!VLASTNOSTI.has(k) || /url\(|javascript:/i.test(x)) throw new Error(`Nedovolená vlastnosť ${k} pri <${u.znacka}>`);
    v.push(` ${k}="${cisla(x, k === 'transform' ? 5 : 2)}"`);
  }
  if (u.znacka === 'g') return `<g${v.join('')}>${u.deti.map((d) => zapis(d, farby)).join('')}</g>`;
  const uloha = (f) => { if (!(f in ULOHY)) throw new Error(`Farba ${f} nie je v palete kresieb`); return ULOHY[f]; };
  if (farby.fill !== 'none') triedy.push(`f${uloha(farby.fill ?? '#000000')}`); else v.push(' fill="none"');
  if (farby.stroke && farby.stroke !== 'none') triedy.push(`s${uloha(farby.stroke)}`);
  return `<${u.znacka}${triedy.length ? ` class="${triedy.join(' ')}"` : ''}${v.join('')}/>`;
}

/** Hárok so 4 alebo 9 skupinami → samostatné kresby podľa id skupiny. */
export function rozrez(svg) {
  const s = strom(svg), [, , sirka, vyska] = s.v.viewBox.split(/[\s,]+/).map(Number);
  const skupiny = s.deti.filter((d) => d.znacka === 'g' && d.v.id);
  const ine = s.deti.filter((d) => !skupiny.includes(d) && !(d.znacka === 'rect' && /^#fff(fff)?$/i.test(d.v.fill ?? '')));
  if (ine.length) throw new Error(`Mimo skupín je navyše <${ine[0].znacka}>`);
  const n = Math.sqrt(skupiny.length);
  if (!Number.isInteger(n)) throw new Error(`Na hárku je ${skupiny.length} kresieb, čakám 1, 4 alebo 9`);
  const w = sirka / n, v = vyska / n;
  /** Ikony majú na hárku široký okraj; pri malej veľkosti by zbytočne zaberal miesto. */
  const okraj = (id) => (id.startsWith('ikona-') ? 0.13 : 0);
  return Object.fromEntries(skupiny.map((g, i) => {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(g.v.id)) throw new Error(`Zlé meno kresby „${g.v.id}“`);
    return [g.v.id, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${[(i % n) * w + okraj(g.v.id) * w, Math.floor(i / n) * v + okraj(g.v.id) * v, w * (1 - 2 * okraj(g.v.id)), v * (1 - 2 * okraj(g.v.id))].map((x) => Number(x.toFixed(2))).join(' ')}">${zapis(g)}</svg>`];
  }));
}

/** Súbor pre program: všetky kresby z priečinka 02-dizajn/kresby. */
export async function zloz() {
  const subory = (await readdir(PRIECINOK)).filter((f) => f.endsWith('.svg')).sort();
  const riadky = await Promise.all(subory.map(async (f) => `  '${f.slice(0, -4)}': '${(await readFile(resolve(PRIECINOK, f), 'utf8')).trim()}',`));
  return `// SPDX-License-Identifier: Apache-2.0\n// Vyrába 09-nastroje/kresby.mjs z priečinka 02-dizajn/kresby, ručne nemeniť.\nexport const KRESBY: Record<string, string> = {\n${riadky.join('\n')}\n};\n`;
}

/** Ikony vizáží: viacfarebné, každá sada má spoločný začiatok (rám), ktorý sa zapíše iba raz. */
const VIZAZE = resolve(koren, '02-dizajn/vizaze'), VYSTUP_VIZAZE = resolve(koren, '05-rozhranie/src/prvky/vizaze-data.ts');
export async function zlozVizaze() {
  const sady = await Promise.all(['renesancia', 'rukopis'].map(async (sada) => {
    const subory = (await readdir(resolve(VIZAZE, sada))).filter((f) => /^ikona-[a-z-]+\.svg$/.test(f)).sort();
    const v = await Promise.all(subory.map(async (f) => [f.slice(6, -4), (await readFile(resolve(VIZAZE, sada, f), 'utf8')).trim()]));
    for (const [m, x] of v) if (/['\\]|<(?:script|style|image|use|foreignObject)|url\(|\son\w+=/i.test(x)) throw new Error(`Nedovolený zápis v ${sada}/${m}`);
    let n = 0; while (v.every(([, x]) => x[n] === v[0][1][n])) n++;
    n = v[0][1].lastIndexOf('<', n);
    return `  ${sada}: { ram: '${v[0][1].slice(0, n)}', ikony: {\n${v.map(([m, x]) => `    '${m}': '${x.slice(n)}',`).join('\n')}\n  } },`;
  }));
  return `// SPDX-License-Identifier: Apache-2.0\n// Vyrába 09-nastroje/kresby.mjs z priečinka 02-dizajn/vizaze, ručne nemeniť.\nexport const VIZAZE: Record<string, { ram: string; ikony: Record<string, string> }> = {\n${sady.join('\n')}\n};\n`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await mkdir(PRIECINOK, { recursive: true });
  let nove = 0;
  for (const f of process.argv.slice(2)) {
    try {
      for (const [id, svg] of Object.entries(rozrez(await readFile(f, 'utf8')))) { await writeFile(resolve(PRIECINOK, `${id}.svg`), `${svg}\n`); nove++; }
    } catch (e) { console.error(`${basename(f)}: ${e.message}`); process.exitCode = 1; }
  }
  const text = await zloz();
  await writeFile(VYSTUP, text);
  await writeFile(VYSTUP_VIZAZE, await zlozVizaze());
  console.log(`Prevzaté kresby: ${nove}, spolu v programe: ${(text.match(/<svg/g) ?? []).length} (${Math.round(text.length / 1024)} kB)`);
}
