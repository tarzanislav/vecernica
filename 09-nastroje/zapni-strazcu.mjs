// SPDX-License-Identifier: Apache-2.0
// Po „npm install“ zapne strážcu súkromia pred každým commitom. Vlastné nastavenie háčikov nemení.
import { execFileSync } from 'node:child_process';

const git = (...a) => execFileSync('git', a, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
try {
  git('rev-parse', '--git-dir');
  let hacky = '';
  try { hacky = git('config', 'core.hooksPath'); } catch { /* nenastavené */ }
  if (!hacky) { git('config', 'core.hooksPath', '09-nastroje/git-hooks'); console.log('Strážca súkromia je zapnutý.'); }
  else if (hacky !== '09-nastroje/git-hooks') console.log('Strážca súkromia nie je zapnutý, git má iné háčiky.');
} catch { /* bez gitu niet čo zapínať */ }
