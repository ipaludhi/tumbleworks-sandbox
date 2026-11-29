// TUMBLEWORKS physics: a small Verlet point-and-stick engine, written for this game.
// Particles carry position + previous position (velocity is implicit); sticks hold two
// particles at a rest length and snap when strained past their material limit. Boxes are
// four particles with edge + diagonal sticks, planks are two particles with one thick
// stick, ropes are chains of tension-only sticks, wheels are single fat particles with
// an axle stick to a chassis. No library: every rule here is ours.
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

  function explode(x, y) {
    burst(x, y, '#ff9a3d', 26);
    burst(x, y, '#5b6470', 14);
    for (const p of particles) {
      if (p.pinned) continue;
      const dx = p.x - x;
      const dy = p.y - y;
      const d = Math.hypot(dx, dy) || 1;
      if (d > PHYSICS.bombRadius) continue;
      const f = (1 - d / PHYSICS.bombRadius) * PHYSICS.bombPower;
      p.px -= (dx / d) * f * STEP * STEP * 60;
      p.py -= (dy / d) * f * STEP * STEP * 60;
    }
    // The blast also jolts nearby sticks so the next solve strains them past breaking.
    for (const s of sticks) {
      const mx = (s.a.x + s.b.x) / 2;
      const my = (s.a.y + s.b.y) / 2;
      if (Math.hypot(mx - x, my - y) < PHYSICS.bombRadius * 0.6) {
        s.a.x += (Math.random() - 0.5) * 6;
        s.b.x += (Math.random() - 0.5) * 6;
      }
    }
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
    step, explode, shake, clear,
    get brokenCount() { return brokenCount; },
    get gravitySign() { return gravitySign; },
    setGravitySign(v) { gravitySign = v; },
    get wind() { return wind; },
    setWind(v) { wind = v; },
    get timeScale() { return timeScale; },
    setTimeScale(v) { timeScale = v; },
    setChasm(c) { chasm = c; },
    get chasm() { return chasm; },
  };
}
