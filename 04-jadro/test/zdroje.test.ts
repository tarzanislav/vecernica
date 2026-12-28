// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { ChybaZdroja, citajUlozeneZoznamy, citajZoznam, klucNazvu, najdiVHistre, pridajDoHistry, vycisti, zoznamSaNezmenil, zoznamyHistry } from '../src/zdroje/histra.ts';
import type { OdpovedSiete, Siet } from '../src/zdroje/histra.ts';
import { najdiVTmdb } from '../src/zdroje/tmdb.ts';

/** Všetky tituly, čísla a odpovede sú vymyslené. */
function falosna(odpoved: (u: URL) => unknown): { siet: Siet; cesty: string[] } {
  const cesty: string[] = [];
  return {
    cesty,
    siet: async (cesta) => {
      cesty.push(cesta);
      const telo = odpoved(new URL(cesta, 'https://skuska.test/'));
      return telo === undefined ? { stav: 404, telo: null } : { stav: 200, telo };
    },
  };
}
const stale = (o: OdpovedSiete): Siet => async () => o;

const film = (id: number, title: string, rok: number | null, tmdb?: number | string, original_title = title) =>
  ({ id, title, original_title, ...(rok ? { release_date: `${rok}-05-30` } : {}), external_ids: tmdb ? { tmdb } : {} });

test('Histra: zhoda podľa čísla TMDB má prednosť pred názvom', async () => {
  const { siet, cesty } = falosna(() => ({ results: [
    film(11, 'Vymyslený vlak', 2019, '9500'), film(12, 'Celkom iné meno', 1990, '9001'),
  ] }));
  const v = await najdiVHistre(siet, { druh: 'movie', nazov: 'Vymyslený vlak', rok: 2019, tmdb: 9001 });
  assert.deepEqual(v, { cislo: 12, tmdb: 9001, nazov: 'Celkom iné meno', rok: 1990 });
  assert.deepEqual(cesty, ['/api/v1/catalog/movies/search?q=Vymyslen%C3%BD%20vlak'], 'posiela sa iba názov');
});

test('Histra: titul s iným číslom TMDB sa podľa názvu neuzná', async () => {
  const { siet } = falosna(() => ({ results: [film(11, 'Vymyslený vlak', 2019, 9500)] }));
  assert.equal(await najdiVHistre(siet, { druh: 'movie', nazov: 'Vymyslený vlak', rok: 2019, tmdb: 9001 }), null);
});

test('Histra: najprv pôvodný názov, potom miestny; seriály majú vlastný katalóg', async () => {
  const { siet, cesty } = falosna((u) => (u.searchParams.get('q') === 'Seriál z ničoho'
    ? { results: [{ id: 30, title: 'Serial z nicoho!', first_air_date: '2008-01-20', external_ids: { tmdb: 9100 } }] }
    : { results: [] }));
  const v = await najdiVHistre(siet, { druh: 'show', nazov: 'Seriál z ničoho', povodny: 'Out of Nothing', rok: 2009 });
  assert.deepEqual(v, { cislo: 30, tmdb: 9100, nazov: 'Serial z nicoho!', rok: 2008 });
  assert.deepEqual(cesty.map((c) => new URL(c, 'https://x.test').searchParams.get('q')), ['Out of Nothing', 'Seriál z ničoho']);
  assert.ok(cesty.every((c) => c.startsWith('/api/v1/catalog/shows/search?')));
});

test('Histra: id 0 je titul, ktorý Histra vo vlastnom katalógu nemá', async () => {
  const iba = falosna(() => ({ results: [film(0, 'Vymyslený vlak', 2019, '9001')] }));
  assert.deepEqual(await najdiVHistre(iba.siet, { druh: 'movie', nazov: 'Vymyslený vlak', rok: 2019 }),
    { cislo: 0, tmdb: 9001, nazov: 'Vymyslený vlak', rok: 2019 });
  const oba = falosna(() => ({ results: [film(0, 'Vymyslený vlak', 2019, '9500'), film(77, 'Vymyslený vlak', 2019, '9001')] }));
  assert.equal((await najdiVHistre(oba.siet, { druh: 'movie', nazov: 'vymysleny VLAK', rok: 2019 }))?.cislo, 77);
  const text = falosna(() => ({ results: [{ ...film(0, 'Vymyslený vlak', 2019, '9001'), id: '77' }] }));
  assert.equal((await najdiVHistre(text.siet, { druh: 'movie', nazov: 'Vymyslený vlak' }))?.cislo, 0, 'iné ako číselné id sa neberie');
});

