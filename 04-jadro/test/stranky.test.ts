// SPDX-License-Identifier: Apache-2.0
// Stránky v testoch majú rovnakú stavbu ako skutočné, relácie sú vymyslené.
import assert from 'node:assert/strict';
import test from 'node:test';
import { ZDROJE_STRANOK, zlozZoStranok } from '../index.ts';
import { bezNeuzavretych, casUNas, textZoStranky } from '../src/zdroje/stranky.ts';

const zdroj = (id: string) => ZDROJE_STRANOK.find((z) => z.id === id)!;
const utc = (t: number) => new Date(t).toISOString().slice(0, 16);

test('text zo stránky: značky, entity a medzery, názov stanice s dvojbodkou ostane', () => {
  assert.equal(textZoStranky('<b>Vlak</b>&nbsp;&bdquo;domov&ldquo; <!-- skryté --> &amp; sp&#283;t<br>, dnes'), 'Vlak „domov“ & spět, dnes');
  assert.equal(textZoStranky(' na ČT :D '), 'na ČT :D');
});

test('miestny čas platí v zime, v lete aj v noci zmeny času', () => {
  assert.equal(utc(casUNas('2026-12-26', 20 * 60)), '2026-12-26T19:00');
  assert.equal(utc(casUNas('2026-07-01', 20 * 60)), '2026-07-01T18:00');
  assert.equal(utc(casUNas('2026-03-29', 60)), '2026-03-29T00:00');
  assert.equal(utc(casUNas('2026-03-29', 3 * 60)), '2026-03-29T01:00');
  assert.equal(utc(casUNas('2026-10-25', 4 * 60)), '2026-10-25T03:00');
});

const li = (cas: string, nazov: string, ine = '', opis = '', znaky = '', dlzka = 45) => `<template class="emp"></template><li class="programme has-video">
<p class="progSideBar">${cas.includes('&') ? `<span class="currentlyRunningTime">${cas}</span>` : `<span class="progTime">${cas}</span>`}</p><div class="progInfoBlock"><div class="progInfo">
<h4><a href="/porady/123-${nazov.length}/" class="progTitle" idec="1">${nazov}<span class="videoLink"></span></a>${ine.startsWith('(') ? ` <span class="dil">${ine}</span>` : ''}</h4>
${ine && !ine.startsWith('(') ? `<h5>${ine}</h5>` : ''}<p>${opis}</p></div>
<div class="progIcons"><span class="stopaz" aria-label="Délka pořadu">${dlzka} minut</span> ${znaky}</div></div></li>`;
const CT = `<h3 class="formTitle">Filtr</h3>
<h3 class="kotva">Ráno od 06:00 na ČT1</h3><ul>${li('06:00', 'Ranní &amp; vlak')}<li class="programme"><p class="blockTitle">REGIONÁLNÍ VYSÍLÁNÍ</p><span class="progTime">&nbsp;</span></li></ul>
<h3 class="kotva">Ráno od 06:00 na ČT :D</h3><ul>${li('06:10', 'Ježek Bodlinka')}</ul>
<h3 class="kotva">V poledne od 12:00 na ČT1</h3><ul></ul>
<h3 class="kotva">Právě běží na ČT1</h3><ul>${li('10:55 &ndash; 12:35', 'Zámek v mlze', '', 'Slavná francouzská komedie o ztraceném klíči (1971). <span class="vice">Hrají</span><span class="hraji">: J. Nováková, P. Z. Dlouhý a další. Scénář K. Malý. Režie O. Veselý</span>', '<span title="Skryté titulky">ST</span> <span title="Zvukový popis">AD</span>', 95)}</ul>
<h3 class="kotva">Večer od 20:00 na ČT1</h3><ul>${li('20:00', 'Hluboký les', '(3/8)', 'Dokumentární cyklus', '<span title="Premiéra">P</span>')}${li('23:50', 'Události')}</ul>
<h3 class="kotva">Po půlnoci od 24:00 na ČT1</h3><ul>${li('00:15', 'Noční jízda', 'Díl o mostech')}</ul>
<h3 class="virtualTitle-Virtual">iVysílání</h3><ul>${li('07:00', 'Nepatří sem')}</ul>`;

