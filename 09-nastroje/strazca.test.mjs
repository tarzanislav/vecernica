// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const tu = dirname(fileURLToPath(import.meta.url));
const XML = '<?xml version="1.0"?><tv><channel id="a"/></tv>';

function skus(subor, obsah, zakazane = '') {
  const d = mkdtempSync(join(tmpdir(), 'strazca-'));
  try {
    const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: d, stdio: 'pipe' });
    git('init', '-q');
    mkdirSync(join(d, '09-nastroje/git-hooks'), { recursive: true });
    copyFileSync(join(tu, 'strazca.mjs'), join(d, '09-nastroje/strazca.mjs'));
    copyFileSync(join(tu, 'git-hooks/pre-commit'), join(d, '09-nastroje/git-hooks/pre-commit'));
    git('config', 'core.hooksPath', '09-nastroje/git-hooks');
    mkdirSync(dirname(join(d, subor)), { recursive: true });
    writeFileSync(join(d, subor), obsah);
    if (zakazane) { mkdirSync(join(d, 'sukromne'), { recursive: true }); writeFileSync(join(d, 'sukromne/zakazane.txt'), zakazane); }
    git('add', '-f', subor);
    return spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'x'], { cwd: d }).status;
  } finally { rmSync(d, { recursive: true, force: true }); }
}

test('bežný súbor prejde', () => assert.equal(skus('a/kod.ts', 'export const a = 1;'), 0));
test('adresa s premennými namiesto hesla prejde', () => assert.equal(skus('a/kod.ts', 'const u = `http://a.example/x?username=${m}&password=${h}`;'), 0));
test('vlastné zakázané slovo zastaví súbor aj bez ohľadu na veľkosť písmen', () => {
  assert.notEqual(skus('a.md', 'Toto spravil Tajný Poskytovateľ.', '# moje\ntajný poskytovateľ\n'), 0);
  assert.equal(skus('a.md', 'Bežný text.', '# moje\ntajný poskytovateľ\n'), 0);
  assert.equal(skus('LICENCIE.md', 'Autor: Iný projekt', 'iný projekt : LICENCIE.md'), 0);
  assert.notEqual(skus('a.md', 'Autor: Iný projekt', 'iný projekt : LICENCIE.md'), 0);
});
for (const [meno, subor, obsah] of [
  ['priečinok sukromne', 'sukromne/epg/x.txt', 'nič'],
  ['XMLTV s nevinným názvom', 'data/poznamky.xml', XML],
  ['XMLTV v gzip s nevinným názvom', 'data/obrazok.bin', gzipSync(XML)],
  ['zoznam M3U', 'zoznam.txt', '#EXTM3U\n#EXTINF:-1,A'],
  ['prihlásenie IPTV', 'odkaz.md', 'http://a.example/get.php?username=abc&password=def&type=m3u'],
  ['token Histry', 'x.ts', `const t = 'hst_${'a1'.repeat(12)}'`],
  ['prístupy', 'cfg/pristupy.json', '{}'],
  ['zoznamy z Histry', 'data/histra-lists.json', '[]'],
  ['XMLTV v dvojitom gzip', 'data/b.bin', gzipSync(gzipSync(XML))],
  ['XMLTV v UTF-16', 'data/c.txt', Buffer.from(`\ufeff${XML}`, 'utf16le')],
  ['XMLTV s dlhým komentárom', 'data/d.xml', XML.replace('<channel', `<!--${'x'.repeat(30_000)}--><channel`)],
  ['program prevedený do JSON', 'data/e.json', JSON.stringify(Array.from({ length: 150 }, (_, i) => ({ od: i, do: i + 1, nazov: 'A' })))],
  ['archív', 'data/f.zip', 'PK'],
  ['záloha prístupov', 'cfg/pristupy - kopia.json', '{}'],
  ['zoznam staníc bez hlavičky', 'g.txt', '#EXTINF:-1,A\nhttp://a.example/1'],
  ['prihlásenie IPTV v ceste', 'h.md', 'http://a.example/live/meno/heslo1/123.ts'],
  ['prihlásenie IPTV v inom poradí', 'i.html', 'http://a.example/x?password=def&amp;type=m3u&amp;username=abc'],
  ['kľúč TMDB', 'j.ts', `const tmdb = '${'0a'.repeat(16)}'`],
  ['cesta z počítača', 'k.md', 'C:\\Users\\meno\\epg'],
  ['e-mail', 'l.md', `napíš na niekto@${'domena'}.sk`],
]) test(`zastaví: ${meno}`, () => assert.notEqual(skus(subor, obsah), 0));
