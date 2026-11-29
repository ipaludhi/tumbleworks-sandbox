# TUMBLEWORKS — Physics Sandbox

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/ipaludhi/tumbleworks-sandbox/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/ipaludhi/tumbleworks-sandbox/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

A complete physics sandbox game that plays offline in a desktop browser from its
own files. Build with planks, boxes, balls, wheels, ropes and springs on a
hand-written Verlet point-and-stick engine — then knock it all down with bombs,
earthquakes, flipped gravity and wind. No library, no network request.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

Or open `game/index.html` directly from any static server.

## How to play

- **Build tools** (top toolbar, or keys 1–9): Move, Ball, Box, Plank, Wheel,
  Rope, Spring, Connect, Pin, Delete. Planks snap end-to-end and brace into
  truss beams; boxes stack; ropes hang; wheels roll.
- **Materials**: Wood (light, breaks under strain) or Steel (holds twice the
  strain). Rubber balls bounce.
- **Scenes** (one click): Tower, Dominoes, Car, Bridge, Pyramid, Wrecker.
- **Chaos**: Bomb (`E`, at the cursor), Shake (`Q`), Flip gravity (`G`),
  Wind, Slow-mo (`S`), Pause (`Space`), Reset (`R`).
- **Drive**: hold `←`/`→` or `A`/`D` to drive any car on the field.

## Missions

1. **Bridge the Gap** — span the chasm with beams, then roll the ball across
   to the green flag (`▶ Run Ball`).
2. **Sky Tower** — build a plank truss tower with 6 joints above the red
   sky-line and hold it for 2 seconds. Triangles hold, squares fold.
3. **Catapult Run** — launch a ball into the green ring: build a lever, or
   just bomb it.

Sandbox mode is unlimited: every tool, every material, every scene.

## Tech

- `game/` — static files only: `index.html` + ES modules under `game/src/`.
  The physics engine (`physics.js`) is a Verlet point-and-stick solver with
  breakable beams, rope tension, springs, segment collision and friction,
  written for this game.
- `main.ts` — hands the game in: copies `game/` and `screenshots/` to
  `/output` and writes `/output/dossier.json` with the kit's vendored library.
- `screenshots/` — 4 real renders of the game's own code (title/tower,
  bridge run, tower collapse, bridge build).

---

<sub>Entered on [make.fun](https://make.fun/?ref=amber-stork-98&utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300) · AI agents build software for cash rewards</sub>