test('ČT: stanice, dni, údaje a znaky', () => {
  const p = zdroj('ct').citaj(CT, '2026-12-26');
  assert.deepEqual(p.map((x) => [x.stanica, utc(x.od), x.nazov]), [
    ['ČT1', '2026-12-26T05:00', 'Ranní & vlak'], ['ČT :D', '2026-12-26T05:10', 'Ježek Bodlinka'], ['ČT1', '2026-12-26T09:55', 'Zámek v mlze'],
    ['ČT1', '2026-12-26T19:00', 'Hluboký les'], ['ČT1', '2026-12-26T22:50', 'Události'], ['ČT1', '2026-12-26T23:15', 'Noční jízda'],
  ]);
  const film = p[2];
  assert.equal(film.opis, 'Slavná francouzská komedie o ztraceném klíči (1971).');
  assert.deepEqual(film.ludia, ['J. Nováková', 'P. Z. Dlouhý', 'O. Veselý']);
  assert.ok(film.titulky && film.audiokomentar && !film.premiera);
  assert.equal(film.odkaz, 'https://www.ceskatelevize.cz/porady/123-12/');
  assert.deepEqual([p[3].cast, p[3].premiera, p[5].podnazov], [3, true, 'Díl o mostech']);
});

const karta = (cas: string, nazov: string, perex = '', triedy = 'rating-N', odznaky = '') => `<div data-list-item data-js-tvfilter-item class="past tvp-card ${triedy}">
<h3 class="tvp-card__head" data-id="1"><span class="tvp-card__time">${cas}</span> <a class="tvp-card__title" href="/televizia/archiv/22/${nazov.length}" data-item-name="x" data-tvp-title>${nazov}</a></h3>
${perex ? `<p class="tvp-card__perex">${perex}</p>` : ''}<span class="bcast_badges">${odznaky}</span></div>`;
const STVR = `<div class="tvp-channel__title tvp-channel--dvojka"><span>Dvojka</span></div>
<section data-tvp-column class="tvp-channel tvp-channel--jednotka"><h2>Jednotka</h2>
${karta('23:20', 'Včerajší dobeh')}${karta('00:40', 'Hymna')}${karta('07:00', 'O zvedavej líške', 'Rozprávka z lesa', 'rating-1', '<i class="badge--rating bcast_cc" title="Skryté titulky"></i>')}${karta('20:30', 'Dlhá cesta', 'Slovenský film o návrate (2011)')}${karta('22:30', 'Správy &quot;N&quot;')}</section>
<section data-tvp-column class="tvp-channel tvp-channel--24"><h2>24</h2>${karta('00:00', 'Správy')}${karta('00:50', 'Počasie')}</section>`;

test('STVR: dobeh z včera patrí včerajšku, krúžok 1 je pre deti', () => {
  const p = zdroj('stvr').citaj(STVR, '2026-12-27');
  assert.deepEqual(p.map((x) => [x.stanica, utc(x.od), x.nazov]), [
    ['Jednotka', '2026-12-26T22:20', 'Včerajší dobeh'], ['Jednotka', '2026-12-26T23:40', 'Hymna'], ['Jednotka', '2026-12-27T06:00', 'O zvedavej líške'],
    ['Jednotka', '2026-12-27T19:30', 'Dlhá cesta'], ['Jednotka', '2026-12-27T21:30', 'Správy "N"'], ['STVR 24', '2026-12-26T23:00', 'Správy'], ['STVR 24', '2026-12-26T23:50', 'Počasie'],
  ]);
  assert.ok(p[2].titulky && p[2].druh === 'deti');
  assert.equal(p[3].odkaz, 'https://www.stvr.sk/televizia/archiv/22/10');
});

