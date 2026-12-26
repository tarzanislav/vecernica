// SPDX-License-Identifier: Apache-2.0
/**
 * Večernica: miestny mostík.
 *
 * Beží iba na tomto počítači (127.0.0.1). Podáva hotovú stránku a za ňu sa pýta
 * Histry a TMDB, aby sa tokeny nikdy nedostali do prehliadača. Súkromné súbory
 * číta z priečinka sukromne:
 *   sukromne/pristupy.json   { "histra": "…", "tmdb": "…" }
 *   sukromne/epg/*.xml(.gz)  vlastný program staníc
 *   sukromne/pamat           zapamätané odpovede a počítadlo požiadaviek
 *
 * Spustenie: node 07-server/most.mjs   (iný port: premenná VECERNICA_PORT)
 */
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { DEN, PO_CHYBE, PO_ODMIETNUTI, vytvorSetrnost } from './setrnost.mjs';

const rozbal = promisify(zlib.gunzip);

const ADRESA = '127.0.0.1';
const PORT = 4710;
const MIB = 1024 * 1024;
const NAJVIAC_ODPOVED = 4 * MIB;
const NAJVIAC_EPG = 256 * MIB;
const NAJVIAC_CAKANIE = DEN;
/** Správca servera podľa toho vie, kto sa pýta. */
const PREDSTAVENIE = 'Vecernica (+https://github.com/tarzanislav/vecernica)';

/** Token pre hlavičku Bearer (RFC 6750, token68). */
export const platnyToken = (t) =>
  typeof t === 'string' && t.length >= 8 && t.length <= 4096 && /^[A-Za-z0-9\-._~+/]+=*$/.test(t);

/** Kľúč v4 (JWT) má dve bodky a je dlhý, kľúč v3 je krátky. */
const jeTmdbV4 = (t) => t.length > 60 && t.split('.').length === 3;

const SLUZBY = {
  histra: {
    nazov: 'Histra',
    zaklad: 'https://histra.net',
    vzor: /^\/api\/v1\/(?:catalog\/(?:movies|shows)\/search|lists|lists\/\d+)$/,
    zaSekundu: 1,
    // Strop na deň pre celú domácnosť. Bežný deň si vystačí s niekoľkými.
    strop: 40,
    /** Hľadaný titul sa nemení, zoznamy stačí obnoviť raz za deň. */
    platnost: (cesta) => (cesta.includes('/search') ? 30 * DEN : DEN),
    chyba: 'Token Histry nie je nastavený alebo má neplatný tvar.',
  },
  tmdb: {
    nazov: 'TMDB',
    zaklad: 'https://api.themoviedb.org/3/',
    vzor: /^(?:search\/(?:movie|tv)|(?:movie|tv)\/\d+)$/,
    zaSekundu: 1,
    strop: 40,
    platnost: () => 30 * DEN,
    chyba: 'Kľúč TMDB nie je nastavený alebo má neplatný tvar.',
  },
};

// ---------- súkromné súbory ----------

/** Prečíta tokeny. Neplatné sa vynechajú; hodnoty sa nikdy nikam nevypisujú. */
async function citajPristupy(koren) {
  let text;
  try {
    text = await fs.readFile(path.join(koren, 'sukromne', 'pristupy.json'), 'utf8');
  } catch (e) {
    return { poznamka: e.code === 'ENOENT' ? '' : 'Súbor sukromne/pristupy.json sa nedá otvoriť.' };
  }
  try {
    const p = JSON.parse(text.replace(/^\uFEFF/, ''));
    const v = { poznamka: '' };
    for (const meno of Object.keys(SLUZBY)) {
      const t = typeof p?.[meno] === 'string' ? p[meno].trim() : '';
      if (platnyToken(t)) v[meno] = t;
      else if (t) v.poznamka += `${SLUZBY[meno].chyba} `;
    }
    return v;
  } catch {
    return { poznamka: 'Súbor sukromne/pristupy.json nie je platný JSON.' };
  }
}

/** Súbory s programom: meno → skutočná cesta. Odkazy vedúce von z priečinka sa vynechajú. */
async function vypisEpg(koren) {
  const vypis = new Map();
  try {
    const priecinok = await fs.realpath(path.join(koren, 'sukromne', 'epg'));
    for (const meno of (await fs.readdir(priecinok)).sort()) {
      if (meno.startsWith('.') || !/\.xml(\.gz)?$/i.test(meno)) continue;
      try {
        const skutocna = await fs.realpath(path.join(priecinok, meno));
        if (path.dirname(skutocna) === priecinok && (await fs.stat(skutocna)).isFile()) vypis.set(meno, skutocna);
      } catch { /* zmazaný súbor alebo odkaz do prázdna */ }
    }
  } catch { /* priečinok nie je */ }
  return vypis;
}

// ---------- odpovede ----------

