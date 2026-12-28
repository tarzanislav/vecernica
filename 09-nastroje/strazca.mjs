// SPDX-License-Identifier: Apache-2.0
// Strážca súkromia: nepustí do gitu program staníc, zoznamy, prístupy ani osobné údaje.
// Bez prepínača kontroluje zmeny pripravené na commit, takže pomôže aj pri „git add -f“.
// S prepínačom --vsetko skontroluje každý súbor v repozitári (spúšťa ho npm test).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const git = (...a) => execFileSync('git', a, { maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'ignore'] });
const NAJVIAC = 1 << 25;

/** Súbor s vymysleným príkladom má výnimku iba z vymenovaných pravidiel, ostatné preň platia. */
const VYNIMKY = {
  '04-jadro/test/xmltv.test.ts': ['xmltv'],
  '04-jadro/test/temy.test.ts': ['xmltv'],
  '04-jadro/src/program/xmltv.ts': ['xmltv'],
  '07-server/most.test.mjs': ['xmltv', 'token'],
  '09-nastroje/strazca.mjs': ['xmltv'],
  '09-nastroje/strazca.test.mjs': ['xmltv', 'm3u', 'iptv', 'cesta'],
  '03-data/vektory/program.json': ['json'],
  '03-data/vektory/velky-program.json': ['json'],
};

