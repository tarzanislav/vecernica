// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { casXmltv, citajXmltv, pisXmltv } from '../src/program/xmltv.ts';
import { druhStanice } from '../src/program/druh.ts';
import type { Druh, Program, Relacia } from '../../03-data/schema/program.ts';

const H = 3_600_000;
const T = Date.UTC(2026, 11, 26, 18);
const OKNO = { od: T, do: T + 24 * H };
const cas = (t: number) => new Date(t).toISOString().slice(0, 19).replace(/\D/g, '');
const tv = (x: string) => `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE tv SYSTEM "xmltv.dtd">\n<tv>${x}</tv>`;
/** Relácia: začiatok a koniec v hodinách od T. */
const pr = (od: number, doo: number | null, vnutri = '<title>A</title>', kanal = 'JOJ.sk') =>
  `<programme start="${cas(T + od * H)} +0000"${doo === null ? '' : ` stop="${cas(T + doo * H)} +0000"`} channel="${kanal}">${vnutri}</programme>`;
const citaj = (x: string, okno = OKNO) => citajXmltv(tv(x), okno);
/** Jediná relácia s daným obsahom. */
const jedna = async (vnutri: string): Promise<Relacia> => {
  const n = await citaj(pr(1, 2, vnutri));
  assert.equal(n.program.relacie.length, 1, `chybné: ${n.chybne}`);
  return n.program.relacie[0];
};

test('čas: pásma, skrátený zápis a neplatné hodnoty', () => {
  const c = Date.UTC(2026, 11, 4, 19);
  for (const t of ['20261204200000 +0100', '20261204190000', '20261204190000 UTC', '20261204190000 GMT', '20261204190000 Z',
    '20261204133000 -0530', '20261204200000 +01:00', '20261204200000+0100', '202612041900']) assert.equal(casXmltv(t), c, t);
  assert.equal(casXmltv('20261204'), Date.UTC(2026, 11, 4));
  assert.equal(casXmltv('20240229000000 +0000'), Date.UTC(2024, 1, 29));
  for (const t of ['', 'x', '20230229000000', '20261304190000', '20261204250000', '20261204190000 BST', '2026120419000', '20261204190000 +2500', undefined]) {
    assert.equal(casXmltv(t), null, String(t));
  }
});

test('okno: berú sa relácie, ktoré sa s ním prekrývajú', async () => {
  const n = await citaj([pr(-2, 0), pr(-1, 0.5), pr(5, 6), pr(23, 25), pr(24, 25)].join(''));
  assert.deepEqual(n.program.relacie.map((r) => (r.od - T) / H), [-1, 5, 23]);
  assert.equal(n.mimoOkna, 2);
  assert.equal(n.chybne, 0);
  assert.equal(n.skratene, false);
  assert.equal(n.program.relacie[0].id, `JOJ.sk@${T - H}`);
});

test('chýbajúci koniec doplní ďalšia relácia stanice, aj keď je mimo okna alebo skôr v súbore', async () => {
  const n = await citaj([pr(23, null), pr(3, null), pr(1, null), pr(2, 3, undefined, 'ina.sk'), pr(24.5, 25)].join(''));
  assert.deepEqual(n.program.relacie.filter((r) => r.stanica === 'JOJ.sk').map((r) => [(r.od - T) / H, (r.do - T) / H]), [[1, 3], [3, 23], [23, 24.5]]);
  // posledná bez konca: pomôže udaná dĺžka, inak je neúplná
  const d = await citaj(pr(1, null, '<title>F</title><category>film</category><length units="hours">2</length>'));
  assert.equal(d.program.relacie[0].do, T + 3 * H);
  const b = await citaj(pr(1, null));
  assert.deepEqual([b.program.relacie.length, b.chybne], [0, 1]);
  // koniec v nečitateľnom pásme je to isté ako chýbajúci
  const z = await citaj(pr(1, 2).replace(/stop="(\d+) \+0000"/, 'stop="$1 BST"') + pr(3, 4));
  assert.equal(z.program.relacie[0].do, T + 3 * H);
  // doplnený koniec pred oknom
  const m = await citaj(pr(-3, null) + pr(-1, 1));
  assert.deepEqual([m.program.relacie.length, m.mimoOkna, m.chybne], [1, 1, 0]);
});

