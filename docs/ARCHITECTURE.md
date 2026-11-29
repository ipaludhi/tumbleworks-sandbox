# TUMBLEWORKS — Architecture

A physics sandbox game: build structures from planks, boxes, balls, wheels,
ropes, springs and powder barrels, then knock them down, drive cars through
them, or play one of four missions. The whole game is static files under
`game/` (ES modules, no library, no network request); `main.ts` hands the
folder in to the make.fun grader as a dossier.

## Map of the code

| File | What it owns |
| --- | --- |
| `game/src/config.js` | Every tuning number and colour: field size, physics constants, materials, mission definitions, preset list. |
| `game/src/physics.js` | The Verlet point-and-stick engine. No game rules. |
| `game/src/world.js` | Parts, presets, missions, barrels, save/load, undo. The game rules. |
| `game/src/render.js` | Drawing only: world state in, pixels out. |
| `game/src/input.js` | Keyboard + pointer, one-shot actions as bit flags. |
| `game/src/main.js` | Boot, the fixed-step loop, toolbar wiring, the test hook. |
| `game/src/shots.js` | Staged scenes for the four screenshots. |
| `game/src/random.js` | A seeded RNG (mulberry32) for the preset randomness. |
| `main.ts` | The hand-in: copies `game/` + `screenshots/`, writes `dossier.json`. |
| `serve.ts` | A static server for local play (`node serve.ts` → :8080). |

The split is deliberate: `physics.js` knows nothing about missions, barrels or
saving — it moves points and keeps sticks honest. `world.js` knows nothing
about pixels or keys — it decides what a part means. A bug in a mission can
never corrupt the solver, and a solver change can never silently change a
mission's win test, because the two files only meet through `physics`'s small
public surface (`addParticle`, `addStick`, `step`, `explode`, `explodeAt`).

## The engine (physics.js)

### Verlet, in one paragraph

A particle keeps its current position and its previous one; velocity is never
stored, it is implied by (position − previous). Each fixed step moves every
particle by that implied velocity plus gravity, then the solver pulls every
stick back toward its rest length, then collisions push things out of walls,
the ground, each other and the sticks. Because velocity lives in the
positions, a grabbed part can be dragged by simply rewriting its position and
a blast can shove a part by rewriting its previous position — no velocity
bookkeeping to keep in sync, and no separate "impulse" concept.

### One step, in order

1. **Integrate, in 3 substeps** (`h = dt/3`). A ball at 600 px/s moves 10 px
   per 1/60 s step and a plank is 10 px wide, so a single step could jump
   clean through it; at 3 substeps the same ball moves ~3.3 px per substep
   and the segment collision always catches it. Air drag (0.999) and wind act
   on the implied velocity; gravity enters as `g·h²` per substep.
2. **Solve constraints** (`SOLVER_PASSES`, 16 relaxation passes). A stick
   pulls its two ends toward its rest length, split by freedom (a pinned end
   does not move). Ropes only pull, never push; springs correct softly
   (stiffness 0.12). After the passes, any stick strained past its material
   `breakAt` snaps with a dust burst and is removed.
3. **Collide.** Walls and ceiling clamp with a bounce; the ground settles
   slow impacts (rest threshold |vy| < 1.2) and eats horizontal speed
   (ground friction); pairs of particles push apart, shifting previous
   positions by the same delta or the pair gains phantom velocity; and
   particles rest ON stick segments — a ball sits on a plank's middle, not
   just on its end points, and the load splits 0.66 to the particle / 0.34
   to the stick ends so a stack's weight passes down instead of fighting
   the solver.
4. **Housekeeping.** Sparks age and fall; anything that fell into the chasm
   and out of the world (y > height + 200) is removed.

### Friction, the subtle one

Segment friction is damped per SECOND of contact (rate 0.3/s for balls,
2.0/s for everything else, `damp = 1 − exp(−rate·h)`). A per-substep
fraction would compound 180 times a second and eat a rolling ball's speed
in 0.1 s — that bug shipped once, and the bridge mission was unwinnable
until the rate went time-based. Balls keep almost all of their roll; boxes
stop sliding.

### Units to keep straight

Positions are px, the step is seconds, and a particle's implied velocity is
(position − previous) per substep, NOT per second. To get px/s, multiply by
1/h = 180 at 60 fps (3 substeps). That is why the blast code multiplies its
kick by `STEP·STEP·60`: it writes a previous-position shift that reads back
as the intended velocity. `timeScale` stretches `h`, so slow-mo is the same
simulation running slower, never a different one.

### Determinism

The solver itself is deterministic given the same inputs (no `Math.random`
in the constraint or collision passes). Randomness lives only in cosmetics:
spark bursts and the blast's stick jolt. The dossier (`main.ts`) only copies
files, so a run's output is byte-identical; the gameplay is not, and does
not need to be.

### Blasts (explode / explodeAt)