test('Histra: rok ±1, bližší vyhráva, nerozhodné sa neháda', async () => {
  const hladaj = (rok: number | undefined, ...r: unknown[]) =>
    najdiVHistre(falosna(() => ({ results: r })).siet, { druh: 'movie', nazov: 'Vlak', rok });
  assert.equal((await hladaj(2020, film(1, 'Vlak', 2019)))?.cislo, 1);
  assert.equal(await hladaj(2021, film(1, 'Vlak', 2019)), null);
  assert.equal(await hladaj(2021, film(1, 'Vlak', null)), null, 'neznámy rok nestačí');
  assert.equal((await hladaj(2020, film(1, 'Vlak', 2019), film(2, 'Vlak', 2020)))?.cislo, 2);
  assert.equal(await hladaj(2020, film(1, 'Vlak', 2020, 5), film(2, 'Vlak', 2020, 6)), null);
  assert.equal(await hladaj(undefined, film(1, 'Vlak', 1950, 5), film(2, 'Vlak', 2020, 6)), null);
  assert.equal(await hladaj(undefined, film(1, 'Vlak', 1950, 5), film(0, 'Vlak', 2020, 6)), null, 'bez roku nerozhoduje ani katalóg');
  assert.equal((await hladaj(undefined, film(0, 'Vlak', 1950, 5), film(1, 'Vlak', 1950, 5)))?.cislo, 1);
  assert.equal(await hladaj(2020, film(1, 'Vlak 2', 2020)), null);
});

test('názvy: diakritika, iné písma a skryté znaky', () => {
  assert.equal(klucNazvu('Žltý  kôň: Návrat!'), 'zlty kon navrat');
  assert.notEqual(klucNazvu('기생충'), klucNazvu('강신추'), 'rovnaké začiatky slabík nie sú rovnaký názov');
  assert.equal(vycisti(' a\r\n\tb \u0000 c\u202E\u200B '), 'a b c');
});

test('Histra: malý prehľad zoznamov si vystačí s jednou požiadavkou', async () => {
  const { siet, cesty } = falosna(() => ({ lists: [{ id: 7, name: 'Vymyslené filmy\u202E', item_count: 3, is_mine: true }, { id: '8', name: '' }, { name: 'bez čísla' }] }));
  const z = await zoznamyHistry(siet);
  assert.deepEqual(z.map((x) => [x.id, x.nazov, x.pocet, x.moj]), [[7, 'Vymyslené filmy', 3, true], [8, 'Zoznam 8', 0, false]]);
  assert.deepEqual(cesty, ['/api/v1/lists?limit=500&offset=0']);
});

test('Histra: dlhý prehľad sa dočíta, aj keď Histra stránku skráti na okrúhly počet', async () => {
  const vsetky = Array.from({ length: 107 }, (_, i) => ({ id: i + 1, name: `Zoznam ${i}` }));
  const { siet, cesty } = falosna((u) => { const od = Number(u.searchParams.get('offset')); return { lists: vsetky.slice(od, od + 50) }; });
  assert.equal((await zoznamyHistry(siet)).length, 107);
  assert.equal(cesty.length, 3);
});

test('Histra: znova sa číta iba zmenený zoznam', () => {
  const z = (zmeneny: string | undefined, pocet: number) => ({ id: 7, nazov: 'x', opis: '', pocet, moj: true, zmeneny });
  assert.ok(zoznamSaNezmenil(z('2026-12-01', 3), z('2026-12-01', 3)));
  assert.ok(!zoznamSaNezmenil(z('2026-12-01', 3), z('2026-12-02', 3)));
  assert.ok(!zoznamSaNezmenil(z('2026-12-01', 3), z('2026-12-01', 4)));
  assert.ok(!zoznamSaNezmenil(z(undefined, 3), z(undefined, 3)), 'bez času zmeny si nie sme istí');
  assert.ok(!zoznamSaNezmenil(undefined, z('2026-12-01', 3)));
});

test('Histra: zoznam sa dočíta, aj keď Histra stránku skráti', async () => {
  const vsetky = [
    { media_type: 'movie', media_id: 101, title: 'Vymyšlený návrat', original_title: 'The Invented Return', year: 2024, rating: 7.25, runtime: 98, overview: 'Vymyslený dej.', external_ids: { imdb: 'tt0000101', tmdb: '9101' } },
    { media_type: 'show', media_id: '102', title: 'Seriál z ničoho', year: 2021, external_ids: { imdb: 'zle', tmdb: 9102 } },
    { media_type: 'movie', media_id: 103, title: 'Bez originálu', year: 1999, external_ids: {} },
    { media_type: 'person', media_id: 104, title: 'Nie je titul' },
  ];
  const { siet, cesty } = falosna((u) => {
    const od = Number(u.searchParams.get('offset'));
    return { list: { id: 7, name: 'Vymyslené', item_count: 4 }, items: vsetky.slice(od, od + 2) };
  });
  const z = await citajZoznam(siet, 7);
  assert.deepEqual(cesty, [0, 2].map((o) => `/api/v1/lists/7?extended=full&lang=cs-CZ&limit=500&offset=${o}`));
  assert.equal(z?.zoznam.nazov, 'Vymyslené');
  assert.equal(z?.polozky.length, 3);
  assert.deepEqual(z?.polozky[0], { druh: 'movie', cislo: 101, nazov: 'Vymyšlený návrat', povodny: 'The Invented Return',
    rok: 2024, tmdb: 9101, imdb: 'tt0000101', hodnotenie: 7.3, dlzka: 98, opis: 'Vymyslený dej.' });
  assert.equal(z?.polozky[1].druh, 'show');
  assert.equal(z?.polozky[1].cislo, 102);
  assert.equal(z?.polozky[1].imdb, undefined);
  assert.equal(z?.polozky[2].povodny, 'Bez originálu');
});