test('chybné relácie sa spočítajú a vynechajú', async () => {
  const n = await citaj([
    pr(2, 2), pr(3, 2), pr(1, 26), pr(1, 2, ''), pr(1, 2, '<title> </title>'), pr(1, 2, undefined, ''),
    '<programme start="zle" stop="20261226200000" channel="a"><title>A</title></programme>',
    '<programme channel="a"><title>A</title></programme>', pr(4, 28),
  ].join(''));
  assert.equal(n.chybne, 8);
  assert.equal(n.program.relacie.length, 1);
});

test('rovnaký začiatok na stanici: platí prvá relácia', async () => {
  const n = await citaj(pr(2, 3, '<title>Prvá</title>') + pr(1, 2) + pr(2, 4, '<title>Druhá</title>') + pr(2, 3, '<title>Inde</title>', 'b.sk'));
  assert.deepEqual(n.program.relacie.map((r) => r.nazov), ['A', 'Prvá', 'Inde']);
});

test('jazyky titulov a pôvodný názov', async () => {
  const v = async (x: string) => { const r = await jedna(x); return [r.nazov, r.povodny]; };
  assert.deepEqual(await v('<title lang="en">The Matrix</title><title lang="cs">Matrix CZ</title><title lang="sk-SK">Matrix</title>'), ['Matrix', 'The Matrix']);
  assert.deepEqual(await v('<title lang="de">D</title><title lang="cs">C</title>'), ['C', undefined]);
  assert.deepEqual(await v('<title lang="pl">P</title><title lang="de">D</title>'), ['P', undefined]);
  assert.deepEqual(await v('<title>Alien</title><title lang="cs">Vetřelec</title>'), ['Vetřelec', 'Alien']);
  assert.deepEqual(await v('<title lang="sk">Rovnaký</title><title lang="en">Rovnaký</title>'), ['Rovnaký', undefined]);
  const r = await jedna('<title>A</title><sub-title lang="cs">c</sub-title><sub-title lang="sk">s</sub-title><desc lang="en">e</desc><desc lang="sk">o</desc>');
  assert.deepEqual([r.podnazov, r.opis], ['s', 'o']);
});

test('entity, CDATA, komentáre, pokyny a DOCTYPE', async () => {
  const r = await jedna(`<!-- <title>nie</title> </programme> --><?p </programme> ?><title a='>"'>
    Tom &amp; Jerry &lt;b&gt; &#x161;&#268; &quot;&apos; &nezn; R&B <![CDATA[ <i>&amp;</i> </title>]]><!-- x -->!</title><desc>a\r\nb &#x1F600; &#0; 1 < 2</desc>`);
  assert.equal(r.nazov, 'Tom & Jerry <b> šČ "\' &nezn; R&B  <i>&amp;</i> </title>!');
  assert.equal(r.opis, 'a\nb 😀 \ufffd 1 < 2');
  const n = await citajXmltv(`\ufeff<!DOCTYPE tv [<!ENTITY x "<programme>">]><tv><!-- ${pr(1, 2)} -->${pr(3, 4, undefined, 'a&amp;b')}</tv>`, OKNO);
  assert.deepEqual(n.program.relacie.map((x) => x.stanica), ['a&b']);
  assert.equal(n.chybne, 0);
});

test('dlhé texty sa skrátia na hranici znaku', async () => {
  const r = await jedna(`<title>${'č'.repeat(400)}</title><desc>${'a' + '😀'.repeat(900)}</desc>`);
  assert.equal(r.nazov, 'č'.repeat(150));
  assert.equal(r.opis, 'a' + '😀'.repeat(499));
});

