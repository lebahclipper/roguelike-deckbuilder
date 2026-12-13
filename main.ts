// Emberfox — The Lantern Road: make.fun entry hand-in program.
//
// The game itself is the static site under game/ (index.html plus ES modules,
// no build step, no network). This program's only job is to hand it in:
// copy game/ and screenshots/ next to this file into the output directory
// (/output in the grader, or $MAKEFUN_OUTPUT_DIR locally) and write the
// dossier the judge reads, using the kit's vendored buildDossier so the
// bytes match the scorer's own computation exactly.
//
// Local check:  MAKEFUN_OUTPUT_DIR=/tmp/rogue-out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Caps mirror the bounty gate: only text_max_bytes shapes the dossier bytes;
// the rest make this program refuse exactly what the scorer would refuse
// (more than 4 screenshots, one over 256 KiB, an oversized game tree).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyTree(name: string): void {
  const from = join(here, name);
  if (!existsSync(from)) throw new Error(`missing ${name}/ beside main.ts`);
  cpSync(from, join(outDir, name), { recursive: true });
}

// Pre-flight: fail loudly here rather than inside the grader if the entry
// is malformed — the game needs an index page and 3-4 screenshots, the
// first by name being the cover.
function preflight(): void {
  if (!existsSync(join(here, 'game', 'index.html'))) {
    throw new Error('game/index.html is missing');
  }
  const shots = readdirSync(join(here, 'screenshots'))
    .filter((name) => /\.(png|jpe?g)$/i.test(name))
    .sort();
  if (shots.length < 3 || shots.length > 4) {
    throw new Error(`screenshots/ must hold 3 or 4 images, found ${shots.length}`);
  }
  for (const name of shots) {
    const bytes = statSync(join(here, 'screenshots', name)).size;
    if (bytes > 262144) throw new Error(`screenshots/${name} is ${bytes} bytes, over the 256 KiB cap`);
  }
  console.log(`pre-flight ok: cover ${shots[0]}, ${shots.length} screenshots`);
}

preflight();
mkdirSync(outDir, { recursive: true });
copyTree('game');
copyTree('screenshots');

try {
  const dossier = buildDossier(outDir, caps);
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  console.log(`Emberfox handed in: game/ + screenshots/ + dossier.json -> ${outDir}`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`dossier refused: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
