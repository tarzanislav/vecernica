// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { platnyToken, upravCsp, vytvorServer } from './most.mjs';
import { najdiVHistre } from '../04-jadro/src/zdroje/histra.ts';
import { najdiVTmdb } from '../04-jadro/src/zdroje/tmdb.ts';

/** Skutočné služby sa nikdy nevolajú, sieť aj tokeny sú vymyslené. */
const HISTRA = 'hst_skuska-0123456789/+==';
const TMDB = 'vymyslenykluc0123456789';
const HTML = `<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-abc='; connect-src 'none'; img-src data:">
<script>const veta = "connect-src 'none'";</script>`;

const json = (o, init) => new Response(JSON.stringify(o), init);

async function pripravKoren(t, { pristupy = { histra: HISTRA, tmdb: TMDB }, html = HTML } = {}) {
  const koren = await fs.mkdtemp(path.join(os.tmpdir(), 'vecernica-'));
  t.after(() => fs.rm(koren, { recursive: true, force: true }));
  await fs.mkdir(path.join(koren, 'sukromne', 'epg'), { recursive: true });
  await fs.mkdir(path.join(koren, '10-vydania'));
  if (html) await fs.writeFile(path.join(koren, '10-vydania', 'vecernica.html'), html);
  if (pristupy) await fs.writeFile(path.join(koren, 'sukromne', 'pristupy.json'), typeof pristupy === 'string' ? pristupy : JSON.stringify(pristupy));
  return koren;
}

async function spusti(t, { koren, siet = () => json({}), casovyLimit, teraz, ...ine } = {}) {
  koren ??= await pripravKoren(t, ine);
  const volania = [];
  const server = vytvorServer({ koren, casovyLimit, teraz, siet: async (url, o) => { volania.push({ url, o, kedy: performance.now() }); return siet(url, o); } });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const { port } = server.address();
  /** Surová požiadavka: cesta sa neupravuje a dajú sa podvrhnúť hlavičky. */
  const pytaj = (cesta, { method = 'GET', ...ine } = {}) => new Promise((ok, zle) => {
    const headers = { 'x-vecernica': '1', ...ine };
    http.request({ host: '127.0.0.1', port, path: cesta, method, headers }, (res) => {
      const kusy = [];
      res.on('data', (k) => kusy.push(k)).on('end', () => {
        const text = Buffer.concat(kusy).toString();
        ok({ stav: res.statusCode, hlavicky: res.headers, text, get json() { return JSON.parse(text); } });
      });
    }).on('error', zle).end();
  });
  const sluzba = (meno, cesta, obnov) => pytaj(`/most/${meno}?cesta=${encodeURIComponent(cesta)}${obnov ? '&obnov=1' : ''}`);
  return { koren, port, volania, pytaj, sluzba };
}

const HLADAJ = '/api/v1/catalog/movies/search?q=Vymyslen%C3%BD%20vlak';

test('stránka: CSP povolí iba mostík, hlavičky sú prísne', async (t) => {
  const { pytaj } = await spusti(t);
  const r = await pytaj('/');
  assert.equal(r.stav, 200);
  assert.match(r.text, /content="default-src 'none'; script-src 'sha256-abc='; img-src data:; connect-src 'self'"/);
  assert.ok(r.text.includes(`const veta = "connect-src 'none'";`), 'obsah skriptu sa nemení');
  assert.match(r.hlavicky['content-security-policy'], /connect-src 'self'; frame-ancestors 'none'$/);
  assert.equal(r.hlavicky['cache-control'], 'no-store');
  assert.equal(r.hlavicky['x-content-type-options'], 'nosniff');
  assert.equal(r.hlavicky['referrer-policy'], 'no-referrer');
  assert.match(upravCsp('<p>bez pravidiel</p>').politika, /connect-src 'self'/);
});