const SPOLOCNE = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

function posli(res, stav, telo, hlavicky = {}) {
  if (res.destroyed) return;
  res.writeHead(stav, {
    ...SPOLOCNE,
    // Údaje nie sú stránka: ani keby sa otvorili priamo, nič sa z nich nespustí.
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; sandbox",
    ...hlavicky,
    'Content-Length': Buffer.byteLength(telo),
  });
  res.end(telo);
}

const posliJson = (res, stav, o, hlavicky) =>
  posli(res, stav, JSON.stringify(o), { 'Content-Type': 'application/json; charset=utf-8', ...hlavicky });

/** Odmietnutie samotným mostíkom; tvar je rovnaký ako odpoveď služby. */
const odmietni = (res, stav, chyba, hlavicky) => posliJson(res, stav, { stav, telo: { chyba } }, hlavicky);

/** V pravidlách stránky povolí spojenie s mostíkom a s ničím iným. */
export function upravCsp(html) {
  const nahradne = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'self'";
  let politika = '';
  const upravene = html.replace(/<meta\b[^>]*http-equiv\s*=\s*["']?Content-Security-Policy["']?[^>]*>/i, (znacka) =>
    znacka.replace(/(\bcontent\s*=\s*)("[^"]*"|'[^']*')/i, (_, zaciatok, hodnota) => {
      const pravidla = hodnota.slice(1, -1).split(';').map((p) => p.trim().replace(/\s+/g, ' ')).filter(Boolean)
        .filter((p) => !/^connect-src\b/i.test(p));
      politika = [...pravidla, "connect-src 'self'"].join('; ');
      return `${zaciatok}"${politika}"`;
    }));
  return { html: upravene, politika: /^[\x20-\x7e]+$/.test(politika) ? politika : nahradne };
}

// ---------- služby na internete ----------

/** Rozostupy medzi požiadavkami. */
function vytvorTempo(zaSekundu) {
  const rozostup = 1000 / zaSekundu;
  let dalsia = 0;
  return {
    async pockaj() {
      const kedy = Math.max(performance.now(), dalsia);
      dalsia = kedy + rozostup;
      // Časovač sa môže zobudiť o chlp skôr.
      for (let z; (z = kedy - performance.now()) > 0;) await new Promise((ok) => setTimeout(ok, Math.ceil(z)));
    },
  };
}

