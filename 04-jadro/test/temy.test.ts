// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Program, Relacia } from '../index.ts';
import { archivStanice, CHODY, citajXmltv, forma, jeUmeleckaStanica, klucDna, najdiKrajiny, pisXmltv, pripojStarsie, rozdelNaDni, temyRelacie, zlozJedalnicek } from '../index.ts';
import { vyrobaZOpisu } from '../src/program/krajiny.ts';

const M = 60_000, H = 60 * M;
const D = (d: number, h = 0, m = 0) => new Date(2026, 11, d, h, m).getTime();
let n = 0;
const rel = (o: Partial<Relacia>, minuty = 100): Relacia => ({ id: String(++n), stanica: 's', od: D(26, 20), do: (o.od ?? D(26, 20)) + minuty * M, nazov: `R${n}`, druh: 'film', zanre: [], ...o });

test('krajina výroby z údaja aj zo začiatku opisu', () => {
  assert.deepEqual(najdiKrajiny(['Slovensko / Česko', 'USA']), ['SK', 'CZ', 'US']);
  assert.deepEqual(najdiKrajiny(['Czechoslovakia', 'ČSSR']), ['CS']);
  assert.deepEqual(najdiKrajiny(['Slovinsko', 'nezmysel']), [], 'Slovinsko nie je Slovensko');
  assert.deepEqual(vyrobaZOpisu('Rozprávka SR (1999). O ľuďoch.'), { krajiny: ['SK'], rok: 1999 });
  assert.deepEqual(vyrobaZOpisu('Komedie ČSSR (1985). Řidič náklaďáku…'), { krajiny: ['CS'], rok: 1985 });
  assert.deepEqual(vyrobaZOpisu('Krimiseriál, ČR/SR 2014'), { krajiny: ['CZ', 'SK'], rok: 2014 });
  assert.deepEqual(vyrobaZOpisu('Dokument (2018). Vánoční stromky'), { krajiny: [], rok: 2018 });
  assert.deepEqual(vyrobaZOpisu('V roku 1993 vzniklo Slovensko a s ním').krajiny, []);
});

test('témy sa môžu prekrývať a nič sa nestratí', () => {
  assert.deepEqual(temyRelacie(rel({ zanre: ['krimi'] })), ['film', 'krimi']);
  assert.deepEqual(temyRelacie(rel({ zanre: ['komedia'] })), ['komedia'], 'komédia nie je medzi celovečernými filmami');
  assert.deepEqual(temyRelacie(rel({ zanre: ['rozpravka'] })), ['rozpravka', 'deti']);
  assert.deepEqual(temyRelacie(rel({ druh: 'serial', zanre: ['drama'], cast: 2 }, 50)), ['serial']);
  assert.deepEqual(temyRelacie(rel({ zanre: ['biografia'] }), true), ['film', 'biografia', 'umenie']);
  assert.deepEqual(temyRelacie(rel({ druh: 'dokument' }, 45)), ['dokument']);
  assert.deepEqual(temyRelacie(rel({ druh: 'zabava' })), ['zabava']);
  assert.deepEqual(temyRelacie(rel({}, 30)), ['film'], 'krátky film ostane medzi filmami');
  assert.equal(forma(rel({ druh: 'deti' }, 90)), 'film');
  assert.equal(forma(rel({ druh: 'deti' }, 15)), 'ine');
  assert.ok(jeUmeleckaStanica({ nazov: 'ČT art' }) && !jeUmeleckaStanica({ nazov: 'Markíza' }) && !jeUmeleckaStanica({ nazov: 'Smart TV' }));
});

test('XMLTV: krajina, biografia a rozprávka z opisu, zápis a čítanie späť', async () => {
  const xml = `<tv><channel id="a.sk"><display-name>A</display-name></channel>
<programme start="20261226200000 +0100" stop="20261226220000 +0100" channel="a.sk"><title>Prvý</title><desc>Životopisný film ČR (2016). Dej.</desc><category>Film</category></programme>
<programme start="20261226220000 +0100" stop="20261226233000 +0100" channel="a.sk"><title>Druhý</title><desc>Pohádka ČSSR (1973).</desc><category>Pro děti</category><country>Československo</country></programme></tv>`;
  const { program } = await citajXmltv(xml, { od: D(26), do: D(28) });
  assert.deepEqual(program.relacie.map((r) => [r.krajiny, r.rok, r.zanre]), [[['CZ'], 2016, ['biografia']], [['CS'], 1973, ['rozpravka']]]);
  const spat = await citajXmltv(pisXmltv(program), { od: D(26), do: D(28) });
  assert.deepEqual(spat.program, program);
});