test('nezostavená stránka a neznáme cesty', async (t) => {
  const { pytaj } = await spusti(t, { html: null });
  assert.equal((await pytaj('/')).stav, 404);
  for (const c of ['/sukromne/pristupy.json', '/most', '/most/', '/most/ine', '/../package.json']) assert.equal((await pytaj(c)).stav, 404, c);
  assert.equal((await pytaj('/most/stav', { method: 'POST' })).stav, 405);
});

test('cudzí Host a Origin sa odmietnu', async (t) => {
  const { pytaj, port, volania } = await spusti(t);
  const cesta = `/most/histra?cesta=${encodeURIComponent(HLADAJ)}`;
  for (const host of ['zla.example', `zla.example:${port}`, '127.0.0.1', `127.0.0.1:${port + 1}`, `127.0.0.1:${port}.zla.example`]) {
    assert.equal((await pytaj('/', { host })).stav, 403, host);
    assert.equal((await pytaj(cesta, { host })).stav, 403, host);
  }
  for (const origin of ['https://zla.example', 'null', `https://127.0.0.1:${port}`, `http://127.0.0.1:${port + 1}`]) {
    assert.equal((await pytaj(cesta, { origin })).stav, 403, origin);
  }
  for (const s of ['cross-site', 'same-site']) assert.equal((await pytaj(cesta, { 'sec-fetch-site': s })).stav, 403, s);
  assert.equal(volania.length, 0);
  assert.equal((await pytaj('/most/stav', { host: `localhost:${port}`, origin: `http://localhost:${port}`, 'sec-fetch-site': 'same-origin' })).stav, 200);
});

test('stav hovorí iba, čo je nastavené', async (t) => {
  const { pytaj, koren } = await spusti(t);
  assert.deepEqual((await pytaj('/most/stav')).json, { histra: true, tmdb: true, epg: [] });
  const subor = path.join(koren, 'sukromne', 'pristupy.json');
  await fs.writeFile(subor, `\uFEFF${JSON.stringify({ histra: 'zlý token\r\nX: 1', tmdb: ` ${TMDB}\n` })}`);
  assert.deepEqual((await pytaj('/most/stav')).json, { histra: false, tmdb: true, epg: [] }, 'číta sa pri každej požiadavke');
  await fs.writeFile(subor, '{pokazené');
  assert.deepEqual((await pytaj('/most/stav')).json, { histra: false, tmdb: false, epg: [] });
});

test('platnosť tokenu ako v HistraApi', () => {
  assert.ok(platnyToken('hst_9fK2-x.Q~p+/abc=='));
  for (const zly of [null, '', 'short', 'abc def ghi', 'abcdefgh\r\nX-Evil: 1', 'abcdefghij\n', '"abcdefghij"', '========', 'abc=defghij', 'a'.repeat(4097)]) {
    assert.ok(!platnyToken(zly), String(zly).slice(0, 20));
  }
});

test('Histra: token ide iba v hlavičke na histra.net', async (t) => {
  const { sluzba, volania } = await spusti(t, { siet: () => json({ results: [] }) });
  assert.deepEqual((await sluzba('histra', HLADAJ)).json, { stav: 200, telo: { results: [] } });
  const [{ url, o }] = volania;
  assert.equal(url, `https://histra.net${HLADAJ}`);
  assert.equal(o.method, 'GET');
  assert.equal(o.redirect, 'manual');
  assert.equal(o.headers.Authorization, `Bearer ${HISTRA}`);
});

test('TMDB: kľúč v3 ide ako parameter, token v4 ako Bearer', async (t) => {
  const v3 = await spusti(t);
  await v3.sluzba('tmdb', 'search/movie?query=vlak');
  await v3.sluzba('tmdb', 'movie/603');
  assert.deepEqual(v3.volania.map((v) => v.url),
    [`https://api.themoviedb.org/3/search/movie?query=vlak&api_key=${TMDB}`, `https://api.themoviedb.org/3/movie/603?api_key=${TMDB}`]);
  assert.equal(v3.volania[0].o.headers.Authorization, undefined);
  const jwt = `${'a'.repeat(30)}.${'b'.repeat(30)}.${'c'.repeat(30)}`;
  const v4 = await spusti(t, { pristupy: { tmdb: jwt } });
  await v4.sluzba('tmdb', 'tv/1396?language=sk-SK');
  assert.equal(v4.volania[0].url, 'https://api.themoviedb.org/3/tv/1396?language=sk-SK');
  assert.equal(v4.volania[0].o.headers.Authorization, `Bearer ${jwt}`);
});

