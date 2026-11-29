// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between three screens: title, play and paused; winning or losing
// a mission shows a banner over play, it never locks the sandbox.
//
// ?seed=N fixes the preset randomness. ?shot=start|play|collapse|build (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { FIELD, STEP, MISSIONS, PHYSICS } from './config.js';
import { createRandom } from './random.js';
import { createPhysics } from './physics.js';
import { createWorld } from './world.js';
import { ACTION_PAUSE, ACTION_GRAVITY, ACTION_BOMB, ACTION_SHAKE, ACTION_SLOWMO, ACTION_RESET, ACTION_RUN_BALL, ACTION_UNDO, createInput } from './input.js';
import { createRenderer, SCREEN_TITLE, SCREEN_PLAY, SCREEN_PAUSED } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const modeParam = params.get('mode');

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const physics = createPhysics();
const world = createWorld(physics, createRandom(seed));
const renderer = createRenderer(canvas);
const input = createInput(canvas);

let screen = SCREEN_TITLE;
let time = 0;
let tool = 'move';
let dragStart = null;
let grabbed = null;
let connectFirst = null;
let ghost = null;
let banner = null;
let bannerSub = null;
let slowmo = false;
let prevDown = false;

const $ = (id) => document.getElementById(id);

function setTool(t) {
  tool = t;
  connectFirst = null;
  document.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === t));
  const label = { move: 'Move — drag parts around', ball: 'Ball — click to drop a bouncy ball', box: 'Box — click to drop a box', plank: 'Plank — drag from one end to the other', wheel: 'Wheel — click to drop a wheel', rope: 'Rope — drag to hang a rope', spring: 'Spring — drag to stretch a spring', connect: 'Connect — click two parts to beam them together', pin: 'Pin — click a part to pin / unpin it', delete: 'Delete — click a part to remove it', barrel: 'Barrel — click to drop a powder barrel (key 0); it pops on a hard knock' }[t];
  if (label) setStatus(label);
}

function setStatus(text) {
  status.textContent = text;
  const bar = $('statusbar');
  if (bar) bar.textContent = text;
}

function setBanner(text, sub) {
  banner = text;
  bannerSub = sub || null;
}

world.on((type) => {
  if (type === 'win') setBanner('★ MISSION COMPLETE ★', world.statusText + `  Score ${world.score} · ${world.stars} star${world.stars === 1 ? '' : 's'}`);
  if (type === 'lose') setBanner('MISSION FAILED', world.statusText);
  if (type === 'mission') { setBanner(null); updateHud(); }
});

function updateHud() {
  const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
  set('hud-parts', `Parts ${world.placed}`);
  set('hud-broken', `Broken ${physics.brokenCount}`);
  set('hud-score', `Score ${world.score}`);
  set('hud-stars', world.stars ? `★ ${world.stars}` : '');
  const m = world.mission;
  set('hud-budget', m ? `Budget ${Math.max(0, m.budget - world.placed)} left` : 'Sandbox — unlimited');
  set('hud-undo', world.undoDepth ? `Undo ${world.undoDepth}` : '');
  set('hud-mode', world.mode === 'sandbox' ? 'Sandbox' : (m ? m.name : world.mode));
  document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === world.mode));
  document.querySelectorAll('[data-material]').forEach((b) => b.classList.toggle('active', b.dataset.material === world.getMaterial()));
  const rb = $('btn-runball');
  if (rb) rb.style.display = world.mode === 'bridge' ? '' : 'none';
}