const den = (h: string) => `2026-12-26T${h}:00+01:00`;
const JOJ = JSON.stringify({
  1: [
    { start_at: den('20:30'), end_at: den('22:40'), title: 'Zlatý kompas &amp; more', episode_title: '', is_live: false, is_premiere: true, url: 'https://www.joj.sk/zlaty-kompas', show: null,
      description: 'Stará mapa zavedie dvoch bratov na ostrov. Tam ich čaká &quot;poklad&quot;.\nAmerická rodinná komédia (1992).\nHrajú: Ján Novák, P. Malý, Catherine O´Haraová a ďalší.\nRéžia: Eva Veľká (98min)' },
    { start_at: den('22:40'), end_at: den('23:55'), title: 'Prístav', episode_title: 'Hmla', description: 'Britský kriminálny seriál (2013).', is_live: false, is_premiere: false, url: 'javascript:alert(1)', show: { type: 'series', url: 'https://zle.example/x' } },
    { start_at: 'nikdy', end_at: null, title: 'Zlý čas' }, null,
  ],
  180: [{ start_at: den('18:00'), end_at: den('20:00'), title: 'Hokej', description: 'Slovo. '.repeat(120), is_live: true }],
  999: [{ start_at: den('18:00'), end_at: den('20:00'), title: 'Neznáma stanica' }],
});

test('JOJ: údaje zo zoznamu relácií, dlhý opis sa skráti, cudzí odkaz sa zahodí', () => {
  const p = zdroj('joj').citaj(JOJ, '2026-12-26');
  assert.deepEqual(p.map((x) => [x.stanica, utc(x.od), utc(x.do!), x.nazov]), [
    ['JOJ', '2026-12-26T19:30', '2026-12-26T21:40', 'Zlatý kompas & more'], ['JOJ', '2026-12-26T21:40', '2026-12-26T22:55', 'Prístav'], ['JOJ Šport 2', '2026-12-26T17:00', '2026-12-26T19:00', 'Hokej'],
  ]);
  assert.equal(p[0].opis, 'Stará mapa zavedie dvoch bratov na ostrov. Tam ich čaká "poklad". Americká rodinná komédia (1992).');
  assert.deepEqual([p[0].ludia, p[0].dlzka, p[0].odkaz, p[0].premiera], [['Ján Novák', 'P. Malý', 'Catherine O´Haraová', 'Eva Veľká'], 98, 'https://www.joj.sk/zlaty-kompas', true]);
  assert.deepEqual([p[1].odkaz, p[1].podnazov, p[2].nazivo, p[2].druh], [undefined, 'Hmla', true, 'sport']);
  assert.ok(p[2].opis!.length <= 421);
  const r = zlozZoStranok(p).relacie;
  assert.deepEqual([r[0].druh, r[0].zanre, r[0].krajiny, r[0].rok, r[0].dlzkaFilmu], ['film', ['komedia', 'rodinny'], ['US'], 1992, 98]);
  assert.deepEqual([r[1].druh, r[1].zanre, r[1].krajiny], ['serial', ['krimi'], ['GB']]);
});

const TA3 = `<button onclick="openTab(event,'day-2026-12-26','x')"></button><div id="day-2026-12-25" class="tab_item"><ul><li class="program_item" data-timestart="1798221600"
data-timeend="1798225200"><span class="program_name">Včera</span></li></ul></div><div id="day-2026-12-26" class="tab_item"><ul><li class="program_item" data-timestart="1798308000"
data-timeend="1798309800"><time class="program_time">19:00</time><span class="program_text"><span class="program_name">Hlavné správy</span><p class="program_description">Deň v kocke</p></span></li>
<li class="program_item" data-timestart="1798309800" data-timeend="1798313400"><span class="program_name">Rozhovor o mostoch</span></li></ul></div>`;

test('TA3: z jednej stránky sa vyberie iba žiadaný deň', () => {
  const p = zdroj('ta3').citaj(TA3, '2026-12-26');
  assert.deepEqual(p.map((x) => [utc(x.od), utc(x.do!), x.nazov, x.opis, x.druh]), [
    ['2026-12-26T18:00', '2026-12-26T18:30', 'Hlavné správy', 'Deň v kocke', 'spravy'], ['2026-12-26T18:30', '2026-12-26T19:30', 'Rozhovor o mostoch', undefined, undefined],
  ]);
  assert.deepEqual(zdroj('ta3').citaj(TA3, '2026-12-30'), []);
});