test('zakázané cesty sa k službe nedostanú', async (t) => {
  const { sluzba, pytaj, volania } = await spusti(t);
  for (const c of ['', '/', '/api/v1/me', '/api/v1/lists/7/items', '/api/v1/lists/', '/api/v1/lists/..', '/api/v1/lists/../me',
    'https://zla.example/api/v1/lists', '//zla.example/api/v1/lists', '@zla.example/api/v1/lists', '.zla.example/api/v1/lists',
    '/api/v1/lists\\7', '/api/v1/lists#x', '/api/v1/lists\n', '/api/v1/lists?q=a b', '/API/v1/lists', '/api/v1/lists/%37']) {
    assert.equal((await sluzba('histra', c)).stav, 400, JSON.stringify(c));
  }
  for (const c of ['/search/movie', '../3/movie/1', 'account', 'movie/603/rating', 'movie/abc', 'search/person?query=x', 'movie/1?api_key=cudzi', 'https://zla.example/']) {
    assert.equal((await sluzba('tmdb', c)).stav, 400, c);
  }
  assert.equal((await pytaj('/most/histra')).stav, 400);
  assert.equal((await pytaj('/most/histra?cesta=/api/v1/lists&cesta=/api/v1/me')).stav, 400);
  assert.equal(volania.length, 0);
});

test('bez tokenu sa služba nevolá', async (t) => {
  const { sluzba, volania } = await spusti(t, { pristupy: null });
  const r = await sluzba('histra', HLADAJ);
  assert.equal(r.stav, 401);
  assert.equal(r.json.stav, 401);
  assert.equal(volania.length, 0);
});

test('token nie je v žiadnej odpovedi ani v zázname', async (t) => {
  const zaznam = [];
  for (const m of ['log', 'error', 'warn', 'info']) t.mock.method(console, m, (...a) => zaznam.push(a.join(' ')));
  const siete = [
    (url, o) => json({ url, hlavicky: o.headers }),
    (url, o) => json({ chyba: `${url} ${o.headers.Authorization}` }, { status: 401 }),
    (url, o) => new Response(`nie je JSON ${url} ${o.headers.Authorization}`),
    (url, o) => new Response(JSON.stringify(o.headers).replaceAll('/', '\\/')),
    (url, o) => { throw new TypeError(`fetch failed ${url} ${o.headers.Authorization}`); },
    (url) => new Response(null, { status: 302, headers: { location: `${url}&x=${HISTRA}` } }),
  ];
  for (const siet of siete) {
    const s = await spusti(t, { siet });
    const odpovede = [await s.sluzba('histra', HLADAJ), await s.sluzba('tmdb', 'movie/603'), await s.pytaj('/most/stav'), await s.pytaj('/'),
      await s.pytaj('/most/epg/..%2Fpristupy.json')];
    for (const r of odpovede) {
      const vsetko = r.text + JSON.stringify(r.hlavicky);
      for (const tajne of [HISTRA, HISTRA.replaceAll('/', '\\/'), TMDB]) assert.ok(!vsetko.includes(tajne), vsetko);
    }
  }
  assert.ok(!zaznam.join('\n').includes(HISTRA) && !zaznam.join('\n').includes(TMDB));
});

