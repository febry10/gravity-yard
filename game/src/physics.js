// physics.js — a small verlet point-mass engine: particles, distance constraints,
// gravity, wind, ground-segment and particle collisions. No vendored library.

export const GRAVITY = 900; // px / s^2

export function makeParticle(x, y, radius, invMass) {
  return {
    x, y, px: x, py: y, // current and previous position
    r: radius,
    invMass: invMass === undefined ? 1 : invMass,
    fixed: invMass === 0,
    // velocity helpers (derived each step)
    vx: 0, vy: 0,
  };
}

export function particleVelocity(p, dt) {
  return { x: (p.x - p.px) / dt, y: (p.y - p.py) / dt };
}

// A constraint joins two particles. type: 'rigid' (beam/box edge), 'rope'
// (only resists stretching), 'spring' (soft, bouncy). breakStrain: 0 = unbreakable.
// breakLoad: the solver correction (px per substep) that counts as overload; 0 = unbreakable.
export function makeConstraint(a, b, type, breakStrain, breakLoad) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return {
    a, b,
    type: type || 'rigid',
    rest: Math.hypot(dx, dy),
    breakStrain: breakStrain === undefined ? 0 : breakStrain,
    breakLoad: breakLoad === undefined ? 0 : breakLoad,
    softness: type === 'spring' ? 3 : 0,
    lambda: 0, // XPBD multiplier, reset every substep
    broken: false,
    strain: 0, // last measured |dist - rest| / rest
    load: 0, // solver correction applied last substep (px)
    hotFrames: 0, // consecutive substeps over the load limit
    kind: 'constraint',
  };
}

export function createWorld(width, height) {
  return {
    width, height,
    particles: [],
    constraints: [],
    segments: [], // ground / walls: {x1,y1,x2,y2, friction}
    fans: [], // {x, y, angle, power, range}
    effects: [], // dust / sparks / debris: {x,y,vx,vy,life,maxLife,size,color,grav}
    gravityOn: true,
    wind: 0, // -1..1, set by wind control
    time: 0,
    brokenCount: 0,
    maxStrainSeen: 0,
    breakLog: [], // first few breaks: {t, type, strain, load} for tuning
    spans: [], // beam spans for collision: {a, b, r} (parts.js maintains these)
  };
}

export function addGroundSegment(world, x1, y1, x2, y2, friction) {
  const seg = { x1, y1, x2, y2, friction: friction === undefined ? 0.4 : friction };
  world.segments.push(seg);
  return seg;
}

function integrateParticle(world, p, dt, drive) {
  if (p.fixed) { p.px = p.x; p.py = p.y; return; }
  // Light air drag: retention 98% per second (per-substep factor, so a ball
  // keeps rolling). It must NOT be a fixed 0.99 per substep — at 6 substeps
  // that drains 97% of a ball's speed every second and nothing rolls.
  const damp = Math.pow(0.98, dt);
  const vx = (p.x - p.px) * damp;
  const vy = (p.y - p.py) * damp;
  p.px = p.x;
  p.py = p.y;
  let ax = 0;
  let ay = 0;
  if (world.gravityOn) ay += GRAVITY;
  if (world.wind !== 0) ax += world.wind * 260;
  // motor drive: tangential push on wheel rims (particles flagged motor)
  if (drive !== 0 && p.motor) {
    const cx = p.motor.cx, cy = p.motor.cy;
    let dx = p.x - cx, dy = p.y - cy;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    // tangent (perpendicular), drive direction
    ax += -dy * drive * 2600;
    ay += dx * drive * 2600;
  }
  p.x += vx + ax * dt * dt;
  p.y += vy + ay * dt * dt;
  // fan blow: fans push loose particles inside their cone
  for (const fan of world.fans) {
    const dx = p.x - fan.x, dy = p.y - fan.y;
    const d = Math.hypot(dx, dy);
    if (d < fan.range && d > 4) {
      const along = (dx * Math.cos(fan.angle) + dy * Math.sin(fan.angle)) / d;
      if (along > 0.55) {
        const push = fan.power * (1 - d / fan.range) * dt * dt * 60;
        p.x += Math.cos(fan.angle) * push;
        p.y += Math.sin(fan.angle) * push;
      }
    }
  }
}

