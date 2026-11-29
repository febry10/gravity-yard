// render.js — draws the yard: dusk sky, textured ground, parts with material
// weight, force effects (dust, sparks, strain glow) and the placement ghost.

import { MATERIALS, partCenter } from './parts.js';

export function drawBackground(ctx, W, H, time, wind) {
  // dusk sky
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#1b2440');
  sky.addColorStop(0.55, '#3a2f4d');
  sky.addColorStop(0.8, '#6b4636');
  sky.addColorStop(1, '#2a1f2e');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  // low sun
  const sunX = W * 0.82, sunY = H * 0.2;
  const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 150);
  glow.addColorStop(0, 'rgba(255, 190, 90, 0.9)');
  glow.addColorStop(0.4, 'rgba(255, 150, 70, 0.35)');
  glow.addColorStop(1, 'rgba(255, 150, 70, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 150, sunY - 150, 300, 300);
  ctx.fillStyle = '#ffcf7a';
  ctx.beginPath(); ctx.arc(sunX, sunY, 34, 0, Math.PI * 2); ctx.fill();
  // distant crane silhouettes — faint, far behind the playfield
  ctx.strokeStyle = 'rgba(16, 20, 34, 0.4)';
  ctx.lineWidth = 4;
  drawCrane(ctx, W * 0.12, H - 70, 110, 0.9);
  drawCrane(ctx, W * 0.38, H - 70, 130, 1.05);
  drawCrane(ctx, W * 0.94, H - 70, 100, 0.8);
  // drifting clouds, pushed by the wind
  ctx.fillStyle = 'rgba(220, 200, 220, 0.10)';
  for (let i = 0; i < 4; i++) {
    const cx = ((i * 317 + time * 12 * (1 + wind)) % (W + 260)) - 130;
    const cy = 60 + i * 42;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 90, 18, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 50, cy + 8, 60, 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // stars
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  for (let i = 0; i < 40; i++) {
    const sx = (i * 173) % W, sy = (i * 97) % (H * 0.3);
    ctx.fillRect(sx, sy, 2, 2);
  }
}

function drawCrane(ctx, x, groundY, h, scale) {
  const top = groundY - h * scale;
  ctx.beginPath();
  ctx.moveTo(x, groundY); ctx.lineTo(x, top);
  ctx.moveTo(x, top); ctx.lineTo(x + 90 * scale, top + 18 * scale);
  ctx.moveTo(x, top); ctx.lineTo(x - 46 * scale, top + 10 * scale);
  ctx.moveTo(x, top + 30 * scale); ctx.lineTo(x + 90 * scale, top + 18 * scale);
  ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 62 * scale, top + 18 * scale); ctx.lineTo(x + 62 * scale, top + 46 * scale); ctx.stroke();
  ctx.fillStyle = 'rgba(16, 20, 34, 0.4)';
  ctx.fillRect(x + 54 * scale, top + 46 * scale, 16, 12);
}

export function drawGround(ctx, world) {
  for (const seg of world.segments) {
    const dx = seg.x2 - seg.x1, dy = seg.y2 - seg.y1;
    const len = Math.hypot(dx, dy);
    const nx = -dy / (len || 1), ny = dx / (len || 1);
    // dirt body below the segment
    ctx.fillStyle = '#4a3826';
    ctx.beginPath();
    ctx.moveTo(seg.x1, seg.y1);
    ctx.lineTo(seg.x2, seg.y2);
    ctx.lineTo(seg.x2 + nx * 90, seg.y2 + ny * 90);
    ctx.lineTo(seg.x1 + nx * 90, seg.y1 + ny * 90);
    ctx.closePath(); ctx.fill();
    // grass / steel top edge
    ctx.strokeStyle = '#6f9e4f';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(seg.x1, seg.y1); ctx.lineTo(seg.x2, seg.y2); ctx.stroke();
    // hazard stripes on steep walls
    if (Math.abs(dy) > Math.abs(dx)) {
      ctx.strokeStyle = 'rgba(255, 179, 64, 0.7)';
      ctx.lineWidth = 3;
      for (let t = 0.15; t < 1; t += 0.2) {
        const x = seg.x1 + dx * t, y = seg.y1 + dy * t;
        ctx.beginPath(); ctx.moveTo(x - 8, y); ctx.lineTo(x + 8, y); ctx.stroke();
      }
    }
  }
}

