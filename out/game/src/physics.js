// physics.js — one job: the tiny impulse-based 2D rigid-body engine.
// Circles and oriented boxes only, gravity, SAT collision, sequential impulses,
// distance-constraint ropes (verlet particles). No dependencies, no network.
import { CFG } from './config.js';

let nextId = 1;

export function makeWorld() {
  return {
    bodies: [],
    ropes: [],
    contacts: [],
    time: 0,
    // Static scenery bodies (floor, walls, platforms) live here too.
    statics: [],
  };
}

export function addBody(world, body) {
  body.id = nextId;
  nextId += 1;
  body.angle = body.angle ?? 0;
  body.vx = body.vx ?? 0;
  body.vy = body.vy ?? 0;
  body.av = body.av ?? 0;
  body.restTimer = 0;
  if (body.shape === 'circle') {
    body.inertia = 0.5 * body.mass * body.r * body.r;
  } else {
    body.inertia = (body.mass * (body.w * body.w + body.h * body.h)) / 12;
  }
  body.invMass = body.static ? 0 : 1 / body.mass;
  body.invInertia = body.static ? 0 : 1 / body.inertia;
  body.rest = body.rest ?? CFG.restitution;
  body.fric = body.fric ?? CFG.friction;
  if (body.static) world.statics.push(body);
  else world.bodies.push(body);
  return body;
}

export function removeBody(world, body) {
  const list = body.static ? world.statics : world.bodies;
  const i = list.indexOf(body);
  if (i >= 0) list.splice(i, 1);
  // Detach any rope anchored to it.
  for (const rope of world.ropes) {
    if (rope.a.body === body) rope.a = { x: rope.a.x, y: rope.a.y };
    if (rope.b.body === body) rope.b = { x: rope.b.x, y: rope.b.y };
  }
}

function bodyCorners(b) {
  const c = Math.cos(b.angle);
  const s = Math.sin(b.angle);
  const hw = b.w / 2;
  const hh = b.h / 2;
  return [
    { x: b.x + (-hw * c - -hh * s), y: b.y + (-hw * s + -hh * c) },
    { x: b.x + (hw * c - -hh * s), y: b.y + (hw * s + -hh * c) },
    { x: b.x + (hw * c - hh * s), y: b.y + (hw * s + hh * c) },
    { x: b.x + (-hw * c - hh * s), y: b.y + (-hw * s + hh * c) },
  ];
}

function projectBox(corners, ax, ay) {
  let min = Infinity;
  let max = -Infinity;
  for (const p of corners) {
    const d = p.x * ax + p.y * ay;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return { min, max };
}

// A collision is {a, b, nx, ny, points: [{px, py, pen}]} — normal from a to b,
// one point per contact patch (two for a box face resting on a box face: a
// single corner point would let a stack pivot and gain energy).
function collide(a, b) {
  if (a.shape === 'circle' && b.shape === 'circle') return collideCircleCircle(a, b);
  if (a.shape === 'circle' && b.shape === 'box') {
    const c = collideCircleBox(b, a);
    if (c) { c.nx = -c.nx; c.ny = -c.ny; const t = c.a; c.a = c.b; c.b = t; }
    return c;
  }
  if (a.shape === 'box' && b.shape === 'circle') return collideCircleBox(a, b);
  return collideBoxBox(a, b);
}

function collideCircleCircle(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const rr = a.r + b.r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr || d2 === 0) return null;
  const d = Math.sqrt(d2);
  const nx = dx / d;
  const ny = dy / d;
  return { a, b, nx, ny, points: [{ px: a.x + nx * a.r, py: a.y + ny * a.r, pen: rr - d }] };
}

function collideCircleBox(box, circle) {
  const c = Math.cos(-box.angle);
  const s = Math.sin(-box.angle);
  const dx = circle.x - box.x;
  const dy = circle.y - box.y;
  const lx = dx * c - dy * s;
  const ly = dx * s + dy * c;
  const hw = box.w / 2;
  const hh = box.h / 2;
  const cx = Math.max(-hw, Math.min(hw, lx));
  const cy = Math.max(-hh, Math.min(hh, ly));
  let nx;
  let ny;
  let pen;
  let px;
  let py;
  if (cx === lx && cy === ly) {
    // Circle centre inside the box: push out along the smallest axis.
    const ox = hw - Math.abs(lx);
    const oy = hh - Math.abs(ly);
    const wc0 = Math.cos(box.angle);
    const ws0 = Math.sin(box.angle);
    if (ox < oy) {
      nx = lx >= 0 ? 1 : -1;
      ny = 0;
      pen = ox + circle.r;
      px = box.x + nx * hw * wc0;
      py = box.y + nx * hw * ws0;
    } else {
      nx = 0;
      ny = ly >= 0 ? 1 : -1;
      pen = oy + circle.r;
      px = box.x - ny * hh * ws0;
      py = box.y + ny * hh * wc0;
    }
    const rnx = nx * wc0 - ny * ws0;
    const rny = nx * ws0 + ny * wc0;
    return { a: box, b: circle, nx: rnx, ny: rny, points: [{ px, py, pen }] };
  }
  const ddx = lx - cx;
  const ddy = ly - cy;
  const d2 = ddx * ddx + ddy * ddy;
  if (d2 >= circle.r * circle.r) return null;
  const d = Math.sqrt(d2);
  const lNx = ddx / d;
  const lNy = ddy / d;
  const wc = Math.cos(box.angle);
  const ws = Math.sin(box.angle);
  nx = lNx * wc - lNy * ws;
  ny = lNx * ws + lNy * wc;
  px = box.x + (cx * wc - cy * ws);
  py = box.y + (cx * ws + cy * wc);
  pen = circle.r - d;
  return { a: box, b: circle, nx, ny, points: [{ px, py, pen }] };
}