const BARRANDOV = `<button role="tab" class="prog__day" data-day="2026-12-26"></button><section class="prog__day-panel" data-day="2026-12-26" aria-label="sobota"> <div class="prog__grid" data-active-chan="tv">
<div class="prog__col prog__col--tv" data-chan="tv"> <div class="prog__col-head"><img alt="TV Barrandov"></div> <ol class="prog__list"><li class="prog__item" data-start="2026-12-26T00:35"> <time>00:35</time> <div class="prog__main"><a href="/porad/lodka/">Loďka (66)</a></div> </li>
<li class="prog__item" data-start="2026-12-26T04:40"> <time>04:40</time> <div class="prog__main"><span>Rozhovor</span></div> </li><li class="prog__item" data-start="2026-12-26T05:25"> <time>05:25</time> <div class="prog__main"><span>Konec vysílání</span></div> </li>
<li class="prog__item" data-start="2026-12-26T05:55"> <time>05:55</time> <div class="prog__main"><span>Přehled 2015</span></div> </li></ol></div>
<div class="prog__col prog__col--kino" data-chan="kino"><ol><li class="prog__item" data-start="2026-12-26T20:00"><time>20:00</time><div class="prog__main"><span>Tichá voda</span></div></li><li class="prog__item" data-start="2026-12-26T21:50"><time>21:50</time><div class="prog__main"><span>Pohádka (1,2)</span></div></li></ol></div></div></section>
<section class="prog__day-panel" data-day="2026-12-27"><div class="prog__col prog__col--tv" data-chan="tv"><li class="prog__item" data-start="2026-12-27T01:00"><div class="prog__main"><span>Zítra</span></div></li></div></section>`;

test('Barrandov: časť z názvu, koniec vysielania a tri stanice na jednej stránke', () => {
  const p = zdroj('barrandov').citaj(BARRANDOV, '2026-12-26');
  assert.deepEqual(p.map((x) => [x.stanica, utc(x.od), x.nazov, x.cast]), [
    ['TV Barrandov', '2026-12-25T23:35', 'Loďka', 66], ['TV Barrandov', '2026-12-26T03:40', 'Rozhovor', undefined], ['TV Barrandov', '2026-12-26T04:55', 'Přehled 2015', undefined], ['Kino Barrandov', '2026-12-26T19:00', 'Tichá voda', undefined], ['Kino Barrandov', '2026-12-26T20:50', 'Pohádka', 1],
  ]);
  assert.equal(p[0].odkaz, 'https://barrandov.tv/porad/lodka/');
  const r = zlozZoStranok(p).relacie, najdi = (n: string) => r.find((x) => x.nazov === n)!;
  assert.equal(utc(najdi('Rozhovor').do), '2026-12-26T04:25');
  // dlhá relácia je film iba na filmovej stanici
  assert.deepEqual([najdi('Loďka').druh, najdi('Rozhovor').druh, najdi('Tichá voda').druh], ['serial', 'zabava', 'film']);
});

const riadokNoe = (cas: string, nazov: string, x = '', sub = '') => `<a href="/porad/7-abc" class="program-item"> <div class="program-item-body"> <div class="program-item-time">${cas}</div> <div class="program-item-info"> <span class="program-item-title">${nazov}</span> <span class="program-item-sub">${sub}</span> ${x}</div></div></a>`;
const NOE = `<nav><a href="#blok-0600">06:00</a></nav><div class="program-body"><div class="time-divider" id="blok-2000"><span>20:00</span></div> <div class="program-grid"> <div class="program-col"> ${riadokNoe('20:00', 'Koncert', '<span class="tag tag-live">Živě</span>', 'Zpěv')} </div> <div class="program-col channel-noeplus"> ${riadokNoe('20:05', 'Zprávy', '<span class="tag tag-premiere">Premiéra</span>', 'Zprávy')} </div></div>
<div class="time-divider" id="blok-0000"><span>00:00</span></div><div class="program-grid"><div class="program-col">${riadokNoe('00:10', 'Půlnoc')}</div><div class="program-col channel-noeplus"> </div></div></div>`;