test('hodnotenia', async () => {
  const v = async (x: string) => (await jedna(`<title>A</title><star-rating system="x"><value>${x}</value><icon src="y"/></star-rating>`)).hodnotenie;
  assert.equal(await v('7.8/10'), 7.8);
  assert.equal(await v('7,8 / 10'), 7.8);
  assert.equal(await v('78%'), 7.8);
  assert.equal(await v('78 %'), 7.8);
  assert.equal(await v('4/5'), 8);
  assert.equal(await v('2/3'), 6.67);
  for (const x of ['', '7.8', '11/10', '5/0', 'dobré']) assert.equal(await v(x), undefined, x);
  assert.equal((await jedna('<title>A</title><rating system="vek"><value>5/10</value></rating>')).hodnotenie, undefined);
  assert.equal((await jedna('<title>A</title><star-rating>x</star-rating><star-rating>3/4</star-rating>')).hodnotenie, 7.5);
});

test('číslovanie dielov', async () => {
  const v = async (system: string | null, x: string) => {
    const r = await jedna(`<title>A</title><episode-num${system === null ? '' : ` system="${system}"`}>${x}</episode-num>`);
    return [r.seria, r.cast];
  };
  const _ = undefined;
  assert.deepEqual(await v('xmltv_ns', '0.4/10.0/1'), [1, 5]);
  assert.deepEqual(await v('xmltv_ns', ' 2 . 11 . '), [3, 12]);
  assert.deepEqual(await v('xmltv_ns', '.2.'), [_, 3]);
  assert.deepEqual(await v('xmltv_ns', '1..'), [2, _]);
  assert.deepEqual(await v('xmltv_ns', 'x'), [_, _]);
  assert.deepEqual(await v(null, '1.2.'), [2, 3]);
  for (const x of ['S01E05', 's1 e5', 'S01.E05', '1x05', '1. série, 5. díl', '1. séria 5. časť', 'Season 1 Episode 5', 'Staffel 1, Folge 5', 'Folge 5 Staffel 1']) {
    assert.deepEqual(await v('onscreen', x), [1, 5], x);
  }
  assert.deepEqual(await v('onscreen', '3. série'), [3, _]);
  assert.deepEqual(await v('onscreen', 'E07'), [_, 7]);
  assert.deepEqual(await v('onscreen', '(12/24)'), [_, 12]);
  assert.deepEqual(await v('onscreen', 'Pilot'), [_, _]);
  const obe = await jedna('<title>A</title><episode-num system="onscreen">S09E09</episode-num><episode-num system="xmltv_ns">.4.</episode-num>');
  assert.deepEqual([obe.seria, obe.cast, obe.druh], [9, 5, 'serial']);
});

test('TMDB a IMDb z čísel aj z adries', async () => {
  const v = async (x: string) => { const r = await jedna(`<title>A</title>${x}`); return [r.tmdb, r.imdb]; };
  const _ = undefined;
  assert.deepEqual(await v('<episode-num system="themoviedb.org">movie/603</episode-num><episode-num system="imdb.com">title/tt0133093</episode-num>'), ['movie/603', 'tt0133093']);
  assert.deepEqual(await v('<episode-num system="themoviedb.org">series/1396</episode-num>'), ['tv/1396', _]);
  assert.deepEqual(await v('<url>https://www.themoviedb.org/tv/1396-breaking-bad?language=sk</url><url>https://www.imdb.com/title/tt0903747/?ref=x</url>'), ['tv/1396', 'tt0903747']);
  assert.deepEqual(await v('<url>https://zly.example/themoviedb.org/movie/1</url><url>https://imdb.com.zly.example/title/tt0903747/</url>'), [_, _]);
  assert.deepEqual(await v('<episode-num system="themoviedb.org">603</episode-num><episode-num system="imdb.com">tt12</episode-num>'), [_, _]);
});

