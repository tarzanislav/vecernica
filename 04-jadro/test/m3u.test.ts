// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Stanica } from '../../03-data/schema/program.ts';
import { adresaProgramuM3u, adresaXtream, citajM3u, stanicePodlaM3u } from '../index.ts';

// Značky sa skladajú, aby test nevyzeral ako skutočný zoznam.
const E = '#EXT';
const ZOZNAM = [`${E}M3U url-tvg="http://server.invalid/x?username=ja&password=tajne"`,
  `${E}INF:-1 tvg-id="7" tvg-logo="http://server.invalid/a.png" group-title="Slovenské",Lesná, HD`, `${E}GRP:x`, 'http://server.invalid/live/ja/tajne/7.ts',
  `${E}INF:-1,Bez údajov`, 'http://server.invalid/ja/tajne/8',
  `${E}INF:-1 tvg-id="" group-title="TV: Erotické",Nočná HD`, 'http://server.invalid/ja/tajne/9',
  `${E}INF:-1 tvg-id="1" group-title="Filmy",Film z videotéky`, 'http://server.invalid/movie/ja/tajne/1.mkv',
  `${E}INF:-1 tvg-id="99" group-title="Šport",Neznáma`, 'http://server.invalid/ja/tajne/10'].join('\r\n');

test('zo zoznamu staníc ostanú iba názvy, id a skupiny', () => {
  const v = citajM3u(ZOZNAM);
  assert.deepEqual(v, [{ id: '7', nazov: 'Lesná, HD', skupina: 'Slovenské' }, { id: '', nazov: 'Bez údajov', skupina: '' }, { id: '', nazov: 'Nočná HD', skupina: 'TV: Erotické' }, { id: '99', nazov: 'Neznáma', skupina: 'Šport' }]);
  assert.ok(!/tajne|invalid/.test(JSON.stringify(v)));
  assert.deepEqual(citajM3u('nič'), []);
});

test('zoznam zapne stanice podľa id aj názvu, stanice pre dospelých drží bokom', () => {
  const s = (id: string, nazov: string): Stanica => ({ id, nazov, poradie: 4 });
  const v = stanicePodlaM3u([s('7', 'Lesná'), s('b', 'Bez údajov'), s('n', 'Nočná'), s('i', 'Iná')], citajM3u(ZOZNAM));
  assert.deepEqual([[...v.mame], [...v.dospeli], v.bezProgramu], [['7', 'b'], ['n'], ['Neznáma']]);
});

test('adresa programu z prvého riadka zoznamu', () => {
  assert.equal(adresaProgramuM3u(ZOZNAM), 'http://server.invalid/x?username=ja&password=tajne');
  assert.equal(adresaProgramuM3u(`${E}M3U x-tvg-url="ftp://x/a, https://server.invalid/b.xml.gz"`), 'https://server.invalid/b.xml.gz');
  assert.equal(adresaProgramuM3u(`${E}M3U\n${E}INF:-1 url-tvg="http://server.invalid/z",X`), '');
});

test('server, meno a heslo dajú adresu programu', () => {
  const v = 'http://server.invalid:8080/xmltv.php?username=ja&password=a%26b%20c';
  for (const s of ['server.invalid:8080', 'http://server.invalid:8080/', 'http://server.invalid:8080/get.php?username=x&password=y', 'http://server.invalid:8080/player_api.php']) assert.equal(adresaXtream(s, 'ja', 'a&b c'), v);
  assert.equal(adresaXtream('https://server.invalid/tv/', 'ja', 'x'), 'https://server.invalid/tv/xmltv.php?username=ja&password=x');
});
