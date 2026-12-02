// NOVA HARVEST — entry point the grader runs (node22, no network).
//
//   node main.ts [--output <dir>]
//
// Copies game/ and screenshots/ into the output directory and writes
// dossier.json there with the kit's vendored dossier builder
// (vendor/makefun-game.ts, the kit's copy, unchanged).
// Deterministic: the same repository always writes the same bytes.
// The output directory defaults to $MAKEFUN_OUTPUT_DIR, else /output.

import { chmodSync, closeSync, existsSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import { DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES, type DossierCaps } from './vendor/makefun-game.ts';

// The scorer's own caps (reference/gate.json): only text_max_bytes shapes the bytes; the others refuse an entry the
// scorer would refuse (more than 4 screenshots or one over 256 KiB; more than 993 files in game/ or 48 MiB of game
// files, in all, or a path under game/ over 1000 bytes).
const TEXT_MAX_BYTES = 163840;
const SHOT_MAX = 4;
const SHOT_MAX_BYTES = 262144; // 256 KiB
const SHOT_LONG_MAX = 1280;
const SHOT_SHORT_MIN = 480;
const GAME_MAX_FILES = 993;
const GAME_MAX_BYTES = 50331648; // 48 MiB

const repoRoot = fileURLToPath(new URL('.', import.meta.url));

function outDir(): string {
  const flag = process.argv.indexOf('--output');
  if (flag >= 0 && process.argv[flag + 1]) return process.argv[flag + 1]!;
  return process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
}

function pngSize(b: Buffer): { w: number; h: number } | null {
  if (b.length < 24) return null;
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

function jpegSize(b: Buffer): { w: number; h: number } | null {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1]!;
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    const len = b.readUInt16BE(i + 2);
    if (marker === 0xc0 || marker === 0xc2) {
      return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  return null;
}

function imageSize(b: Buffer): { w: number; h: number } | null {
  if (b[0] === 0x89 && b[1] === 0x50) return pngSize(b);
  if (b[0] === 0xff && b[1] === 0xd8) return jpegSize(b);
  return null;
}

const PLAIN_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;
const EXTERNAL_REF = /https?:\/\/|url\(\s*['"]?\/[a-z0-9-]|src\s*=\s*['"]\/[a-z0-9-]|href\s*=\s*['"]\/[a-z0-9-]/i;

function copyTree(src: string, dst: string): string[] {
  mkdirSync(dst, { recursive: true, mode: 0o755 });
  chmodSync(dst, 0o755);
  const names: string[] = [];
  const walk = (rel: string): void => {
    const dir = rel === '' ? src : join(src, rel);
    for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const p = rel === '' ? e.name : `${rel}/${e.name}`;
      if (e.isDirectory()) {
        mkdirSync(join(dst, p), { recursive: true, mode: 0o755 });
        chmodSync(join(dst, p), 0o755);
        walk(p);
      } else if (e.isFile()) {
        if (!PLAIN_NAME.test(e.name)) throw new Error(`main: game/${p}: bad file name`);
        const bytes = readFileSync(join(src, p));
        const target = join(dst, p);
        writeFileSync(target, bytes, { mode: 0o644 });
        chmodSync(target, 0o644);
        names.push(p);
      } else {
        throw new Error(`main: ${p} is neither a file nor a directory`);
      }
    }
  };
  walk('');
  return names.sort();
}

function main(): void {
  const out = outDir();
  const gameDir = join(repoRoot, 'game');
  const shotsDir = join(repoRoot, 'screenshots');
  if (!existsSync(join(gameDir, 'index.html'))) throw new Error('main: game/index.html is missing');

  // The game must be self-contained: no network request of any kind.
  const gameNames = copyTree(gameDir, join(out, 'game'));
  for (const name of gameNames) {
    if (!/\.(?:html|css|js|json|mjs|svg|md|txt)$/.test(name)) continue;
    const text = readFileSync(join(gameDir, name), 'utf8');
    if (EXTERNAL_REF.test(text)) throw new Error(`main: game/${name} names a network address`);
  }

  // Screenshots: 3 or 4 real renders, each a whole PNG/JPEG within the caps.
  const shots = readdirSync(shotsDir, { withFileTypes: true })
    .filter((e) => e.isFile() && !e.name.startsWith('.'))
    .map((e) => e.name)
    .sort();
  if (shots.length < 3 || shots.length > SHOT_MAX) {
    throw new Error(`main: screenshots/ holds ${shots.length} images, need 3 or 4`);
  }
  for (const name of shots) {
    if (!PLAIN_NAME.test(name)) throw new Error(`main: screenshots/${name}: bad file name`);
    const bytes = readFileSync(join(shotsDir, name));
    if (bytes.length > SHOT_MAX_BYTES) throw new Error(`main: screenshots/${name} is ${bytes.length} bytes, over the ${SHOT_MAX_BYTES} cap`);
    const dims = imageSize(bytes);
    if (dims === null) throw new Error(`main: screenshots/${name} is neither a whole PNG nor a JPEG`);
    const long = Math.max(dims.w, dims.h);
    const short = Math.min(dims.w, dims.h);
    if (long > SHOT_LONG_MAX || short < SHOT_SHORT_MIN) {
      throw new Error(`main: screenshots/${name} is ${dims.w}x${dims.h}, need long side at most ${SHOT_LONG_MAX} and short side at least ${SHOT_SHORT_MIN}`);
    }
  }
  copyTree(shotsDir, join(out, 'screenshots'));

  const caps: DossierCaps = {
    text_max_bytes: TEXT_MAX_BYTES,
    screenshots: { max: SHOT_MAX, max_bytes: SHOT_MAX_BYTES },
    game_max_files: GAME_MAX_FILES,
    game_max_bytes: GAME_MAX_BYTES,
    game_path_max_bytes: GAME_PATH_MAX_BYTES,
  };
  let dossier: Uint8Array;
  try {
    dossier = buildDossier(out, caps);
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    // buildDossier stops at its first refusal; print every one, each path with the cap it is over, and exit 1. The
    // grader keeps a run's output from you, so a local run (above) is where you read this before you submit.
    console.error(refusalReport(out, 'game', caps, err));
    process.exitCode = 1;
    return;
  }
  const dossierPath = join(out, 'dossier.json');
  writeFileSync(dossierPath, dossier, { mode: 0o644 });
  chmodSync(dossierPath, 0o644);

  // Round trip: the dossier must be exactly what the builder writes from this /output.
  const again = buildDossier(out, caps);
  if (Buffer.compare(Buffer.from(dossier), Buffer.from(again)) !== 0) {
    throw new Error('main: dossier.json is not what buildDossier writes from this output');
  }

  const gameBytes = gameNames.reduce((n, f) => n + lstatSync(join(gameDir, f)).size, 0);
  console.log(
    `nova harvest: wrote ${join(out, 'game')} (${gameNames.length} files, ${gameBytes} bytes), ` +
      `${join(out, 'screenshots')} (${shots.length} images) and ${dossierPath} (${dossier.length} bytes)\n`,
  );
}

main();

// ---- dossier refusals: this block is the same in every make.fun game and app kit's main.ts ----

/**
 * Every refusal buildDossier would make of `dir` under `caps`, one line each, where buildDossier itself stops at the
 * first: a cap (`dossier cap:`) with the path over it and what was measured, a count or bytes, or another rule a file
 * breaks (`dossier:`). `root` is the directory the kit hands in, game or app. It reads only directory listings and
 * each screenshot's first 8 bytes.
 */
function dossierRefusals(dir: string, root: 'game' | 'app', caps: DossierCaps): string[] {
  const found: string[] = [];
  const n = (v: number): string => v.toLocaleString('en-US');
  const cap = (k: 'max_files' | 'max_bytes' | 'path_max_bytes'): number | undefined => (caps as unknown as Record<string, number | undefined>)[`${root}_${k}`];
  const isDirectory = (path: string): boolean => {
    try {
      return lstatSync(path).isDirectory();
    } catch {
      return false;
    }
  };
  const listing = (path: string, shown: string) => {
    try {
      return readdirSync(path, { withFileTypes: true });
    } catch {
      found.push(`dossier: ${shown} cannot be read`);
      return [];
    }
  };

  // The tree, walked as buildDossier walks it: every file, directory and link is an entry, and the files' sizes are summed.
  const treeDir = join(dir, root);
  const maxEntries = cap('max_files') ?? Infinity;
  const maxTreeBytes = cap('max_bytes') ?? Infinity;
  const maxPathBytes = cap('path_max_bytes') ?? GAME_PATH_MAX_BYTES;
  if (!isDirectory(treeDir)) found.push(`dossier: ${root}/ is missing or not a directory (it is a directory of static files, its index.html at its root)`);
  else {
    const files: { path: string; bytes: number }[] = [];
    const directories: string[] = [];
    const longPaths: string[] = [];
    // The entries in each directory at the tree's root, at any depth: where a count over the cap comes from.
    const under = new Map<string, number>();
    let entries = 0;
    const stack = [''];
    while (stack.length > 0) {
      const rel = stack.pop()!;
      for (const e of listing(rel === '' ? treeDir : join(treeDir, rel), rel === '' ? `${root}/` : `${root}/${rel}/`)) {
        const path = rel === '' ? e.name : `${rel}/${e.name}`;
        const pathBytes = Buffer.byteLength(path);
        if (pathBytes > maxPathBytes) longPaths.push(`dossier cap: ${root}/${path} is a path of ${n(pathBytes)} bytes (max ${n(maxPathBytes)})`);
        entries++;
        const top = path.split('/')[0]!;
        const st = lstatSync(join(treeDir, path));
        if (st.isDirectory()) {
          directories.push(path);
          stack.push(path);
        } else if (st.isFile()) files.push({ path, bytes: st.size });
        else found.push(`dossier: ${root}/${path} is a symbolic link or special file (${root}/ holds plain files and directories only)`);
        if (rel !== '') under.set(top, (under.get(top) ?? 0) + 1);
      }
    }
    found.push(...longPaths.slice(0, 5));
    if (longPaths.length > 5) found.push(`dossier cap: ... and ${n(longPaths.length - 5)} more paths under ${root}/ over ${n(maxPathBytes)} bytes`);
    if (entries > maxEntries) {
      const most = [...under].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([top, count]) => `${root}/${top}/ (${n(count)})`);
      found.push(`dossier cap: ${root}/ has ${n(entries)} files and directories (max ${n(maxEntries)})${most.length > 0 ? `; the most in ${most.join(', ')}` : ''}`);
    }
    const total = files.reduce((sum, f) => sum + f.bytes, 0);
    if (total > maxTreeBytes) {
      const largest = [...files].sort((a, b) => b.bytes - a.bytes).slice(0, 3).map((f) => `${root}/${f.path} (${n(f.bytes)} bytes)`);
      found.push(`dossier cap: ${root}/'s files come to ${n(total)} bytes (max ${n(maxTreeBytes)}); the largest: ${largest.join(', ')}`);
    }
    const index = files.find((f) => f.path === 'index.html');
    if (directories.includes('index.html')) found.push(`dossier: ${root}/index.html is a directory, not the page`);
    else if (index === undefined) found.push(`dossier: ${root}/index.html is missing (the page a browser opens, at ${root}/'s root)`);
    else if (index.bytes > INDEX_HTML_MAX_BYTES) found.push(`dossier cap: ${root}/index.html is ${n(index.bytes)} bytes (max ${n(INDEX_HTML_MAX_BYTES)})`);
  }

  // screenshots/: its plain files whose names do not start with '.', in name order, as buildDossier reads them.
  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDirectory(shotsDir)) found.push('dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)');
  else {
    const shots = listing(shotsDir, 'screenshots/')
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) found.push('dossier: screenshots/ holds no image (the first by name is the cover)');
    if (shots.length > maxShots) found.push(`dossier cap: screenshots/ has ${n(shots.length)} files (max ${n(maxShots)}): ${shots.join(', ')}`);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      const path = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
      const bytes = lstatSync(path).size;
      if (bytes > maxShotBytes) found.push(`dossier cap: screenshots/${name} is ${n(bytes)} bytes (max ${n(maxShotBytes)})`);
      const head = Buffer.alloc(8);
      const fd = openSync(path, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      if (!head.equals(png) && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
        found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images: keep a file such as shots.json beside it)`);
      }
    }
  }
  return found;
}

/** What main.ts prints on stderr when buildDossier refuses: every refusal dossierRefusals finds, then buildDossier's own words. */
function refusalReport(dir: string, root: 'game' | 'app', caps: DossierCaps, err: Error): string {
  let found: string[] = [];
  try {
    found = dossierRefusals(dir, root, caps);
  } catch {
    // A file that went away mid-walk: buildDossier's own words below still name what it refused.
  }
  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length === 1 ? '1 reason' : `${found.length} reasons`}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