test('Histra: server, ktorý si nevšíma offset, čítanie nezacyklí; neznámy zoznam je null', async () => {
  const { siet, cesty } = falosna(() => ({ list: { id: 7, name: 'x', item_count: 99 }, items: [{ media_type: 'movie', title: 'Bez čísla' }] }));
  assert.equal((await citajZoznam(siet, 7))?.polozky.length, 1);
  assert.equal(cesty.length, 2);
  assert.equal(await citajZoznam(falosna(() => undefined).siet, 9), null);
  assert.equal(await citajZoznam(async () => { throw new Error('nemá sa volať'); }, -1), null);
});

test('Histra: pridanie do zoznamu pošle jeden titul a nič navyše', async () => {
  const poslane: unknown[] = [];
  const posli = (stav: number, telo: unknown = { pridane: true }) => async (t: unknown) => { poslane.push(t); return { stav, telo }; };
  assert.equal(await pridajDoHistry(posli(200), { druh: 'movie', tmdb: 900001 }), 'pridane');
  assert.equal(await pridajDoHistry(async () => ({ stav: 200, telo: { pridane: true, verejny: true } }), { druh: 'movie', tmdb: 900001 }), 'verejny');
  assert.equal(await pridajDoHistry(async () => ({ stav: 200, telo: { pridane: true, neisty: true } }), { druh: 'movie', tmdb: 900001 }), 'neisty');
  assert.equal(await pridajDoHistry(posli(404, null), { druh: 'show', histra: 12 }), 'nepozna');
  assert.deepEqual(poslane, [{ druh: 'movie', tmdb: 900001 }, { druh: 'show', histra: 12 }]);
  assert.equal(await pridajDoHistry(posli(200), { druh: 'movie' }), 'nepozna', 'bez čísla sa nič neposiela');
  assert.equal(poslane.length, 2);
  await assert.rejects(pridajDoHistry(posli(503, null), { druh: 'movie', tmdb: 1 }), /má problém \(503\)/);
  await assert.rejects(pridajDoHistry(posli(502, { chyba: 'Histra: server neodpovedá.' }), { druh: 'movie', tmdb: 1 }), /server neodpovedá/);
});

test('chyby služieb majú zrozumiteľný slovenský text', async () => {
  const dotaz = { druh: 'movie', nazov: 'Vlak' } as const;
  const pripady: [OdpovedSiete, RegExp][] = [
    [{ stav: 401, telo: null }, /Token Histry chýba alebo nie je platný/],
    [{ stav: 403, telo: null }, /nemá na túto akciu oprávnenie/],
    [{ stav: 429, telo: null, cakajMs: 7000 }, /potrebuje pokoj.*o 7 s/],
    [{ stav: 429, telo: null, cakajMs: 3_600_000 }, /o 60 min/],
    [{ stav: 429, telo: null, cakajMs: 7_200_000, strop: true }, /dnešný strop požiadaviek/],
    [{ stav: 429, telo: null }, /o niekoľko minút/],
    [{ stav: 503, telo: null }, /má problém \(503\)/],
    [{ stav: 418, telo: null }, /chybou 418/],
    [{ stav: 200, telo: 'nie je JSON' }, /nedá prečítať/],
  ];
  for (const [o, text] of pripady) {
    await assert.rejects(najdiVHistre(stale(o), dotaz), (e: unknown) =>
      e instanceof ChybaZdroja && e.stav === o.stav && e.cakajMs === o.cakajMs && text.test(e.message));
    await assert.rejects(zoznamyHistry(stale(o)), text);
  }
  await assert.rejects(najdiVTmdb(stale({ stav: 401, telo: null }), dotaz), /Kľúč TMDB chýba/);
  await assert.rejects(najdiVHistre(async () => { throw new TypeError('fetch failed'); }, dotaz), (e: unknown) =>
    e instanceof ChybaZdroja && e.stav === 0 && /nie je dostupná/.test(e.message));
});

