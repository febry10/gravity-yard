// tools.js — the build toolbar: what each tool does, pointer handling, grid
// snapping, the placement ghost, grab and delete. Mouse + keyboard.

import {
  makeBeam, makeCrate, makeBall, makeWheel, makeRope, makeSpring, makeTnt, makeFan, removePart,
} from './parts.js';

export const TOOLS = {
  beam: { name: 'Beam', drag: true, hint: 'Drag from one point to another to place a timber beam.' },
  crate: { name: 'Crate', drag: false, hint: 'Click to drop a crate.' },
  ball: { name: 'Ball', drag: false, hint: 'Click to drop a bouncy ball.' },
  wheel: { name: 'Wheel', drag: false, hint: 'Click to drop a motor wheel — hold SPACE to drive it.' },
  rope: { name: 'Rope', drag: true, hint: 'Drag between two points to hang a rope.' },
  spring: { name: 'Spring', drag: true, hint: 'Drag between two points to place a spring.' },
  tnt: { name: 'Powder Keg', drag: false, hint: 'Click to drop a powder keg — press D to detonate.' },
  fan: { name: 'Fan', drag: false, hint: 'Click to place a fan — it blows loose parts.' },
  grab: { name: 'Grab', drag: true, hint: 'Drag any loose part around.' },
  delete: { name: 'Delete', drag: false, hint: 'Click a part to remove it.' },
};

export const TOOL_ORDER = ['beam', 'crate', 'ball', 'wheel', 'rope', 'spring', 'tnt', 'fan', 'grab', 'delete'];
export const PART_BUDGET = 120;

const GRID = 10;

export function snap(v, free) {
  return free ? Math.round(v) : Math.round(v / GRID) * GRID;
}

export function createToolState() {
  return {
    tool: 'beam',
    dragging: false,
    dragStart: null,
    dragCurrent: null,
    grabbed: null, // { part, particle }
    ghost: null,
  };
}

// Find the nearest part whose any particle is within `radius` of (x, y).
export function pickPart(parts, x, y, radius) {
  let best = null, bestD = radius;
  for (const part of parts) {
    if (part.kind === 'flag') continue;
    for (const p of part.particles) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) { bestD = d; best = { part, particle: p }; }
    }
  }
  return best;
}

export function placePart(world, parts, tool, x1, y1, x2, y2) {
  let part = null;
  switch (tool) {
    case 'beam': part = makeBeam(world, x1, y1, x2, y2); break;
    case 'rope': part = makeRope(world, x1, y1, x2, y2); break;
    case 'spring': part = makeSpring(world, x1, y1, x2, y2); break;
    case 'crate': part = makeCrate(world, x1, y1, 44); break;
    case 'ball': part = makeBall(world, x1, y1, 15, false); break;
    case 'wheel': part = makeWheel(world, x1, y1, 24); break;
    case 'tnt': part = makeTnt(world, x1, y1); break;
    case 'fan': part = makeFan(world, x1, y1, -Math.PI / 2); break;
    default: break;
  }
  if (part) parts.push(part);
  return part;
}

// Update the ghost preview from the current pointer position.
export function updateGhost(state, x, y, free) {
  const tool = state.tool;
  const sx = snap(x, free), sy = snap(y, free);
  if (state.dragging && state.dragStart && (tool === 'beam' || tool === 'rope' || tool === 'spring')) {
    state.ghost = { kind: tool, x1: state.dragStart.x, y1: state.dragStart.y, x2: sx, y2: sy };
  } else if (tool === 'crate') {
    state.ghost = { kind: 'crate', x: sx, y: sy, radius: 24 };
  } else if (tool === 'ball') {
    state.ghost = { kind: 'ball', x: sx, y: sy, radius: 15 };
  } else if (tool === 'wheel') {
    state.ghost = { kind: 'wheel', x: sx, y: sy, radius: 24 };
  } else if (tool === 'tnt') {
    state.ghost = { kind: 'tnt', x: sx, y: sy, radius: 18 };
  } else if (tool === 'fan') {
    state.ghost = { kind: 'fan', x: sx, y: sy, radius: 18 };
  } else {
    state.ghost = null;
  }
}

export { removePart };
