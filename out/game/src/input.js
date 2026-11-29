// input.js — one job: mouse + keyboard controls and the toolbar.
// Turns raw events into game actions: select tool, drag-to-place, grab a body,
// rope endpoints, rotate the ghost, delete, restart.
import { CFG, TOOLS } from './config.js';
import { bodyAt, localPoint } from './physics.js';

// Toolbar geometry, shared with render.js.
export function toolbarRects() {
  const rects = [];
  const w = 118;
  const gap = 8;
  const total = TOOLS.length * w + (TOOLS.length - 1) * gap;
  let x = (CFG.W - total) / 2;
  for (const tool of TOOLS) {
    rects.push({ id: tool.id, label: tool.label, key: tool.key, hint: tool.hint, x, y: CFG.toolbarY, w, h: CFG.toolbarH });
    x += w + gap;
  }
  return rects;
}

export function makeInput(game) {
  const input = {
    mouse: { x: CFG.W / 2, y: 300, down: false },
    tool: 'box',
    ghostAngle: 0,
    ropeStart: null,
    grabbed: null,
    grabOffset: { x: 0, y: 0 },
    placing: false,
    placeStart: null,
    hoverBody: null,
  };

  function canvasPos(e) {
    const rect = game.canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * CFG.W,
      y: ((e.clientY - rect.top) / rect.height) * CFG.H,
    };
  }

  function toolAt(x, y) {
    for (const r of toolbarRects()) {
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return r.id;
    }
    return null;
  }

  function inPlayArea(x, y) {
    return y > CFG.toolbarY + CFG.toolbarH + 4 && y < CFG.H;
  }

  function spawnAt(x, y) {
    const g = game;
    if (input.tool === 'box') g.spawn('box', x, y, input.ghostAngle);
    else if (input.tool === 'ball') g.spawn('ball', x, y, 0);
    else if (input.tool === 'plank') g.spawn('plank', x, y, input.ghostAngle);
    else if (input.tool === 'wheel') g.spawn('wheel', x, y, 0);
  }

  function onMouseDown(e) {
    game.audio.ensure();
    const p = canvasPos(e);
    input.mouse.x = p.x;
    input.mouse.y = p.y;
    input.mouse.down = true;
    if (game.state !== 'playing') {
      game.start();
      return;
    }
    const tool = toolAt(p.x, p.y);
    if (tool) {
      input.tool = tool;
      input.ropeStart = null;
      game.audio.click();
      return;
    }
    if (!inPlayArea(p.x, p.y)) return;
    if (input.tool === 'delete') {
      const b = bodyAt(game.world, p.x, p.y);
      if (b) game.deleteBody(b);
      return;
    }
    if (input.tool === 'rope') {
      if (!input.ropeStart) {
        input.ropeStart = { x: p.x, y: p.y };
        game.audio.click();
      } else {
        game.spawnRope(input.ropeStart.x, input.ropeStart.y, p.x, p.y);
        input.ropeStart = null;
      }
      return;
    }
    // Grab an existing body to drag it, otherwise start drag-to-place.
    const hit = bodyAt(game.world, p.x, p.y);
    if (hit) {
      input.grabbed = hit;
      input.grabOffset.x = hit.x - p.x;
      input.grabOffset.y = hit.y - p.y;
      hit.vx = 0;
      hit.vy = 0;
      hit.av = 0;
    } else {
      input.placing = true;
      input.placeStart = { x: p.x, y: p.y };
    }
  }

  function onMouseMove(e) {
    const p = canvasPos(e);
    input.mouse.x = p.x;
    input.mouse.y = p.y;
    input.hoverBody = game.state === 'playing' && inPlayArea(p.x, p.y)
      ? bodyAt(game.world, p.x, p.y)
      : null;
    if (input.grabbed) {
      const b = input.grabbed;
      const tx = p.x + input.grabOffset.x;
      const ty = p.y + input.grabOffset.y;
      // Drag kinematically: strong spring toward the cursor.
      b.vx = (tx - b.x) * 14;
      b.vy = (ty - b.y) * 14;
      b.av *= 0.9;
    }
  }

  function onMouseUp(e) {
    const p = canvasPos(e);
    input.mouse.down = false;
    if (input.grabbed) {
      input.grabbed = null;
      return;
    }
    if (input.placing) {
      input.placing = false;
      if (inPlayArea(p.x, p.y)) spawnAt(p.x, p.y);
      input.placeStart = null;
    }
  }

  function onWheel(e) {
    e.preventDefault();
    input.ghostAngle += (e.deltaY > 0 ? 1 : -1) * (Math.PI / 12);
  }

  function onKeyDown(e) {
    if (e.key === 'r' || e.key === 'R') {
      game.restart();
      return;
    }
    if (game.state !== 'playing') {
      if (e.key === 'Enter' || e.key === ' ') game.start();
      return;
    }
    if (e.key === 'q' || e.key === 'Q') input.ghostAngle -= Math.PI / 12;
    else if (e.key === 'e' || e.key === 'E') input.ghostAngle += Math.PI / 12;
    else if (e.key === ' ') { e.preventDefault(); game.togglePause(); }
    else if (e.key === 'Escape') { input.tool = 'box'; input.ropeStart = null; }
    else if (e.key === 'Delete' || e.key === 'Backspace') {
      const b = input.hoverBody;
      if (b) game.deleteBody(b);
    } else {
      for (const t of TOOLS) {
        if (e.key === t.key) { input.tool = t.id; input.ropeStart = null; game.audio.click(); }
      }
    }
  }

  game.canvas.addEventListener('mousedown', onMouseDown);
  game.canvas.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseup', onMouseUp);
  game.canvas.addEventListener('wheel', onWheel, { passive: false });
  game.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('keydown', onKeyDown);
  // Right-click deletes a part, like the Delete tool.
  game.canvas.addEventListener('mousedown', (e) => {
    if (e.button !== 2) return;
    const p = canvasPos(e);
    const b = bodyAt(game.world, p.x, p.y);
    if (b && game.state === 'playing') game.deleteBody(b);
  });

  input.localPoint = localPoint;
  return input;
}