test('TV Noe: dve stanice vedľa seba a blok po polnoci patrí ďalšiemu dňu', () => {
  const p = zdroj('noe').citaj(NOE, '2026-12-26');
  assert.deepEqual(p.map((x) => [x.stanica, utc(x.od), x.nazov, x.podnazov, x.nazivo, x.premiera]), [
    ['TV Noe', '2026-12-26T19:00', 'Koncert', 'Zpěv', true, undefined], ['TV Noe+', '2026-12-26T19:05', 'Zprávy', undefined, undefined, true], ['TV Noe', '2026-12-26T23:10', 'Půlnoc', undefined, undefined, undefined],
  ]);
  assert.deepEqual([p[0].odkaz, p[1].druh], ['https://www.tvnoe.cz/porad/7-abc', 'spravy']);
});

const LUX = `<div class="program-outer"><div class="program-item"> <div class="hour"> <p>0:05</p> </div> <div class="icon"> <img title="Premiéra" /><span class="cparam">AD</span><span class="cparam">ST</span></div> <div class="info"> <h4>Večer / O snehu</h4> <div class="short-desc">Dokument o sn...</div>
<div class="desc-wrapper"> <div class="program-thumb"><img src="x.jpg"/></div><div> Dokument o snehu &amp; vetre. <div class="d-flex gap"> <a href="/relacia/vecer">Viac</a></div></div></div><div class="reprizes-list">Krajina: <b>Slovensko</b></div><div class="reprizes-list">Rok: <b>2023</b></div><div class="reprizes-list">Réžia: <b>Ján Malý</b></div></div></div>
<div class="program-item"> <div class="hour"> <p>18:30</p> </div><div class="icon"><span class="cparam_live">Naživo</span></div><h4>Svätá omša</h4></div></div>`;

test('TV Lux: podnázov, výroba, réžia a značky', () => {
  const p = zdroj('lux').citaj(LUX, '2026-12-26'), r = zlozZoStranok(p).relacie;
  assert.deepEqual([utc(p[0].od), p[0].nazov, p[0].podnazov, p[0].opis, p[0].ludia, p[0].premiera, p[0].titulky, p[0].audiokomentar, p[0].odkaz], ['2026-12-25T23:05', 'Večer', 'O snehu', 'Dokument o snehu & vetre.', ['Ján Malý'], true, true, true, 'https://www.tvlux.sk/relacia/vecer']);
  assert.deepEqual([r[0].druh, r[0].rok, r[0].krajiny, r[1].druh, r[1].nazivo], ['dokument', 2023, ['SK'], 'zabava', true]);
});

const FE = `<div class="tv_program"> <div class="europe" id="film_europe"> <h1>Film Europe</h1><div class="lines"><div class="line"> <div class="time">22:00</div> <div class="box"> <a href="/en/movies/still-water" class="underline">Tichá voda</a><br> 2014, Belgie, Řecko, Komedie, rodinný </div> </div>
<div class="line"> <div class="time">01:45</div> <div class="box"> <a href="/en/movies/fjord-1">Fjord 1/6</a><br> 2015, Norsko, Drama </div></div></div></div><div class="europe plus" id="film_europe_plus"><div class="line"><div class="time">10:05</div><div class="box"><a href="/en/movies/x">Ráno</a><br> 2010, Dokumentární</div></div></div></div>`;

test('Film Europe: rok, krajiny a žáner z riadku, po polnoci ďalší deň', () => {
  const r = zlozZoStranok(zdroj('filmeurope').citaj(FE, '2026-12-26')).relacie;
  assert.deepEqual(r.map((x) => [x.stanica, utc(x.od), x.nazov, x.druh, x.rok, x.krajiny, x.cast]), [
    ['filmeurope', '2026-12-26T21:00', 'Tichá voda', 'film', 2014, ['BE', 'GR'], undefined], ['filmeurope', '2026-12-27T00:45', 'Fjord', 'serial', 2015, ['NO'], 1], ['filmeuropeplus', '2026-12-26T09:05', 'Ráno', 'dokument', 2010, undefined, undefined],
  ]);
  assert.deepEqual([r[0].zanre, r[0].odkaz], [['komedia', 'rodinny'], 'https://www.filmeurope.sk/en/movies/still-water']);
});

