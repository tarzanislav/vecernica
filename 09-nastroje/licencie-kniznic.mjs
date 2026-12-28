// SPDX-License-Identifier: Apache-2.0
// Zoberie licencie knižníc, ktoré sú naozaj v programe pre Windows, a pripraví z nich súbor k inštalátoru.
// Knižnica s licenciou mimo zoznamu zostavenie zastaví.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const koren = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DOVOLENE = new Set(['MIT', 'MIT-0', 'Apache-2.0', 'Apache-2.0 WITH LLVM-exception', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', 'Zlib', '0BSD', 'CC0-1.0', 'Unicode-3.0', 'BSL-1.0', 'Unlicense', 'MPL-2.0']);
/** Knižnice, ktoré text licencie nepribalili. Názov bez prípony je iná knižnica s rovnakou licenciou. */
const DOPLNENE = { 'webview2-com': ['MIT-webview2-rs.txt'], 'webview2-com-sys': ['MIT-webview2-rs.txt', 'BSD-WebView2-SDK.txt'], selectors: ['cssparser'] };

/** Dá sa výraz splniť iba licenciami zo zoznamu? Pri OR stačí jedna možnosť, pri AND musia byť všetky. */
export function dovolena(vyraz) {
  const casti = vyraz.replaceAll('/', ' OR ').match(/\(|\)|[^\s()]+/g) ?? [];
  let i = 0;
  const jedna = () => {
    if (casti[i] === '(') { i++; const v = alebo(); i++; return v; }
    let id = casti[i++];
    if (casti[i] === 'WITH') { id += ` WITH ${casti[i + 1]}`; i += 2; }
    return DOVOLENE.has(id);
  };
  const aj = () => { let v = jedna(); while (casti[i] === 'AND') { i++; const d = jedna(); v = v && d; } return v; };
  const alebo = () => { let v = aj(); while (casti[i] === 'OR') { i++; const d = aj(); v = v || d; } return v; };
  return casti.length > 0 && alebo();
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const m = JSON.parse(execFileSync('cargo', ['metadata', '--format-version', '1', '--locked', '--filter-platform', 'x86_64-pc-windows-msvc'], { cwd: join(koren, '06-aplikacie/pocitac'), maxBuffer: 1 << 28 }));
  const balik = new Map(m.packages.map((b) => [b.id, b])), uzol = new Map(m.resolve.nodes.map((u) => [u.id, u]));
  // Iba to, čo sa vkladá do programu. Pomôcky na zostavenie a makrá v ňom nie sú.
  const vPrograme = new Set(), cakaju = m.workspace_members.filter((id) => balik.get(id).name === 'vecernica');
  while (cakaju.length) {
    const id = cakaju.pop();
    if (vPrograme.has(id) || balik.get(id).targets.some((t) => t.kind.includes('proc-macro'))) continue;
    vPrograme.add(id);
    for (const z of uzol.get(id).deps) if (z.dep_kinds.some((d) => d.kind === null)) cakaju.push(z.pkg);
  }
  const kniznice = [...vPrograme].filter((id) => !m.workspace_members.includes(id)).map((id) => balik.get(id)).sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
  const zle = kniznice.filter((b) => !dovolena(b.license ?? ''));
  if (zle.length) { console.error(`Tieto knižnice nemajú licenciu zo zoznamu:\n${zle.map((b) => `  ${b.name} ${b.version}: ${b.license}`).join('\n')}`); process.exit(1); }

  const texty = new Map(), bezTextu = [];
  const licencieV = (d) => readdirSync(d, { withFileTypes: true }).filter((f) => f.isFile() && /^(licen[cs]e|copying|copyright|notice|unlicense)/i.test(f.name) && !/\.(rs|toml|spdx)$/i.test(f.name)).map((f) => join(d, f.name));
  const priecinokKniznice = (b) => dirname(b.manifest_path);
  for (const b of kniznice) {
    let subory = licencieV(priecinokKniznice(b));
    if (!subory.length) subory = (DOPLNENE[b.name] ?? []).flatMap((x) => (x.includes('.') ? [join(koren, 'licencie', x)] : licencieV(priecinokKniznice(kniznice.find((k) => k.name === x)))));
    if (!subory.length) bezTextu.push(`  ${b.name} ${b.version}: ${b.license}`);
    for (const f of subory) {
      const t = readFileSync(f, 'utf8').replaceAll('\r\n', '\n').trim();
      texty.set(t, [...(texty.get(t) ?? []), `${b.name} ${b.version}`]);
    }
  }
  if (bezTextu.length) { console.error(`Týmto knižniciam chýba text licencie, doplň ho:\n${bezTextu.join('\n')}`); process.exit(1); }
  const ciara = '='.repeat(78);
  const obsah = [
    'Knižnice v programe Večernica pre Windows a ich licencie', '',
    ...kniznice.map((b) => `${b.name} ${b.version}: ${b.license}${b.repository ? `, ${b.repository}` : ''}`),
    ...[...texty].flatMap(([t, mena]) => ['', ciara, mena.join(', '), ciara, '', t]), '',
  ].join('\n');
  mkdirSync(join(koren, '10-vydania'), { recursive: true });
  writeFileSync(join(koren, '10-vydania/LICENCIE-KNIZNIC.txt'), obsah);
  console.log(`Licencie: ${kniznice.length} knižníc, ${texty.size} rôznych textov.`);
}