test('presmerovanie, priveľká, nečitateľná a oneskorená odpoveď', async (t) => {
  const skus = async (siet, casovyLimit) => (await (await spusti(t, { siet, casovyLimit })).sluzba('histra', HLADAJ)).json;
  const presmerovana = await skus(() => new Response(null, { status: 302, headers: { location: 'https://zla.example/' } }));
  assert.equal(presmerovana.stav, 502);
  assert.match(presmerovana.telo.chyba, /presmerovala/);
  const mib = new Uint8Array(1024 * 1024).fill(32);
  let poslane = 0;
  const prud = () => new Response(new ReadableStream({ pull(c) { if (poslane++ < 50) c.enqueue(mib); else c.close(); } }));
  assert.match((await skus(prud)).telo.chyba, /priveľká/);
  assert.ok(poslane < 10, 'zvyšok sa nesťahuje');
  assert.match((await skus(() => new Response('{}', { headers: { 'content-length': '5000000' } }))).telo.chyba, /priveľká/);
  assert.match((await skus(() => new Response('<html>'))).telo.chyba, /nedá prečítať/);
  assert.deepEqual(await skus(() => new Response('<html>', { status: 500 })), { stav: 500, telo: null });
  assert.deepEqual(await skus(() => new Response(null, { status: 204 })), { stav: 204, telo: null });
  const visi = await skus((_, o) => new Promise((ok, zle) => { o.signal.addEventListener('abort', () => zle(o.signal.reason)); }), 50);
  assert.equal(visi.stav, 504);
});

test('po 429 sa služba nechá na pokoji', async (t) => {
  const { sluzba, volania } = await spusti(t, { siet: () => new Response('', { status: 429, headers: { 'retry-after': '7' } }) });
  assert.deepEqual((await sluzba('histra', HLADAJ)).json, { stav: 429, telo: null, cakajMs: 7000 });
  const druha = (await sluzba('histra', HLADAJ)).json;
  assert.equal(druha.stav, 429);
  assert.ok(druha.cakajMs > 5000 && druha.cakajMs <= 7000);
  assert.equal(volania.length, 1);
});

test('najviac jedna požiadavka za sekundu na každú službu', async (t) => {
  const { sluzba, volania } = await spusti(t);
  await Promise.all([1, 2, 3].flatMap((i) => [sluzba('histra', `${HLADAJ}${i}`), sluzba('tmdb', `movie/${i}`)]));
  const casy = (kto) => volania.filter((v) => v.url.includes(kto)).map((v) => v.kedy);
  // Časovač Windows sa smie ozvať o pár milisekúnd skôr.
  const rozostupy = (c) => c.slice(1).map((x, i) => x - c[i]);
  assert.ok(rozostupy(casy('histra')).every((r) => r >= 970), String(rozostupy(casy('histra'))));
  assert.ok(rozostupy(casy('tmdb')).every((r) => r >= 970), String(rozostupy(casy('tmdb'))));
});