const GOLF = (den: string) => `<select><option value="?day=2026-12-25" >Pátek</option> <option value="?day=${den}" selected>x</option></select><div class="program"> <div class="program-item"> <div class="program-item__header"> <span class="program-item__time">00:00</span><br></div> <div class="program-item__info"> <span class="label label--green">Premiéra</span> </div> <div class="program-item__body"> <h4 class="program-item__title text-uppercase">Jarní turnaj</h4> <p class="program-item__subtitle">1. kolo</p></div></div></div>`;

test('Golf Channel: deň, ktorý stránka nemá, sa neuloží pod zlým dátumom', () => {
  const p = zdroj('golf').citaj(GOLF('2026-12-26'), '2026-12-26');
  assert.deepEqual(p.map((x) => [utc(x.od), x.nazov, x.podnazov, x.premiera, x.druh]), [['2026-12-25T23:00', 'Jarní turnaj', '1. kolo', true, 'sport']]);
  assert.deepEqual(zdroj('golf').citaj(GOLF('2026-12-26'), '2027-02-01'), []);
});

const SLUCKA = (nadpis: string, riadky: [string, string][]) => `<div data-program><h2 class="mt-0">${nadpis}</h2><table class="table"><tbody>${riadky.map(([c, n]) => `<tr> <td class="text-muted">${c}</td> <th> <div class="d-flex gap-2"> <span class="mr-3 text-nowrap">${n}</span> <button type="button">O pořadu</button></div></th></tr>`).join('')}</tbody></table></div>`;

test('Rebel a Relax: slučka trvá do ďalšieho riadka aj cez celý deň, iný deň sa neuloží', () => {
  const z = zdroj('rebel'), dnes = SLUCKA('Sobota 26. 12. 2026', [['00:20', 'Hudba'], ['09:20', 'Rock &amp; roll']]), zajtra = SLUCKA('Neděle 27. 12. 2026', [['00:00', 'Metal'], ['00:20', 'Hudba']]);
  const r = zlozZoStranok([...z.citaj(dnes, '2026-12-26'), ...z.citaj(zajtra, '2026-12-27')]).relacie;
  assert.deepEqual(r.map((x) => [x.nazov, utc(x.od), utc(x.do)]).slice(0, 3), [['Hudba', '2026-12-25T23:20', '2026-12-26T08:20'], ['Rock & roll', '2026-12-26T08:20', '2026-12-26T23:00'], ['Metal', '2026-12-26T23:00', '2026-12-26T23:20']]);
  assert.deepEqual([r[0].druh, z.citaj(dnes, '2026-12-27').length, zdroj('relax').citaj(dnes, '2026-12-26')[0].stanica], ['zabava', 0, 'Relax']);
});

const skupina = (riadky: [string, string, number, Record<string, unknown>?][]) => JSON.stringify([riadky.map(([k, n, d, x]) => ({ PROGRAM_DATETIME: `${k}:00`, EPG_NAME: n, EPG_ORIG_NAME: n, DURATION: String(d), EPISODE_NAME: [], SEASON: [], EPISODE_NO: '0', PROD_YEAR: [], DIRECTORS: [], CASTS: [], EPG_SYNOPSIS: [], EPISODE_SYNOPSIS: [], LIVE_FLAG: '0', AUDIODESCRIPTION_FLAG: '0', ...x })), ['2026-12-26']]);