test('TMDB: hľadá s rokom, potom bez neho a doplní detail', async () => {
  const { siet, cesty } = falosna((u) => {
    if (u.pathname === '/movie/9001') {
      return { id: 9001, title: 'Vymyslený vlak', original_title: 'The Invented Train', release_date: '2019-05-30', runtime: 118,
        vote_average: 7.46, vote_count: 12, external_ids: { imdb_id: 'tt0009001' } };
    }
    return { results: u.searchParams.has('year') ? [] : [{ id: 9001, title: 'Vymyslený vlak', original_title: 'The Invented Train', release_date: '2019-05-30' }] };
  });
  const v = await najdiVTmdb(siet, { druh: 'movie', nazov: 'Vymyslený vlak', rok: 2020 });
  assert.deepEqual(v, { tmdb: 'movie/9001', imdb: 'tt0009001', nazov: 'Vymyslený vlak', povodny: 'The Invented Train',
    rok: 2019, dlzkaFilmu: 118, hodnotenie: 7.5 });
  assert.deepEqual(cesty, [
    'search/movie?language=sk-SK&include_adult=false&query=Vymyslen%C3%BD%20vlak&year=2020',
    'search/movie?language=sk-SK&include_adult=false&query=Vymyslen%C3%BD%20vlak',
    'movie/9001?language=sk-SK&append_to_response=external_ids',
  ]);
});

test('TMDB: seriál, známe číslo a číslo, ktoré už neexistuje', async () => {
  const serial = { id: 9100, name: 'Seriál z ničoho', original_name: 'Seriál z ničoho', first_air_date: '2008-01-20', vote_average: 0, vote_count: 0, external_ids: { imdb_id: null } };
  const { siet, cesty } = falosna((u) => (u.pathname === '/tv/9100' ? serial : u.pathname === '/search/tv' ? { results: [serial] } : undefined));
  const v = await najdiVTmdb(siet, { druh: 'show', nazov: 'čokoľvek', tmdb: 9100 });
  assert.equal(v?.tmdb, 'tv/9100');
  assert.equal(v?.hodnotenie, undefined, 'bez hlasov niet hodnotenia');
  assert.equal(v?.imdb, undefined);
  assert.equal(cesty.length, 1);
  assert.equal((await najdiVTmdb(siet, { druh: 'show', nazov: 'Seriál z ničoho', rok: 2008, tmdb: 1 }))?.tmdb, 'tv/9100');
  assert.ok(cesty.some((c) => c.includes('first_air_date_year=2008')));
});

test('TMDB: český názov sa uzná iba podľa prekladu a roku', async () => {
  const siet = (preklad: string) => falosna((u) => (u.pathname === '/movie/9001'
    ? { id: 9001, title: 'Vymyslený vlak', original_title: 'The Invented Train', release_date: '2019-05-30',
      translations: { translations: [{ data: { title: preklad } }] }, alternative_titles: { titles: [] } }
    : { results: [{ id: 9001, title: 'Vymyslený vlak', original_title: 'The Invented Train', release_date: '2019-05-30' }] })).siet;
  const dotaz = { druh: 'movie', nazov: 'Smyšlený vlak', rok: 2019 } as const;
  assert.equal((await najdiVTmdb(siet('Smyšlený vlak'), dotaz))?.tmdb, 'movie/9001');
  assert.equal(await najdiVTmdb(siet('Niečo iné'), dotaz), null);
  assert.equal(await najdiVTmdb(siet('Smyšlený vlak'), { ...dotaz, rok: undefined }), null);
});

test('Histra: zoznamy uložené iným naším programom sa dajú otvoriť zo súboru', () => {
  const v = citajUlozeneZoznamy([{ Info: { Id: 7, Name: 'Vymyslené', ItemCount: 9, IsMine: true }, Items: [
    { Kind: 0, Title: 'Film', OriginalTitle: 'Movie', Year: 2001, Rating: 7.4, Runtime: 100, Overview: 'O filme.', Ids: { Histra: 5, Tmdb: 603, Imdb: 'tt0133093' } },
    { Kind: 1, Title: 'Seriál', OriginalTitle: '', Year: 2010, Rating: 0, Ids: { Histra: null, Tmdb: 9 } }, { Kind: 0, Title: '', OriginalTitle: '' }] }, { zle: 1 }, null]);
  assert.equal(v.length, 1);
  assert.deepEqual(v[0].zoznam, { id: 7, nazov: 'Vymyslené', opis: '', pocet: 2, moj: true, zmeneny: undefined });
  assert.deepEqual([v[0].polozky[0].cislo, v[0].polozky[0].tmdb, v[0].polozky[0].dlzka, v[0].polozky[0].opis], [5, 603, 100, 'O filme.']);
  assert.deepEqual([v[0].polozky[1].druh, v[0].polozky[1].cislo, v[0].polozky[1].hodnotenie], ['show', 0, undefined]);
  assert.deepEqual(citajUlozeneZoznamy({ lists: [] }), []);
});