function bindButtons() {
  document.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
  document.querySelectorAll('[data-material]').forEach((b) => b.addEventListener('click', () => { world.setMaterial(b.dataset.material); updateHud(); setStatus(`Material: ${b.dataset.material}`); }));
  document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.mode === 'sandbox') world.startSandbox();
    else world.startMission(b.dataset.mode);
    screen = SCREEN_PLAY;
    setBanner(null);
    updateHud();
  }));
  document.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => {
    if (world.mode !== 'sandbox') world.startSandbox();
    world.runPreset(b.dataset.preset);
    screen = SCREEN_PLAY;
    setBanner(null);
    updateHud();
  }));
  const act = (id, fn) => { const el = $(id); if (el) el.addEventListener('click', fn); };
  act('btn-gravity', () => { physics.setGravitySign(-physics.gravitySign); setStatus(physics.gravitySign < 0 ? 'Gravity flipped — everything falls UP.' : 'Gravity normal.'); });
  act('btn-wind', () => { physics.setWind(physics.wind === 0 ? 220 : 0); setStatus(physics.wind ? 'Wind blowing right — watch light parts drift.' : 'Wind off.'); });
  act('btn-bomb', () => { physics.explode(input.mouse.x, input.mouse.y); setStatus('Boom.'); });
  act('btn-shake', () => { physics.shake(); setStatus('Earthquake! Hold on to your tower.'); });
  act('btn-slowmo', () => { slowmo = !slowmo; physics.setTimeScale(slowmo ? 0.25 : 1); $('btn-slowmo').classList.toggle('active', slowmo); });
  act('btn-pause', () => togglePause());
  act('btn-reset', () => { world.reset(); setBanner(null); updateHud(); });
  act('btn-runball', () => world.runBall());
  act('btn-play', () => { screen = SCREEN_PLAY; setBanner(null); });
  act('btn-car', () => { world.spawnCar(300, FIELD.groundY - 60); screen = SCREEN_PLAY; updateHud(); });
  // Saved builds: three slots in localStorage, picked by the Slot buttons.
  // Save and Load say what happened in the status bar; an empty slot is a
  // message, not an error. Undo takes back the last placement, if there is one.
  let saveSlot = 1;
  const slotBtns = ['btn-slot-1', 'btn-slot-2', 'btn-slot-3'];
  const markSlot = () => slotBtns.forEach((id, i) => { const el = $(id); if (el) el.classList.toggle('active', i + 1 === saveSlot); });
  slotBtns.forEach((id, i) => act(id, () => { saveSlot = i + 1; markSlot(); setStatus(`Save slot ${saveSlot} selected.`); }));
  act('btn-save', () => { setStatus(world.saveBuild(saveSlot) ? `Build saved to slot ${saveSlot}.` : 'Save failed — this browser blocks local storage.'); });
  act('btn-load', () => {
    if (world.loadBuild(saveSlot)) { screen = SCREEN_PLAY; setBanner(null); updateHud(); setStatus(`Build from slot ${saveSlot} loaded.`); }
    else setStatus(`Slot ${saveSlot} is empty.`);
  });
  act('btn-undo', () => {
    if (world.undoPlacement()) { updateHud(); setStatus('Undid the last placement.'); }
    else setStatus('Nothing to undo.');
  });
  markSlot();
}

function togglePause() {
  if (screen === SCREEN_PLAY) screen = SCREEN_PAUSED;
  else if (screen === SCREEN_PAUSED) screen = SCREEN_PLAY;
}

function applyToolDown(x, y) {
  if (tool === 'move') {
    grabbed = world.nearestParticle(x, y, 34);
    if (grabbed && grabbed.pinned) grabbed = null;
  } else if (tool === 'ball') { world.spawnBall(x, y, 16 + Math.floor(Math.random() * 10)); updateHud(); }
  else if (tool === 'box') { world.spawnBox(x, y, 40 + Math.floor(Math.random() * 12)); updateHud(); }
  else if (tool === 'wheel') { world.spawnWheel(x, y, 20); updateHud(); }
  else if (tool === 'barrel') { world.spawnBarrel(x, y); updateHud(); }
  else if (tool === 'plank' || tool === 'rope' || tool === 'spring') { dragStart = { x, y }; }
  else if (tool === 'connect') {
    const p = world.nearestParticle(x, y, 30);
    if (!p) return;
    if (!connectFirst) { connectFirst = p; setStatus('Connect: first part picked — now click a second part.'); }
    else if (p !== connectFirst) { world.connectPoints(connectFirst, p); connectFirst = null; updateHud(); setStatus('Beamed together.'); }
  } else if (tool === 'pin') {
    const p = world.nearestParticle(x, y, 30);
    if (p) { p.pinned = !p.pinned; setStatus(p.pinned ? 'Pinned to the sky.' : 'Unpinned — free to fall.'); }
  } else if (tool === 'delete') {
    if (world.deleteAt(x, y)) updateHud();
  }
}

function applyToolUp(x, y) {
  if (dragStart && (tool === 'plank' || tool === 'rope' || tool === 'spring')) {
    const dx = x - dragStart.x;
    const dy = y - dragStart.y;
    if (Math.hypot(dx, dy) > 24) {
      if (tool === 'plank') world.spawnPlank(dragStart.x, dragStart.y, x, y);
      if (tool === 'rope') world.spawnRope(dragStart.x, dragStart.y, x, y, 8);
      if (tool === 'spring') world.spawnSpring(dragStart.x, dragStart.y, x, y);
      updateHud();
    }
    dragStart = null;
    ghost = null;
  }
  grabbed = null;
}

