// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { kratkeNazvy, rovnakaStanica, zaradStanicu, zoradStanice } from '../src/program/stanice.ts';
import type { Stanica } from '../../03-data/schema/program.ts';

const p = (id: string, nazov: string) => { const z = zaradStanicu(id, nazov); return `${z.poradie}${z.krajina ?? ''}`; };
const v = (id: string, nazov: string) => zaradStanicu(id, nazov).vyznam;

/** Celý zoznam zo zadania. */
const SK = 'Jednotka, Dvojka, STVR 24, :24, STVR Šport, Markíza, Markíza Doma, Markíza Dajto, Markíza Krimi, Markíza Klasik, JOJ, JOJ Plus, WAU, JOJKO, JOJ Šport, JOJ Šport 2, JOJ 24, JOJ Svet, JOJ Cinema, ta3, TV Lux, Prima SK, Prima Krimi SK, Senzi';
const CZ = 'ČT1, ČT2, ČT24, ČT sport, ČT :D, ČT art, Nova, Nova Cinema, Nova Action, Nova Fun, Nova Lady, Nova Gold, Nova Krimi, Nova Sport 1, Nova Sport 2, Nova Sport 3, Nova Sport 4, Nova Sport 5, Nova Sport 6, Prima, Prima COOL, Prima MAX, Prima KRIMI, Prima LOVE, Prima ZOOM, Prima STAR, Prima SHOW, Prima SPORT, CNN Prima News, TV Barrandov, Kino Barrandov, Barrandov Krimi, Televize Seznam, Óčko, Óčko Star, Šlágr, TV Noe, JOJ Family, CS Film, CS Mystery, CS History, CS Horror, Warner TV, TraLaLa';
const MEDZI = 'HBO, HBO 2, HBO 3, Cinemax, Cinemax 2, AXN, AXN White, AXN Black, AMC, FilmBox, Film+, Film Europe, Canal+ Action, Canal+ Sport, Discovery Channel, National Geographic, Nat Geo Wild, History, Viasat Explore, Viasat History, Viasat Nature, Spektrum, Animal Planet, TLC, CBS Reality, Eurosport 1, Eurosport 2, Sport 1, Sport 2, Arena Sport, Disney Channel, Cartoon Network, Nickelodeon, Nick Jr, Minimax, JimJam, MTV';
const PL = 'TVP1, TVP2, TVN, Polsat, TVN 7, TV4, TV Puls, TVP Kultura, TVP Sport, TVP Info, TVN24';
const HU = 'M1, M2, M4 Sport, M5, Duna, Duna World, RTL, RTL Kettő, TV2, SuperTV2, Cool, Film4, AMC HU, Hír TV';
const SVET = 'Das Erste, ZDF, Sat.1, ProSieben, VOX, 3sat, arte, KiKA, ORF 1, ORF 2, BBC News, BBC One, CNN International, CNN, Sky News, Bloomberg, CNBC, Euronews, DW';

test('všetky stanice zo zoznamu majú správne poradie a krajinu', () => {
  for (const [zoznam, ocakavane] of [[SK, '1SK'], [CZ, '1CZ'], [MEDZI, '1'], [PL, '2PL'], [HU, '2HU']]) {
    for (const s of zoznam.split(', ')) {
      assert.equal(p('x', s), ocakavane, s);
      assert.ok(v('x', s) < 900, s);
    }
  }
  for (const s of SVET.split(', ')) assert.equal(zaradStanicu('x', s).poradie, 3, s);
});

test('prípony kvality, predpony krajín a diakritika neprekážajú', () => {
  for (const n of ['Markíza', 'MARKIZA HD', 'SK: Markíza', 'SK| Markiza FHD', '[SK] Markíza 4K', '|SK| Markíza UHD', 'TV Markíza', 'SK Markíza SD', 'CZ/SK: Markíza', 'Markíza (SK) HD']) {
    assert.deepEqual(zaradStanicu('x', n), zaradStanicu('x', 'Markíza'), n);
  }
  assert.equal(p('x', 'CZ|Nova HD'), '1CZ');
  assert.equal(p('x', 'AXN CZ/SK HD'), '1CZ');
  assert.equal(v('x', 'Eurosport 1 4K'), v('x', 'Eurosport 1'));
  assert.notEqual(v('x', 'Film Europe'), v('x', 'Film+'));
  assert.notEqual(v('x', 'JOJ'), v('x', 'JOJ Plus'));
});

