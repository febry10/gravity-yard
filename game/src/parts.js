// parts.js — factories that build playable parts out of particles and constraints.
// Every part is a plain object: { id, kind, particles, constraints, ... } so the
// game can move, draw, delete and count parts as one unit.

import { makeParticle, makeConstraint } from './physics.js';

let nextPartId = 1;

export const MATERIALS = {
  wood: { fill: '#b07a3a', edge: '#7a4d16', label: 'timber' },
  crate: { fill: '#c98f3d', edge: '#7a4d16', label: 'crate' },
  steel: { fill: '#8a93a8', edge: '#4a5266', label: 'steel' },
  rubber: { fill: '#2b2f38', edge: '#111318', label: 'rubber' },
  rope: { fill: '#d8c08a', edge: '#a98f56', label: 'rope' },
  spring: { fill: '#7fd4ff', edge: '#2b7fb8', label: 'spring' },
  tnt: { fill: '#c22a2a', edge: '#7a0d0d', label: 'powder keg' },
  ball: { fill: '#d21f1f', edge: '#7a0d0d', label: 'ball' },
};

// Anchoring: a drag-placed part sticks to what its endpoints touch, so a bridge
// stays up instead of sliding off. An endpoint within 14 px of a ground segment
// is fixed to that segment; within 18 px of another part's particle it shares
// that particle, making a true rigid joint. Returns the endpoint particle.
function resolveEndpoint(world, x, y) {
  for (const seg of world.segments) {
    const dx = seg.x2 - seg.x1, dy = seg.y2 - seg.y1;
    const len2 = dx * dx + dy * dy || 1;
    let t = ((x - seg.x1) * dx + (y - seg.y1) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const cx = seg.x1 + dx * t, cy = seg.y1 + dy * t;
    if (Math.hypot(x - cx, y - cy) <= 14) {
      return makeParticle(cx, cy, 5, 0);
    }
  }
  let best = null, bestD = 18;
  for (const p of world.particles) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) { bestD = d; best = p; }
  }
  if (best) return best;
  return makeParticle(x, y, 5, 2); // light node: mass 0.5, so a beam's own weight loads it little
}

function registerPart(world, part) {
  part.id = nextPartId++;
  // Endpoint particles can be shared between parts (a rigid joint): push each
  // particle only once, or the world would integrate it several times a step
  // and its velocity would explode.
  for (const p of part.particles) {
    if (!world.particles.includes(p)) world.particles.push(p);
  }
  for (const c of part.constraints) world.constraints.push(c);
  // beam spans are collision surfaces: a ball rolls along them
  if (part.kind === 'beam' && part.spanObjs) {
    for (const span of part.spanObjs) world.spans.push(span);
  }
  return part;
}

function linkAll(world, part, pairs, type, breakStrain, breakLoad) {
  for (const [i, j] of pairs) {
    part.constraints.push(makeConstraint(part.particles[i], part.particles[j], type, breakStrain, breakLoad));
  }
}

// A wooden beam between two points. Long beams sag and can snap under load.
// Endpoints anchor to the ground or weld to nearby parts.
export function makeBeam(world, x1, y1, x2, y2) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  let a = resolveEndpoint(world, x1, y1);
  let b = resolveEndpoint(world, x2, y2);
  if (a === b) b = makeParticle(x2, y2, 5, 1); // degenerate: both ends on one joint
  const part = {
    kind: 'beam', material: 'wood',
    particles: [a, b], constraints: [],
    length: len, cost: 1,
  };
  // mid joint so long beams bend instead of staying perfectly straight.
  // Short beams are a single rigid link: a short strut with a free mid joint
  // buckles sideways under compression and explodes the solver.
  if (len > 150) {
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    const m = makeParticle(mx, my, 5, 1); // mid joint: mass 1 (heavier = no trampoline launch)
    part.particles.push(m);
    const c1 = makeConstraint(a, m, 'rigid', 0.08, 1.5);
    const c2 = makeConstraint(m, b, 'rigid', 0.08, 1.5);
    const sp1 = { a, b: m, r: 6, part, load: 0 };
    const sp2 = { a: m, b, r: 6, part, load: 0 };
    c1.span = sp1; c2.span = sp2;
    part.spanObjs = [sp1, sp2];
    part.constraints.push(c1, c2);
    part.spans = [{ a, b: m, c: c1 }, { a: m, b, c: c2 }];
  } else {
    const c = makeConstraint(a, b, 'rigid', 0.08, 1.5);
    part.constraints.push(c);
    part.spans = [{ a, b, c }];
  }
  return registerPart(world, part);
}

// A solid crate: four corner particles braced with diagonals.
export function makeCrate(world, x, y, size) {
  const s = (size || 44) / 2;
  const pts = [
    makeParticle(x - s, y - s, 6, 1),
    makeParticle(x + s, y - s, 6, 1),
    makeParticle(x + s, y + s, 6, 1),
    makeParticle(x - s, y + s, 6, 1),
  ];
  const part = { kind: 'crate', material: 'crate', particles: pts, constraints: [], size: size || 44, cost: 1 };
  linkAll(world, part, [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3]], 'rigid', 0.22, 1.5);
  return registerPart(world, part);
}

// A bouncy ball: one heavy particle.
export function makeBall(world, x, y, radius, heavy) {
  const p = makeParticle(x, y, radius || 15, heavy ? 0.5 : 1);
  p.bouncy = true;
  const part = { kind: 'ball', material: 'ball', particles: [p], constraints: [], radius: radius || 15, cost: 1 };
  return registerPart(world, part);
}