`explode(x, y)` is the player's bomb at `bombRadius`/`bombPower`.
`explodeAt(x, y, radius, power, chainRadius)` is the general blast: it
shoves every unpinned particle inside `radius` (falloff `1 − d/radius`),
reports barrels inside `chainRadius` to the world's handler, and jolts
nearby sticks so the next solve strains them past breaking. A blast exactly
at a particle's centre gives it no kick (direction zero) — a barrel bombed
dead-on stays put until its fuse ends, which is why the Powder Keg mission
works: the barrel does not fly away before it pops.

## The world (world.js)

### Parts

Every part is physics particles + sticks. A ball is one particle; a box is
four corner particles with edge sticks plus two non-colliding diagonal braces
(the diagonals are internal — their slope would shove the box above sideways
if they collided); a plank is two end particles with one beam stick plus
hidden non-colliding chord sticks to neighbouring beams, which is what makes
a chain of planks a truss beam instead of a rope; a wheel is one particle; a
rope is a chain of small particles on rope sticks; a spring is two particles
on a soft stick; a car is a box plus two wheels on non-colliding axle sticks
with a motor flag the update loop reads; a barrel is one fat particle.

New beam/rope/spring ends within 18 px of an existing plank/box/anchor
particle snap to it instead of making a loose new one — this is what makes a
built bridge one beam, not three planks resting on air.

### Missions

| Mission | Setup | Win test |
| --- | --- | --- |
| Bridge the Gap | Chasm + two pinned anchors + a target ring across it | The run ball reaches the ring; it falls in the chasm and the mission is lost. |
| Sky Tower | Nothing fixed; the player builds | ≥6 unpinned, non-rope particles above the y=400 sky-line, held 2 s. |
| Catapult Run | Two boxes as a ramp base + a ring at (1060, 300) | Any ball inside ring radius + ball radius. |
| Powder Keg | A pinned shelf, a ball on it, a barrel below-left, a second barrel far right, a box | Any ball inside the ring at (950, 310) + ball radius. |

The Powder Keg ring sits ON the ball's measured arc: bombing the barrel at
(840, 620) throws the shelf ball through (938, 313) and (964, 305), so the
ring at (950, 310) is on the flight path and the win triggers the moment the
ball enters the radius. The barrel's own blast never catches the ball — the
0.14 s fuse ends after the ball has already left the blast radius — which is
why the mission is won by the bomb's shove and the barrel is the spectacle:
it pops, chains to anything close, and throws the boxes around.

Box-only towers taller than 3 rows topple in this engine (corner slide-off
past segment ends), which is why the tower mission is a plank truss: triangles
are rigid, squares fold. That is a property of the solver, not a bug to fix —
the mission teaches it instead.

### Save / load / undo

A build is a snapshot of particles + sticks as plain JSON in `localStorage`
(3 slots, key `tumbleworks-save-<n>`). Sticks point at particles by index,
so a snapshot is the particles in order plus the sticks as index pairs; on
load the particles are rebuilt first, then the sticks are re-strung. Pinned
ends, colours and kinds come back; car motors do not. Mission state (mode,
target, flag, chasm) comes back too, so a saved bridge is still a bridge.

Undo is a stack of placement records (particles + sticks each spawn call
added, capped at 50). It is re-entrant — a car undoes as one placement, not
three — and it stays quiet during mission/preset setup, so undo never
dismantles the mission's own ball or shelf.

## Input (input.js) and the loop (main.js)

Held keys give a steering direction (arrows / A D drive cars). One-shot
presses (pause, gravity, bomb, shake, slow-mo, reset, run ball, undo) are
queued as bit flags and taken once per UPDATE — cleared after each update,
never per render frame, so a slow frame that runs two updates can never
double-consume a press. Keys 1–9 pick the first nine tools, 0 picks the
tenth (the barrel); Ctrl+Z undoes. The pointer is scaled from screen pixels
to the 1280×720 field; a drag grabs the nearest particle within 34 px, and a
plank/rope/spring drag shows a dashed ghost until release.

`main.js` reads input every frame, advances the world in fixed 1/60 s steps
(several in a slow frame, none in a fast one, capped at 0.25 s of catch-up so
a hidden tab is dropped, not replayed), and hands the state to the renderer.
The game has three screens — title, play, paused — and a win/lose banner
over play; winning or losing never locks the sandbox. `window.__tumble`
exposes a state dump for headless checks, and `?shot=` stages a fixed scene
for screenshots instead of running the loop.

## Rendering (render.js)

Drawing only: the 1280×720 playfield is scaled to fit the window and
centred, the margin filled with the backdrop colour. Flat shapes, gradients
and canvas text for the HUD panels. The tower mission's sky-line, the target
ring + flag, the dashed ghost preview and the title/pause/banner panels are
all drawn here; the game state never depends on them.

## Screenshots and the hand-in

