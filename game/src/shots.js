// Screenshot staging: ?shot=start|play|collapse|build (with &seed=N) builds a fixed
// scene instead of the title screen, steps the physics a fixed number of times, paints
// it twice and sets window.__shotReady so a screenshot tool knows the frame is final.
// The same seed always stages the same scene.
import { FIELD } from './config.js';

export function stageShot(world, physics, shot, seed) {
  void seed; // staging uses fixed layouts, not randomness — the seed is accepted for a stable CLI shape
  if (shot === 'start') {
    world.startSandbox();
    world.runPreset('tower');
    // A couple of balls already in the air over the tower.
    world.spawnBall(500, 180, 20);
    world.spawnBall(790, 120, 16);
    for (let i = 0; i < 40; i++) physics.step(1 / 60);
    return { screen: 'title', banner: null };
  }
  if (shot === 'play') {
    world.startMission('bridge');
    world.setMaterial('wood');
    // A proper plank bridge, then the ball mid-roll on it.
    world.spawnPlank(520, FIELD.groundY - 10, 640, FIELD.groundY - 10);
    world.spawnPlank(640, FIELD.groundY - 10, 760, FIELD.groundY - 10);
    world.spawnPlank(760, FIELD.groundY - 10, 830, FIELD.groundY - 10);
    world.spawnPlank(580, FIELD.groundY - 44, 700, FIELD.groundY - 44);
    world.runBall();
    for (let i = 0; i < 55; i++) physics.step(1 / 60);
    return { screen: 'play', banner: null };
  }
  if (shot === 'collapse') {
    world.startSandbox();
    world.runPreset('tower');
    // Weaken the tower, drop a heavy ball on it, let it fall apart mid-air.
    world.spawnBall(640, 90, 30);
    physics.explode(640, 420);
    for (let i = 0; i < 70; i++) physics.step(1 / 60);
    return { screen: 'play', banner: 'TOWER DOWN!' };
  }
  if (shot === 'build') {
    world.startMission('bridge');
    world.setMaterial('steel');
    // Half a bridge built, one plank being placed, ball waiting on the bank.
    world.spawnPlank(520, FIELD.groundY - 10, 640, FIELD.groundY - 10);
    world.spawnPlank(640, FIELD.groundY - 10, 720, FIELD.groundY - 10);
    world.spawnBall(470, FIELD.groundY - 40, 18);
    return { screen: 'play', banner: null, ghost: { kind: 'plank', x: 720, y: FIELD.groundY - 10, x2: 830, y2: FIELD.groundY - 10 } };
  }
  return { screen: 'title', banner: null };
}