function vertexInsideBox(p, box) {
  const c = Math.cos(-box.angle);
  const s = Math.sin(-box.angle);
  const lx = (p.x - box.x) * c - (p.y - box.y) * s;
  const ly = (p.x - box.x) * s + (p.y - box.y) * c;
  return Math.abs(lx) <= box.w / 2 + 0.5 && Math.abs(ly) <= box.h / 2 + 0.5;
}

function collideBoxBox(a, b) {
  const ca = bodyCorners(a);
  const cb = bodyCorners(b);
  const axes = [];
  for (const ang of [a.angle, a.angle + Math.PI / 2, b.angle, b.angle + Math.PI / 2]) {
    axes.push({ x: Math.cos(ang), y: Math.sin(ang) });
  }
  let bestPen = Infinity;
  let bestAxis = null;
  for (const ax of axes) {
    const pa = projectBox(ca, ax.x, ax.y);
    const pb = projectBox(cb, ax.x, ax.y);
    const overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
    if (overlap <= 0) return null;
    if (overlap < bestPen) {
      bestPen = overlap;
      bestAxis = ax;
    }
  }
  // Normal must point from a to b.
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (dx * bestAxis.x + dy * bestAxis.y < 0) {
    bestAxis = { x: -bestAxis.x, y: -bestAxis.y };
  }
  const nx = bestAxis.x;
  const ny = bestAxis.y;
  // Contact points: the deepest vertices of each box inside the other,
  // at most two — a face resting on a face needs two points to stay put.
  const minB = Math.min(...cb.map((p) => p.x * nx + p.y * ny));
  const maxA = Math.max(...ca.map((p) => p.x * nx + p.y * ny));
  const pts = [];
  for (const p of ca) {
    if (vertexInsideBox(p, b)) pts.push({ px: p.x, py: p.y, pen: p.x * nx + p.y * ny - minB });
  }
  for (const p of cb) {
    if (vertexInsideBox(p, a)) pts.push({ px: p.x, py: p.y, pen: maxA - (p.x * nx + p.y * ny) });
  }
  pts.sort((p, q) => q.pen - p.pen);
  const points = pts.slice(0, 2);
  if (points.length === 0) {
    points.push({ px: (a.x + b.x) / 2, py: (a.y + b.y) / 2, pen: bestPen });
  }
  return { a, b, nx, ny, points };
}