test('druh, žánre, ľudia, rok, dĺžka a príznaky', async () => {
  const r = await jedna(`<title>A</title><credits><director>R</director><actor role="x">H<image>https://x</image></actor><writer>W</writer><actor>H</actor>
    ${Array.from({ length: 15 }, (_, i) => `<actor>H${i}</actor>`).join('')}<presenter>P</presenter></credits><date>19990331</date>
    <category lang="cs">akční film</category><category>Sci-Fi</category><category>s audiokomentárom</category><length units="seconds">8160</length>
    <new/><live></live><subtitles type="teletext"><language>sk</language></subtitles>`);
  assert.deepEqual(r, {
    id: `JOJ.sk@${T + H}`, stanica: 'JOJ.sk', od: T + H, do: T + 2 * H, nazov: 'A', druh: 'film', zanre: ['akcny', 'scifi'],
    ludia: ['R', 'H', ...Array.from({ length: 10 }, (_, i) => `H${i}`)], rok: 1999, dlzkaFilmu: 136,
    premiera: true, nazivo: true, titulky: true, audiokomentar: true,
  });
  const s = await jedna('<title>A</title><category>seriál</category><length units="minutes">50</length><audio-described/><premiere>x</premiere>');
  assert.deepEqual([s.druh, s.dlzkaFilmu, s.audiokomentar, s.premiera], ['serial', undefined, true, true]);
});

test('stanice: prvý názov, len s reláciami, zoradené podľa priority', async () => {
  const n = await citaj(`<channel id="zdf.de"><display-name>ZDF</display-name></channel>
    <channel id="prazdna.sk"><display-name>Prázdna</display-name></channel>
    <channel id="n"><icon src="x"/><display-name lang="cs">Nova HD</display-name><display-name>Iné</display-name></channel>
    <channel id="n"><display-name>Druhá</display-name></channel>${pr(1, 2, undefined, 'zdf.de')}${pr(1, 2, undefined, 'n')}${pr(1, 2, undefined, 'bez.pl')}`);
  assert.deepEqual(n.program.stanice, [
    { id: 'n', nazov: 'Nova HD', krajina: 'CZ', poradie: 1, idStanice: 'cz.nova' },
    { id: 'bez.pl', nazov: 'bez.pl', krajina: 'PL', poradie: 2 },
    { id: 'zdf.de', nazov: 'ZDF', krajina: 'DE', poradie: 3, idStanice: 'de.zdf' },
  ]);
  assert.deepEqual(n.program.relacie.map((r) => r.stanica), ['n', 'bez.pl', 'zdf.de']);
});

test('poškodený vstup nespadne a stratí len poškodený záznam', async () => {
  const n = await citaj(pr(1, 2) + pr(2, 3).replace('</programme>', '') + pr(3, 4) + pr(4, 5).replace('</title>', '') + pr(5, 6).replace(' channel="JOJ.sk"', ' channel="JOJ.sk') + pr(6, 7));
  assert.deepEqual(n.program.relacie.map((r) => (r.od - T) / H), [1, 3, 4, 6]);
  assert.equal(n.chybne, 2);
  for (const zly of ['', 'nie je xml', '<html><body>404</body></html>', '<', '<tv', '<tv><programme', '<tv><![CDATA[', '<tv><!--', '</', '<a b=', '<a b="', '<!DOCTYPE [', '<?', '&#x110000;']) {
    const p = await citajXmltv(zly, OKNO);
    assert.deepEqual([p.program, p.skratene], [{ stanice: [], relacie: [] }, true], zly);
  }
  assert.equal((await citajXmltv('<tv/>', OKNO)).skratene, false);

  // useknutie na každom mieste a náhodné prepísanie znakov
  const cely = pisXmltv(ukazka());
  let nah = 7;
  const nahodne = (m: number) => (nah = (nah * 48271) % 2147483647) % m;
  for (let i = 0; i < cely.length; i += 7) await citajXmltv(cely.slice(0, i), OKNO);
  for (let i = 0; i < 3000; i++) {
    const z = [...cely];
    for (let k = 0; k < 4; k++) z[nahodne(z.length)] = '<>&"\'/=! ]['[nahodne(12)] ?? '';
    const p = await citajXmltv(z.join(''), OKNO);
    for (const r of p.program.relacie) assert.ok(r.do > r.od && r.nazov);
  }
});

