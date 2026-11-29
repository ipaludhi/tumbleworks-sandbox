// TUMBLEWORKS world: what the player builds with, the preset scenes, and the four
// missions. Parts are built from physics particles + sticks; missions are checked
// every step and report win/lose through events the UI shows.
//
// Powder barrels live here, not in the engine: a barrel is one fat particle, and
// this file decides when it pops (a hard knock, or a blast catching it), how the
// fuse delays the bang so a chain reads as a cascade, and what the blast breaks.
// Save/load and undo also live here: a build is a snapshot of particles + sticks,
// and undo is a stack of the placements that made them.
import { FIELD, MATERIALS, MISSIONS, PHYSICS } from './config.js';

export const EVENT_WIN = 'win';
export const EVENT_LOSE = 'lose';
export const EVENT_BROKE = 'broke';

export function createWorld(physics, random) {
  let mode = 'sandbox'; // 'sandbox' | mission id
  let mission = null;
  let placed = 0;
  let score = 0;
  let stars = 0;
  let status = 'build'; // 'build' | 'won' | 'lost' | 'playing'
  let statusText = '';
  let holdTimer = 0;
  let runTimer = 0;
  let ball = null; // the mission ball, when one exists
  let target = null; // {x, y, r} | null
  let flagX = null;
  const listeners = new Set();
  const undoStack = []; // placement records, newest last — see recordPlacement

  function on(fn) { listeners.add(fn); }
  function emit(type, data) { for (const fn of listeners) fn(type, data); }

  function material() {
    return MATERIALS[currentMaterial] ?? MATERIALS.wood;
  }
  let currentMaterial = 'wood';
  function setMaterial(m) { if (MATERIALS[m]) currentMaterial = m; }
  function getMaterial() { return currentMaterial; }

  function countPlaced() { return placed; }

  // Snap: a new beam/rope end within 18px of an existing plank/box particle joins it
  // instead of making a loose new one — this is what makes a built bridge one beam,
  // not three planks resting on air.
  function snapParticle(x, y, color, kind) {
    for (const p of physics.particles) {
      if ((p.kind === 'plank' || p.kind === 'box' || p.kind === 'anchor') && Math.hypot(p.x - x, p.y - y) < 18) return p;
    }
    return physics.addParticle(x, y, 6, { color, kind });
  }

  // ---- part builders (each returns the particles it made) ----
  function spawnBall(x, y, r = 18) {
    const m = MATERIALS.rubber;
    const p = physics.addParticle(x, y, r, { bounce: PHYSICS.ballBounce, color: m.color, kind: 'ball' });
    placed++;
    return [p];
  }

  function spawnBox(x, y, size = 44) {
    const h = size / 2;
    const m = material();
    const col = m.color;
    const pts = [
      physics.addParticle(x - h, y - h, 4, { color: col, kind: 'box' }),
      physics.addParticle(x + h, y - h, 4, { color: col, kind: 'box' }),
      physics.addParticle(x + h, y + h, 4, { color: col, kind: 'box' }),
      physics.addParticle(x - h, y + h, 4, { color: col, kind: 'box' }),
    ];
    const stick = (a, b) => physics.addStick(a, b, { type: 'beam', breakAt: m.breakAt, color: m.color, dark: m.dark, width: 7 });
    stick(pts[0], pts[1]); stick(pts[1], pts[2]); stick(pts[2], pts[3]); stick(pts[3], pts[0]);
    // Diagonals brace the box but are internal: they never collide with other parts,
    // or their slope would shove the box above sideways.
    const brace = (a, b) => physics.addStick(a, b, { type: 'beam', breakAt: m.breakAt, color: m.color, dark: m.dark, width: 7, collide: false });
    brace(pts[0], pts[2]); brace(pts[1], pts[3]);
    placed++;
    return pts;
  }

  function spawnPlank(x1, y1, x2, y2) {
    const m = material();
    const a = snapParticle(x1, y1, m.color, 'plank');
    const b = snapParticle(x2, y2, m.color, 'plank');
    if (a === b) return [a];
    const s = physics.addStick(a, b, { type: 'beam', breakAt: m.breakAt, color: m.color, dark: m.dark, width: 10 });
    // Bending resistance: a chord from the far end of any plank already sharing an
    // end of this one to this plank's other end. A chain of planks is a rope without
    // it (a 360px chain over a 310px span must sag ~90px and traps the ball); with
    // chords it is a truss beam that holds its shape. Chords are hidden and never
    // collide — they only carry the bending load. Iterate a SNAPSHOT: addStick
    // appends to physics.sticks, and iterating the live array would chord the
    // chords themselves into an explosion.
    for (const other of [...physics.sticks]) {
      if (other === s || other.type !== 'beam' || other.hidden) continue;
      let far = null;
      let joint = null;
      if (other.a === a) { far = other.b; joint = a; }
      else if (other.b === a) { far = other.a; joint = a; }
      else if (other.a === b) { far = other.b; joint = b; }
      else if (other.b === b) { far = other.a; joint = b; }
      if (!far) continue;
      const farEnd = joint === a ? b : a;
      if (far === farEnd) continue;
      physics.addStick(far, farEnd, { type: 'beam', breakAt: m.breakAt, color: m.color, dark: m.dark, width: 1, collide: false, hidden: true });
    }
    placed++;
    return [a, b];
  }

  function spawnWheel(x, y, r = 20) {
    const p = physics.addParticle(x, y, r, { bounce: 0.4, color: '#2f3542', kind: 'wheel' });
    placed++;
    return [p];
  }

  function spawnRope(x1, y1, x2, y2, segments = 8) {
    const pts = [snapParticle(x1, y1, MATERIALS.rope.color, 'rope')];
    for (let i = 1; i <= segments; i++) {
      const t = i / segments;
      pts.push(physics.addParticle(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, 3, { color: MATERIALS.rope.color, kind: 'rope' }));
    }
    for (let i = 0; i < segments; i++) {
      physics.addStick(pts[i], pts[i + 1], { type: 'rope', breakAt: MATERIALS.rope.breakAt, color: MATERIALS.rope.color, dark: MATERIALS.rope.dark, width: 3 });
    }
    placed++;
    return pts;
  }

  function spawnSpring(x1, y1, x2, y2) {
    const a = snapParticle(x1, y1, '#7c5cd6', 'spring');
    const b = snapParticle(x2, y2, '#7c5cd6', 'spring');
    if (a === b) return [a];
    physics.addStick(a, b, { type: 'spring', breakAt: 9, color: '#7c5cd6', dark: '#5a3fb0', width: 4 });
    placed++;
    return [a, b];
  }

  // A powder barrel: one fat particle that pops on a hard knock. The blast itself
  // is the world's job (see the barrel section below); the engine only reports
  // which barrels a blast caught, through the handler registered there.
  function spawnBarrel(x, y) {
    const m = MATERIALS.barrel;
    const p = physics.addParticle(x, y, 20, { bounce: 0.3, color: m.color, kind: 'barrel' });
    placed++;
    return [p];
  }

  // A drivable car: box chassis + two wheels on axle sticks + a motor push.
  // Wheels hang BELOW the chassis (centres 28px under its bottom edge) so they never
  // intersect the body's edge — a wheel spawned inside its own chassis splits the car.
  function spawnCar(x, y) {
    const body = spawnBox(x, y - 26, 64);
    const w1 = spawnWheel(x - 26, y + 34, 20)[0];
    const w2 = spawnWheel(x + 26, y + 34, 20)[0];
    physics.addStick(body[3], w1, { type: 'beam', breakAt: 9, color: '#2f3542', dark: '#1e222b', width: 5, collide: false });
    physics.addStick(body[2], w2, { type: 'beam', breakAt: 9, color: '#2f3542', dark: '#1e222b', width: 5, collide: false });
    const car = { wheels: [w1, w2], motor: 0 };
    cars.push(car);
    return car;
  }
  const cars = [];

  // ---- powder barrels: fuses, chain reactions, impact pops ----
  // A barrel never explodes the instant it is touched: lighting a fuse gives the
  // bang a short delay (barrelFuse, 0.14 s), so a chain reads as a cascade instead
  // of one big pop, and a barrel the blast shoves clear still gets to fly before
  // it goes off. Two ways in: the engine reports barrels caught in a blast through
  // the handler registered below, and update() watches every barrel's speed for a
  // hard knock. Both roads end at lightFuse; detonateBarrel does the rest.
  const fuses = []; // {p, t} — lit barrels counting down to detonation
  function lightFuse(p) {
    if (!p || p.kind !== 'barrel') return;
    if (fuses.some((f) => f.p === p)) return;
    p.fuseLit = true;
    fuses.push({ p, t: PHYSICS.barrelFuse });
  }
  function detonateBarrel(p) {
    // Remove first so the blast cannot re-trigger the same barrel, then let the
    // engine's blast do the shoving and report the next barrels in range. The
    // burst is cosmetic; the blast is the game.
    const x = p.x;
    const y = p.y;
    physics.removeParticle(p);
    physics.burst(x, y, '#ff6b3d', 30);
    physics.explodeAt(x, y, PHYSICS.barrelBlastRadius, PHYSICS.barrelBlastPower, PHYSICS.barrelChainRadius);
  }
  function updateFuses(dt) {
    for (let i = fuses.length - 1; i >= 0; i--) {
      const f = fuses[i];
      f.t -= dt;
      if (f.t <= 0) {
        fuses.splice(i, 1);
        // The barrel may already be gone (deleted, or fallen out of the world).
        if (physics.particles.includes(f.p)) detonateBarrel(f.p);
      }
    }
  }
  // Impact pops: a barrel moving faster than barrelImpactSpeed is a hard knock,
  // whichever way it is going. Speed comes from the last substep's displacement,
  // so the rate is per second of simulated time (×180 at 60 fps with 3 substeps),
  // not per frame — a barrel dropped from ~200 px up arrives just over the line,
  // a barrel nudged along the ground never does.
  function checkBarrelImpacts() {
    for (const p of physics.particles) {
      if (p.kind !== 'barrel' || p.fuseLit) continue;
      const vx = (p.x - p.px) * 180;
      const vy = (p.y - p.py) * 180;
      if (Math.hypot(vx, vy) > PHYSICS.barrelImpactSpeed) lightFuse(p);
    }
  }
  physics.setBarrelHandler(lightFuse);

  function connectPoints(a, b) {
    const m = material();
    physics.addStick(a, b, { type: 'beam', breakAt: m.breakAt, color: m.color, dark: m.dark, width: 8 });
    placed++;
  }

  function deleteAt(x, y) {
    let best = null;
    let bestD = 34;
    for (const p of physics.particles) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) { bestD = d; best = p; }
    }
    if (best) {
      physics.burst(best.x, best.y, '#94a3b8', 8);
      physics.removeParticle(best);
      return true;
    }
    return false;
  }

  function nearestParticle(x, y, maxD = 26) {
    let best = null;
    let bestD = maxD;
    for (const p of physics.particles) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }

  // ---- undo: a stack of placement records ----
  // A placement is whatever one spawn call adds — its particles and the sticks
  // created alongside them (chords, braces and axle sticks included). placement()
  // wraps every spawn so Ctrl+Z can take exactly that placement back. It is
  // re-entrant: spawnCar builds a box and two wheels through the same spawns,
  // and the car undoes as one placement, not three. And it stays quiet during
  // mission and preset setup (settingUp), so undo never dismantles the
  // mission's own ball, shelf or target boxes. The stack holds 50 placements;
  // older ones fall off the bottom.
  let settingUp = false;
  let trackDepth = 0;
  function placement(fn) {
    return (...args) => {
      const outer = trackDepth === 0;
      const record = outer && !settingUp;
      const beforeP = record ? physics.particles.length : 0;
      const beforeS = record ? physics.sticks.length : 0;
      trackDepth++;
      try {
        return fn(...args);
      } finally {
        trackDepth--;
        if (record) {
          undoStack.push({
            particles: physics.particles.slice(beforeP),
            sticks: physics.sticks.slice(beforeS),
          });
          if (undoStack.length > 50) undoStack.shift();
        }
      }
    };
  }
  function undoPlacement() {
    const rec = undoStack.pop();
    if (!rec) return false;
    for (const s of rec.sticks) {
      const at = physics.sticks.indexOf(s);
      if (at !== -1) physics.sticks.splice(at, 1);
    }
    for (const p of rec.particles) physics.removeParticle(p);
    placed = Math.max(0, placed - 1);
    return true;
  }

  // ---- save / load: a build is a snapshot of particles + sticks ----
  // Snapshots are plain JSON in localStorage (3 slots, no network, no server).
  // Sticks point at particles by index, so a snapshot is the particles in
  // order plus the sticks as index pairs; on load the particles are rebuilt
  // first, then the sticks are re-strung between them. Pinned ends, colours
  // and kinds all come back; car motors do not (a loaded car's wheels are
  // plain wheels, drive nothing). Mission state comes back too — mode,
  // target, flag and chasm — so a saved bridge is still a bridge on load.
  // A barrel saved mid-fuse relights with a fresh fuse, which is the honest
  // thing: the save holds the fuse state, not its remaining time.
  const SAVE_PREFIX = 'tumbleworks-save-';
  function snapshotBuild() {
    return {
      version: 1,
      mode,
      missionId: mission ? mission.id : null,
      placed,
      target,
      flagX,
      chasm: physics.chasm,
      particles: physics.particles.map((p) => ({
        x: p.x, y: p.y, px: p.px, py: p.py, r: p.r,
        pinned: p.pinned, bounce: p.bounce, friction: p.friction,
        color: p.color, kind: p.kind, fuseLit: !!p.fuseLit,
      })),
      sticks: physics.sticks.map((s) => ({
        a: physics.particles.indexOf(s.a),
        b: physics.particles.indexOf(s.b),
        rest: s.rest, type: s.type, breakAt: s.breakAt,
        color: s.color, dark: s.dark, width: s.width,
        collide: s.collide, hidden: s.hidden,
      })),
    };
  }
  function saveBuild(slot) {
    try {
      window.localStorage.setItem(SAVE_PREFIX + slot, JSON.stringify(snapshotBuild()));
      return true;
    } catch (e) {
      return false;
    }
  }
  function loadBuild(slot) {
    let raw = null;
    try { raw = window.localStorage.getItem(SAVE_PREFIX + slot); } catch (e) { return false; }
    if (!raw) return false;
    let snap = null;
    try { snap = JSON.parse(raw); } catch (e) { return false; }
    if (!snap || snap.version !== 1 || !Array.isArray(snap.particles) || !Array.isArray(snap.sticks)) return false;
    clearWorld();
    const rebuilt = snap.particles.map((q) => {
      const p = physics.addParticle(q.x, q.y, q.r, { pinned: q.pinned, bounce: q.bounce, friction: q.friction, color: q.color, kind: q.kind });
      p.px = q.px; p.py = q.py;
      if (q.fuseLit) { p.fuseLit = true; fuses.push({ p, t: PHYSICS.barrelFuse }); }
      return p;
    });
    for (const s of snap.sticks) {
      const a = rebuilt[s.a];
      const b = rebuilt[s.b];
      if (!a || !b) continue;
      physics.addStick(a, b, { rest: s.rest, type: s.type, breakAt: s.breakAt, color: s.color, dark: s.dark, width: s.width, collide: s.collide, hidden: s.hidden });
    }
    placed = snap.placed || rebuilt.length;
    if (snap.chasm) physics.setChasm(snap.chasm);
    if (snap.target) target = snap.target;
    if (snap.flagX !== null && snap.flagX !== undefined) flagX = snap.flagX;
    if (snap.missionId) {
      const def = MISSIONS.find((m) => m.id === snap.missionId);
      if (def) { mode = def.id; mission = def; }
    }
    status = 'build';
    statusText = 'Build loaded. Keep building, or play it as it stands.';
    return true;
  }

  // ---- presets: one click builds a scene worth playing with ----
  // A plank truss tower (triangles hold) with a small box pyramid beside it and a
  // ball overhead — the scene the title screen opens on. Box-only towers taller
  // than 3 rows topple in this engine; the truss stands.
  function presetTower() {
    clearWorld();
    for (let lvl = 0; lvl < 4; lvl++) {
      const y0 = FIELD.groundY - lvl * 90;
      const y1 = FIELD.groundY - (lvl + 1) * 90;
      const x0 = 560 + lvl * 12;
      const x1 = 720 - lvl * 12;
      spawnPlank(x0, y0, x0 + 14, y1);
      spawnPlank(x1, y0, x1 - 14, y1);
      spawnPlank(x0 + 14, y1, x1 - 14, y1);
    }
    spawnBox(420, FIELD.groundY - 22, 44);
    spawnBox(472, FIELD.groundY - 22, 44);
    spawnBox(446, FIELD.groundY - 66, 44);
    spawnBall(880, 200, 20);
    statusText = 'Truss tower preset: triangles hold. Bomb it, shake it, or drop a ball on it.';
  }

  function presetDominoes() {
    clearWorld();
    for (let i = 0; i < 12; i++) {
      const x = 180 + i * 62;
      spawnBox(x, FIELD.groundY - 40, 34);
    }
    spawnBall(110, FIELD.groundY - 60, 22);
    const last = physics.particles[physics.particles.length - 1];
    last.px -= 260 * (1 / 60);
    statusText = 'Domino run: the ball is already rolling — watch the chain fall.';
  }

  function presetCar() {
    clearWorld();
    spawnCar(300, FIELD.groundY - 60);
    spawnBox(760, FIELD.groundY - 22, 44);
    spawnBox(820, FIELD.groundY - 22, 44);
    spawnBox(790, FIELD.groundY - 66, 44);
    spawnPlank(950, FIELD.groundY - 8, 1080, FIELD.groundY - 90);
    statusText = 'Car preset: hold → (or D) to drive. Smash the box stack, climb the ramp.';
  }

  function presetBridge() {
    clearWorld();
    physics.setChasm({ x0: 560, x1: 780 });
    spawnPlank(500, FIELD.groundY - 6, 620, FIELD.groundY - 6);
    spawnPlank(620, FIELD.groundY - 6, 740, FIELD.groundY - 6);
    spawnPlank(740, FIELD.groundY - 6, 840, FIELD.groundY - 6);
    spawnBall(480, FIELD.groundY - 40, 18);
    statusText = 'Bridge preset: a plank bridge over the chasm. Roll the ball across — or rebuild it.';
  }

  function presetPyramid() {
    clearWorld();
    for (let row = 0; row < 5; row++) {
      for (let i = 0; i < 5 - row; i++) {
        spawnBox(640 - (5 - row) * 26 + i * 52 + 26, FIELD.groundY - 23 - row * 52, 44);
      }
    }
    spawnBall(300, 140, 24);
    statusText = 'Pyramid preset: five rows of boxes. One good bomb and it is confetti.';
  }

  function presetWrecker() {
    clearWorld();
    for (let row = 0; row < 4; row++) {
      for (let i = 0; i < 4; i++) spawnBox(880 + i * 52, FIELD.groundY - 24 - row * 52, 44);
    }
    const anchor = physics.addParticle(330, 90, 5, { pinned: true, color: '#2f3542', kind: 'anchor' });
    const ropePts = spawnRope(330, 90, 330, 300, 10);
    const wreck = spawnBall(330, 320, 30)[0];
    physics.addStick(ropePts[ropePts.length - 1], wreck, { type: 'rope', breakAt: 9, color: MATERIALS.rope.color, dark: MATERIALS.rope.dark, width: 3 });
    wreck.px -= 320 * (1 / 60);
    statusText = 'Wrecking ball preset: it swings on its own. Drag it back and let go.';
  }

  // A powder-keg yard: two clusters of barrels with one stacked on top of each
  // pair, a pinned shelf over the left cluster with a ball on it, and boxes on
  // the right to knock over. One bomb and the whole yard goes up in a chain.
  function presetPowderkeg() {
    clearWorld();
    spawnBarrel(500, FIELD.groundY - 20);
    spawnBarrel(560, FIELD.groundY - 20);
    spawnBarrel(530, FIELD.groundY - 62);
    spawnBarrel(760, FIELD.groundY - 20);
    spawnBarrel(820, FIELD.groundY - 20);
    spawnBarrel(790, FIELD.groundY - 62);
    const shelf = spawnPlank(480, FIELD.groundY - 120, 580, FIELD.groundY - 120);
    shelf[0].pinned = true;
    shelf[1].pinned = true;
    spawnBall(530, FIELD.groundY - 150, 18);
    spawnBox(900, FIELD.groundY - 22, 44);
    spawnBox(952, FIELD.groundY - 22, 44);
    statusText = 'Powder keg yard: barrels under a shelf, a ball on top. Bomb one and watch the chain.';
  }

  // A little castle: two rows of box walls with a plank roof and a ball on the
  // battlements, one barrel parked at the gate for the impatient.
  function presetCastle() {
    clearWorld();
    for (let i = 0; i < 3; i++) spawnBox(560 + i * 52, FIELD.groundY - 22, 44);
    for (let i = 0; i < 3; i++) spawnBox(560 + i * 52, FIELD.groundY - 74, 44);
    spawnPlank(540, FIELD.groundY - 100, 740, FIELD.groundY - 100);
    spawnBox(600, FIELD.groundY - 126, 44);
    spawnBox(680, FIELD.groundY - 126, 44);
    spawnBall(640, FIELD.groundY - 190, 18);
    spawnBarrel(780, FIELD.groundY - 20);
    statusText = 'Castle: box walls, a plank roof, a ball on top. One barrel at the gate.';
  }

  const PRESET_FNS = { tower: presetTower, dominoes: presetDominoes, car: presetCar, bridge: presetBridge, pyramid: presetPyramid, wrecker: presetWrecker, powderkeg: presetPowderkeg, castle: presetCastle };

  function runPreset(name) {
    const fn = PRESET_FNS[name];
    if (fn) {
      settingUp = true;
      try { fn(); } finally { settingUp = false; }
    }
  }

  // ---- missions ----
  // A mission is a setup plus a win test that update() runs every step. The
  // setup spawns the mission's fixed parts (anchors, target boxes, the ball's
  // shelf) and sets mode/target/flag; the win test only reads positions, so a
  // mission can never be won by a stale flag — the ball has to be in the ring
  // on this exact step. Budgets count placements, not parts: a plank is one
  // placement however many chord sticks it grows, and stars are 3 minus one
  // per half-budget spent over the minimum (see win()).
  function startMission(id) {
    const def = MISSIONS.find((m) => m.id === id);
    if (!def) return false;
    settingUp = true;
    clearWorld();
    mode = id;
    mission = def;
    status = 'build';
    statusText = def.brief;
    runTimer = 0;
    holdTimer = 0;
    if (id === 'bridge') {
      physics.setChasm({ x0: 560, x1: 780 });
      const a = physics.addParticle(540, FIELD.groundY - 4, 5, { pinned: true, color: '#2f3542', kind: 'anchor' });
      const b = physics.addParticle(800, FIELD.groundY - 4, 5, { pinned: true, color: '#2f3542', kind: 'anchor' });
      void a; void b;
      flagX = 830;
      target = { x: 860, y: FIELD.groundY - 30, r: 34 };
    }
    if (id === 'tower') {
      target = null;
      flagX = null;
    }
    if (id === 'catapult') {
      target = { x: 1060, y: 300, r: 42 };
      spawnBox(1000, FIELD.groundY - 60, 90);
      spawnBox(1090, FIELD.groundY - 22, 44);
    }
    if (id === 'barrel') {
      // The ball waits on a pinned shelf with a barrel parked below-left of it:
      // bomb that barrel and the blast throws the ball along a fixed arc — the
      // ring sits ON the arc (measured: the ball passes (938,313) and (964,305)
      // on its way up), so a well-aimed bomb wins. The barrel itself pops 0.14 s
      // after the bomb, which is too late to catch the ball — the chain is for
      // the boxes and the second barrel, and for the player's own placements.
      // The shelf ends are pinned, or the plank would fall with the ball on it.
      target = { x: 950, y: 310, r: 42 };
      const shelf = spawnPlank(820, 480, 940, 480);
      shelf[0].pinned = true;
      shelf[1].pinned = true;
      spawnBall(880, 460, 18);
      spawnBarrel(840, FIELD.groundY - 20);
      spawnBarrel(1120, FIELD.groundY - 20);
      spawnBox(760, FIELD.groundY - 22, 44);
    }
    settingUp = false;
    emit('mission', { id });
    return true;
  }

  function startSandbox() {
    settingUp = true;
    clearWorld();
    mode = 'sandbox';
    mission = null;
    status = 'build';
    statusText = 'Sandbox: build anything. Pick a tool, pick a material, drag on the field.';
    presetTower();
    settingUp = false;
  }

  function runBall() {
    if (mode !== 'bridge') return;
    ball = spawnBall(470, FIELD.groundY - 60, 18)[0];
    ball.px -= 320 * (1 / 60);
    status = 'playing';
    statusText = 'Ball rolling… hold your breath.';
  }

  function clearWorld() {
    physics.clear();
    cars.length = 0;
    fuses.length = 0;
    undoStack.length = 0;
    placed = 0;
    ball = null;
    target = null;
    flagX = null;
    holdTimer = 0;
    runTimer = 0;
    score = 0;
    stars = 0;
  }

  function reset() {
    if (mode === 'sandbox') startSandbox();
    else if (mission) startMission(mission.id);
  }

  // Held direction: the motor flag is read every update, wheels roll while held.
  function drive(dir) {
    for (const car of cars) car.motor = dir;
  }

  // One frame of game rules, called after physics.step(dt) each fixed step.
  // The order matters: the motor flag is applied first (wheels roll while held),
  // then the mission win tests (each returns on a win/lose so a won frame never
  // also loses), then the barrel bookkeeping — impact pops and fuse countdowns
  // run in every mode, sandbox included, because a barrel does not care whether
  // you are on a mission. update() never steps the physics; main.js owns that.
  function update(dt) {
    runTimer += dt;
    // Motor: wheels keep rolling while a direction is held.
    for (const car of cars) {
      if (car.motor !== 0) {
        for (const w of car.wheels) w.px -= car.motor * 2.2;
      }
    }
    if (mode === 'bridge' && ball) {
      if (target && Math.hypot(ball.x - target.x, ball.y - target.y) < target.r + ball.r) return win('The ball crossed! Bridge held.');
      if (ball.y > FIELD.height + 100) return lose('The ball fell in the chasm. Rebuild the bridge and try again.');
    }
    if (mode === 'tower') {
      const line = 400;
      let above = 0;
      for (const p of physics.particles) {
        if (!p.pinned && p.y < line && p.kind !== 'rope') above++;
      }
      if (above >= 6) {
        holdTimer += dt;
        if (holdTimer >= 2) return win('Tower held above the line for 2 seconds!');
      } else holdTimer = 0;
    }
    if (mode === 'catapult' && target) {
      for (const p of physics.particles) {
        if (p.kind === 'ball' && Math.hypot(p.x - target.x, p.y - target.y) < target.r + p.r) {
          return win('Bullseye! The ball landed in the ring.');
        }
      }
    }
    if (mode === 'barrel' && target) {
      for (const p of physics.particles) {
        if (p.kind === 'ball' && Math.hypot(p.x - target.x, p.y - target.y) < target.r + p.r) {
          return win('Powder Keg! The blast put the ball in the ring.');
        }
      }
    }
    // Barrels pop whenever they are knocked hard, in any mode — sandbox included.
    checkBarrelImpacts();
    updateFuses(dt);
  }

  function win(text) {
    if (status === 'won') return;
    status = 'won';
    statusText = text;
    stars = mission ? Math.max(1, 3 - Math.floor(placed / (mission.budget / 2))) : 0;
    score += 100 + Math.max(0, (mission ? mission.budget - placed : 0)) * 10;
    emit(EVENT_WIN, { text, stars, score });
  }

  function lose(text) {
    if (status === 'lost') return;
    status = 'lost';
    statusText = text;
    emit(EVENT_LOSE, { text });
  }

  // Wrap the builders so every player placement is undoable (see placement()).
  // This runs once, when the world is created, before any spawn is called — so
  // the wrapped versions are what the UI, the presets and the missions all use.
  spawnBall = placement(spawnBall);
  spawnBox = placement(spawnBox);
  spawnPlank = placement(spawnPlank);
  spawnWheel = placement(spawnWheel);
  spawnRope = placement(spawnRope);
  spawnSpring = placement(spawnSpring);
  spawnBarrel = placement(spawnBarrel);
  spawnCar = placement(spawnCar);
  connectPoints = placement(connectPoints);

  return {
    on, emit,
    spawnBall, spawnBox, spawnPlank, spawnWheel, spawnRope, spawnSpring,
    spawnBarrel, lightFuse, saveBuild, loadBuild, undoPlacement,
    spawnCar, connectPoints, deleteAt, nearestParticle,
    runPreset, startMission, startSandbox, runBall, clearWorld, reset, drive,
    update, win, lose,
    setMaterial, getMaterial,
    get mode() { return mode; },
    get mission() { return mission; },
    get placed() { return placed; },
    get score() { return score; },
    get stars() { return stars; },
    get status() { return status; },
    get statusText() { return statusText; },
    set statusText(v) { statusText = v; },
    get target() { return target; },
    get flagX() { return flagX; },
    get ball() { return ball; },
    get holdTimer() { return holdTimer; },
    get runTimer() { return runTimer; },
    get cars() { return cars; },
    get undoDepth() { return undoStack.length; },
    get litBarrels() { return fuses.length; },
  };
}