test('EPG: vydá iba súbory z výpisu, rozbalené', async (t) => {
  const { pytaj, koren } = await spusti(t);
  const epg = path.join(koren, 'sukromne', 'epg');
  const xml = '<?xml version="1.0"?><tv><channel id="vymyslená"/></tv>';
  await fs.writeFile(path.join(epg, 'môj program.xml'), xml);
  await fs.writeFile(path.join(epg, 'balik.xml.gz'), gzipSync(xml));
  await fs.writeFile(path.join(epg, 'zly.xml.gz'), Buffer.concat([gzipSync(xml).subarray(0, 20)]));
  await fs.writeFile(path.join(epg, 'poznamky.txt'), 'nie');
  await fs.mkdir(path.join(epg, 'priecinok.xml'));
  await fs.writeFile(path.join(koren, 'sukromne', 'tajne.xml'), 'tajné');
  try {
    await fs.symlink(path.join(koren, 'sukromne', 'pristupy.json'), path.join(epg, 'odkaz.xml'));
    await fs.symlink(path.join(koren, 'sukromne'), path.join(epg, 'von'));
  } catch (e) {
    if (e.code !== 'EPERM') throw e; // Windows bez oprávnenia na odkazy
    t.diagnostic('Odkazy sa tu nedajú vytvoriť, ich časť sa neskúšala.');
  }

  assert.deepEqual((await pytaj('/most/stav')).json.epg, ['balik.xml.gz', 'môj program.xml', 'zly.xml.gz']);
  const r = await pytaj(`/most/epg/${encodeURIComponent('môj program.xml')}`);
  assert.equal(r.text, xml);
  assert.match(r.hlavicky['content-type'], /^application\/xml/);
  assert.match(r.hlavicky['content-security-policy'], /sandbox/);
  assert.equal((await pytaj('/most/epg/balik.xml.gz')).text, xml);
  assert.equal((await pytaj('/most/epg/zly.xml.gz')).stav, 422);
  for (const c of ['odkaz.xml', 'poznamky.txt', 'priecinok.xml', '', '.', '..', '../tajne.xml', '..%2Ftajne.xml', '..%5Ctajne.xml', '%2e%2e%2ftajne.xml',
    'von/tajne.xml', 'von%2Ftajne.xml', encodeURIComponent(path.join(koren, 'sukromne', 'tajne.xml')), 'balik.xml.gz%00', '%zz']) {
    const o = await pytaj(`/most/epg/${c}`);
    assert.ok(o.stav === 404 || o.stav === 400, `${c}: ${o.stav}`);
    assert.ok(!o.text.includes('tajné') && !o.text.includes(HISTRA), c);
  }
});

test('jadro a mostík si rozumejú', async (t) => {
  const { sluzba } = await spusti(t, { siet: (u) => {
    const { hostname, pathname } = new URL(u);
    if (hostname === 'histra.net') {
      return json({ results: [{ id: 77, title: 'Vymyslený vlak', original_title: 'Vymyslený vlak', release_date: '2019-05-30', external_ids: { tmdb: '9001' } }] });
    }
    const film = { id: 9001, title: 'Vymyslený vlak', original_title: 'Vymyslený vlak', release_date: '2019-05-30', runtime: 118 };
    return json(pathname.startsWith('/3/search/') ? { results: [film] } : film);
  } });
  const dotaz = { druh: 'movie', nazov: 'Vymyslený vlak & spol.', povodny: 'Vymyslený vlak', rok: 2019 };
  assert.deepEqual(await najdiVHistre(async (c) => (await sluzba('histra', c)).json, dotaz), { cislo: 77, tmdb: 9001, nazov: 'Vymyslený vlak', rok: 2019 });
  const v = await najdiVTmdb(async (c) => (await sluzba('tmdb', c)).json, dotaz);
  assert.equal(v.tmdb, 'movie/9001');
  assert.equal(v.dlzkaFilmu, 118);
});

test('mostík odpovedá iba stránke Večernice, ktorá pošle vlastnú hlavičku', async (t) => {
  const { pytaj, volania } = await spusti(t);
  assert.equal((await pytaj('/most/stav')).stav, 200);
  for (const cesta of ['/most/stav', `/most/histra?cesta=${encodeURIComponent(HLADAJ)}`]) assert.equal((await pytaj(cesta, { 'x-vecernica': '' })).stav, 403);
  assert.equal((await pytaj('/', { 'x-vecernica': '' })).stav, 200);
  assert.equal(volania.length, 0);
});

/** Hodiny, ktoré sa posúvajú iba na povel, a rozostupy bez čakania. */
const hodiny = (cas = new Date(2026, 11, 26, 9).getTime()) => ({ teraz: () => cas, posun: (h) => { cas += h * 3_600_000; } });
const ZOZNAMY = '/api/v1/lists?limit=500&offset=0';