function ukazka(): Program {
  const r = (stanica: string, od: number, doo: number, o: Partial<Relacia> = {}): Relacia => {
    const zaciatok = T + od * H;
    return { id: `${stanica}@${zaciatok}`, stanica, od: zaciatok, do: T + doo * H, nazov: `Relácia ${od}`, druh: 'zabava', zanre: [], ...o };
  };
  return {
    stanice: [
      { id: 'JOJ.sk', nazov: 'JOJ', krajina: 'SK', poradie: 1 },
      { id: 'a"<&>\'\n\t š', nazov: 'Zvláštna & <stanica>', poradie: 2, ukazka: true },
      { id: 'moja', nazov: 'Moja', krajina: 'IS', poradie: 4 },
    ],
    relacie: [
      r('JOJ.sk', 1, 3, {
        nazov: 'Matrix ]]> & <b> "x" \'y\'', povodny: 'The Matrix', podnazov: 'Pod & názov', rok: 1999, druh: 'film', zanre: ['scifi', 'akcny', 'vlastny žáner'],
        opis: 'Prvý riadok\nDruhý\r\n\ttretí 😀 &amp; <x>', ludia: ['Keanu Reeves', 'Č. & Š.'], hodnotenie: 8.73, dlzkaFilmu: 136, seria: 2, cast: 1,
        premiera: true, nazivo: true, titulky: true, audiokomentar: true, tmdb: 'movie/603', imdb: 'tt0133093',
      }),
      ...(['film', 'serial', 'sport', 'dokument', 'deti', 'spravy', 'zabava', 'kultura'] as Druh[]).map((druh, i) =>
        r('JOJ.sk', 3 + i, 4 + i, { druh, zanre: i % 2 ? ['priroda'] : [], cast: i, hodnotenie: i })),
      r('a"<&>\'\n\t š', 1, 2, { seria: 0, cast: 5, tmdb: 'tv/1396' }),
      r('a"<&>\'\n\t š', 2, 3, { seria: 4, druh: 'film' }),
      r('moja', 0, 24, { rok: 2026, dlzkaFilmu: 90.5, druh: 'kultura' }),
    ],
  };
}

test('zápis a čítanie vrátia rovnaké dáta', async () => {
  const p = ukazka();
  const x = pisXmltv(p);
  assert.ok(x.startsWith('<?xml version="1.0" encoding="UTF-8"?>') && x.includes('generator-info-name="Vecernica"'));
  const n = await citajXmltv(x, OKNO);
  assert.deepEqual(n, { program: p, chybne: 0, mimoOkna: 0, skratene: false });
  assert.equal(pisXmltv(n.program), x);
});

test('tam a späť aj pri id s medzerou a poškodených vlastných údajoch', async () => {
  const n = await citaj(pr(1, 2, undefined, 'x ') + `<channel id="b"><url system="vecernica">vecernica:stanica?poradie=1&amp;krajina=S%01K&amp;zle=%E0</url></channel>${pr(1, 2, undefined, 'b')}`);
  assert.equal(n.program.stanice.length, 2);
  assert.deepEqual((await citajXmltv(pisXmltv(n.program), OKNO)).program, n.program);
});

test('zápis odstráni znaky zakázané v XML', async () => {
  const p = ukazka();
  p.relacie = [{ ...p.relacie[0], nazov: 'a\u0000b\u001fc\ufffed\ud800e' }];
  const x = pisXmltv(p);
  assert.doesNotMatch(x, /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/);
  assert.equal((await citajXmltv(x, OKNO)).program.relacie[0].nazov, 'abcde');
});

test('priebeh rastie a uvoľňuje slučku', async () => {
  const podiely: number[] = [];
  let tiky = 0;
  const casovac = setInterval(() => tiky++, 0);
  await citajXmltv(tv(Array.from({ length: 12_500 }, (_, i) => pr(i / 1000, i / 1000 + 0.5)).join('')), { ...OKNO, priebeh: (x) => podiely.push(x) });
  clearInterval(casovac);
  assert.equal(podiely.length, 4);
  assert.equal(podiely.at(-1), 1);
  podiely.forEach((x, i) => assert.ok(x > (podiely[i - 1] ?? 0) && x <= 1));
  assert.ok(tiky > 0);
});

