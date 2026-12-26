// SPDX-License-Identifier: Apache-2.0
// Spustí všetky testy projektu.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const koren = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const testy = ['04-jadro/test', '07-server', '09-nastroje'].flatMap((d) =>
  readdirSync(resolve(koren, d)).filter((f) => /\.test\.(ts|mjs)$/.test(f)).map((f) => resolve(koren, d, f)));
const v = spawnSync(process.execPath, ['--test', '--experimental-strip-types', '--no-warnings', ...testy], { stdio: 'inherit', cwd: koren });
// Celý repozitár musí prejsť aj strážcom súkromia.
const s = spawnSync(process.execPath, [resolve(koren, '09-nastroje/strazca.mjs'), '--vsetko'], { stdio: 'inherit', cwd: koren });
process.exit(v.status || s.status || (v.status === null || s.status === null ? 1 : 0));
