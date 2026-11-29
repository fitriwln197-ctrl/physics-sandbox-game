// shots.js — one job: stage the four deterministic screenshot scenes.
// ?shot=title|build|collapse|goal&seed=N — steps the physics in a tight loop
// (no rAF) until the scene is settled and rendered, then sets window.__shotReady.
import { CFG, makeRng } from './config.js';
import { makeBox, makeBall, makePlank, makeWheel, makeTarget, makeRopeBetween } from './parts.js';
import { stepWorld, bodyAt } from './physics.js';

const DT = 1 / 60;

function settle(game, maxSteps, readyFn, checkGoals = false) {
  for (let i = 0; i < maxSteps; i += 1) {
    const events = stepWorld(game.world, DT);
    game.handleEvents(events);
    game.updateParticles(DT);
    if (checkGoals) {
      game.checkGoals();
      if (game.banner) {
        game.banner.age += DT;
        if (game.banner.age > game.banner.ttl) game.banner = null;
      }
    }
    if (readyFn && readyFn(i)) break;
  }
}

function stackTower(game, x, baseY, n, jitter) {
  for (let i = 0; i < n; i += 1) {
    const jx = jitter ? (jitter() - 0.5) * 6 : 0;
    makeBox(game.world, x + jx, baseY - CFG.boxSize / 2 - i * CFG.boxSize, 0);
  }
}

// A lively demo scene behind the title screen.
// The tower stands on the LEFT platform (top 560); the gap floor is at 660.
function demoScene(game, rng) {
  stackTower(game, 280, CFG.platforms[0].top, 4, rng);
  makePlank(game.world, 640, CFG.gap.top - 40, 0);
  makeBall(game.world, 180, 200);
  makeBall(game.world, 980, 180);
  makeWheel(game.world, 700, CFG.floorTop - CFG.wheelR);
  game.spawnTargetStack();
  makeRopeBetween(game.world, 700, 150, 760, 260, (x, y) => bodyAt(game.world, x, y));
}

export function runShot(game, mode, seed) {
  const rng = makeRng(seed);
  game.state = 'playing';
  game.audio.setEnabled(false);
  game.clearWorld();

  if (mode === 'title') {
    game.state = 'title';
    demoScene(game, rng);
    settle(game, 150, (i) => i >= 120);
  } else if (mode === 'build') {
    // Toolbar visible, a half-built scene, ghost preview on the box tool.
    stackTower(game, 280, CFG.platforms[0].top, 3, rng);
    makePlank(game.world, 640, CFG.gap.top - 60, 0.06);
    makeBall(game.world, 900, 300);
    makeWheel(game.world, 700, CFG.floorTop - CFG.wheelR);
    game.spawnTargetStack();
    game.input.tool = 'box';
    game.input.mouse.x = 640;
    game.input.mouse.y = 320;
    game.input.ghostAngle = 0.12;
    settle(game, 120, (i) => i >= 90);
  } else if (mode === 'collapse') {
    // A tall, slightly wonky tower + a heavy ball dropped on it: capture mid-fall.
    stackTower(game, 280, CFG.platforms[0].top, 7, rng);
    makePlank(game.world, 640, CFG.gap.top - 40, 0);
    game.spawnTargetStack();
    const ball = makeBall(game.world, 280, 90);
    ball.vx = 40;
    let falling = false;
    settle(game, 600, (i) => {
      const tower = game.world.bodies.filter((b) => b.kind === 'box' && b.x < 420);
      const moving = tower.some((b) => Math.abs(b.av) > 0.5 || Math.hypot(b.vx, b.vy) > 160);
      if (moving) falling = true;
      // A few frames into the fall: parts in motion, structure mid-collapse.
      return falling && i > 0 && tower.some((b) => Math.abs(b.angle) > 0.25);
    });
    // Let it fall a touch more so the collapse reads clearly.
    settle(game, 8);
  } else if (mode === 'goal') {
    // A careful 5-high tower: let it settle, the goal fires, banner shows.
    stackTower(game, 280, CFG.platforms[0].top, 5, null);
    game.spawnTargetStack();
    settle(game, 600, () => game.goalsDone.tower, true);
    settle(game, 30, null, true);
  } else {
    demoScene(game, rng);
    settle(game, 120);
  }

  game.renderFrame();
  window.__shotReady = true;
}