const CESTY = [
  [/(^|\/)sukromne\//i, 'je v súkromnom priečinku'],
  [/\.(xmltv|m3u8?|p12|pem|key|jks|keystore|mobileprovision)$/i, 'má súkromnú príponu'],
  [/\.(zip|7z|rar|xz|bz2|zst|tar|tgz|gz|bak|old|sqlite|db)$/i, 'je archív alebo záloha, do repozitára nepatrí'],
  [/(^|\/)(pristupy[^/]*|\.env(\.[^/]*)?)$/i, 'obsahuje prístupy'],
  [/(^|\/)histra-lists[^/]*$/i, 'sú tvoje zoznamy z Histry'],
];

const adresyS = (t, ...mena) => (t.match(/https?:\/\/[^\s"'<>`]+/gi) ?? []).some((u) => mena.every((m) => new RegExp(`[?&;]${m}=[^&;\\s{}$]{3,}`, 'i').test(u)));
const OBSAH = [
  ['xmltv', (t) => /<tv[\s>]/i.test(t) && /<(programme|channel)\s/i.test(t), 'obsahuje program staníc (XMLTV)'],
  ['m3u', (t) => /^\s*#EXT(M3U|INF:)/im.test(t), 'je zoznam staníc (M3U)'],
  ['json', (t, s) => /\.json$/i.test(s) && (t.match(/"(od|do|start|stop|begin|end)"\s*:/g) ?? []).length > 200, 'vyzerá ako program staníc v JSON'],
  ['iptv', (t) => adresyS(t, 'username', 'password') || /\/(live|movie|series)\/[^/\s"'<>{}$]{3,}\/[^/\s"'<>{}$]{3,}\/\d+(\.\w+)?\b/i.test(t), 'obsahuje prihlásenie k IPTV'],
  ['token', (t) => /\bhst_[\w-]{10,}/.test(t) || /\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,}/.test(t) || /\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,})/.test(t)
    || /\bBearer\s+[\w.~+/-]{20,}/.test(t) || /(tmdb|api_?key)[^\n]{0,40}\b[a-f0-9]{32}\b/i.test(t) || /-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(t), 'obsahuje prístupový token alebo kľúč'],
  ['cesta', (t) => /\b[A-Z]:\\{1,2}(Users|Documents and Settings)\\/i.test(t) || /(^|[\s"'`(=])\/(home|Users)\/[a-z][\w.-]*\//m.test(t), 'obsahuje cestu z niečieho počítača'],
  ['email', (t) => (t.match(/[\w.+-]+@[\w-]+(\.[\w-]+)*\.[a-z]{2,}\b/gi) ?? []).some((e) => !/(@|\.)(example|test|invalid)(\.\w+)?$|@users\.noreply\.github\.com$/i.test(e)), 'obsahuje e-mailovú adresu'],
];

/** Text súboru: rozbalí aj viacnásobný gzip a prečíta UTF-16. */
function textZ(b) {
  for (let i = 0; i < 4 && b[0] === 0x1f && b[1] === 0x8b; i++) {
    try { b = gunzipSync(b, { maxOutputLength: 1 << 26 }); } catch { break; /* poškodený alebo priveľký archív */ }
  }
  b = b.subarray(0, NAJVIAC);
  if (b[0] === 0xfe && b[1] === 0xff) b = Buffer.from(b.subarray(0, b.length & ~1)).swap16();
  const vzorka = b.subarray(0, 2000);
  const sirsie = (b[0] === 0xff && b[1] === 0xfe) || vzorka.filter((x) => x === 0).length > vzorka.length / 4;
  return b.toString(sirsie ? 'utf16le' : 'utf8');
}

/**
 * Vlastné zakázané slová (mená, projekty, poskytovatelia): jedno na riadok, súbor ostáva iba u teba.
 * Za dvojbodkou môžu byť súbory, kde slovo byť smie, napríklad kvôli licencii: slovo : LICENCIE.md
 */
function zakazaneSlova() {
  let text;
  try { text = readFileSync('sukromne/zakazane.txt', 'utf8'); } catch { return []; }
  return text.split(/\r?\n/).filter((r) => !r.trim().startsWith('#')).map((r) => {
    const [slovo, smie = ''] = r.split(' : ');
    return { slovo: slovo.trim().toLowerCase(), smie: smie.split(',').map((x) => x.trim()).filter(Boolean) };
  }).filter((x) => x.slovo.length > 2);
}

try { execFileSync('git', ['rev-parse', '--git-dir'], { stdio: 'ignore' }); } catch { console.log('Priečinok zatiaľ nie je v gite, niet čo kontrolovať.'); process.exit(0); }
process.chdir(git('rev-parse', '--show-toplevel').toString().trim());
const vsetko = process.argv.includes('--vsetko');
const subory = git(...(vsetko ? ['ls-files', '-z'] : ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'])).toString().split('\0').filter(Boolean);
const slova = zakazaneSlova();
const chyby = [];
for (const s of subory) {
  const cesta = CESTY.find(([v]) => v.test(s));
  if (cesta) { chyby.push(`${s}: ${cesta[1]}`); continue; }
  const text = textZ(git('show', `:${s}`));
  const smie = VYNIMKY[s] ?? [];
  const nalez = OBSAH.find(([id, je]) => !smie.includes(id) && je(text, s));
  if (nalez) { chyby.push(`${s}: ${nalez[2]}`); continue; }
  const male = `${s}\n${text}`.toLowerCase();
  if (slova.some((x) => male.includes(x.slovo) && !x.smie.includes(s))) chyby.push(`${s}: obsahuje slovo z tvojho súkromného zoznamu`);
}
if (!vsetko && slova.length) {
  const autor = `${git('var', 'GIT_AUTHOR_IDENT')} ${git('var', 'GIT_COMMITTER_IDENT')}`.toLowerCase();
  if (slova.some((x) => autor.includes(x.slovo))) chyby.push('podpis commitu: meno alebo e-mail je v tvojom súkromnom zozname');
}
if (chyby.length) {
  console.error(`\n${vsetko ? 'V repozitári je niečo, čo má' : 'Commit je zastavený, toto má'} ostať súkromné:\n  ${chyby.join('\n  ')}\n\nOdober ich príkazom: git restore --staged <súbor>\n`);
  process.exit(1);
}
if (vsetko) console.log(`Strážca: ${subory.length} súborov v poriadku.`);