/** Úplná adresa, alebo null, ak cesta nie je povolená. */
function zostavAdresu(sluzba, cesta) {
  if (!cesta || cesta.length > 2000 || /[^\x21-\x7e]|[\\#]/.test(cesta)) return null;
  const [cista] = cesta.split('?', 1);
  if (!sluzba.vzor.test(cista)) return null;
  const url = new URL(sluzba.zaklad + cesta);
  const zaklad = new URL(sluzba.zaklad);
  const ocakavana = new URL(sluzba.zaklad + cista).pathname;
  if (url.origin !== zaklad.origin || url.username || url.password || url.pathname !== ocakavana) return null;
  if (url.searchParams.has('api_key')) return null;
  return url;
}

function cakanie(odpoved) {
  const h = odpoved.headers.get('retry-after');
  const ms = !h ? NaN : /^\d+$/.test(h.trim()) ? Number(h) * 1000 : Date.parse(h) - Date.now();
  return ms > 0 ? Math.min(ms, NAJVIAC_CAKANIE) : undefined;
}

class Privelka extends Error {}

async function citajObmedzene(odpoved) {
  if (Number(odpoved.headers.get('content-length')) > NAJVIAC_ODPOVED) {
    await odpoved.body?.cancel();
    throw new Privelka();
  }
  const kusy = [];
  let spolu = 0;
  for await (const kus of odpoved.body ?? []) {
    spolu += kus.byteLength;
    if (spolu > NAJVIAC_ODPOVED) throw new Privelka(); // koniec cyklu zruší aj prenos
    kusy.push(kus);
  }
  return Buffer.concat(kusy).toString('utf8');
}

/** Keby služba token vrátila v odpovedi, do prehliadača sa nedostane. */
function zakryToken(text, token) {
  for (const t of [token, token.replaceAll('/', '\\/'), encodeURIComponent(token)]) text = text.replaceAll(t, '***');
  return text;
}

async function opytajSa({ siet, meno, sluzba, url, token, casovyLimit, setrnost, etag }) {
  const zle = (stav, chyba) => ({ stav, telo: { chyba } });
  const hlavicky = { Accept: 'application/json', 'User-Agent': PREDSTAVENIE, ...(etag ? { 'If-None-Match': etag } : {}) };
  if (meno === 'histra' || jeTmdbV4(token)) hlavicky.Authorization = `Bearer ${token}`;
  else url.search += `${url.search ? '&' : '?'}api_key=${encodeURIComponent(token)}`;
  try {
    const o = await siet(url.href, {
      method: 'GET', headers: hlavicky, redirect: 'manual', credentials: 'omit', signal: AbortSignal.timeout(casovyLimit),
    });
    if (o.status === 304 && etag) { await o.body?.cancel(); return { stav: 200, telo: null, nezmenene: true }; }
    if ((o.status >= 300 && o.status < 400) || o.type === 'opaqueredirect') {
      await o.body?.cancel();
      return zle(502, `${sluzba.nazov}: služba presmerovala inam, odpoveď sa nepoužila.`);
    }
    let cakajMs = cakanie(o);
    if (o.status === 429) cakajMs ??= PO_ODMIETNUTI;
    if (o.status === 429 || o.status >= 500) await setrnost.pauza(meno, cakajMs ?? PO_CHYBE);
    const text = zakryToken(await citajObmedzene(o), token);
    let telo = null;
    if (text.trim()) {
      try {
        telo = JSON.parse(text);
      } catch {
        if (o.ok) return zle(502, `${sluzba.nazov}: odpoveď sa nedá prečítať.`);
      }
    }
    const novy = o.headers.get('etag');
    return { stav: o.status, telo, ...(cakajMs ? { cakajMs } : {}), ...(novy && novy.length < 200 ? { etag: novy } : {}) };
  } catch (e) {
    // Text pôvodnej chyby sa neposiela ďalej, mohol by obsahovať adresu s kľúčom.
    await setrnost.pauza(meno, PO_CHYBE);
    if (e instanceof Privelka) return zle(502, `${sluzba.nazov}: odpoveď je priveľká, nepoužila sa.`);
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') return zle(504, `${sluzba.nazov}: služba neodpovedala včas.`);
    return zle(502, `${sluzba.nazov}: služba nie je dostupná.`);
  }
}

// ---------- server ----------

/**
 * Vytvorí server, ešte nepočúva. `siet` nahrádza fetch v testoch,
 * `casovyLimit` je čas na jednu odpoveď služby v milisekundách, `teraz` hodiny.
 */
export function vytvorServer({ koren, siet = globalThis.fetch, casovyLimit = 15_000, teraz = Date.now }) {
  const setrnost = vytvorSetrnost({ koren, teraz });
  const tempa = Object.fromEntries(Object.entries(SLUZBY).map(([m, s]) => [m, vytvorTempo(s.zaSekundu)]));

  async function stranka(res) {
    let subor;
    try {
      subor = await fs.readFile(path.join(koren, '10-vydania', 'vecernica.html'), 'utf8');
    } catch {
      return posli(res, 404, 'Stránka ešte nie je zostavená. Spusti: npm run zostav\n', { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    const { html, politika } = upravCsp(subor);
    posli(res, 200, html, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': `${politika}; frame-ancestors 'none'`,
    });
  }

  async function sluzbaNaNete(meno, parametre, res) {
    const sluzba = SLUZBY[meno];
    const cesty = parametre.getAll('cesta');
    const url = cesty.length === 1 ? zostavAdresu(sluzba, cesty[0]) : null;
    if (!url) return odmietni(res, 400, `Táto cesta služby ${sluzba.nazov} nie je povolená.`);
    const token = (await citajPristupy(koren))[meno];
    if (!token) return odmietni(res, 401, sluzba.chyba);
    const cesta = cesty[0];
    posliJson(res, 200, await setrnost.odpoved(
      { meno, cesta, token, platnost: sluzba.platnost(cesta), strop: sluzba.strop, obnov: parametre.get('obnov') === '1' },
      async (etag) => {
        await tempa[meno].pockaj();
        const cakajMs = await setrnost.zostavaPauza(meno); // medzitým si mohla služba vyžiadať prestávku
        if (cakajMs) return { stav: 429, telo: null, cakajMs };
        return opytajSa({ siet, meno, sluzba, url, token, casovyLimit, setrnost, etag });
      },
    ));
  }

  async function epg(surove, res) {
    let meno;
    try { meno = decodeURIComponent(surove); } catch { return odmietni(res, 400, 'Neplatný názov súboru.'); }
    const cesta = (await vypisEpg(koren)).get(meno);
    if (!cesta) return odmietni(res, 404, 'Taký súbor s programom tu nie je.');
    let obsah;
    try {
      if ((await fs.stat(cesta)).size > NAJVIAC_EPG) throw new Privelka();
      obsah = await fs.readFile(cesta);
      if (obsah[0] === 0x1f && obsah[1] === 0x8b) obsah = await rozbal(obsah, { maxOutputLength: NAJVIAC_EPG });
    } catch {
      return odmietni(res, 422, 'Súbor s programom je poškodený alebo priveľký.');
    }
    // Bez charset: kódovanie si XML hlási samo.
    posli(res, 200, obsah, { 'Content-Type': 'application/xml' });
  }

  async function obsluz(req, res) {
    // Adresa musí byť miestna, inak by nás cudzia stránka oslovila cez vlastnú doménu (DNS rebinding).
    const miestne = [`127.0.0.1:${req.socket.localPort}`, `localhost:${req.socket.localPort}`];
    if (!miestne.includes(String(req.headers.host ?? '').toLowerCase())) return odmietni(res, 403, 'Neznáma adresa servera.');
    const { origin } = req.headers;
    if (origin !== undefined && !miestne.some((m) => origin === `http://${m}`)) return odmietni(res, 403, 'Cudzia stránka nemá prístup.');
    if (req.method !== 'GET') return odmietni(res, 405, 'Mostík iba číta.', { Allow: 'GET' });

    let url;
    try { url = new URL(req.url, `http://${miestne[0]}`); } catch { return odmietni(res, 400, 'Neplatná adresa.'); }
    const { pathname } = url;
    if (pathname === '/') return stranka(res);
    if (!pathname.startsWith('/most/')) return odmietni(res, 404, 'Tu nič nie je.');
    // Obrázok či skript na cudzej stránke neposiela Origin, prehliadač to však prezradí takto.
    const odkial = req.headers['sec-fetch-site'];
    if (odkial !== undefined && odkial !== 'same-origin' && odkial !== 'none') return odmietni(res, 403, 'Cudzia stránka nemá prístup.');

    // Vlastnú hlavičku vie poslať iba stránka Večernice; cudzia by na ňu potrebovala povolenie.
    if (req.headers['x-vecernica'] !== '1') return odmietni(res, 403, 'Mostík odpovedá iba stránke Večernice.');

    if (pathname === '/most/stav') {
      const [p, e] = await Promise.all([citajPristupy(koren), vypisEpg(koren)]);
      return posliJson(res, 200, { histra: Boolean(p.histra), tmdb: Boolean(p.tmdb), epg: [...e.keys()] });
    }
    if (pathname === '/most/histra') return sluzbaNaNete('histra', url.searchParams, res);
    if (pathname === '/most/tmdb') return sluzbaNaNete('tmdb', url.searchParams, res);
    if (pathname.startsWith('/most/epg/')) return epg(pathname.slice('/most/epg/'.length), res);
    return odmietni(res, 404, 'Tu nič nie je.');
  }

  return http.createServer((req, res) => {
    obsluz(req, res).catch(() => {
      console.error('Mostík: neočakávaná chyba pri spracovaní požiadavky.');
      if (res.headersSent) res.destroy();
      else odmietni(res, 500, 'Neočakávaná chyba mostíka.');
    });
  });
}

/** Prehliadač sa otvorí až vtedy, keď mostík naozaj počúva. */
function otvorPrehliadac(adresa) {
  const [program, ...a] = process.platform === 'win32' ? ['cmd', '/c', 'start', '', adresa] : [process.platform === 'darwin' ? 'open' : 'xdg-open', adresa];
  spawn(program, a, { stdio: 'ignore', detached: true }).on('error', () => console.log(`  Otvor v prehliadači ${adresa}`)).unref();
}

async function spusti() {
  const koren = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const zadany = process.env.VECERNICA_PORT;
  const port = zadany ? Number(zadany) : PORT;
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    console.error('VECERNICA_PORT musí byť číslo od 1024 do 65535.');
    process.exitCode = 1;
    return;
  }
  const server = vytvorServer({ koren });
  server.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE'
      ? `Port ${port} je obsadený. Mostík už možno beží, alebo zvoľ iný port premennou VECERNICA_PORT.`
      : `Mostík sa nedá spustiť (${e.code ?? 'neznáma chyba'}).`);
    process.exitCode = 1;
  });
  server.listen(port, ADRESA, async () => {
    const p = await citajPristupy(koren);
    const e = await vypisEpg(koren);
    console.log(`Večernica beží na http://${ADRESA}:${port}/ (iba na tomto počítači, koniec: Ctrl+C)`);
    console.log(`  Histra: ${p.histra ? `nastavená, dnes ${await vytvorSetrnost({ koren }).pocet('histra')} z najviac ${SLUZBY.histra.strop} požiadaviek` : 'nie je nastavená'}`);
    console.log(`  TMDB: ${p.tmdb ? 'nastavené' : 'nie je nastavené'}`);
    console.log(`  Vlastný program: ${e.size ? [...e.keys()].join(', ') : 'žiadny súbor v sukromne/epg'}`);
    if (p.poznamka) console.log(`  Pozor: ${p.poznamka.trim()}`);
    if (process.argv.includes('--otvor')) otvorPrehliadac(`http://${ADRESA}:${port}`);
  });
}

const jeHlavny = () => {
  try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
};
if (process.argv[1] && jeHlavny()) await spusti();
