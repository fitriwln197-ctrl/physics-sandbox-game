// render.js — one job: draw everything on the canvas.
// Sky, wooden platforms, textured materials (wood grain, metal rivets, rubber
// tread), ropes, dust particles, HUD, toolbar, title screen and GOAL! banner.
// All art is drawn in code; no image files, no network.
import { CFG, GOALS, TOOLS } from './config.js';
import { MATERIALS } from './parts.js';
import { toolbarRects } from './input.js';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawWood(ctx, x, y, w, h, mat, seed) {
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, mat.light);
  g.addColorStop(0.5, mat.fill);
  g.addColorStop(1, mat.dark);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  // Grain lines, seeded so a part keeps its own grain.
  ctx.strokeStyle = 'rgba(90, 55, 20, 0.35)';
  ctx.lineWidth = 1.5;
  const lines = Math.max(2, Math.floor(h / 12));
  for (let i = 0; i < lines; i += 1) {
    const gy = y + ((seed * 37 + i * 53) % 100) / 100 * h;
    const wob = Math.sin((seed + i) * 12.3) * 3;
    ctx.beginPath();
    ctx.moveTo(x + 3, gy + wob);
    ctx.bezierCurveTo(x + w * 0.3, gy - wob, x + w * 0.7, gy + wob, x + w - 3, gy - wob);
    ctx.stroke();
  }
  ctx.strokeStyle = mat.dark;
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
}