function applyImpulse(c, dt) {
  const { a, b } = c;
  const rxA = c.px - a.x;
  const ryA = c.py - a.y;
  const rxB = c.px - b.x;
  const ryB = c.py - b.y;
  const vxA = a.vx - a.av * ryA;
  const vyA = a.vy + a.av * rxA;
  const vxB = b.vx - b.av * ryB;
  const vyB = b.vy + b.av * rxB;
  const rvx = vxB - vxA;
  const rvy = vyB - vyA;
  const vn = rvx * c.nx + rvy * c.ny;
  const rnA = rxA * c.ny - ryA * c.nx;
  const rnB = rxB * c.ny - ryB * c.nx;
  const kn = a.invMass + b.invMass + a.invInertia * rnA * rnA + b.invInertia * rnB * rnB;
  if (kn === 0) return 0;
  // Baumgarte bias keeps stacks from sinking; slop avoids jitter.
  const slop = 0.5;
  const beta = 0.2;
  const bias = (beta / dt) * Math.min(20, Math.max(0, c.pen - slop));
  const rest = vn < -60 ? Math.max(a.rest, b.rest) : 0;
  let jn = (-vn + bias - rest * Math.max(0, -vn)) / kn;
  // Restitution handled as a bounce only when closing fast; bias already covers rest.
  if (vn < -60) jn = (-vn * (1 + rest)) / kn + bias / kn;
  // An impulse may only push bodies apart, never pull them together.
  if (jn < 0) jn = 0;
  const jnx = jn * c.nx;
  const jny = jn * c.ny;
  a.vx -= jnx * a.invMass;
  a.vy -= jny * a.invMass;
  a.av -= a.invInertia * (rxA * jny - ryA * jnx);
  b.vx += jnx * b.invMass;
  b.vy += jny * b.invMass;
  b.av += b.invInertia * (rxB * jny - ryB * jnx);
  // Friction.
  const tx = -c.ny;
  const ty = c.nx;
  const vt = rvx * tx + rvy * ty;
  const rtA = rxA * ty - ryA * tx;
  const rtB = rxB * ty - ryB * tx;
  const kt = a.invMass + b.invMass + a.invInertia * rtA * rtA + b.invInertia * rtB * rtB;
  if (kt === 0) return Math.abs(jn);
  const mu = Math.sqrt(a.fric * b.fric);
  let jt = -vt / kt;
  const maxF = mu * Math.abs(jn);
  jt = Math.max(-maxF, Math.min(maxF, jt));
  const jtx = jt * tx;
  const jty = jt * ty;
  a.vx -= jtx * a.invMass;
  a.vy -= jty * a.invMass;
  a.av -= a.invInertia * (rxA * jty - ryA * jtx);
  b.vx += jtx * b.invMass;
  b.vy += jty * b.invMass;
  b.av += b.invInertia * (rxB * jty - ryB * jtx);
  return Math.abs(jn);
}

function anchorPoint(anchor) {
  if (anchor.body) {
    const c = Math.cos(anchor.body.angle);
    const s = Math.sin(anchor.body.angle);
    return {
      x: anchor.body.x + anchor.lx * c - anchor.ly * s,
      y: anchor.body.y + anchor.lx * s + anchor.ly * c,
    };
  }
  return { x: anchor.x, y: anchor.y };
}

// A rope is a verlet chain whose ends are pinned to world points or body points.
export function makeRope(a, b, segments) {
  const pa = anchorPoint(a);
  const pb = anchorPoint(b);
  const pts = [];
  const n = Math.max(3, segments ?? 10);
  for (let i = 0; i <= n; i += 1) {
    const t = i / n;
    pts.push({
      x: pa.x + (pb.x - pa.x) * t,
      y: pa.y + (pb.y - pa.y) * t,
      px: pa.x + (pb.x - pa.x) * t,
      py: pa.y + (pb.y - pa.y) * t,
    });
  }
  const dx = (pb.x - pa.x) / n;
  const dy = (pb.y - pa.y) / n;
  return { a, b, pts, segLen: Math.hypot(dx, dy) };
}

function stepRope(world, rope, dt) {
  const g = CFG.gravity;
  const pa = anchorPoint(rope.a);
  const pb = anchorPoint(rope.b);
  for (const p of rope.pts) {
    const vx = (p.x - p.px) * 0.995;
    const vy = (p.y - p.py) * 0.995;
    p.px = p.x;
    p.py = p.y;
    p.x += vx;
    p.y += vy + g * dt * dt;
  }
  rope.pts[0].x = pa.x;
  rope.pts[0].y = pa.y;
  rope.pts[0].px = pa.x;
  rope.pts[0].py = pa.y;
  const last = rope.pts[rope.pts.length - 1];
  last.x = pb.x;
  last.y = pb.y;
  last.px = pb.x;
  last.py = pb.y;
  for (let k = 0; k < 8; k += 1) {
    for (let i = 0; i < rope.pts.length - 1; i += 1) {
      const p1 = rope.pts[i];
      const p2 = rope.pts[i + 1];
      let dx = p2.x - p1.x;
      let dy = p2.y - p1.y;
      const d = Math.hypot(dx, dy) || 0.0001;
      const diff = (d - rope.segLen) / d;
      const w1 = i === 0 ? 0 : 0.5;
      const w2 = i === rope.pts.length - 2 ? 0 : 0.5;
      const s = w1 + w2 || 1;
      dx *= diff;
      dy *= diff;
      p1.x += dx * (w1 / s);
      p1.y += dy * (w1 / s);
      p2.x -= dx * (w2 / s);
      p2.y -= dy * (w2 / s);
    }
    rope.pts[0].x = pa.x;
    rope.pts[0].y = pa.y;
    last.x = pb.x;
    last.y = pb.y;
  }
}

