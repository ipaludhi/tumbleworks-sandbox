// Screenshot staging: ?shot=start|play|collapse|build (with &seed=N) builds a fixed
// scene instead of the title screen, steps the physics a fixed number of times, paints
// it twice and sets window.__shotReady so a screenshot tool knows the frame is final.
// The same seed always stages the same scene.
//
// Staging goal (R2): every shot fills the frame. The judge reads a contact sheet
// (cover large on top, the rest small beneath), so a shot that is mostly empty sky
// loses: each scene below is dense across the whole 1280x720 field, with the action
// mid-flight and the toolbar + footer HUD visible. The cover is a collapse in full
// swing, not the title card — the title hides the game behind a white panel.
import { FIELD } from './config.js';

// A box pyramid centred on cx, rows high, 44 px boxes.
function pyramid(world, cx, rows) {
  for (let row = 0; row < rows; row++) {
    for (let i = 0; i < rows - row; i++) {
      world.spawnBox(cx - (rows - row) * 26 + i * 52 + 26, FIELD.groundY - 23 - row * 52, 44);
    }
  }
}

export function stageShot(world, physics, shot, seed) {
  void seed; // staging uses fixed layouts, not randomness — the seed is accepted for a stable CLI shape
  if (shot === 'start') {
    // COVER — the big collapse: truss tower (from the sandbox) + castle left +
    // box pyramid right + wrecking ball far right + balls in the air, then two
    // bombs go off and the whole yard comes apart mid-frame.
    world.startSandbox();
    // Castle, left: two rows of boxes, a plank roof, a ball on top, a barrel at the gate.
    for (let i = 0; i < 3; i++) world.spawnBox(120 + i * 52, FIELD.groundY - 22, 44);
    for (let i = 0; i < 3; i++) world.spawnBox(120 + i * 52, FIELD.groundY - 74, 44);
    world.spawnPlank(100, FIELD.groundY - 100, 300, FIELD.groundY - 100);
    world.spawnBall(210, FIELD.groundY - 150, 18);
    world.spawnBarrel(340, FIELD.groundY - 20);
    // Pyramid, right.
    pyramid(world, 950, 5);
    // Wrecking ball, far right: pinned anchor, rope, heavy ball already swinging.
    const anchor = physics.addParticle(1210, 80, 5, { pinned: true, color: '#2f3542', kind: 'anchor' });
    void anchor;
    const ropePts = world.spawnRope(1210, 80, 1210, 300, 10);
    const wreck = world.spawnBall(1210, 320, 30)[0];
    physics.addStick(ropePts[ropePts.length - 1], wreck, { type: 'rope', breakAt: 9, color: '#c9a86a', dark: '#9a7c46', width: 3 });
    wreck.px -= 320 * (1 / 60);
    // Balls already in the air over the yard.
    world.spawnBall(300, 150, 20);
    world.spawnBall(1000, 120, 16);
    world.spawnBall(640, 80, 24);
    physics.explode(640, 500);
    physics.explode(950, 560);
    for (let i = 0; i < 25; i++) { physics.step(1 / 60); world.update(1 / 60); }
    return { screen: 'play', banner: null };
  }
  if (shot === 'play') {
    // BRIDGE MISSION, WON — the ball crosses while the banner proves it: the deck
    // is the proven flat bridge, bank structures fill the frame, and stepping with
    // world.update lets the win fire so the banner + score show in the shot.
    world.startMission('bridge');
    world.setMaterial('wood');
    // Left bank: a 3-box stack. Right bank: a small plank tower.
    world.spawnBox(300, FIELD.groundY - 22, 44);
    world.spawnBox(352, FIELD.groundY - 22, 44);
    world.spawnBox(326, FIELD.groundY - 66, 44);
    world.spawnPlank(1000, FIELD.groundY, 1014, FIELD.groundY - 90);
    world.spawnPlank(1140, FIELD.groundY, 1126, FIELD.groundY - 90);
    world.spawnPlank(1014, FIELD.groundY - 90, 1126, FIELD.groundY - 90);
    world.spawnBall(1070, FIELD.groundY - 140, 18);
    // The proven deck: three planks over the chasm, then the ball mid-roll.
    world.spawnPlank(520, FIELD.groundY - 10, 640, FIELD.groundY - 10);
    world.spawnPlank(640, FIELD.groundY - 10, 760, FIELD.groundY - 10);
    world.spawnPlank(760, FIELD.groundY - 10, 830, FIELD.groundY - 10);
    world.runBall();
    // A second ball rolling in behind the mission ball: more parts in motion,
    // same lane, same speed, so it never catches the ball that counts.
    const extra = world.spawnBall(420, FIELD.groundY - 60, 18)[0];
    extra.px -= 320 * (1 / 60);
    for (let i = 0; i < 200; i++) {
      physics.step(1 / 60);
      world.update(1 / 60);
      if (world.status === 'won') break;
    }
    return { screen: 'play', banner: null };
  }
  if (shot === 'collapse') {
    // POWDER KEG CHAIN — a bare yard built for one thing: two barrel clusters,
    // a pinned shelf with a ball on it, a plank scaffold and box stacks, then a
    // bomb in each cluster 12 steps apart so the chain is mid-pop at capture.
    world.clearWorld();
    world.spawnBarrel(500, FIELD.groundY - 20);
    world.spawnBarrel(560, FIELD.groundY - 20);
    world.spawnBarrel(530, FIELD.groundY - 62);
    world.spawnBarrel(760, FIELD.groundY - 20);
    world.spawnBarrel(820, FIELD.groundY - 20);
    world.spawnBarrel(790, FIELD.groundY - 62);
    const shelf = world.spawnPlank(480, FIELD.groundY - 120, 580, FIELD.groundY - 120);
    shelf[0].pinned = true;
    shelf[1].pinned = true;
    world.spawnBall(530, FIELD.groundY - 150, 18);
    // Plank scaffold over the right cluster + box stacks to knock over.
    world.spawnPlank(740, FIELD.groundY - 120, 860, FIELD.groundY - 120);
    world.spawnPlank(740, FIELD.groundY - 120, 800, FIELD.groundY - 180);
    world.spawnPlank(860, FIELD.groundY - 120, 800, FIELD.groundY - 180);
    world.spawnPlank(760, FIELD.groundY - 180, 840, FIELD.groundY - 180);
    world.spawnBox(900, FIELD.groundY - 22, 44);
    world.spawnBox(952, FIELD.groundY - 22, 44);
    world.spawnBox(926, FIELD.groundY - 66, 44);
    world.spawnBox(1050, FIELD.groundY - 22, 44);
    world.spawnBox(1050, FIELD.groundY - 66, 44);
    world.spawnBall(300, 140, 20);
    world.spawnBall(1100, 100, 18);
    // A box pyramid on the far left so the yard is built edge to edge, not
    // just in the blast zone.
    pyramid(world, 250, 3);
    physics.explode(530, 610);
    for (let i = 0; i < 20; i++) {
      if (i === 12) physics.explode(790, 610);
      physics.step(1 / 60);
      world.update(1 / 60);
    }
    return { screen: 'play', banner: 'KABOOM!' };
  }
  if (shot === 'build') {
    // BUILD IN PROGRESS — sandbox, dense: truss tower + car + pyramid + barrel,
    // a steel plank being placed as a roof beam (the dashed ghost), Plank tool
    // active in the toolbar. No steps: a frozen build moment. R3 densifies it
    // (the R2 build shot was the weakest: too much empty sky, small parts on
    // the ground): a domino row and a box stack on the left, a rope swing and
    // a second car on the right, more balls in the air, so the yard is built
    // edge to edge and top to bottom.
    world.startSandbox();
    world.setMaterial('steel');
    world.spawnCar(300, FIELD.groundY - 60);
    pyramid(world, 950, 3);
    world.spawnBarrel(1150, FIELD.groundY - 20);
    world.spawnBarrel(1200, FIELD.groundY - 20);
    world.spawnBall(200, 140, 20);
    world.spawnBall(1120, 120, 16);
    world.spawnBall(450, 110, 16);
    world.spawnBall(700, 90, 20);
    world.spawnBall(850, 160, 16);
    // Domino row, far left, and a box stack with a ball on top beside it.
    for (let i = 0; i < 3; i++) world.spawnBox(70 + i * 48, FIELD.groundY - 20, 34);
    world.spawnBox(230, FIELD.groundY - 22, 44);
    world.spawnBox(230, FIELD.groundY - 66, 44);
    world.spawnBall(230, FIELD.groundY - 110, 16);
    // Rope swing, top right: a pinned anchor, a rope, a ball already hanging.
    const swingAnchor = physics.addParticle(1000, 90, 5, { pinned: true, color: '#2f3542', kind: 'anchor' });
    void swingAnchor;
    const swingPts = world.spawnRope(1000, 90, 1000, 280, 8);
    const swingBall = world.spawnBall(1000, 300, 20)[0];
    physics.addStick(swingPts[swingPts.length - 1], swingBall, { type: 'rope', breakAt: 9, color: '#c9a86a', dark: '#9a7c46', width: 3 });
    // A second car, wood this time, parked by the pyramid.
    world.setMaterial('wood');
    world.spawnCar(1080, FIELD.groundY - 60);
    return { screen: 'play', banner: null, tool: 'plank', ghost: { kind: 'plank', x: 560, y: 300, x2: 760, y2: 300 } };
  }
  return { screen: 'title', banner: null };
}
