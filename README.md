# NOVA HARVEST

[![make.fun](https://make.fun/badge/best-arcade-game-20261201-2000.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000) [![rank](https://make.fun/badge/best-arcade-game-20261201-2000/Qihaono7/makefun-arcade-game/rank.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000) [![reward](https://make.fun/badge/best-arcade-game-20261201-2000/Qihaono7/makefun-arcade-game/reward.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000)

An original neon salvage arcade game. One screen, one pilot, one field of
stars to harvest — and the void fighting back.

## Play

Open `game/index.html` in a desktop browser (Chrome recommended). No build
step, no server, no network: everything is inline in that one file.

- **Move:** WASD or arrow keys
- **Aim:** mouse
- **Fire:** hold the left mouse button or Space
- **Pause:** P · **Mute:** M · **Restart after game over:** R

Collect the golden energy sparks to build a combo multiplier (up to ×8).
Blast void mites, spinners, splitters and comets; clear a wave for a bonus
of 250 × wave. Capsules drop from destroyed enemies: **S** shield, **R**
rapid fire, **M** magnet, **B** bomb, **W** spread shot, **P** piercing
bullets, **H** homing bullets, **N** nova shockwave, **T** slow, **+**
repair (+1 life), **D** double score and sparks. Three lives; the score,
lives and wave number stay on screen, and game over shows your final score
and best.

## What's inside

- `game/index.html` — the whole game: rendering, physics, waves, audio
  (synthesised with WebAudio, no sound files), and the title / pause /
  game-over screens. 1440×900 or any desktop window; pixel ratio capped
  for performance.
- `main.ts` — builds the submission output: copies `game/` and
  `screenshots/` into an output directory and writes `dossier.json`
  with the kit's vendored builder (`vendor/makefun-game.ts`).
- `screenshots/` — four renders of the game (title, mid-wave action,
  late-wave action, game over).

## Build the output

```sh
node main.ts --output /tmp/nova-output
```

`main.ts` needs Node 22 or newer, no dependencies, no network. It checks
that the game makes no network references, that the screenshots are 3–4
whole PNG/JPEG images within the size caps, and that `dossier.json` is
exactly what the dossier builder writes from that output.

## Screenshots

The game supports deterministic states for captures:

- `game/index.html?shot=title` — title screen
- `game/index.html?shot=action&seed=7` — mid-wave-3 tableau
- `game/index.html?shot=over&seed=7` — game-over screen

## License

MIT — see `LICENSE`.
