// TUMBLEWORKS physics: a small Verlet point-and-stick engine, written for this game.
//
// DESIGN — why Verlet, in one paragraph:
//   A particle keeps its current position and its previous one; velocity is never
//   stored, it is implied by (position - previous). Each fixed step moves every
//   particle by that implied velocity plus gravity, then the solver pulls every stick
//   back toward its rest length, then collisions push things out of walls, the
//   ground, each other and the sticks. Because velocity lives in the positions, a
//   grabbed part can be dragged by simply rewriting its position (main.js does
//   exactly that) and a blast can shove a part by rewriting its previous position —
//   no velocity bookkeeping to keep in sync, and no separate "impulse" concept.
//
// PIPELINE — what one step() call does, in order:
//   1. Integrate: 3 substeps (h = dt/3) so a fast ball cannot tunnel through a thin
//      plank in a single frame. Air drag (0.999) and wind act on the implied velocity.
//   2. Solve constraints: SOLVER_PASSES (16) relaxation passes over every stick.
//      A stick pulls its two ends toward its rest length, split by freedom (a pinned
//      end does not move). Ropes only pull, never push; springs correct softly
//      (stiffness 0.12). After the passes, any stick strained past its material
//      breakAt snaps with a dust burst and is removed.
//   3. Collide: walls and ceiling clamp with a bounce, the ground settles slow
//      impacts (rest threshold |vy| < 1.2) and eats horizontal speed (ground friction),
//      pairs of particles push apart (previous positions shifted by the same delta, or
//      the pair gains phantom velocity), and particles rest ON stick segments — a ball
//      sits on a plank's middle, not just on its end points, and the load splits
//      0.66 to the particle / 0.34 to the stick ends so a stack's weight passes down
//      instead of fighting the solver.
//   4. Housekeeping: sparks age and fall, anything that fell into the chasm and out
//      of the world (y > height + 200) is removed.
//
// FRICTION — the one subtlety worth a comment of its own:
//   Segment friction is damped per SECOND of contact (rate 0.3/s for balls, 2.0/s
//   for everything else, damp = 1 - exp(-rate * h)). A per-substep fraction would
//   compound 180 times a second and eat a rolling ball's speed in 0.1 s — that bug
//   shipped once, and the bridge mission was unwinnable until the rate went
//   time-based. Balls keep almost all of their roll; boxes stop sliding.
//
// BARRELS — the engine itself stays dumb about them on purpose:
//   A barrel is one fat particle with kind 'barrel'. The engine only does two things
//   for it: explode() tells the world's registered barrel handler about every barrel
//   inside the blast radius (chain reactions are the world's job, not the engine's),
//   and step() never special-cases it. Impact detection lives in world.update,
//   which has the frame dt and can tell a fall from a rest. That split keeps this
//   file to one idea — move points, keep sticks honest — and the game rules in
//   world.js, where they belong.
//
// DETERMINISM — what is and is not reproducible:
//   The solver itself is deterministic given the same inputs (no Math.random in the
//   constraint or collision passes). Randomness lives only in cosmetics: spark
//   bursts and the blast's stick jolt. The dossier (main.ts) only copies files, so
//   a run's output is byte-identical; the gameplay is not, and does not need to be.
import { FIELD, PHYSICS, SOLVER_PASSES, STEP } from './config.js';