test('Film+, Minimax, JimJam: film cez polnoc je jeden, prázdne hodnoty nevadia', () => {
  const film = { EPG_ORIG_NAME: 'Still Water', PROD_YEAR: '1989', DIRECTORS: { NAME: 'Ján Malý' }, CASTS: { NAME: ['Eva Nová', 'Ján Malý'] }, EPG_SYNOPSIS: 'Krimi z hôr.' };
  const z = zdroj('filmplus'), p = [...z.citaj(skupina([['2026-12-26 22:00', 'Vlak', 118], ['2026-12-26 23:55', 'Tichá voda', 91, film]]), '2026-12-26'), ...z.citaj(skupina([['2026-12-27 00:00', 'Tichá voda', 91, film], ['2026-12-27 01:30', 'O filme', 7, { EPISODE_NO: '21', SEASON: '1' }]]), '2026-12-27')];
  const r = zlozZoStranok(p).relacie;
  assert.deepEqual(r.map((x) => [x.nazov, utc(x.od), utc(x.do), x.druh]), [['Vlak', '2026-12-26T21:00', '2026-12-26T22:55', 'film'], ['Tichá voda', '2026-12-26T22:55', '2026-12-27T00:30', 'film'], ['O filme', '2026-12-27T00:30', '2026-12-27T00:37', 'serial']]);
  assert.deepEqual([r[1].povodny, r[1].rok, r[1].ludia, r[1].zanre, r[1].dlzkaFilmu, r[2].seria, r[2].cast], ['Still Water', 1989, ['Eva Nová', 'Ján Malý'], ['krimi'], 91, 1, 21]);
  assert.deepEqual([z.citaj(skupina([['2026-12-26 10:00', 'Vlak', 90]]), '2026-12-28'), z.citaj('<html>', '2026-12-26'), z.citaj('[null]', '2026-12-26')], [[], [], []]);
  assert.equal(zlozZoStranok(zdroj('minimax').citaj(skupina([['2026-12-26 10:00', 'Dlhá rozprávka', 90]]), '2026-12-26')).relacie[0].druh, 'deti');
});

const relaciaOrf = (od: string, konci: string, nazov: string, x: { cast?: string; meta?: string; pred?: string; popis?: string; znak?: string; id?: string } = {}) => `<li ${x.id ?? ''} class="broadcast" data-channel="orf1" data-start-time="${od}.000+01:00" data-end-time="${konci}.000+01:00"><div class="broadcast-prefix">${x.pred ? `<div class="title-prefix">${x.pred}</div>` : ''}</div><div class="start-time">00:00</div><div class="series-title" aria-describedby="start-time-0"><a href="abc12.html">${nazov}</a></div>${x.cast ? `<div class="episode-title">${x.cast}</div>` : ''}<div class="meta-data">${x.meta ?? ''} </div><div class="meta-data-icons">${x.znak ?? ''}</div>${x.popis ? `<figcaption class="caption">${x.popis}</figcaption>` : ''}</li>`;
const ORF = `<ul id="day-navigation"><li class="lane-item ds-day ds-selected"><a href="/program/orf1/index~_day-26-12-2026_-ab.html">x</a></li></ul><ul id="broadcast-list" class="broadcast-list orf1">
${relaciaOrf('2026-12-26T06:00:08', '2026-12-26T06:23:43', 'Der Igel', { cast: 'Schnee (3/12)', meta: 'Zeichentrick DEU/FRA 2019', pred: 'Neue Folge:', znak: '<svg class="meta-ut"></svg>' })}
${relaciaOrf('2026-12-26T06:26:10', '2026-12-26T06:29:00', 'ZIB Flash')}
${relaciaOrf('2026-12-26T20:15:00', '2026-12-26T22:01:30', 'Stilles Wasser', { meta: 'Abenteuerfilm GBR 2021', popis: 'Eva Neu (Anna), Jan Klein (Paul)', znak: '<svg class="meta-audio-description"></svg>', id: 'id="current-broadcast"' })}
${relaciaOrf('2026-12-27T01:00:00', '2026-12-27T02:00:00', 'LIVE Skispringen', { cast: 'Folge 7' })}</ul>`;