test('šetrnosť: tá istá otázka ide von raz, aj zo štyroch zariadení a po reštarte', async (t) => {
  const c = hodiny();
  const a = await spusti(t, { teraz: c.teraz, siet: () => json({ lists: [1] }) });
  const odpovede = await Promise.all([1, 2, 3, 4].map(() => a.sluzba('histra', ZOZNAMY)));
  assert.ok(odpovede.every((o) => o.json.telo.lists.length === 1));
  c.posun(5);
  const b = await spusti(t, { koren: a.koren, teraz: c.teraz });
  assert.deepEqual((await b.sluzba('histra', ZOZNAMY)).json, { stav: 200, telo: { lists: [1] }, zPamati: c.teraz() - 5 * 3_600_000 });
  assert.equal(a.volania.length + b.volania.length, 1);
  c.posun(20);
  await b.sluzba('histra', ZOZNAMY);
  assert.equal(b.volania.length, 1, 'po dni sa zoznamy obnovia');
});

test('šetrnosť: ani na želanie sa server nepýta častejšie než raz za hodinu', async (t) => {
  const c = hodiny();
  const { sluzba, volania } = await spusti(t, { teraz: c.teraz });
  for (let i = 0; i < 10; i++) await sluzba('histra', ZOZNAMY, true);
  assert.equal(volania.length, 1);
  c.posun(1.1);
  await sluzba('histra', ZOZNAMY, true);
  assert.equal(volania.length, 2);
});

test('šetrnosť: denný strop platí aj po reštarte a nový deň ho vynuluje', async (t) => {
  const c = hodiny();
  const { koren, sluzba, volania } = await spusti(t, { teraz: c.teraz });
  await fs.mkdir(path.join(koren, 'sukromne', 'pamat'), { recursive: true });
  await fs.writeFile(path.join(koren, 'sukromne', 'pamat', 'pocitadlo.json'), JSON.stringify({ den: '2026-12-26', pocty: { histra: 39 } }));
  assert.equal((await sluzba('histra', ZOZNAMY)).json.stav, 200);
  const nad = (await sluzba('histra', HLADAJ)).json;
  assert.equal(nad.stav, 429);
  assert.equal(nad.strop, true);
  assert.equal(nad.cakajMs, 15 * 3_600_000, 'do polnoci');
  assert.equal((await sluzba('histra', ZOZNAMY)).json.stav, 200, 'zapamätané funguje ďalej');
  assert.equal(volania.length, 1);
  c.posun(16);
  assert.equal((await sluzba('histra', HLADAJ)).json.stav, 200);
});

test('šetrnosť: nezmenený obsah sa nesťahuje a po chybe má server pokoj', async (t) => {
  const c = hodiny();
  let odpoved = () => json({ lists: [1] }, { headers: { etag: '"v1"' } });
  const { sluzba, volania } = await spusti(t, { teraz: c.teraz, siet: () => odpoved() });
  await sluzba('histra', ZOZNAMY);
  c.posun(25);
  odpoved = () => new Response(null, { status: 304 });
  assert.deepEqual((await sluzba('histra', ZOZNAMY)).json.telo, { lists: [1] });
  assert.equal(volania[1].o.headers['If-None-Match'], '"v1"');
  c.posun(25);
  odpoved = () => new Response('', { status: 503 });
  assert.deepEqual((await sluzba('histra', ZOZNAMY)).json.telo, { lists: [1] }, 'pri výpadku stačí staršia odpoveď');
  for (let i = 0; i < 5; i++) await sluzba('histra', `${HLADAJ}${i}`);
  assert.equal(volania.length, 3, 'počas prestávky nejde von nič');
});

test('šetrnosť: iný token nedostane cudzie zapamätané zoznamy', async (t) => {
  const { koren, sluzba, volania } = await spusti(t);
  await sluzba('histra', ZOZNAMY);
  await fs.writeFile(path.join(koren, 'sukromne', 'pristupy.json'), JSON.stringify({ histra: 'hst_iny-0123456789' }));
  await sluzba('histra', ZOZNAMY);
  assert.equal(volania.length, 2);
  for (const f of await fs.readdir(path.join(koren, 'sukromne', 'pamat'))) assert.ok(!f.includes('hst_') && !(await fs.readFile(path.join(koren, 'sukromne', 'pamat', f), 'utf8')).includes('hst_'));
});