export function createPhysics() {
  const particles = [];
  const sticks = [];
  const sparks = [];
  let gravitySign = 1;
  let wind = 0;
  let timeScale = 1;
  let brokenCount = 0;
  let chasm = null; // {x0, x1} | null — ground missing there (bridge mission)
  let barrelHandler = null; // (particle) => void — the world registers this; see below

  // The engine never decides what a barrel MEANS. A barrel is one fat particle;
  // whether it blows up, and what a chain reaction does, is a game rule, so the
  // world owns it. The engine's only barrel job is to report: explode() calls the
  // registered handler for every barrel inside the blast radius, and the world
  // lights the fuse from there. Registering no handler means bombs never set
  // barrels off — a safe default for any caller that does not want them.
  function setBarrelHandler(fn) { barrelHandler = typeof fn === 'function' ? fn : null; }

  function addParticle(x, y, r, opts = {}) {
    const p = {
      x, y, px: x, py: y, r,
      pinned: !!opts.pinned,
      bounce: opts.bounce ?? 0.3,
      friction: opts.friction ?? 0.82,
      color: opts.color ?? '#888',
      kind: opts.kind ?? 'dot',
      id: particles.length,
    };
    particles.push(p);
    return p;
  }

  function addStick(a, b, opts = {}) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const s = {
      a, b,
      rest: opts.rest ?? Math.hypot(dx, dy),
      type: opts.type ?? 'beam',
      breakAt: opts.breakAt ?? 0.32,
      color: opts.color ?? '#b07a3e',
      dark: opts.dark ?? '#7d5426',
      width: opts.width ?? 7,
      collide: opts.collide ?? true,
      hidden: !!opts.hidden,
      broken: false,
    };
    sticks.push(s);
    return s;
  }

  function removeParticle(p) {
    for (let i = sticks.length - 1; i >= 0; i--) {
      if (sticks[i].a === p || sticks[i].b === p) sticks.splice(i, 1);
    }
    const at = particles.indexOf(p);
    if (at !== -1) particles.splice(at, 1);
  }

  function burst(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 40 + Math.random() * 160;
      sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, life: 0.5 + Math.random() * 0.4, color });
    }
  }

  function groundAt(x) {
    if (chasm && x > chasm.x0 && x < chasm.x1) return null;
    return FIELD.groundY;
  }

  function collide(p) {
    if (p.x < p.r) { p.x = p.r; p.px = p.x + (p.x - p.px) * -p.bounce; }
    if (p.x > FIELD.width - p.r) { p.x = FIELD.width - p.r; p.px = p.x + (p.x - p.px) * -p.bounce; }
    if (p.y < p.r) { p.y = p.r; p.py = p.y + (p.y - p.py) * -p.bounce; }
    const g = groundAt(p.x);
    if (g !== null && p.y + p.r > g) {
      p.y = g - p.r;
      const vy = p.y - p.py;
      // Rest threshold: a slow impact settles instead of micro-bouncing forever.
      if (Math.abs(vy) < 1.2) {
        p.py = p.y;
      } else {
        p.py = p.y + vy * p.bounce;
      }
      // Ground friction: the contact eats most of the horizontal velocity, which is
      // what stops a landed box from rolling and rotating forever.
      const vx = p.x - p.px;
      p.px = p.x - vx * 0.4;
    }
  }

  // Relax every stick: pull its two ends toward the rest length, split by freedom
  // (a pinned end does not move). Ropes only pull, never push. Springs correct softly.
  function solveConstraints() {
    for (let pass = 0; pass < SOLVER_PASSES; pass++) {
      for (const s of sticks) {
        if (s.broken) continue;
        const dx = s.b.x - s.a.x;
        const dy = s.b.y - s.a.y;
        const dist = Math.hypot(dx, dy) || 0.0001;
        const strain = (dist - s.rest) / s.rest;
        if (s.type === 'rope' && strain <= 0) continue;
        const stiffness = s.type === 'spring' ? 0.12 : 1;
        const corr = ((dist - s.rest) / dist) * 0.5 * stiffness;
        const ox = dx * corr;
        const oy = dy * corr;
        const aFree = s.a.pinned ? 0 : 1;
        const bFree = s.b.pinned ? 0 : 1;
        const sum = aFree + bFree;
        if (sum === 0) continue;
        s.a.x += (ox * aFree * 2) / sum / 2;
        s.a.y += (oy * aFree * 2) / sum / 2;
        s.b.x -= (ox * bFree * 2) / sum / 2;
        s.b.y -= (oy * bFree * 2) / sum / 2;
      }
    }
    // Break pass: strain beyond the material limit snaps the stick with dust.
    for (const s of sticks) {
      if (s.broken) continue;
      const dist = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
      const strain = Math.abs(dist - s.rest) / s.rest;
      if (strain > s.breakAt) {
        s.broken = true;
        brokenCount++;
        burst((s.a.x + s.b.x) / 2, (s.a.y + s.b.y) / 2, s.color, 6);
      }
    }
    for (let i = sticks.length - 1; i >= 0; i--) if (sticks[i].broken) sticks.splice(i, 1);
  }

  function collidePairs() {
    for (let i = 0; i < particles.length; i++) {
      const a = particles[i];
      for (let j = i + 1; j < particles.length; j++) {
        const b = particles[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const min = a.r + b.r;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const overlap = min - d;
        const ux = dx / d;
        const uy = dy / d;
        const aFree = a.pinned ? 0 : 1;
        const bFree = b.pinned ? 0 : 1;
        const sum = aFree + bFree;
        if (sum === 0) continue;
        // Shift previous positions by the same delta as the correction, or the
        // pair gains phantom velocity and the stack jitters apart.
        const axm = -ux * overlap * (aFree / sum);
        const aym = -uy * overlap * (aFree / sum);
        const bxm = ux * overlap * (bFree / sum);
        const bym = uy * overlap * (bFree / sum);
        a.x += axm; a.y += aym; a.px += axm; a.py += aym;
        b.x += bxm; b.y += bym; b.px += bxm; b.py += bym;
      }
    }
  }

  // Particle vs stick-segment collision: a ball rests ON a plank (not just on its end
  // points) and a box rests flat on the box below it instead of balancing on corners.
  // The particle is pushed out; the stick's ends are left alone (stable enough, and
  // it keeps tall stacks from jittering).
  function collideSegments() {
    for (const p of particles) {
      for (const s of sticks) {
        if (!s.collide) continue;
        if (s.a === p || s.b === p) continue;
        const ax = s.a.x; const ay = s.a.y;
        const bx = s.b.x; const by = s.b.y;
        const dx = bx - ax; const dy = by - ay;
        const len2 = dx * dx + dy * dy;
        if (len2 === 0) continue;
        let t = ((p.x - ax) * dx + (p.y - ay) * dy) / len2;
        t = Math.max(0, Math.min(1, t));
        const cx = ax + dx * t;
        const cy = ay + dy * t;
        const ox = p.x - cx; const oy = p.y - cy;
        const min = p.r + s.width / 2;
        const d2 = ox * ox + oy * oy;
        if (d2 >= min * min || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const push = (min - d) / d;
        // Split the correction: the particle moves out most of the way, the stick's
        // ends give a little the other way, so the load passes down the stack
        // instead of the contact push and the stick solver fighting every substep
        // (that fight is what made tall stacks collapse in under a second).
        const aFree = s.a.pinned ? 0 : 1;
        const bFree = s.b.pinned ? 0 : 1;
        const stickFree = aFree + bFree;
        const pShare = stickFree === 0 ? 1 : 0.66;
        const eShare = stickFree === 0 ? 0 : 0.34 / stickFree;
        const pxm = ox * push * pShare;
        const pym = oy * push * pShare;
        p.x += pxm;
        p.y += pym;
        p.px += pxm;
        p.py += pym;
        if (aFree) { s.a.x -= ox * push * eShare; s.a.y -= oy * push * eShare; s.a.px -= ox * push * eShare; s.a.py -= oy * push * eShare; }
        if (bFree) { s.b.x -= ox * push * eShare; s.b.y -= oy * push * eShare; s.b.px -= ox * push * eShare; s.b.py -= oy * push * eShare; }
        // Friction: damp the particle's velocity along the stick, so a box resting
        // on a plank does not slide off sideways forever. Balls roll, so they get
        // almost none. The rate is PER SECOND of contact — a per-substep fraction
        // compounds 180 times a second and eats a rolling ball's speed in 0.1 s.
        const nx = ox / d;
        const ny = oy / d;
        const tx = -ny;
        const ty = nx;
        const vt = (p.x - p.px) * tx + (p.y - p.py) * ty;
        const rate = p.kind === 'ball' ? 0.3 : 2.0;
        const damp = 1 - Math.exp(-rate * (STEP / 3));
        p.px += tx * vt * damp;
        p.py += ty * vt * damp;
      }
    }
  }

  // One fixed step of the world, in three substeps of dt/3. The substeps are the
  // anti-tunnelling trick: a ball at 600 px/s moves 10 px per 1/60 s step, and a
  // plank is 10 px wide, so a single step could jump clean through it; at 3
  // substeps the same ball moves ~3.3 px per substep and the segment collision
  // always catches it. After the substeps, sparks age and anything that fell out
  // of the world (below height + 200, e.g. down the chasm) is removed.
  //
  // Units to keep straight while reading this file:
  //   - positions are px, the step is seconds, and a particle's implied velocity
  //     is (position - previous) per substep, NOT per second. To get px/s,
  //     multiply by 1/h = 180 at 60 fps (3 substeps). That is why the blast code
  //     multiplies its kick by STEP*STEP*60: it writes a previous-position shift
  //     that reads back as the intended velocity.
  //   - gravity enters as g*h*h per substep (Verlet: position += velocity +
  //     acceleration * h^2), and wind as a small extra x-shift the same way.
  //   - timeScale stretches h, so slow-mo is the same simulation running slower,
  //     never a different one.
  function step(dt) {
    const g = PHYSICS.gravity * gravitySign;
    const sub = 3;
    const h = (dt * timeScale) / sub;
    for (let k = 0; k < sub; k++) {
      for (const p of particles) {
        if (p.pinned) { p.px = p.x; p.py = p.y; continue; }
        const vx = (p.x - p.px) * PHYSICS.airDrag;
        const vy = (p.y - p.py) * PHYSICS.airDrag;
        p.px = p.x;
        p.py = p.y;
        p.x += vx + wind * h * h * 0.6;
        p.y += vy + g * h * h;
      }
      solveConstraints();
      for (const p of particles) collide(p);
      collidePairs();
      collideSegments();
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.life -= dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 500 * dt;
      if (s.life <= 0) sparks.splice(i, 1);
    }
    // Anything that fell into the chasm and out of the world is cleaned up.
    for (let i = particles.length - 1; i >= 0; i--) {
      if (particles[i].y > FIELD.height + 200) removeParticle(particles[i]);
    }
  }

  // A blast with explicit reach. explode() is the player's bomb (bombRadius and
  // bombPower); a detonating barrel calls this with its own bigger, harder numbers
  // and a shorter chain radius, so a chain hops barrel to barrel instead of the
  // whole field going up at once. The shove reaches the full blast radius; the
  // barrel handler is told about barrels inside the chain radius only. Collect
  // first, report after: the handler removes particles, and mutating the list
  // mid-loop would skip the next one.
  function explodeAt(x, y, radius, power, chainRadius) {
    burst(x, y, '#ff9a3d', 26);
    burst(x, y, '#5b6470', 14);
    for (const p of particles) {
      if (p.pinned) continue;
      const dx = p.x - x;
      const dy = p.y - y;
      const d = Math.hypot(dx, dy) || 1;
      if (d > radius) continue;
      const f = (1 - d / radius) * power;
      p.px -= (dx / d) * f * STEP * STEP * 60;
      p.py -= (dy / d) * f * STEP * STEP * 60;
    }
    // Barrels caught in the blast do not just get shoved — they go off. The blast
    // still shoves them first (the loop above), so a barrel on the edge of the
    // radius flies before it pops, which reads as a proper chain reaction instead
    // of everything vanishing at once. The handler decides the fuse; the engine
    // only reports who was hit.
    if (barrelHandler) {
      const reach = chainRadius ?? radius;
      const hit = [];
      for (const p of particles) {
        if (p.kind === 'barrel' && !p.pinned && Math.hypot(p.x - x, p.y - y) <= reach) hit.push(p);
      }
      for (const p of hit) barrelHandler(p);
    }
    // The blast also jolts nearby sticks so the next solve strains them past breaking.
    for (const s of sticks) {
      const mx = (s.a.x + s.b.x) / 2;
      const my = (s.a.y + s.b.y) / 2;
      if (Math.hypot(mx - x, my - y) < radius * 0.6) {
        s.a.x += (Math.random() - 0.5) * 6;
        s.b.x += (Math.random() - 0.5) * 6;
      }
    }
  }

  // The player's bomb: the same blast, at the bomb's numbers, chaining at the
  // bomb's own radius — a bomb always sets off every barrel it touches.
  function explode(x, y) {
    explodeAt(x, y, PHYSICS.bombRadius, PHYSICS.bombPower);
  }

  function shake() {
    for (const p of particles) {
      if (p.pinned) continue;
      p.px -= (Math.random() - 0.5) * PHYSICS.shakePower * STEP * STEP * 60;
    }
  }

  function clear() {
    particles.length = 0;
    sticks.length = 0;
    sparks.length = 0;
    brokenCount = 0;
    gravitySign = 1;
    wind = 0;
    timeScale = 1;
    chasm = null;
  }

  return {
    particles, sticks, sparks,
    addParticle, addStick, removeParticle, burst,
    step, explode, explodeAt, shake, clear,
    get brokenCount() { return brokenCount; },
    get gravitySign() { return gravitySign; },
    setGravitySign(v) { gravitySign = v; },
    get wind() { return wind; },
    setWind(v) { wind = v; },
    get timeScale() { return timeScale; },
    setTimeScale(v) { timeScale = v; },
    setChasm(c) { chasm = c; },
    get chasm() { return chasm; },
    setBarrelHandler,
  };
}
