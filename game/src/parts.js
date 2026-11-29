// parts.js — one job: build the spawnable parts (boxes, balls, planks, wheels,
// ropes, scenery) and the materials they wear. No physics solving here.
import { CFG } from './config.js';
import { addBody, localPoint, makeRope } from './physics.js';

// Materials: canvas-drawn texture + density + bounce + grip, per part kind.
export const MATERIALS = {
  wood: { fill: '#b07a45', dark: '#8a5c2e', light: '#d29a5f', density: 1.0, rest: 0.1, fric: 0.6 },
  rubber: { fill: '#c94f4f', dark: '#8f2f2f', light: '#e07a6a', density: 0.9, rest: 0.45, fric: 0.9 },
  metal: { fill: '#9aa7b5', dark: '#6b7683', light: '#cdd6e0', density: 1.6, rest: 0.2, fric: 0.35 },
};

function massFor(shape, w, h, r, material) {
  const area = shape === 'circle' ? Math.PI * r * r : w * h;
  return (area / 1000) * material.density;
}

export function makeBox(world, x, y, angle = 0, size = CFG.boxSize) {
  const m = MATERIALS.wood;
  return addBody(world, {
    kind: 'box', shape: 'box', x, y, angle, w: size, h: size,
    mass: massFor('box', size, size, 0, m), material: 'wood',
    rest: m.rest, fric: m.fric,
  });
}

export function makeBall(world, x, y) {
  const m = MATERIALS.rubber;
  return addBody(world, {
    kind: 'ball', shape: 'circle', x, y, angle: 0, r: CFG.ballR,
    mass: massFor('circle', 0, 0, CFG.ballR, m), material: 'rubber',
    rest: m.rest, fric: m.fric,
  });
}

export function makePlank(world, x, y, angle = 0) {
  const m = MATERIALS.wood;
  return addBody(world, {
    kind: 'plank', shape: 'box', x, y, angle, w: CFG.plankW, h: CFG.plankH,
    mass: massFor('box', CFG.plankW, CFG.plankH, 0, m), material: 'wood',
    rest: m.rest, fric: m.fric,
  });
}

export function makeWheel(world, x, y) {
  const m = MATERIALS.rubber;
  return addBody(world, {
    kind: 'wheel', shape: 'circle', x, y, angle: 0, r: CFG.wheelR,
    mass: massFor('circle', 0, 0, CFG.wheelR, m), material: 'rubber',
    rest: 0.3, fric: 0.55,
  });
}

// The red target block the player must knock down (sits on the right platform).
export function makeTarget(world, x, y) {
  const m = MATERIALS.metal;
  const b = addBody(world, {
    kind: 'box', shape: 'box', x, y, angle: 0, w: CFG.boxSize, h: CFG.boxSize,
    mass: massFor('box', CFG.boxSize, CFG.boxSize, 0, m), material: 'metal',
    rest: m.rest, fric: m.fric,
  });
  b.isTarget = true;
  return b;
}

// Static scenery: floor, side walls, and the two platforms with the gap.
export function buildScenery(world) {
  const floor = { kind: 'floor', shape: 'box', x: CFG.W / 2, y: CFG.floorTop + 40, w: CFG.W + 80, h: 80, static: true, material: 'wood', rest: 0.1, fric: 0.8 };
  addBody(world, floor);
  addBody(world, { kind: 'wall', shape: 'box', x: -30, y: CFG.H / 2, w: 60, h: CFG.H * 2, static: true, material: 'metal', rest: 0.1, fric: 0.4 });
  addBody(world, { kind: 'wall', shape: 'box', x: CFG.W + 30, y: CFG.H / 2, w: 60, h: CFG.H * 2, static: true, material: 'metal', rest: 0.1, fric: 0.4 });
  for (const p of CFG.platforms) {
    addBody(world, {
      kind: 'platform', shape: 'box', x: p.x + p.w / 2, y: p.top + 30, w: p.w, h: 60,
      static: true, material: 'wood', rest: 0.1, fric: 0.8,
    });
  }
}

// Create a rope between two world points; each end pins to a body if it hits one.
export function makeRopeBetween(world, x1, y1, x2, y2, bodyAtFn) {
  const b1 = bodyAtFn(x1, y1);
  const b2 = bodyAtFn(x2, y2);
  const a = b1 ? { body: b1, ...localPoint(b1, x1, y1) } : { x: x1, y: y1 };
  const b = b2 ? { body: b2, ...localPoint(b2, x2, y2) } : { x: x2, y: y2 };
  const dist = Math.hypot(x2 - x1, y2 - y1);
  const rope = makeRope(a, b, Math.max(4, Math.round(dist / 16)));
  world.ropes.push(rope);
  return rope;
}