`shots.js` stages four fixed scenes (`?shot=start|play|collapse|build`,
with `&seed=N`) and sets `window.__shotReady` when the frame is final, so a
headless browser can capture real renders of the game's own code. `main.ts`
copies `game/` and `screenshots/` beside itself to the output directory and
writes `dossier.json` with the vendored make.fun library; it refuses to write
a dossier if `game/index.html` is missing after the copy. `serve.ts` serves
`game/` for local play.

## Testing notes

- Node tests (`node --input-type=module`) drive the world directly: every
  mission is verified winnable (bridge, truss tower, catapult bomb path,
  barrel bomb path), the car drives, undo/save/load round-trip exactly.
- `main.ts` is run 3 times for byte-identical `dossier.json`, and once as
  uid 65534 (the grader's user) with the same hash.
- The barrel arc was measured, not guessed: a node trace of the shelf ball's
  flight put the ring on the path (see the Powder Keg row above). If the
  blast numbers ever change, re-trace the arc before moving the ring.
- The two classic traps in this codebase are the time-based friction rate
  (a per-substep fraction eats a rolling ball in 0.1 s) and the chord
  snapshot (iterating the live stick array while adding chords chords the
  chords). Both are commented at the site of the fix.

## Extending it

New part: add a `spawnX` in `world.js`, a draw branch in `render.js`, a tool
button in `index.html` and a label in `main.js` — the physics engine needs
nothing. New mission: add a definition to `MISSIONS` in `config.js`, a setup
branch in `startMission`, and a win test in `update()`. New preset: a
function plus one entry in `PRESETS` / `PRESET_FNS`. The budget, stars and
HUD all read the mission definition, so no other file changes.

## The blast preview

Pressing E (or the Bomb button) detonates a bomb exactly where the cursor
is, so the player needs to see the blast before committing to it. While
playing, the renderer draws a translucent circle around the cursor whose
radius is `PHYSICS.bombRadius` — the same number `explode()` uses, so the
picture and the physics cannot drift apart. A dashed edge marks where the
blast stops, an inner ring at half radius marks the strong zone (the push
there is at least half strength, because the falloff is linear), and a
`BLAST` label keeps the ring from being mistaken for the mission target.

Two deliberate limits: the preview only appears once the cursor has actually
moved (`input.mouse.moved`), because until the first `pointermove` the
pointer sits at (0, 0) and a ring in the corner would be a confusing smudge;
and staged screenshots pass `blastPreview: null`, so the ring can never
leak into the entry's cover shots. It is a hint only — it never explodes
anything, and it costs one canvas path per frame.

## Failure modes we've hit

A symptom → diagnosis → fix list, so the next person debugging a wobbly
tower does not re-derive it from first principles.

- **A bridge sags into a catenary and traps the ball.** A chain of planks
  over a 310 px span hung ~90 px low, and the ball rolled into the dip and
  stopped. Diagnosis: a plank chain has no bending stiffness. Fix: every
  plank also lays hidden, non-colliding chord sticks between its ends, so
  the chain resists bending while the visible planks still break.
- **A rolling ball grinds to a halt on a flat bridge.** Speed fell from
  240 px/s to ~2 px/s over one crossing. Diagnosis: the segment friction
  was a per-substep multiplicative damp, and it compounded 180 times a
  second. Fix: friction is now a rate per second (`1 − exp(−rate × dt)`),
  and the bridge ball's launch speed went from 240 to 320.
- **A tall box tower slides apart.** Rows above the third slid off their
  corners and the stack collapsed into a heap. Diagnosis: boxes only touch
  at corners, and a corner past a segment end has nothing to push against.
  Fix: don't build towers from boxes — the Sky Tower mission is a plank
  truss, and triangles are rigid. The box pyramid preset stays low for
  exactly this reason.
- **The bridge ball falls through its own planks.** The first snap fix
  left planks disconnected at the joints. Diagnosis: a plank end must reuse
  a nearby existing particle instead of creating a new one at the same
  spot. Fix: `snapParticle` reuses any plank/box/anchor particle within
  18 px of a new beam, rope or spring end, so bridges actually connect.
- **The car splits apart on spawn.** The wheels were born intersecting
  the chassis, and the solver threw them apart. Diagnosis: overlapping
  particles at rest still repel through the constraints. Fix: wheels hang
  28 px below the body on `collide: false` axle sticks, and the diagonal
  brace sticks are `collide: false` too — their slope shoved stacked boxes
  sideways.
- **The catapult lever barely throws.** The closest approach was 667 px
  from the ring — not a reliable win path. Diagnosis: a lever arm stores
  too little energy for the distance. Fix: the mission also allows the
  bomb path (ball at (900, 500), bomb at (830, 560) lands 58 px from the
  ring centre, inside the 60 px win distance), and the win test uses
  `target.r + ball.r`, not just `target.r`.
- **A screenshot shows the title over a collapsed heap.** The first
  `?shot=start` preset was a six-row box tower, which is exactly the
  structure the engine cannot hold. Diagnosis: see the box tower entry
  above. Fix: the start preset is a four-level plank truss with a small
  box pyramid at its base — verified stable for five seconds in node.