function drawBeam(ctx, part, strained) {
  const mat = MATERIALS.wood;
  ctx.lineCap = 'round';
  // draw each intact span; a snapped span leaves a visible gap
  for (const span of part.spans || []) {
    if (span.c.broken) continue;
    const a = span.a, b = span.b;
    // shadow under the beam
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 13;
    ctx.beginPath(); ctx.moveTo(a.x + 2, a.y + 4); ctx.lineTo(b.x + 2, b.y + 4); ctx.stroke();
    // timber body
    ctx.strokeStyle = strained ? '#e07830' : mat.fill;
    ctx.lineWidth = 11;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    // wood grain
    ctx.strokeStyle = mat.edge;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(a.x, a.y - 2); ctx.lineTo(b.x, b.y - 2); ctx.stroke();
    if (strained) {
      // strain glow: the beam is about to snap
      ctx.strokeStyle = 'rgba(255, 120, 40, 0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }
  // bolts at joints
  ctx.fillStyle = '#3a2a12';
  for (const p of part.particles) { ctx.beginPath(); ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2); ctx.fill(); }
}

function drawCrate(ctx, part) {
  const p = part.particles;
  const mat = MATERIALS.crate;
  ctx.beginPath();
  ctx.moveTo(p[0].x, p[0].y); ctx.lineTo(p[1].x, p[1].y);
  ctx.lineTo(p[2].x, p[2].y); ctx.lineTo(p[3].x, p[3].y);
  ctx.closePath();
  ctx.fillStyle = mat.fill; ctx.fill();
  ctx.strokeStyle = mat.edge; ctx.lineWidth = 3; ctx.stroke();
  // cross brace + planks
  ctx.strokeStyle = 'rgba(122, 77, 22, 0.8)'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(p[0].x, p[0].y); ctx.lineTo(p[2].x, p[2].y);
  ctx.moveTo(p[1].x, p[1].y); ctx.lineTo(p[3].x, p[3].y);
  ctx.stroke();
}

function drawBall(ctx, part) {
  const p = part.particles[0];
  const r = part.radius;
  const g = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.35, r * 0.1, p.x, p.y, r);
  g.addColorStop(0, '#ff9a8a');
  g.addColorStop(0.6, '#d21f1f');
  g.addColorStop(1, '#7a0d0d');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#5d0808'; ctx.lineWidth = 2; ctx.stroke();
  if (p.star) {
    ctx.fillStyle = '#ffe08a';
    ctx.font = `bold ${Math.round(r * 1.1)}px sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('★', p.x, p.y + 1);
  }
}

function drawWheel(ctx, part, time) {
  const hub = part.hub;
  const r = part.radius;
  ctx.fillStyle = '#2b2f38';
  ctx.beginPath(); ctx.arc(hub.x, hub.y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#8a93a8'; ctx.lineWidth = 4; ctx.stroke();
  // tread marks
  ctx.strokeStyle = '#565e70'; ctx.lineWidth = 3;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + time * 0.5;
    ctx.beginPath();
    ctx.moveTo(hub.x + Math.cos(a) * (r - 7), hub.y + Math.sin(a) * (r - 7));
    ctx.lineTo(hub.x + Math.cos(a) * r, hub.y + Math.sin(a) * r);
    ctx.stroke();
  }
  // spokes + hub cap
  ctx.strokeStyle = '#c8ccd8'; ctx.lineWidth = 3;
  for (const rim of part.rim) {
    ctx.beginPath(); ctx.moveTo(hub.x, hub.y); ctx.lineTo(rim.x, rim.y); ctx.stroke();
  }
  ctx.fillStyle = '#ffb340';
  ctx.beginPath(); ctx.arc(hub.x, hub.y, 7, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#7a4d16'; ctx.lineWidth = 2; ctx.stroke();
}

function drawRope(ctx, part) {
  ctx.strokeStyle = MATERIALS.rope.fill;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  part.particles.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.stroke();
  ctx.fillStyle = MATERIALS.rope.edge;
  for (const p of part.particles) { ctx.beginPath(); ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2); ctx.fill(); }
}

function drawSpring(ctx, part) {
  const a = part.particles[0], b = part.particles[1];
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  ctx.strokeStyle = MATERIALS.spring.fill;
  ctx.lineWidth = 3;
  ctx.beginPath();
  const coils = 7;
  for (let i = 0; i <= coils * 2; i++) {
    const t = i / (coils * 2);
    const off = (i % 2 === 0 ? 0 : 9) * (i === 0 || i === coils * 2 ? 0 : 1);
    const x = a.x + dx * t + nx * off;
    const y = a.y + dy * t + ny * off;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.fillStyle = MATERIALS.spring.edge;
  for (const p of part.particles) { ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fill(); }
}

function drawTnt(ctx, part, time) {
  const p = part.particles;
  ctx.beginPath();
  ctx.moveTo(p[0].x, p[0].y); ctx.lineTo(p[1].x, p[1].y);
  ctx.lineTo(p[2].x, p[2].y); ctx.lineTo(p[3].x, p[3].y);
  ctx.closePath();
  const lit = part.fuse >= 0;
  ctx.fillStyle = lit && Math.floor(time * 12) % 2 === 0 ? '#ff5d3a' : MATERIALS.tnt.fill;
  ctx.fill();
  ctx.strokeStyle = MATERIALS.tnt.edge; ctx.lineWidth = 3; ctx.stroke();
  const c = partCenter(part);
  ctx.fillStyle = '#ffe08a';
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('✹', c.x, c.y);
  if (lit) {
    ctx.fillStyle = '#ffb340';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(part.fuse.toFixed(1), c.x, c.y - 24);
  }
}

function drawFan(ctx, part, time) {
  const p = part.particles[0];
  // blow cone
  const grad = ctx.createLinearGradient(p.x, p.y, p.x + Math.cos(part.angle) * 240, p.y + Math.sin(part.angle) * 240);
  grad.addColorStop(0, 'rgba(127, 212, 255, 0.30)');
  grad.addColorStop(1, 'rgba(127, 212, 255, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.arc(p.x, p.y, 240, part.angle - 0.35, part.angle + 0.35);
  ctx.closePath(); ctx.fill();
  // housing + spinning blades
  ctx.fillStyle = '#3a4358';
  ctx.beginPath(); ctx.arc(p.x, p.y, 18, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#8a93a8'; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = '#7fd4ff'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const a = time * 9 + (i / 3) * Math.PI * 2;
    ctx.beginPath(); ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + Math.cos(a) * 14, p.y + Math.sin(a) * 14); ctx.stroke();
  }
}

function drawFlag(ctx, part, time) {
  const p = part.particles[0];
  const wave = Math.sin(time * 4) * 4;
  ctx.strokeStyle = '#d8c08a'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(p.x, p.y + 46); ctx.lineTo(p.x, p.y - 34); ctx.stroke();
  ctx.fillStyle = '#ffc93c';
  ctx.beginPath();
  ctx.moveTo(p.x, p.y - 34);
  ctx.quadraticCurveTo(p.x + 22, p.y - 30 + wave, p.x + 40, p.y - 22 + wave);
  ctx.quadraticCurveTo(p.x + 22, p.y - 14 + wave, p.x, p.y - 10);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#a87f14'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#7a4d16';
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('★', p.x + 18, p.y - 20 + wave);
}

export function drawPart(ctx, part, time) {
  // strained beams glow before they snap
  const strained = part.kind === 'beam' && part.constraints.some((c) => !c.broken && c.strain > 0.07);
  switch (part.kind) {
    case 'beam': drawBeam(ctx, part, strained); break;
    case 'crate': drawCrate(ctx, part); break;
    case 'ball': drawBall(ctx, part); break;
    case 'wheel': drawWheel(ctx, part, time); break;
    case 'rope': drawRope(ctx, part); break;
    case 'spring': drawSpring(ctx, part); break;
    case 'tnt': drawTnt(ctx, part, time); break;
    case 'fan': drawFan(ctx, part, time); break;
    case 'flag': drawFlag(ctx, part, time); break;
    default: break;
  }
}

export function drawEffects(ctx, world) {
  for (const e of world.effects) {
    const a = Math.max(0, e.life / e.maxLife);
    ctx.globalAlpha = a;
    ctx.fillStyle = e.color;
    ctx.beginPath(); ctx.arc(e.x, e.y, e.size * (0.5 + a * 0.5), 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export function drawGhost(ctx, ghost) {
  if (!ghost) return;
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.setLineDash([6, 5]);
  if (ghost.kind === 'beam' || ghost.kind === 'rope' || ghost.kind === 'spring') {
    ctx.strokeStyle = '#ffe08a';
    ctx.lineWidth = ghost.kind === 'beam' ? 11 : 4;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(ghost.x1, ghost.y1); ctx.lineTo(ghost.x2, ghost.y2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffe08a';
    ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
    const len = Math.round(Math.hypot(ghost.x2 - ghost.x1, ghost.y2 - ghost.y1));
    ctx.fillText(`${len}px`, (ghost.x1 + ghost.x2) / 2, (ghost.y1 + ghost.y2) / 2 - 12);
  } else {
    const r = ghost.radius || 22;
    ctx.strokeStyle = '#ffe08a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(ghost.x, ghost.y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(255, 224, 138, 0.25)';
    ctx.fill();
  }
  ctx.restore();
}