test('výkon: 60 MB do 15 sekúnd', async (t) => {
  const opis = 'Popis relácie s diakritikou ľščťžýáíé &amp; entitou, ktorý má bežnú dĺžku. '.repeat(5);
  const casti: string[] = [];
  let dlzka = 0;
  for (let i = 0; dlzka < 60_000_000; i++) {
    const od = (i % 336) / 2 - 48;
    const x = pr(od, od + 0.5, `<title lang="sk">Relácia ${i}</title><title lang="en">Show ${i}</title><sub-title>Diel</sub-title><desc lang="sk">${i} ${opis}</desc>
<credits><director>Meno Režiséra</director><actor>Prvý Herec</actor><actor>Druhý Herec</actor></credits><date>2020</date><category lang="cs">seriál</category><category>krimi</category>
<icon src="https://priklad.example/${i}.jpg"/><episode-num system="xmltv_ns">1.${i % 20}.</episode-num><star-rating><value>7.${i % 10}/10</value></star-rating>`, `s${Math.floor(i / 336)}.sk`);
    casti.push(x, '\n');
    dlzka += x.length + 1;
  }
  const pocet = casti.length / 2;
  const text = tv(casti.join(''));
  const z = performance.now();
  const n = await citajXmltv(text, OKNO);
  const okno = performance.now() - z;
  const z2 = performance.now();
  const vsetko = await citajXmltv(text, { od: T - 60 * H, do: T + 200 * H });
  const cele = performance.now() - z2;
  t.diagnostic(`${(text.length / 1e6).toFixed(1)} mil. znakov, ${pocet} relácií: okno 24 h ${Math.round(okno)} ms, všetko ${Math.round(cele)} ms`);
  assert.equal(n.chybne + n.mimoOkna + n.program.relacie.length, pocet);
  assert.equal(vsetko.program.relacie.length, pocet);
  assert.ok(okno < 15_000 && cele < 15_000);
});

// ---------------------------------------------------------------- druh, rok a zapnuté stanice

const OD = new Date(2026, 11, 29, 6).getTime();
const sPasmom = (t: number) => `${cas(t)} +0000`;
type Vstup = { n: string; m?: number; opis?: string; k?: string; datum?: string; s?: string; cast?: boolean };
async function druhy(v: Vstup[], stanica = 'Javor') {
  let t = OD;
  const xml = `<tv><channel id="a"><display-name>${stanica}</display-name></channel>${v.map((x) => {
    const od = t; t += (x.m ?? 30) * 60_000;
    return `<programme channel="a" start="${sPasmom(od)}" stop="${sPasmom(t)}"><title>${x.n}</title>${x.opis ? `<desc>${x.opis}</desc>` : ''}${x.datum ? `<date>${x.datum}</date>` : ''}${x.k ? `<category>${x.k}</category>` : ''}${x.cast ? '<episode-num system="xmltv_ns">0.4.</episode-num>' : ''}</programme>`;
  }).join('')}</tv>`;
  const { program } = await citajXmltv(xml, { od: OD - H, do: OD + 400 * H });
  return program.relacie;
}

test('správy sa poznajú z názvu, aj keď súbor nemá kategórie alebo všade píše zábavu', async () => {
  const mena = ['Správy', 'Góly, body, sekundy', 'Televízne noviny', 'Hlavné správy', 'Počasie', 'Krimi', 'Branky, body, vteřiny', 'Správy a komentáre', 'Večerní zprávy'];
  for (const k of [undefined, 'Zábava', 'Entertainment'])
    assert.deepEqual((await druhy(mena.map((n) => ({ n, k })))).map((r) => r.druh), mena.map(() => 'spravy'), String(k));
  assert.equal((await druhy([{ n: 'Správy', cast: true }]))[0].druh, 'spravy');
});

test('čo z názvu ani z opisu zrejmé nie je, ostane neurčené', async () => {
  const v = await druhy([{ n: 'Lipová ulica', m: 120 }, { n: 'Ranné vysielanie', m: 180, opis: 'Hostia, hudba a rozhovory.' }, { n: 'Noc pod lipou', m: 95, opis: 'Relácia o ľuďoch, ktorí našli stratený list.', datum: '2019' }]);
  assert.deepEqual(v.map((r) => r.druh), ['zabava', 'zabava', 'zabava']);
});