function update(dt) {
  const actions = input.takeActions();
  const toolKey = input.takeToolKey();
  if (toolKey) {
    // Keys 1-9 pick the first nine tools; 0 picks the tenth, the barrel.
    const tools = ['move', 'ball', 'box', 'plank', 'wheel', 'rope', 'connect', 'pin', 'delete', 'barrel'];
    const idx = toolKey === 'Digit0' ? 9 : Number(toolKey.slice(5)) - 1;
    if (tools[idx]) setTool(tools[idx]);
  }
  if (actions & ACTION_PAUSE) {
    if (screen === SCREEN_TITLE) screen = SCREEN_PLAY;
    else togglePause();
  }
  if (screen === SCREEN_PLAY) {
    if (actions & ACTION_GRAVITY) physics.setGravitySign(-physics.gravitySign);
    if (actions & ACTION_BOMB) physics.explode(input.mouse.x, input.mouse.y);
    if (actions & ACTION_SHAKE) physics.shake();
    if (actions & ACTION_SLOWMO) { slowmo = !slowmo; physics.setTimeScale(slowmo ? 0.25 : 1); }
    if (actions & ACTION_RESET) { world.reset(); setBanner(null); }
    if (actions & ACTION_RUN_BALL) world.runBall();
    if (actions & ACTION_UNDO) { if (world.undoPlacement()) { updateHud(); setStatus('Undid the last placement.'); } }

    const m = input.mouse;
    // Rising edge = press, falling edge = release. One press fires a click tool once.
    if (m.down && !prevDown) applyToolDown(m.downX, m.downY);
    if (!m.down && prevDown) applyToolUp(m.x, m.y);
    prevDown = m.down;
    if (m.down && dragStart && (tool === 'plank' || tool === 'rope' || tool === 'spring')) {
      ghost = { kind: 'plank', x: dragStart.x, y: dragStart.y, x2: m.x, y2: m.y };
    }
    // Drag a grabbed part toward the pointer.
    if (grabbed && m.down) {
      const nx = grabbed.x + (m.x - grabbed.x) * 0.5;
      const ny = grabbed.y + (m.y - grabbed.y) * 0.5;
      grabbed.px = grabbed.x;
      grabbed.py = grabbed.y;
      grabbed.x = nx;
      grabbed.y = ny;
    }
    // Hold left/right to drive any car on the field.
    if (input.left) world.drive(-1);
    else if (input.right) world.drive(1);
    else world.drive(0);

    physics.step(dt);
    world.update(dt);
    time += dt;
  }
  input.endFrame();
  updateHud();
}

let last = performance.now();
let acc = 0;
function frame(now) {
  const elapsed = Math.min((now - last) / 1000, MAX_FRAME);
  last = now;
  acc += elapsed;
  while (acc >= STEP) {
    update(STEP);
    acc -= STEP;
  }
  // The blast preview follows the cursor while playing, and only once the
  // cursor has actually moved — before that it would sit at (0, 0), the
  // top-left corner. It is built fresh every frame from the live mouse
  // position and PHYSICS.bombRadius, so it can never go stale.
  const blastPreview = {
    x: input.mouse.x, y: input.mouse.y,
    radius: PHYSICS.bombRadius,
    show: screen === SCREEN_PLAY && input.mouse.moved,
  };
  renderer.draw({
    time, screen,
    particles: physics.particles, sticks: physics.sticks, sparks: physics.sparks,
    chasm: physics.chasm, target: world.target, flagX: world.flagX,
    mode: world.mode, ghost, banner, bannerSub, blastPreview,
  });
  requestAnimationFrame(frame);
}

function boot() {
  bindButtons();
  setTool('move');
  world.startSandbox();
  if (modeParam === 'bridge' || modeParam === 'tower' || modeParam === 'catapult' || modeParam === 'barrel') {
    world.startMission(modeParam);
    screen = SCREEN_PLAY;
  }
  updateHud();
  if (shot) {
    const staged = stageShot(world, physics, shot, seed);
    screen = staged.screen;
    if (staged.banner) setBanner(staged.banner, null);
    if (staged.ghost) ghost = staged.ghost;
    if (staged.tool) setTool(staged.tool);
    updateHud();
    renderer.draw({
      time, screen,
      particles: physics.particles, sticks: physics.sticks, sparks: physics.sparks,
      chasm: physics.chasm, target: world.target, flagX: world.flagX,
      mode: world.mode, ghost, banner, bannerSub, blastPreview: null,
    });
    renderer.draw({
      time, screen,
      particles: physics.particles, sticks: physics.sticks, sparks: physics.sparks,
      chasm: physics.chasm, target: world.target, flagX: world.flagX,
      mode: world.mode, ghost, banner, bannerSub, blastPreview: null,
    });
    window.__shotReady = true;
    return;
  }
  requestAnimationFrame(frame);
}

// Test hook: state a headless check can read without scraping pixels.
window.__tumble = {
  state() {
    return {
      screen, mode: world.mode, tool,
      parts: physics.particles.length,
      sticks: physics.sticks.length,
      broken: physics.brokenCount,
      score: world.score,
      status: world.status,
      placed: world.placed,
    };
  },
};

boot();
