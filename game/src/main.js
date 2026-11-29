// main.js — one job: own the game state and the loop.
// Wires config + physics + parts + input + render + audio + shots together,
// checks the three goals, keeps score, and exposes window.__tumble for tests.
import { CFG } from './config.js';
import { makeWorld, stepWorld, addBody, removeBody, bodyAt } from './physics.js';
import { makeBox, makeBall, makePlank, makeWheel, makeTarget, makeRopeBetween, buildScenery } from './parts.js';
import { makeInput } from './input.js';
import { render } from './render.js';
import { makeAudio } from './audio.js';
import { runShot } from './shots.js';

const DT = 1 / 60;

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    canvas.width = CFG.W;
    canvas.height = CFG.H;
    this.ctx = canvas.getContext('2d');
    this.world = makeWorld();
    this.audio = makeAudio();
    this.state = 'title';
    this.paused = false;
    this.score = 0;
    this.placed = 0;
    this.goalsDone = { tower: false, bridge: false, target: false };
    this.banner = null;
    this.particles = [];
    this.bridgeStable = 0;
    this.input = makeInput(this);
    this.targetBody = null;
    buildScenery(this.world);
    // The target stack stands on the right platform from the start.
    this.spawnTargetStack();
    this.last = performance.now();
    this.acc = 0;
  }

  spawnTargetStack() {
    // A little pyramid on the right platform: two boxes, one box, the target.
    // Every block rests exactly on the one below it, so it stands until hit.
    const px = 1000;
    const top = CFG.platforms[1].top;
    makeBox(this.world, px - 30, top - CFG.boxSize / 2, 0);
    makeBox(this.world, px + 30, top - CFG.boxSize / 2, 0);
    makeBox(this.world, px, top - CFG.boxSize - CFG.boxSize / 2, 0);
    this.targetBody = makeTarget(this.world, px, top - CFG.boxSize * 2 - CFG.boxSize / 2);
  }

  clearWorld() {
    for (const b of [...this.world.bodies]) removeBody(this.world, b);
    this.world.ropes = [];
    this.world.contacts = [];
    this.particles = [];
    this.goalsDone = { tower: false, bridge: false, target: false };
    this.banner = null;
    this.bridgeStable = 0;
    this.score = 0;
    this.placed = 0;
    this.targetBody = null;
  }

  start() {
    if (this.state === 'title') {
      this.state = 'playing';
      this.audio.ensure();
      this.audio.click();
    }
  }

  restart() {
    this.clearWorld();
    buildScenery(this.world);
    this.spawnTargetStack();
    this.state = 'playing';
    this.paused = false;
    this.audio.click();
  }

  togglePause() {
    this.paused = !this.paused;
  }

  spawn(kind, x, y, angle) {
    let b = null;
    if (kind === 'box') b = makeBox(this.world, x, y, angle);
    else if (kind === 'ball') b = makeBall(this.world, x, y);
    else if (kind === 'plank') b = makePlank(this.world, x, y, angle);
    else if (kind === 'wheel') b = makeWheel(this.world, x, y);
    if (b) {
      this.placed += 1;
      this.score += 2;
      this.audio.place();
      this.burst(x, y, 6, '#d29a5f', 90);
    }
    return b;
  }

  spawnRope(x1, y1, x2, y2) {
    if (Math.hypot(x2 - x1, y2 - y1) < 30) return;
    makeRopeBetween(this.world, x1, y1, x2, y2, (x, y) => bodyAt(this.world, x, y));
    this.placed += 1;
    this.score += 2;
    this.audio.place();
  }

  deleteBody(b) {
    removeBody(this.world, b);
    this.burst(b.x, b.y, 10, '#cbb89a', 140);
    this.audio.pop();
  }

  burst(x, y, n, color, speed) {
    for (let i = 0; i < n; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.3 + Math.random() * 0.7);
      this.particles.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40,
        r: 2 + Math.random() * 3, color, life: 0.5 + Math.random() * 0.3, maxLife: 0.8,
      });
    }
  }

  updateParticles(dt) {
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 500 * dt;
      p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  handleEvents(events) {
    let loudest = 0;
    for (const e of events) {
      if (e.strength > loudest) loudest = e.strength;
      this.burst(e.x, e.y, Math.round(2 + e.strength * 8), '#d8c9a8', 60 + e.strength * 160);
    }
    if (loudest > 0.15) this.audio.thud(loudest);
  }

  // --- goals ---------------------------------------------------------------
  towerLevel() {
    // Level 1 = resting on the floor or a platform; each body above adds one.
    // A contact's normal points from c.a to c.b, so the other body is below
    // this one when the normal points down from it (c.a, ny > 0.6) or up
    // toward it (c.b, ny < -0.6).
    const levels = new Map();
    const sorted = [...this.world.bodies].sort((a, b) => b.y - a.y);
    for (const b of sorted) {
      let level = 0;
      for (const c of this.world.contacts) {
        let other = null;
        let above = false;
        if (c.a === b) { other = c.b; above = c.ny > 0.6; }
        else if (c.b === b) { other = c.a; above = c.ny < -0.6; }
        if (!other || !above) continue;
        if (other.static) level = Math.max(level, 1);
        else if (levels.has(other)) level = Math.max(level, levels.get(other) + 1);
      }
      levels.set(b, level);
    }
    let max = 0;
    for (const v of levels.values()) max = Math.max(max, v);
    return max;
  }

  checkGoals() {
    if (!this.goalsDone.tower && this.towerLevel() >= CFG.towerHeight) {
      this.completeGoal('tower', 'Tower 5 blocks high!');
    }
    if (!this.goalsDone.bridge) {
      const spanning = this.world.bodies.some((b) => {
        if (b.shape !== 'box' || b.kind !== 'plank') return false;
        if (Math.abs(b.angle) > 0.2) return false;
        const hw = (b.w / 2) * Math.cos(b.angle);
        const left = b.x - hw;
        const right = b.x + hw;
        const speed = Math.hypot(b.vx, b.vy);
        return left <= CFG.gap.left + 12 && right >= CFG.gap.right - 12
          && b.y > CFG.gap.top - 80 && b.y < CFG.gap.top + 60 && speed < 40;
      });
      this.bridgeStable = spanning ? this.bridgeStable + 1 : 0;
      if (this.bridgeStable > 30) this.completeGoal('bridge', 'Gap bridged!');
    }
    if (!this.goalsDone.target && this.targetBody) {
      const t = this.targetBody;
      const toppled = Math.abs(t.angle) > 0.9 || t.y > CFG.platforms[1].top + 130
        || t.x < CFG.platforms[1].x - 40 || t.x > CFG.platforms[1].x + CFG.platforms[1].w + 40;
      if (toppled) this.completeGoal('target', 'Target knocked down!');
    }
  }

  completeGoal(id, text) {
    this.goalsDone[id] = true;
    this.score += CFG.goalScore;
    this.banner = { text, age: 0, ttl: 2.6 };
    this.audio.goalChime();
    this.burst(CFG.W / 2, 220, 26, '#ffd76a', 260);
  }

  // --- loop ------------------------------------------------------------------
  step(dt) {
    if (this.state !== 'playing' || this.paused) return;
    const events = stepWorld(this.world, dt);
    this.handleEvents(events);
    this.updateParticles(dt);
    this.checkGoals();
    if (this.banner) {
      this.banner.age += dt;
      if (this.banner.age > this.banner.ttl) this.banner = null;
    }
  }

  renderFrame() {
    render(this);
  }

  frame(now) {
    const dtMs = Math.min(50, now - this.last);
    this.last = now;
    this.acc += dtMs / 1000;
    while (this.acc >= DT) {
      this.step(DT);
      this.acc -= DT;
    }
    this.renderFrame();
    requestAnimationFrame((t) => this.frame(t));
  }

  run() {
    requestAnimationFrame((t) => this.frame(t));
  }
}

const canvas = document.getElementById('game');
const game = new Game(canvas);
window.__tumble = game;

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
if (shot) {
  const seed = Number(params.get('seed') ?? 7);
  try {
    runShot(game, shot, seed);
  } catch (err) {
    console.error('shot staging failed', err);
    window.__shotReady = false;
  }
} else {
  game.run();
}