test('film a žáner sa berú zo začiatku opisu', async () => {
  const v = await druhy([{ n: 'Lipový med', m: 100, opis: 'Český film (1987). Starý včelár hľadá syna.' }, { n: 'Horúci prúd', m: 45, opis: 'Krimi seriál. Komisár sa vracia.' }, { n: 'Dolina', m: 50, opis: 'Dokument o živote v horách.' }]);
  assert.deepEqual(v.map((r) => [r.druh, r.rok]), [['film', 1987], ['serial', undefined], ['dokument', undefined]]);
});

test('jasná kategória platí a staršie dielo nie sú správy', async () => {
  const v = await druhy([{ n: 'Správy z hôr', m: 110, k: 'Film', datum: '2020' }, { n: 'Správy z hôr', m: 110, datum: '2020' }, { n: 'Udalosti', m: 30, k: 'Dokument' }]);
  assert.deepEqual(v.map((r) => r.druh), ['film', 'zabava', 'dokument']);
});

test('deň vysielania v poli date nie je rok vzniku', async () => {
  const v = await druhy([{ n: 'Lipový med', m: 100, k: 'Film', datum: '20261229' }, { n: 'Modrá záhrada', m: 100, k: 'Film', datum: '19871203' }, { n: 'Tichý prístav', m: 100, k: 'Film', datum: '2026' }]);
  assert.deepEqual(v.map((r) => r.rok), [undefined, 1987, 2026]);
});

test('keď má takmer všetko tohtoročný rok, je to rok vysielania', async () => {
  const v = await druhy([...Array.from({ length: 80 }, (_, i) => ({ n: `Film ${i}`, m: 80, k: 'Film', datum: '2026' })), { n: 'Starý film', m: 80, k: 'Film', datum: '1975' }]);
  assert.deepEqual([...new Set(v.slice(0, 80).map((r) => r.rok))], [undefined]);
  assert.equal(v[80].rok, 1975);
});

test('športová stanica sa pozná aj s príponou kvality', () => {
  assert.deepEqual(['Javor Sport HD', 'Javor Sport 2 HD', 'Javor'].map((s) => druhStanice(s, 'Štúdio')), ['sport', 'sport', undefined]);
});

test('správy s rokom ostanú správami aj po Novom roku', async () => {
  const od = new Date(2027, 0, 1, 19).getTime();
  const xml = `<tv><programme channel="a" start="${sPasmom(od)}" stop="${sPasmom(od + H / 2)}"><title>Správy</title><date>2026</date></programme></tv>`;
  assert.equal((await citajXmltv(xml, { od: od - H, do: od + H })).program.relacie[0].druh, 'spravy');
});

test('stanica mimo katalógu je zapnutá, keď patrí k známej značke alebo má program v našom jazyku', async () => {
  const od = OD, stanica = (id: string, meno: string, nazvy: string[], opis = '') => [`<channel id="${id}"><display-name>${meno}</display-name></channel>`,
    nazvy.map((n, i) => `<programme channel="${id}" start="${sPasmom(od + i * H)}" stop="${sPasmom(od + (i + 1) * H)}"><title>${n}</title><desc>${opis}</desc></programme>`).join('')];
  const v = [stanica('kan-a', 'Filmbox+ Emotion HD', ['One', 'Two']), stanica('kan-b', 'Javorová TV', ['Pátrání', 'Dům u řeky', 'Večerní host']), stanica('kan-c', 'Ahorn TV', ['Morgenschau', 'Der Weg', 'Abendlied']),
    stanica('kan-d', 'Noc TV', ['Hra', 'Dům', 'Ráno'], 'Erotický pořad v pozdních hodinách.'), stanica('kan-e', 'Slučka TV', ['Vysílání bez přerušení', 'Vysílání bez přerušení'])];
  const { program } = await citajXmltv(`<tv>${v.map((x) => x[0]).join('')}${v.map((x) => x[1]).join('')}</tv>`, { od: od - H, do: od + 9 * H });
  assert.deepEqual(Object.fromEntries(program.stanice.map((s) => [s.id, s.poradie])), { 'kan-a': 1, 'kan-b': 1, 'kan-c': 4, 'kan-d': 4, 'kan-e': 4 });
  assert.equal(program.stanice.find((s) => s.id === 'kan-a')!.idStanice, undefined);
});
