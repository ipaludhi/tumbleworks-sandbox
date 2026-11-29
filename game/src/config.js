// TUMBLEWORKS — tuning numbers and colours in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the
// window, so no rule below depends on the screen size.
export const FIELD = { width: 1280, height: 720, groundY: 640 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Verlet solver passes per fixed step. More passes = stiffer beams, slower sim. */
export const SOLVER_PASSES = 16;

export const PHYSICS = {
  gravity: 980,
  windMax: 260,
  airDrag: 0.999,
  groundFriction: 0.82,
  ballBounce: 0.55,
  boxBounce: 0.22,
  plankBounce: 0.18,
  breakWood: 0.32,
  breakSteel: 0.62,
  breakRope: 0.5,
  bombRadius: 190,
  bombPower: 1500,
  shakePower: 420,
  // Powder barrels: a blast throws parts about as hard as a bomb, a little further,
  // and a barrel only pops when it is properly knocked — a gentle nudge just rolls it.
  barrelBlastRadius: 220,
  barrelBlastPower: 1700,
  barrelImpactSpeed: 620,
  barrelFuse: 0.14,
  barrelChainRadius: 160,
};

export const MATERIALS = {
  wood: { name: 'Wood', color: '#b07a3e', dark: '#7d5426', light: '#d9a55f', breakAt: 0.32, label: 'Wood — light, breaks under strain' },
  steel: { name: 'Steel', color: '#8b98a8', dark: '#5d6878', light: '#c3cedb', breakAt: 0.62, label: 'Steel — heavy, holds twice the strain' },
  rope: { name: 'Rope', color: '#c9a86a', dark: '#9a7c46', light: '#e8cf96', breakAt: 0.5, label: 'Rope — pulls only, never pushes' },
  rubber: { name: 'Rubber', color: '#e05252', dark: '#a83232', light: '#ff7a6e', breakAt: 9, label: 'Rubber ball — extra bouncy' },
  barrel: { name: 'Barrel', color: '#c0392b', dark: '#7b241c', light: '#e74c3c', breakAt: 9, label: 'Powder barrel — blows up on a hard knock' },
};

export const PALETTE = {
  skyTop: '#7ec8f2',
  skyBottom: '#dff3ff',
  hillFar: '#9ccb8e',
  hillNear: '#6fae62',
  ground: '#8a6b46',
  groundTop: '#a8845a',
  chasm: '#2b1d12',
  cloud: 'rgba(255,255,255,0.92)',
  sun: '#ffd94d',
  target: '#22c55e',
  targetRing: '#16a34a',
  text: '#1c2b33',
  panel: 'rgba(255,255,255,0.88)',
  accent: '#e05252',
};

export const FONT = '600 14px system-ui, sans-serif';
export const FONT_BIG = '800 30px system-ui, sans-serif';

/** Mission definitions: id, title, brief, budget, win test lives in world.js. */
export const MISSIONS = [
  {
    id: 'bridge',
    name: 'Bridge the Gap',
    brief: 'Span the chasm with beams, then roll the ball across to the green flag.',
    budget: 14,
    hint: 'Connect planks end to end. Steel holds longer spans. Press ▶ Run Ball when ready.',
  },
  {
    id: 'tower',
    name: 'Sky Tower',
    brief: 'Build a plank truss tower with 6 joints above the red sky-line and hold it there for 2 seconds.',
    budget: 22,
    hint: 'Planks snap together — triangles hold, squares fold. Brace every level with a cross plank.',
  },
  {
    id: 'catapult',
    name: 'Catapult Run',
    brief: 'Build a ramp or lever and launch a ball into the green ring.',
    budget: 16,
    hint: 'A plank on a pivot + a heavy box dropped on one end throws the ball far. Or just bomb it.',
  },
  {
    id: 'barrel',
    name: 'Powder Keg',
    brief: 'Chain-react the powder barrels and ride the blast — get a ball into the green ring.',
    budget: 12,
    hint: 'Barrels pop on a hard knock or a bomb. Place them under the ball, then drop a box on the fuse line — or bomb one and let the chain do the work.',
  },
];

export const PRESETS = ['tower', 'dominoes', 'car', 'bridge', 'pyramid', 'wrecker', 'powderkeg', 'castle'];
export const BEST_KEY = 'tumbleworks-best';
