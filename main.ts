// SELAT API — hand-in program for the make.fun "best flight game" bounty.
//
// The game itself lives in game/ as plain static files (Three.js vendored as a
// single minified build, everything else our own modules) and plays offline in
// a desktop browser. This program's only job is the hand-in: copy game/ and
// screenshots/ into the output directory and write dossier.json there with the
// kit's own buildDossier, so the gate can rebuild and compare it byte for byte.
//
// Run it the way the grader does, twice, and the bytes must not change: nothing
// here stamps a time, rolls a die or walks a directory in an unstable order.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The game goes in whole: index.html, our source modules and the one vendored
// library build, exactly as the browser will load them.
mkdirSync(outputDir, { recursive: true });
cpSync(join(repoRoot, 'game'), join(outputDir, 'game'), { recursive: true });

// The screenshots are the maker's own renders of the game; the first by name
// is the cover the judge sees large.
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
if (existsSync(join(repoRoot, 'screenshots'))) {
  cpSync(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });
}

// The dossier is written with the caps the scorer itself uses, so an entry the
// scorer would refuse (a fifth screenshot, an oversize game tree, a path too
// long) is refused here first, where we can still fix it.
writeFileSync(
  join(outputDir, 'dossier.json'),
  buildDossier(outputDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  }),
);