test('stanica sa nájde aj podľa id', () => {
  assert.equal(p('JOJ.sk', 'Kanál 3'), '1SK');
  assert.equal(v('JOJ.sk', 'Kanál 3'), v('x', 'JOJ'));
  assert.equal(v('sk:ta3', ''), v('x', 'ta3'));
  assert.equal(v('CT1.cz@HD', 'Program'), v('x', 'ČT1'));
  assert.equal(p('24', 'Neviem čo'), '4');
});

test('rovnaký názov rozlíši krajina', () => {
  assert.equal(p('RTL.de', 'RTL'), '3DE');
  assert.equal(p('RTL.hu', 'RTL'), '2HU');
  assert.equal(p('5', 'RTL'), '2HU');
  assert.equal(p('5', 'DE: RTL HD'), '3DE');
  assert.equal(v('Prima.sk', 'Prima'), v('x', 'Prima SK'));
  assert.equal(v('Prima.cz', 'Prima'), v('x', 'Prima'));
  assert.equal(v('AMC.hu', 'AMC'), v('x', 'AMC HU'));
  assert.equal(p('AMC.cz', 'AMC'), '1CZ');
  assert.equal(v('Cool.cz', 'Cool'), v('x', 'Prima COOL'));
});

test('zahraničná verzia stanice nie je naša', () => {
  assert.equal(p('HBO.us', 'HBO'), '4US');
  assert.equal(p('HBO.pl', 'HBO'), '2PL');
  assert.equal(p('Eurosport1.de', 'Eurosport 1'), '4DE');
  assert.equal(p('Nova.bg', 'Nova'), '4BG');
  assert.equal(p('TV2.dk', 'TV2'), '4DK');
});

test('neznáme stanice podľa koncovky id', () => {
  assert.equal(p('Nieco.sk', 'Niečo'), '1SK');
  assert.equal(p('[SK] nieco', 'Niečo'), '1SK');
  assert.equal(p('Neco.cz', 'Něco'), '1CZ');
  assert.equal(p('Cos.pl', 'Coś'), '2PL');
  assert.equal(p('Valami.hu', 'Valami'), '2HU');
  assert.equal(p('Etwas.de', 'Etwas'), '4DE');
  assert.equal(p('Thing.uk', 'Thing'), '4GB');
  assert.equal(p('Thing.us', 'Thing'), '4US');
  assert.equal(p('123', 'Thing'), '4');
  assert.equal(p('', ''), '4');
  assert.ok(v('Nieco.sk', 'Niečo') > v('x', 'MTV'));
});

test('zoradenie: poradie, význam, názov; vstup sa nemení', () => {
  const s = (nazov: string, poradie?: 1 | 2 | 3 | 4): Stanica => ({ id: nazov, nazov, poradie: poradie ?? zaradStanicu(nazov, nazov).poradie });
  const vstup = [s('Kanál 10'), s('ZDF'), s('Kanál 9'), s('Polsat'), s('HBO'), s('Nova'), s('JOJ'), s('Jednotka'), s('M1'), s('Dvojka', 4)];
  const kopia = [...vstup];
  assert.deepEqual(zoradStanice(vstup).map((x) => x.nazov),
    ['Jednotka', 'JOJ', 'Nova', 'HBO', 'Polsat', 'M1', 'ZDF', 'Dvojka', 'Kanál 9', 'Kanál 10']);
  assert.deepEqual(vstup, kopia);
});

test('označenie kvality z názvu zmizne, ak sa tým dve stanice nespletú', () => {
  const s = ['Lesná HD', 'Horská 4k', 'Horská HD', 'Jazero', 'Rieka Full HD', 'HD'].map((nazov, i): Stanica => ({ id: String(i), nazov, poradie: 4 }));
  assert.deepEqual(kratkeNazvy(s).map((x) => x.nazov), ['Lesná', 'Horská 4k', 'Horská HD', 'Jazero', 'Rieka', 'HD']);
});

test('rovnaká stanica má v každom zdroji rovnaký kľúč', () => {
  const k = rovnakaStanica;
  assert.equal(k('0131', 'Jednotka HD'), k('jednotka', 'Jednotka'));
  assert.equal(k('0077', 'JOJ Svět SK HD'), k('jojsvet', 'JOJ Svet'));
  assert.equal(k('0081', 'ČT :D * Art HD'), k('ctd', 'ČT :D'));
  assert.equal(k('0125', 'RTVS :24 HD'), k('stvr24', 'STVR 24'));
  assert.equal(k('x1', 'Lesná TV HD'), k('lesna', 'Lesná TV'));
  assert.notEqual(k('a', 'ČT1'), k('b', 'ČT2'));
  assert.notEqual(k('a', 'JOJ Krimi'), k('b', 'Markíza Krimi'));
});