function collideSegment(p, seg, dt) {
  const dx = seg.x2 - seg.x1, dy = seg.y2 - seg.y1;
  const len2 = dx * dx + dy * dy || 1;
  let t = ((p.x - seg.x1) * dx + (p.y - seg.y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = seg.x1 + dx * t, cy = seg.y1 + dy * t;
  let nx = p.x - cx, ny = p.y - cy;
  const dist = Math.hypot(nx, ny);
  if (dist >= p.r || dist === 0) return 0;
  nx /= dist; ny /= dist;
  // velocity BEFORE the positional push, so the push adds no energy
  const vx = p.x - p.px, vy = p.y - p.py;
  const vn = vx * nx + vy * ny;
  const tx = vx - vn * nx, ty = vy - vn * ny;
  const push = p.r - dist;
  if (!p.fixed) { p.x += nx * push; p.y += ny * push; }
  // friction: damp the tangential velocity, scaled by the substep so rolling
  // resistance is per-second, not per-substep (per-substep stops a ball dead)
  const rest = p.bouncy ? 0.4 : 0.12;
  const vn2 = vn < 0 ? -vn * rest : vn;
  const f = 1 - Math.min(0.2, seg.friction * dt * 0.5);
  p.px = p.x - (vn2 * nx + tx * f);
  p.py = p.y - (vn2 * ny + ty * f);
  return Math.abs(vn) / dt; // impact speed, px/s
}

function collideParticles(a, b) {
  if (a.fixed && b.fixed) return;
  const dx = b.x - a.x, dy = b.y - a.y;
  const min = a.r + b.r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= min * min || d2 === 0) return;
  const d = Math.sqrt(d2);
  const nx = dx / d, ny = dy / d;
  const overlap = min - d;
  const wsum = a.invMass + b.invMass;
  if (wsum === 0) return;
  const aw = a.invMass / wsum, bw = b.invMass / wsum;
  // move both the position and the previous position, so the push itself
  // adds no velocity (stable stacking, no energy gain)
  if (!a.fixed) { a.x -= nx * overlap * aw; a.y -= ny * overlap * aw; a.px -= nx * overlap * aw; a.py -= ny * overlap * aw; }
  if (!b.fixed) { b.x += nx * overlap * bw; b.y += ny * overlap * bw; b.px += nx * overlap * bw; b.py += ny * overlap * bw; }
}

// XPBD distance constraint (Muller et al.): a Lagrange multiplier lambda
// accumulates the impulse within a substep, so nearly-parallel constraints
// sharing one particle converge instead of ping-ponging with growing
// corrections. softness 0 = rigid; springs use a softness > 0.
// A particle resting on a beam span: push it out along the normal and hand
// the load to the span's endpoints (lever arms), so a ball on a bridge loads
// the bridge's constraints and can snap it.
function collideSpan(p, span) {
  const ax = span.a.x, ay = span.a.y;
  const dx = span.b.x - ax, dy = span.b.y - ay;
  const len2 = dx * dx + dy * dy || 1;
  let t = ((p.x - ax) * dx + (p.y - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + dx * t, cy = ay + dy * t;
  let nx = p.x - cx, ny = p.y - cy;
  const dist = Math.hypot(nx, ny);
  const minDist = p.r + span.r;
  if (dist >= minDist || dist === 0) return;
  // the span now carries this particle's weight: the beam's load signal
  if (p.invMass > 0) span.load = (span.load || 0) + 1 / p.invMass;
  nx /= dist; ny /= dist;
  const overlap = minDist - dist;
  const wP = p.invMass;
  const wA = span.a.invMass * (1 - t) * (1 - t);
  const wB = span.b.invMass * t * t;
  const W = wP + wA + wB;
  if (W === 0) return;
  const corr = overlap / W;
  // the particle moves out (position and previous position: no energy gain)
  p.x += nx * corr * wP; p.y += ny * corr * wP;
  p.px += nx * corr * wP; p.py += ny * corr * wP;
  // the endpoints take the load, split by lever arm
  if (!span.a.fixed) {
    const f = corr * (1 - t) * span.a.invMass;
    span.a.x -= nx * f; span.a.y -= ny * f;
    span.a.px -= nx * f; span.a.py -= ny * f;
  }
  if (!span.b.fixed) {
    const f = corr * t * span.b.invMass;
    span.b.x -= nx * f; span.b.y -= ny * f;
    span.b.px -= nx * f; span.b.py -= ny * f;
  }
}

function solveConstraint(c) {
  if (c.broken) return 0;
  const a = c.a, b = c.b;
  const dx = b.x - a.x, dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  if (dist === 0) return 0;
  if (c.type === 'rope' && dist <= c.rest) return 0; // slack rope does nothing
  const wsum = a.invMass + b.invMass;
  if (wsum === 0) return 0;
  const alphaTilde = c.softness * wsum;
  const C = dist - c.rest;
  const dlambda = (-C - alphaTilde * c.lambda) / (wsum + alphaTilde);
  c.lambda += dlambda;
  const nx = dx / dist, ny = dy / dist;
  if (!a.fixed) { a.x -= nx * dlambda * a.invMass; a.y -= ny * dlambda * a.invMass; }
  if (!b.fixed) { b.x += nx * dlambda * b.invMass; b.y += ny * dlambda * b.invMass; }
  return Math.abs(dlambda); // impulse magnitude = the load the constraint carries
}

// One fixed step of the simulation. drive: -1, 0 or 1 (wheel motors).
export function stepWorld(world, dt, drive) {
  const sub = 6;
  const h = dt / sub;
  for (let s = 0; s < sub; s++) {
    for (const p of world.particles) integrateParticle(world, p, h, drive);
    if (globalThis.__PHYS_DEBUG) {
      for (let i = 0; i < world.particles.length; i++) {
        const p = world.particles[i];
        if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.px) || !Number.isFinite(p.py)) {
          throw new Error(`non-finite particle #${i} after integrate t=${world.time.toFixed(3)} sub=${s}: x=${p.x} y=${p.y} px=${p.px} py=${p.py}`);
        }
      }
    }
    // keep particles inside the world walls
    for (const p of world.particles) {
      if (p.fixed) continue;
      if (p.x < p.r) p.x = p.r;
      if (p.x > world.width - p.r) p.x = world.width - p.r;
      if (p.y < p.r) p.y = p.r;
      if (p.y > world.height - p.r) p.y = world.height - p.r;
    }
    for (const p of world.particles) {
      for (const seg of world.segments) {
        const impact = collideSegment(p, seg, h);
        if (impact > 420 && world.onImpact) world.onImpact(p, impact);
      }
    }
    // particle-particle collisions (n is small: parts are chunky)
    const ps = world.particles;
    for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) collideParticles(ps[i], ps[j]);
    }
    // particles resting on beam spans (the ball rolls along a bridge)
    for (const span of world.spans) {
      for (const p of ps) {
        if (p === span.a || p === span.b) continue;
        collideSpan(p, span);
      }
    }
    if (globalThis.__PHYS_DEBUG) {
      for (let i = 0; i < world.particles.length; i++) {
        const p = world.particles[i];
        if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.px) || !Number.isFinite(p.py)) {
          throw new Error(`non-finite particle #${i} after particle-collide t=${world.time.toFixed(3)} sub=${s}: x=${p.x} y=${p.y}`);
        }
      }
    }
    // XPBD constraint solve: lambda accumulates within the substep, so a star
    // of nearly-parallel constraints converges instead of diverging.
    const iterations = 10;
    for (const c of world.constraints) { c.lambda = 0; }
    for (let it = 0; it < iterations; it++) {
      for (const c of world.constraints) {
        solveConstraint(c);
        if (it === iterations - 1) {
          const dx = c.b.x - c.a.x, dy = c.b.y - c.a.y;
          const dist = Math.hypot(dx, dy);
          c.strain = c.rest === 0 ? 0 : Math.abs(dist - c.rest) / c.rest;
          if (c.strain > world.maxStrainSeen) world.maxStrainSeen = c.strain;
        }
      }
    }
    // The load a constraint carries is its accumulated XPBD impulse for the
    // substep (|lambda|), i.e. the force holding it together, not the residual.
    for (const c of world.constraints) c.load = Math.abs(c.lambda);
    // breaking: a rigid constraint under too much load or stretch snaps
    for (const c of world.constraints) {
      if (c.broken) continue;
      let snap = false;
      if (c.breakStrain > 0 && c.strain > c.breakStrain) snap = true;
      if (c.breakLoad > 0) {
        if (c.load > c.breakLoad) c.hotFrames++;
        else c.hotFrames = Math.max(0, c.hotFrames - 2);
        if (c.hotFrames > 10) snap = true;
      }
      if (snap) {
        c.broken = true;
        world.brokenCount++;
        if (world.breakLog.length < 8) {
          world.breakLog.push({ t: Number(world.time.toFixed(2)), type: c.type, strain: Number(c.strain.toFixed(3)), load: Number(c.load.toFixed(3)) });
        }
        if (world.onBreak) world.onBreak(c);
      }
    }
  }
  world.time += dt;
  // effects age
  for (let i = world.effects.length - 1; i >= 0; i--) {
    const e = world.effects[i];
    e.life -= dt;
    e.x += e.vx * dt;
    e.y += e.vy * dt;
    e.vy += (e.grav || 0) * dt;
    if (e.life <= 0) world.effects.splice(i, 1);
  }
}