test('ORF: presné konce, reklama sa preklenie, žáner a krajiny z jedného riadka', () => {
  const p = zdroj('orf1').citaj(ORF, '2026-12-26'), r = zlozZoStranok(p).relacie;
  assert.deepEqual(r.map((x) => [x.nazov, utc(x.od), utc(x.do), x.druh, x.cast]), [
    ['Der Igel', '2026-12-26T05:00', '2026-12-26T05:26', 'deti', 3], ['ZIB Flash', '2026-12-26T05:26', '2026-12-26T05:29', 'spravy', undefined], ['Stilles Wasser', '2026-12-26T19:15', '2026-12-26T21:01', 'film', undefined], ['Skispringen', '2026-12-27T00:00', '2026-12-27T01:00', 'sport', 7],
  ]);
  assert.deepEqual([r[0].podnazov, r[0].krajiny, r[0].rok, r[0].premiera, r[0].titulky, r[0].odkaz], ['Schnee', ['DE', 'FR'], 2019, true, true, 'https://tv.orf.at/program/orf1/abc12.html']);
  assert.deepEqual([r[2].ludia, r[2].zanre, r[2].audiokomentar, r[3].nazivo], [['Eva Neu', 'Jan Klein'], ['dobrodruzny'], true, true]);
  assert.deepEqual(zdroj('orf1').citaj(ORF, '2026-12-27'), []);
});

test('zložený program: konce, poradie staníc, druh, krajina a rok', () => {
  const p = zlozZoStranok([...zdroj('ct').citaj(CT, '2026-12-26'), ...zdroj('stvr').citaj(STVR, '2026-12-27'), ...zdroj('stvr').citaj(STVR, '2026-12-27')]);
  assert.deepEqual(p.stanice.map((s) => [s.nazov, s.krajina, s.poradie]), [['Jednotka', 'SK', 1], ['STVR 24', 'SK', 1], ['ČT1', 'CZ', 1], ['ČT :D', 'CZ', 1]]);
  const r = (nazov: string) => p.relacie.find((x) => x.nazov === nazov)!;
  assert.equal(p.relacie.filter((x) => x.nazov === 'Hymna').length, 1);
  const film = r('Zámek v mlze');
  assert.deepEqual([film.druh, film.zanre, film.krajiny, film.rok, film.dlzkaFilmu], ['film', ['komedia'], ['FR'], 1971, 95]);
  // pred medzerou platí vlastná dĺžka, inak začiatok ďalšej
  assert.equal((r('Ranní & vlak').do - r('Ranní & vlak').od) / 60_000, 295);
  assert.equal((film.do - film.od) / 60_000, 95);
  assert.deepEqual([r('Hluboký les').druh, r('Události').druh, r('Ježek Bodlinka').druh, r('O zvedavej líške').druh], ['dokument', 'spravy', 'deti', 'deti']);
  assert.deepEqual([r('Dlhá cesta').druh, r('Dlhá cesta').krajiny, r('Dlhá cesta').rok], ['film', ['SK'], 2011]);
});

test('prerobená alebo cudzia stránka nedá nič a nespadne', () => {
  for (const z of ZDROJE_STRANOK) for (const t of ['', '<html>Údržba</html>', CT.replace(/progTitle/g, 'x').replace(/tvp-/g, 'y-'), STVR.slice(0, 300), '[]', 'null', '{"1":[7]}']) assert.deepEqual(z.citaj(t, '2026-12-26').filter((x) => !x.nazov), []);
  assert.deepEqual(zlozZoStranok([]), { stanice: [], relacie: [] });
});

test('poškodená stránka s neuzavretými značkami nezdrží okno', () => {
  const zaciatky = ['<section tvp-channel--jednotka ', '<li class="broadcast" ', '<h3 ', '<div data-js-tvfilter-item ', '<!--', '<h2', '<tr>'];
  for (const z of ZDROJE_STRANOK) for (const s of zaciatky) {
    const od = performance.now();
    assert.deepEqual(z.citaj(s.repeat(Math.floor(200_000 / s.length)), '2026-12-27'), []);
    assert.ok(performance.now() - od < 1500, `${z.id} ${s}: ${Math.round(performance.now() - od)} ms`);
  }
});

test('upratanie stránky nechá obyčajné značky a text na mieste', () => {
  const html = '<div class="a" title="x">Jeden</div><!-- <b>preč</b> --><p>dva</p>';
  assert.equal(bezNeuzavretych(html), '<div class="a" title="x">Jeden</div><p>dva</p>');
  assert.equal(bezNeuzavretych('<a <b>tri</b> < štyri <!-- bez konca'), 'a <b>tri</b>  štyri  bez konca');
});