function drawMetal(ctx, x, y, w, h, mat) {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, mat.light);
  g.addColorStop(0.5, mat.fill);
  g.addColorStop(1, mat.dark);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = mat.dark;
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
  // Rivets in the corners.
  ctx.fillStyle = mat.dark;
  for (const [rx, ry] of [[x + 8, y + 8], [x + w - 8, y + 8], [x + 8, y + h - 8], [x + w - 8, y + h - 8]]) {
    ctx.beginPath();
    ctx.arc(rx, ry, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBody(ctx, b) {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);
  const mat = MATERIALS[b.material] ?? MATERIALS.wood;
  if (b.shape === 'circle') {
    const r = b.r;
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.2, 0, 0, r);
    g.addColorStop(0, mat.light);
    g.addColorStop(0.6, mat.fill);
    g.addColorStop(1, mat.dark);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = mat.dark;
    ctx.lineWidth = 2;
    ctx.stroke();
    if (b.kind === 'wheel') {
      // Hub + spokes so rolling reads on screen.
      ctx.fillStyle = '#e8e2d4';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#5a4632';
      ctx.lineWidth = 3;
      for (let i = 0; i < 4; i += 1) {
        const a = (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95);
        ctx.stroke();
      }
      ctx.fillStyle = '#5a4632';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.12, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Ball: a seam stripe that shows spin.
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, 0.3, Math.PI - 0.3);
      ctx.stroke();
    }
  } else {
    const x = -b.w / 2;
    const y = -b.h / 2;
    if (b.material === 'metal') drawMetal(ctx, x, y, b.w, b.h, mat);
    else drawWood(ctx, x, y, b.w, b.h, mat, b.id);
    if (b.isTarget) {
      // Red target rings on the block to knock down.
      ctx.strokeStyle = '#e63946';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, Math.min(b.w, b.h) * 0.32, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#e63946';
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawRope(ctx, rope) {
  ctx.strokeStyle = '#8a6a3b';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(rope.pts[0].x, rope.pts[0].y);
  for (let i = 1; i < rope.pts.length; i += 1) ctx.lineTo(rope.pts[i].x, rope.pts[i].y);
  ctx.stroke();
  ctx.fillStyle = '#5a4632';
  for (const p of [rope.pts[0], rope.pts[rope.pts.length - 1]]) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBackground(ctx, time) {
  const sky = ctx.createLinearGradient(0, 0, 0, CFG.H);
  sky.addColorStop(0, '#7ec8e3');
  sky.addColorStop(0.55, '#bfe6f2');
  sky.addColorStop(1, '#f6e8c8');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, CFG.W, CFG.H);
  // Sun.
  ctx.fillStyle = '#ffd76a';
  ctx.beginPath();
  ctx.arc(1120, 110, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 215, 106, 0.35)';
  ctx.beginPath();
  ctx.arc(1120, 110, 58, 0, Math.PI * 2);
  ctx.fill();
  // Drifting clouds.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (let i = 0; i < 4; i += 1) {
    const cx = ((i * 340 + time * 12) % (CFG.W + 260)) - 130;
    const cy = 70 + i * 36;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 62, 20, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 40, cy + 6, 44, 16, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Distant hills.
  ctx.fillStyle = '#a8d5a2';
  ctx.beginPath();
  ctx.moveTo(0, CFG.floorTop);
  ctx.quadraticCurveTo(320, 520, 640, CFG.floorTop);
  ctx.quadraticCurveTo(960, 540, CFG.W, CFG.floorTop);
  ctx.lineTo(CFG.W, CFG.H);
  ctx.lineTo(0, CFG.H);
  ctx.closePath();
  ctx.fill();
}

function drawScenery(ctx) {
  // Floor: grass top + dirt below.
  ctx.fillStyle = '#7fb069';
  ctx.fillRect(0, CFG.floorTop, CFG.W, 14);
  const dirt = ctx.createLinearGradient(0, CFG.floorTop + 14, 0, CFG.H);
  dirt.addColorStop(0, '#8a5c2e');
  dirt.addColorStop(1, '#6b4423');
  ctx.fillStyle = dirt;
  ctx.fillRect(0, CFG.floorTop + 14, CFG.W, CFG.H - CFG.floorTop - 14);
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  for (let i = 0; i < 40; i += 1) {
    const x = (i * 173) % CFG.W;
    ctx.fillRect(x, CFG.floorTop + 22 + ((i * 47) % 30), 5, 4);
  }
  // Platforms: thick wooden planks on posts, with the gap between them.
  for (const p of CFG.platforms) {
    ctx.fillStyle = '#6b4423';
    ctx.fillRect(p.x + 18, p.top + 30, 16, CFG.floorTop - p.top - 30);
    ctx.fillRect(p.x + p.w - 34, p.top + 30, 16, CFG.floorTop - p.top - 30);
    drawWood(ctx, p.x, p.top, p.w, 30, MATERIALS.wood, p.x);
    // Gap marker: a small flag on each platform edge.
    ctx.fillStyle = '#e63946';
    ctx.fillRect(p.x + p.w - 4, p.top - 34, 3, 34);
    ctx.beginPath();
    ctx.moveTo(p.x + p.w - 1, p.top - 34);
    ctx.lineTo(p.x + p.w + 22, p.top - 27);
    ctx.lineTo(p.x + p.w - 1, p.top - 20);
    ctx.closePath();
    ctx.fill();
  }
  // "GAP" label under the gap.
  ctx.fillStyle = 'rgba(60,40,20,0.75)';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('G A P  —  bridge it!', (CFG.gap.left + CFG.gap.right) / 2, CFG.floorTop - 8);
}

function drawGhost(ctx, game) {
  const input = game.input;
  if (game.state !== 'playing' || input.grabbed || input.tool === 'delete') return;
  const { x, y } = input.mouse;
  if (y < CFG.toolbarY + CFG.toolbarH + 4) return;
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.translate(x, y);
  if (input.tool === 'rope') {
    if (input.ropeStart) {
      ctx.strokeStyle = '#8a6a3b';
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(input.ropeStart.x - x, input.ropeStart.y - y);
      ctx.lineTo(0, 0);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.fillStyle = '#8a6a3b';
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }
  ctx.rotate(input.ghostAngle);
  const mat = MATERIALS[input.tool === 'ball' || input.tool === 'wheel' ? 'rubber' : 'wood'];
  if (input.tool === 'ball' || input.tool === 'wheel') {
    ctx.fillStyle = mat.fill;
    ctx.beginPath();
    ctx.arc(0, 0, input.tool === 'ball' ? CFG.ballR : CFG.wheelR, 0, Math.PI * 2);
    ctx.fill();
  } else if (input.tool === 'plank') {
    ctx.fillStyle = mat.fill;
    ctx.fillRect(-CFG.plankW / 2, -CFG.plankH / 2, CFG.plankW, CFG.plankH);
  } else {
    ctx.fillStyle = mat.fill;
    ctx.fillRect(-CFG.boxSize / 2, -CFG.boxSize / 2, CFG.boxSize, CFG.boxSize);
  }
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 4]);
  ctx.strokeRect(-40, -40, 80, 80);
  ctx.restore();
}

function drawParticles(ctx, particles) {
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * (p.life / p.maxLife) + 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawHud(ctx, game) {
  ctx.fillStyle = '#2b2118';
  ctx.fillRect(0, 0, CFG.W, CFG.hudH);
  ctx.fillStyle = '#ffd76a';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('TumbleWorks', 16, 27);
  ctx.fillStyle = '#f5efe4';
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText(`Score  ${game.score}`, 220, 26);
  ctx.fillText(`Parts  ${game.world.bodies.length}`, 350, 26);
  // Goal checklist.
  let gx = 470;
  for (const g of GOALS) {
    const done = game.goalsDone[g.id];
    ctx.fillStyle = done ? '#8dff9e' : '#f5efe4';
    ctx.fillText(`${done ? '✓' : '○'} ${g.label}`, gx, 26);
    gx += ctx.measureText(`${done ? '✓' : '○'} ${g.label}`).width + 26;
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = '#cbb89a';
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillText('R restart · Q/E rotate · drag parts · right-click delete', CFG.W - 16, 25);
  ctx.textAlign = 'left';
}

function drawToolbar(ctx, game) {
  ctx.fillStyle = 'rgba(43,33,24,0.92)';
  roundRect(ctx, 8, CFG.toolbarY - 4, CFG.W - 16, CFG.toolbarH + 8, 10);
  ctx.fill();
  for (const r of toolbarRects()) {
    const selected = game.input.tool === r.id;
    ctx.fillStyle = selected ? '#ffd76a' : '#4a3a28';
    roundRect(ctx, r.x, r.y, r.w, r.h, 8);
    ctx.fill();
    if (selected) {
      ctx.strokeStyle = '#fff3d6';
      ctx.lineWidth = 2;
      roundRect(ctx, r.x, r.y, r.w, r.h, 8);
      ctx.stroke();
    }
    ctx.fillStyle = selected ? '#2b2118' : '#f5efe4';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(r.label, r.x + r.w / 2, r.y + 20);
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillStyle = selected ? '#5a4632' : '#cbb89a';
    ctx.fillText(`[${r.key}] ${r.hint}`, r.x + r.w / 2, r.y + 36);
  }
  ctx.textAlign = 'left';
}

function drawGoalBanner(ctx, game) {
  if (!game.banner) return;
  const t = game.banner.age / game.banner.ttl;
  const alpha = t < 0.15 ? t / 0.15 : t > 0.75 ? (1 - t) / 0.25 : 1;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const bw = 620;
  const bh = 92;
  const bx = (CFG.W - bw) / 2;
  const by = 190;
  ctx.fillStyle = '#2b2118';
  roundRect(ctx, bx, by, bw, bh, 16);
  ctx.fill();
  ctx.strokeStyle = '#ffd76a';
  ctx.lineWidth = 4;
  roundRect(ctx, bx, by, bw, bh, 16);
  ctx.stroke();
  ctx.fillStyle = '#ffd76a';
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('GOAL!', CFG.W / 2, by + 52);
  ctx.fillStyle = '#f5efe4';
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText(`${game.banner.text}   +${CFG.goalScore}`, CFG.W / 2, by + 80);
  ctx.restore();
  ctx.textAlign = 'left';
}

function drawTitle(ctx, game) {
  ctx.fillStyle = 'rgba(20, 14, 8, 0.55)';
  ctx.fillRect(0, 0, CFG.W, CFG.H);
  ctx.fillStyle = '#ffd76a';
  ctx.font = 'bold 84px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('TumbleWorks', CFG.W / 2, 250);
  ctx.fillStyle = '#ffffff';
  ctx.font = '28px system-ui, sans-serif';
  ctx.fillText('a physics sandbox — build it, break it, build it better', CFG.W / 2, 300);
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillStyle = '#f5efe4';
  ctx.fillText('Pick a part from the toolbar, drag to place it, watch it tumble.', CFG.W / 2, 360);
  ctx.fillText('Goals: tower 5 high · bridge the gap · knock the target down', CFG.W / 2, 392);
  ctx.fillStyle = '#ffd76a';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText('Click or press Enter to play', CFG.W / 2, 470);
  ctx.textAlign = 'left';
}

export function render(game) {
  const ctx = game.ctx;
  drawBackground(ctx, game.world.time);
  drawScenery(ctx);
  for (const rope of game.world.ropes) drawRope(ctx, rope);
  for (const b of game.world.bodies) drawBody(ctx, b);
  drawParticles(ctx, game.particles);
  drawGhost(ctx, game);
  drawHud(ctx, game);
  drawToolbar(ctx, game);
  drawGoalBanner(ctx, game);
  if (game.state === 'title') drawTitle(ctx, game);
  if (game.paused) {
    ctx.fillStyle = 'rgba(20,14,8,0.5)';
    ctx.fillRect(0, 0, CFG.W, CFG.H);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Paused — Space to resume', CFG.W / 2, CFG.H / 2);
    ctx.textAlign = 'left';
  }
}