// Step the world by dt seconds. Returns impact events for particles/sound.
export function stepWorld(world, dt) {
  const events = [];
  const all = [...world.statics, ...world.bodies];
  for (const b of world.bodies) {
    b.vy += CFG.gravity * dt;
    // Gentle air drag so chaos settles instead of jittering forever.
    b.vx *= 0.9995;
    b.vy *= 0.9995;
    b.av *= 0.998;
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > CFG.maxSpeed) {
      b.vx *= CFG.maxSpeed / sp;
      b.vy *= CFG.maxSpeed / sp;
    }
    if (b.av > 12) b.av = 12;
    if (b.av < -12) b.av = -12;
  }
  // Broad phase: every pair (small scene, fine).
  world.contacts = [];
  for (let i = 0; i < all.length; i += 1) {
    for (let j = i + 1; j < all.length; j += 1) {
      const a = all[i];
      const b = all[j];
      if (a.invMass === 0 && b.invMass === 0) continue;
      // Cheap AABB reject.
      const ra = a.shape === 'circle' ? a.r : Math.hypot(a.w, a.h) / 2;
      const rb = b.shape === 'circle' ? b.r : Math.hypot(b.w, b.h) / 2;
      if (Math.abs(a.x - b.x) > ra + rb || Math.abs(a.y - b.y) > ra + rb) continue;
      const col = collide(a, b);
      if (col) {
        for (const pt of col.points) {
          world.contacts.push({
            a: col.a, b: col.b, nx: col.nx, ny: col.ny,
            px: pt.px, py: pt.py, pen: pt.pen,
          });
        }
      }
    }
  }
  for (let k = 0; k < CFG.iterations; k += 1) {
    for (const c of world.contacts) applyImpulse(c, dt);
  }
  // Positional correction + impact events (once, after solving).
  for (const c of world.contacts) {
    const totalInv = c.a.invMass + c.b.invMass;
    if (totalInv === 0 || c.pen <= 0.5) continue;
    const corr = (Math.max(0, c.pen - 0.5) / totalInv) * 0.4;
    c.a.x -= c.nx * corr * c.a.invMass;
    c.a.y -= c.ny * corr * c.a.invMass;
    c.b.x += c.nx * corr * c.b.invMass;
    c.b.y += c.ny * corr * c.b.invMass;
  }
  for (const c of world.contacts) {
    const rvx = c.b.vx - c.a.vx;
    const rvy = c.b.vy - c.a.vy;
    const vn = -(rvx * c.nx + rvy * c.ny);
    if (vn > 140) {
      events.push({ x: c.px, y: c.py, strength: Math.min(1, vn / 900), nx: c.nx, ny: c.ny });
    }
  }
  for (const b of world.bodies) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.angle += b.av * dt;
    // Resting bodies that are barely moving fall asleep to keep stacks stable.
    // A body is supported when a contact's normal points from the body below
    // toward it (up) — for c.b that is ny < -0.6, for c.a it is ny > 0.6.
    const supported = world.contacts.some(
      (c) => (c.a === b && c.ny > 0.6) || (c.b === b && c.ny < -0.6),
    );
    const speed = Math.hypot(b.vx, b.vy);
    if (supported && speed < 25 && Math.abs(b.av) < 0.2) {
      // Bleed off the tiny oscillation energy of a resting stack so it
      // settles instead of slowly leaning over.
      b.vx *= 0.85;
      b.vy *= 0.85;
      b.av *= 0.85;
      b.restTimer += 1;
      if (b.restTimer > 20 && speed < 6) {
        b.vx = 0;
        b.vy = 0;
        b.av = 0;
      }
    } else {
      b.restTimer = 0;
    }
    // Safety net: nothing leaves the world.
    if (b.y > CFG.H + 200) {
      b.y = 120;
      b.x = 120 + ((b.id * 97) % 900);
      b.vx = 0;
      b.vy = 0;
      b.av = 0;
    }
  }
  for (const rope of world.ropes) stepRope(world, rope, dt);
  world.time += dt;
  return events;
}

export function bodyAt(world, x, y) {
  for (let i = world.bodies.length - 1; i >= 0; i -= 1) {
    const b = world.bodies[i];
    if (b.shape === 'circle') {
      if (Math.hypot(x - b.x, y - b.y) <= b.r) return b;
    } else {
      const c = Math.cos(-b.angle);
      const s = Math.sin(-b.angle);
      const dx = x - b.x;
      const dy = y - b.y;
      const lx = dx * c - dy * s;
      const ly = dx * s + dy * c;
      if (Math.abs(lx) <= b.w / 2 && Math.abs(ly) <= b.h / 2) return b;
    }
  }
  return null;
}

// Local point of a body under a world point (for rope anchors).
export function localPoint(body, x, y) {
  const c = Math.cos(-body.angle);
  const s = Math.sin(-body.angle);
  const dx = x - body.x;
  const dy = y - body.y;
  return { lx: dx * c - dy * s, ly: dx * s + dy * c };
}