export function spawnDust(world, x, y, count, color, speed) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = (speed || 120) * (0.3 + Math.random() * 0.7);
    world.effects.push({
      x, y,
      vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40,
      life: 0.4 + Math.random() * 0.5, maxLife: 0.9,
      size: 2 + Math.random() * 4,
      color: color || '#c9b18a',
      grav: 300,
    });
  }
}

export function spawnSparks(world, x, y, count, color) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = 200 + Math.random() * 260;
    world.effects.push({
      x, y,
      vx: Math.cos(a) * s, vy: Math.sin(a) * s,
      life: 0.25 + Math.random() * 0.35, maxLife: 0.6,
      size: 1.5 + Math.random() * 2.5,
      color: color || '#ffb340',
      grav: 500,
    });
  }
}

// Radial explosion: pushes every nearby particle away and breaks weak constraints.
export function explode(world, x, y, radius, power) {
  spawnSparks(world, x, y, 26, '#ff9a3c');
  spawnDust(world, x, y, 18, '#8a7a66', 260);
  for (const p of world.particles) {
    if (p.fixed) continue;
    const dx = p.x - x, dy = p.y - y;
    const d = Math.hypot(dx, dy);
    if (d < radius && d > 1) {
      // radial impulse: velocity in px/s, encoded as a verlet displacement
      // (one substep is 1/360 s with 6 substeps per 1/60 s step)
      const vel = power * (1 - d / radius);
      const disp = vel / 360;
      p.px = p.x - (dx / d) * disp;
      p.py = p.y - (dy / d) * disp;
    }
  }
  for (const c of world.constraints) {
    if (c.broken || c.breakStrain === 0) continue;
    const mx = (c.a.x + c.b.x) / 2, my = (c.a.y + c.b.y) / 2;
    if (Math.hypot(mx - x, my - y) < radius * 0.7) {
      c.broken = true;
      world.brokenCount++;
      if (world.onBreak) world.onBreak(c);
    }
  }
}