// A motor wheel: hub + rim, spokes and a tyre ring. Hold SPACE to drive it.
export function makeWheel(world, x, y, radius) {
  const r = radius || 24;
  const hub = makeParticle(x, y, 7, 1);
  const rim = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const p = makeParticle(x + Math.cos(a) * r, y + Math.sin(a) * r, 7, 1);
    p.motor = { cx: x, cy: y };
    rim.push(p);
  }
  const part = {
    kind: 'wheel', material: 'rubber',
    particles: [hub, ...rim], constraints: [],
    radius: r, hub, rim, cost: 2,
  };
  for (let i = 0; i < 6; i++) {
    part.constraints.push(makeConstraint(hub, rim[i], 'rigid', 0.3, 2.0));
    part.constraints.push(makeConstraint(rim[i], rim[(i + 1) % 6], 'rigid', 0.3, 2.0));
  }
  // keep the motor anchor following the hub as it rolls
  part.updateMotor = () => {
    for (const p of rim) { p.motor.cx = hub.x; p.motor.cy = hub.y; }
  };
  return registerPart(world, part);
}

// A rope: a chain of small particles, slack until pulled taut.
// Its ends anchor or weld like a beam's.
export function makeRope(world, x1, y1, x2, y2) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const n = Math.max(2, Math.min(12, Math.round(len / 22)));
  let e1 = resolveEndpoint(world, x1, y1);
  let e2 = resolveEndpoint(world, x2, y2);
  if (e1 === e2) e2 = makeParticle(x2, y2, 3, 1);
  const pts = [e1];
  for (let i = 1; i < n; i++) {
    const t = i / n;
    pts.push(makeParticle(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, 3, 1));
  }
  pts.push(e2);
  const part = { kind: 'rope', material: 'rope', particles: pts, constraints: [], cost: 1 };
  for (let i = 0; i < n; i++) part.constraints.push(makeConstraint(pts[i], pts[i + 1], 'rope', 0.35, 2.5));
  return registerPart(world, part);
}

// A spring: two ends joined by a soft, bouncy constraint. Ends anchor or weld.
export function makeSpring(world, x1, y1, x2, y2) {
  let a = resolveEndpoint(world, x1, y1);
  let b = resolveEndpoint(world, x2, y2);
  if (a === b) b = makeParticle(x2, y2, 5, 1);
  const part = { kind: 'spring', material: 'spring', particles: [a, b], constraints: [], cost: 1 };
  part.constraints.push(makeConstraint(a, b, 'spring', 0.5, 0));
  return registerPart(world, part);
}

// A powder keg: a small crate that explodes on a fuse or on detonation.
export function makeTnt(world, x, y) {
  const s = 15;
  const pts = [
    makeParticle(x - s, y - s, 5, 1),
    makeParticle(x + s, y - s, 5, 1),
    makeParticle(x + s, y + s, 5, 1),
    makeParticle(x - s, y + s, 5, 1),
  ];
  const part = { kind: 'tnt', material: 'tnt', particles: pts, constraints: [], size: 30, fuse: -1, cost: 1 };
  linkAll(world, part, [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2]], 'rigid', 0.3, 1.5);
  return registerPart(world, part);
}

// A fan: a fixed blower that pushes loose parts in its cone.
export function makeFan(world, x, y, angle) {
  const anchor = makeParticle(x, y, 6, 0);
  const part = {
    kind: 'fan', material: 'steel',
    particles: [anchor], constraints: [],
    angle: angle === undefined ? -Math.PI / 2 : angle, cost: 1,
  };
  world.fans.push({ x, y, angle: part.angle, power: 900, range: 260 });
  return registerPart(world, part);
}

// The goal flag: a fixed marker the ball must touch.
export function makeFlag(world, x, y) {
  const anchor = makeParticle(x, y, 4, 0);
  const part = { kind: 'flag', material: 'steel', particles: [anchor], constraints: [], cost: 0, goal: true };
  return registerPart(world, part);
}

export function removePart(world, part, allParts) {
  const drop = (arr, items) => {
    for (const it of items) {
      const i = arr.indexOf(it);
      if (i >= 0) arr.splice(i, 1);
    }
  };
  // A particle shared with another part (a rigid joint) stays in the world;
  // only particles this part alone owns are removed.
  const doomed = part.particles.filter((p) => {
    if (!allParts) return true;
    let users = 0;
    for (const other of allParts) if (other.particles.includes(p)) users++;
    return users <= 1;
  });
  drop(world.particles, doomed);
  drop(world.constraints, part.constraints);
  if (part.kind === 'beam') {
    for (let i = world.spans.length - 1; i >= 0; i--) {
      if (world.spans[i].part === part) world.spans.splice(i, 1);
    }
  }
  // drop any remaining world constraint that references a removed particle
  for (let i = world.constraints.length - 1; i >= 0; i--) {
    const c = world.constraints[i];
    if (doomed.includes(c.a) || doomed.includes(c.b)) {
      world.constraints.splice(i, 1);
    }
  }
  if (part.kind === 'fan') {
    const fi = world.fans.findIndex((f) => f.x === part.particles[0].x && f.y === part.particles[0].y);
    if (fi >= 0) world.fans.splice(fi, 1);
  }
}

export function partCenter(part) {
  let x = 0, y = 0;
  for (const p of part.particles) { x += p.x; y += p.y; }
  return { x: x / part.particles.length, y: y / part.particles.length };
}