test('archív: nový program platí v celom rozsahu, staršie dni ostanú', () => {
  const st = (id: string, nazov: string) => ({ id, nazov, poradie: 1 as const });
  const stary: Program = { stanice: [st('a', 'Jedna'), st('x', 'Zrušená')], relacie: [
    rel({ id: 'a1', stanica: 'a', od: D(1, 20) }), rel({ id: 'a2', stanica: 'a', od: D(24, 20) }), rel({ id: 'a3', stanica: 'a', od: D(26, 20), nazov: 'Zrušený film' }), rel({ stanica: 'x', od: D(24, 20) })] };
  const novy: Program = { stanice: [st('A', 'Jedna HD')], relacie: [rel({ id: 'n1', stanica: 'A', od: D(26, 6) }), rel({ id: 'n2', stanica: 'A', od: D(27, 20) })] };
  const v = pripojStarsie(novy, stary, D(10));
  assert.deepEqual(v.relacie.map((r) => [r.stanica, new Date(r.od).getDate()]), [['A', 24], ['A', 26], ['A', 27]]);
  assert.equal(klucDna(D(27, 2)), '2026-12-26', 'po polnoci ešte patrí k predchádzajúcemu dňu');
  assert.deepEqual([...rozdelNaDni(v.relacie).keys()], ['2026-12-24', '2026-12-26', '2026-12-27']);
});

test('archívy staníc: iba verejnoprávne, iné sa nehádajú', () => {
  assert.equal(archivStanice({ nazov: 'ČT1 HD', krajina: 'CZ' })?.nazov, 'Archív ČT');
  assert.equal(archivStanice({ nazov: 'ČT art' })?.nazov, 'Archív ČT');
  assert.equal(archivStanice({ nazov: 'Dvojka', krajina: 'SK' })?.nazov, 'Archív STVR');
  assert.equal(archivStanice({ nazov: 'Jednotka HD' })?.nazov, 'Archív STVR');
  assert.equal(archivStanice({ nazov: 'Markíza', krajina: 'SK' }), null);
  assert.equal(archivStanice(undefined), null);
});

const chody = CHODY.map((c) => c.id);
test('jedálniček: chody sa neprekrývajú, neopakujú a dajú sa vymeniť', () => {
  const relacie = [
    rel({ id: 'rano', druh: 'zabava', od: D(26, 7) }, 60), rel({ id: 'horor', zanre: ['horor'], hodnotenie: 8, od: D(26, 7, 30) }), rel({ id: 'spravy', druh: 'spravy', od: D(26, 19) }, 30),
    rel({ id: 'film', hodnotenie: 8.5, od: D(26, 20, 15) }, 150), rel({ id: 'lepsi', hodnotenie: 9, od: D(26, 20), nazov: 'Lepší' }, 170), rel({ id: 'koniec', hodnotenie: 8, druh: 'serial', cast: 1, od: D(26, 22, 50) }, 50),
    rel({ id: 'znova', hodnotenie: 9, od: D(27, 20), nazov: 'Lepší' }, 170), rel({ id: 'iny', hodnotenie: 7.5, zanre: ['komedia'], od: D(27, 20, 15) }, 120),
  ];
  const z = { dni: [D(26), D(27)], chody, teraz: D(26, 6) };
  const v = zlozJedalnicek(relacie, z);
  const ids = v.map((d) => d.filter((x) => x.relacia).map((x) => x.relacia!.id));
  assert.deepEqual(ids, [['rano', 'spravy', 'lepsi', 'koniec'], ['iny']], 'horor nie na raňajky, titul iba raz za týždeň');
  assert.equal(v[0].find((x) => x.chod === 'hlavny')!.ine[0].id, 'film');
  assert.match(v[0].find((x) => x.chod === 'hlavny')!.preco, /Najlepšie hodnotené/);
  const w = zlozJedalnicek(relacie, { ...z, vynechane: new Set(['lepsi']), pripnute: new Set(['znova']) });
  assert.equal(w[0].find((x) => x.chod === 'hlavny')!.relacia!.id, 'film');
  assert.equal(w[1].find((x) => x.chod === 'hlavny')!.relacia!.id, 'znova');
});

test('jedálniček: prázdny chod je lepší než výplň a minulosť sa neponúka', () => {
  const v = zlozJedalnicek([rel({ druh: 'deti', od: D(26, 21) }, 15), rel({ hodnotenie: 9, od: D(26, 14, 30) }, 100)], { dni: [D(26)], chody, teraz: D(26, 18) });
  assert.ok(v[0].every((x) => x.relacia === null));
});
