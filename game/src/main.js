// main.js — Gravity Yard: wires the canvas, the toolbar, the levels and the
// physics loop together; runs the challenges, the score and the demo scenes
// used for screenshots (?demo=collapse|vehicle|build|knockdown).

import { createWorld, stepWorld, spawnDust, spawnSparks, explode, addGroundSegment } from './physics.js';
import {
  makeBeam, makeCrate, makeBall, makeWheel, makeRope, makeSpring, makeTnt, makeFan, removePart, partCenter,
} from './parts.js';
import { loadLevel, LEVELS } from './levels.js';
import { drawBackground, drawGround, drawPart, drawEffects, drawGhost } from './render.js';
import { createToolState, placePart, pickPart, updateGhost, snap, TOOLS, TOOL_ORDER, PART_BUDGET } from './tools.js';
import { sfx, ensureAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const $ = (id) => document.getElementById(id);

const params = new URLSearchParams(location.search);
const demoName = params.get('demo');
// ff=1: advance the simulation by exactly one fixed step per animation frame,
// ignoring wall-clock time, so headless captures are deterministic.
const fastForward = params.get('ff') === '1';

// ---- game state ------------------------------------------------------------
const game = {
  world: null,
  parts: [], // player-built + level parts (flags excluded from budget)
  levelKey: 'bridge',
  level: null,
  levelState: null,
  running: false,
  slowMo: false,
  drive: 0, // -1/0/1 while SPACE is held
  toolState: createToolState(),
  score: 0,
  partsUsed: 0,
  won: false,
  winAt: 0,
  quakeAt: 0,
  message: '',
  messageAt: 0,
  mouse: { x: 0, y: 0, down: false, free: false },
  tntTimer: null,
};

function resizeCanvas() {
  const stage = document.getElementById('stage');
  const w = stage.clientWidth, h = stage.clientHeight;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.max(640, Math.round(w * dpr));
  canvas.height = Math.max(480, Math.round(h * dpr));
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  if (game.world) {
    game.world.width = w;
    game.world.height = h;
  }
}

function newWorld() {
  const stage = document.getElementById('stage');
  const w = stage.clientWidth || 1280;
  const h = stage.clientHeight || 760;
  const world = createWorld(w, h);
  world.onImpact = (p, speed) => {
    if (speed > 500) {
      spawnDust(world, p.x, p.y, 3, '#c9b18a', 90);
      sfx.thud(speed);
    }
  };
  world.onBreak = (c) => {
    const mx = (c.a.x + c.b.x) / 2, my = (c.a.y + c.b.y) / 2;
    spawnSparks(world, mx, my, 8, '#ffb340');
    spawnDust(world, mx, my, 6, '#8a5a24', 140);
    sfx.snap();
  };
  return world;
}

function loadLevelIntoGame(key) {
  game.world = newWorld();
  game.parts = [];
  game.levelKey = key;
  const { level, state } = loadLevel(game.world, key, game.world.width, game.world.height);
  game.level = level;
  game.levelState = state;
  // level scenery counts as parts for drawing, but not against the budget
  game.parts = (state.levelParts || []).map((part) => { part.levelPart = true; return part; });
  game.running = false;
  game.won = false;
  game.score = 0;
  game.partsUsed = 0;
  $('goalText').textContent = level.goalText;
  $('goalState').textContent = '';
  $('winOverlay').classList.add('hidden');
  updateHud();
  updatePlayButton();
}

// ---- scoring ---------------------------------------------------------------
function starsForLevel() {
  const par = game.level.par;
  if (!par) return 3;
  if (game.partsUsed <= par) return 3;
  if (game.partsUsed <= par + 4) return 2;
  return 1;
}

function checkWin() {
  if (game.won || !game.levelState) return;
  if (game.level.checkWin(game.levelState)) {
    game.won = true;
    game.winAt = game.world.time;
    const stars = starsForLevel();
    game.score += 100 * stars + Math.max(0, 50 - game.partsUsed);
    $('winStars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
    $('winTitle').textContent = `${game.level.name} complete!`;
    $('winSub').textContent = `Finished with ${game.partsUsed} parts (par ${game.level.par || '—'}) — score ${game.score}.`;
    $('winOverlay').classList.remove('hidden');
    $('goalState').textContent = '✓ Done!';
    sfx.win();
    updateHud();
  }
}

function showToast(text, ms) {
  const el = $('toast');
  el.textContent = text;
  el.classList.remove('hidden');
  game.message = text;
  game.messageAt = performance.now();
  setTimeout(() => el.classList.add('hidden'), ms || 2600);
}

// ---- actions ----------------------------------------------------------------
function detonateAll() {
  const kegs = game.parts.filter((p) => p.kind === 'tnt');
  if (kegs.length === 0) { showToast('No powder kegs to detonate.'); return; }
  for (const keg of kegs) {
    const c = partCenter(keg);
    explode(game.world, c.x, c.y, 190, 900);
    removePart(game.world, keg, game.parts);
    game.parts.splice(game.parts.indexOf(keg), 1);
  }
  sfx.boom();
  showToast('💥 Boom! The kegs went off.');
}

function quake() {
  game.quakeAt = game.world.time;
  for (const p of game.world.particles) {
    if (p.fixed) continue;
    p.x += (Math.random() - 0.5) * 4;
    p.px = p.x - (Math.random() - 0.5) * 1.5; // up to ~270 px/s sideways jolt
  }
  spawnDust(game.world, game.world.width / 2, game.world.height - 80, 30, '#c9b18a', 200);
  sfx.quake();
  showToast('💥 Quake! Hold on to your structure…');
}

function clearPlayerParts() {
  const keep = game.parts.filter((p) => p.levelPart);
  const drop = game.parts.filter((p) => !p.levelPart);
  for (const p of drop) removePart(game.world, p, game.parts);
  game.parts = keep;
  game.partsUsed = 0;
  game.won = false;
  $('winOverlay').classList.add('hidden');
  $('goalState').textContent = '';
  updateHud();
  showToast('Yard cleared — build again.');
}

// ---- UI wiring ---------------------------------------------------------------
function updatePlayButton() {
  $('playBtn').textContent = game.running ? '⏸ Pause' : '▶ Play';
  $('playBtn').classList.toggle('active', game.running);
  $('hudState').textContent = game.running
    ? (game.slowMo ? '▶ Running — slow motion' : '▶ Running')
    : '⏸ Paused — build mode';
}

function updateHud() {
  $('hudParts').textContent = `Parts ${game.partsUsed} / ${PART_BUDGET}`;
  $('hudScore').textContent = `Score ${game.score}`;
  const wind = game.world ? game.world.wind : 0;
  $('hudWind').textContent = wind === 0 ? 'Wind 0' : `Wind ${wind > 0 ? '→' : '←'} ${Math.abs(wind).toFixed(1)}`;
  $('partBudget').textContent = `Parts: ${game.partsUsed} / ${PART_BUDGET}`;
}

function selectTool(name) {
  game.toolState.tool = name;
  game.toolState.dragging = false;
  game.toolState.ghost = null;
  document.querySelectorAll('.tool').forEach((b) => b.classList.toggle('selected', b.dataset.tool === name));
  $('toolHint').textContent = TOOLS[name].hint;
  sfx.click();
}

function setupUi() {
  document.querySelectorAll('.tool').forEach((b) => {
    b.addEventListener('click', () => { ensureAudio(); selectTool(b.dataset.tool); });
  });
  $('playBtn').addEventListener('click', () => { ensureAudio(); game.running = !game.running; updatePlayButton(); });
  $('speedBtn').addEventListener('click', () => {
    game.slowMo = !game.slowMo;
    $('speedBtn').textContent = game.slowMo ? '0.35× slow-mo' : '1× speed';
    $('speedBtn').classList.toggle('active', game.slowMo);
    updatePlayButton();
  });
  $('windBtn').addEventListener('click', () => {
    const w = game.world;
    w.wind = w.wind === 0 ? 0.7 : (w.wind === 0.7 ? -0.7 : 0);
    $('windBtn').textContent = w.wind === 0 ? '🍃 Wind: off' : `🍃 Wind: ${w.wind > 0 ? '→' : '←'}`;
    $('windBtn').classList.toggle('active', w.wind !== 0);
    updateHud();
  });
  $('gravBtn').addEventListener('click', () => {
    const w = game.world;
    w.gravityOn = !w.gravityOn;
    $('gravBtn').textContent = w.gravityOn ? 'Gravity: on' : 'Gravity: off';
    $('gravBtn').classList.toggle('active', !w.gravityOn);
  });
  $('quakeBtn').addEventListener('click', () => { ensureAudio(); quake(); });
  $('clearBtn').addEventListener('click', clearPlayerParts);
  $('helpBtn').addEventListener('click', () => $('helpOverlay').classList.remove('hidden'));
  $('helpClose').addEventListener('click', () => $('helpOverlay').classList.add('hidden'));
  $('levelSelect').addEventListener('change', (e) => { loadLevelIntoGame(e.target.value); });
  $('winNext').addEventListener('click', () => {
    const order = ['bridge', 'tower', 'wall', 'free'];
    const next = order[(order.indexOf(game.levelKey) + 1) % order.length];
    $('levelSelect').value = next;
    loadLevelIntoGame(next);
  });
  $('winAgain').addEventListener('click', () => { loadLevelIntoGame(game.levelKey); });

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const k = e.key.toLowerCase();
    if (k === ' ') { game.drive = 1; e.preventDefault(); }
    else if (k === 'p') { game.running = !game.running; updatePlayButton(); }
    else if (k === 's') { $('speedBtn').click(); }
    else if (k === 'g') { $('gravBtn').click(); }
    else if (k === 'd') { detonateAll(); }
    else if (k === 'r') { clearPlayerParts(); }
    else if (k === 'h') { $('helpOverlay').classList.toggle('hidden'); }
    else if (k >= '1' && k <= '9') { const t = TOOL_ORDER[Number(k) - 1]; if (t) selectTool(t); }
    else if (k === '0') { selectTool('delete'); }
  });
  window.addEventListener('keyup', (e) => { if (e.key === ' ') game.drive = 0; });
  window.addEventListener('resize', resizeCanvas);
}

// ---- pointer handling --------------------------------------------------------
function canvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

// Snap a point onto the nearest ground segment (within 14 px), so a beam
// dragged along the ground sits flat instead of arching up from its anchors.
function snapPoint(x, y) {
  const world = game.world;
  if (!world) return { x, y };
  let best = null, bestD = 14;
  for (const seg of world.segments) {
    const dx = seg.x2 - seg.x1, dy = seg.y2 - seg.y1;
    const len2 = dx * dx + dy * dy || 1;
    let t = ((x - seg.x1) * dx + (y - seg.y1) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const cx = seg.x1 + dx * t, cy = seg.y1 + dy * t;
    const d = Math.hypot(x - cx, y - cy);
    if (d < bestD) { bestD = d; best = { x: cx, y: cy }; }
  }
  return best || { x, y };
}

function setupPointer() {
  canvas.addEventListener('pointerdown', (e) => {
    ensureAudio();
    canvas.setPointerCapture(e.pointerId);
    const pos = canvasPos(e);
    game.mouse.down = true;
    game.mouse.x = pos.x; game.mouse.y = pos.y;
    const ts = game.toolState;
    const free = e.shiftKey;
    if (ts.tool === 'grab') {
      const hit = pickPart(game.parts, pos.x, pos.y, 34);
      if (hit) { ts.grabbed = hit; ts.dragging = true; }
      return;
    }
    if (ts.tool === 'delete') {
      const hit = pickPart(game.parts, pos.x, pos.y, 34);
      if (hit) {
        if (hit.part.levelPart) { showToast('That part belongs to the level — build around it.'); return; }
        removePart(game.world, hit.part, game.parts);
        game.parts.splice(game.parts.indexOf(hit.part), 1);
        game.partsUsed = Math.max(0, game.partsUsed - hit.part.cost);
        sfx.click();
        updateHud();
      }
      return;
    }
    if (TOOLS[ts.tool].drag) {
      ts.dragging = true;
      const sp = snapPoint(snap(pos.x, free), snap(pos.y, free));
      ts.dragStart = { x: sp.x, y: sp.y };
      ts.dragCurrent = { ...ts.dragStart };
      updateGhost(ts, pos.x, pos.y, free);
    } else {
      // click-to-place tool
      if (game.partsUsed + 1 > PART_BUDGET) { showToast('Part budget reached — delete something first.'); return; }
      const sp = snapPoint(snap(pos.x, free), snap(pos.y, free));
      const part = placePart(game.world, game.parts, ts.tool, sp.x, sp.y);
      if (part) {
        part.levelPart = false;
        game.partsUsed += part.cost;
        sfx.place();
        updateHud();
      }
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const pos = canvasPos(e);
    game.mouse.x = pos.x; game.mouse.y = pos.y;
    const ts = game.toolState;
    if (ts.dragging && ts.tool === 'grab' && ts.grabbed) {
      const p = ts.grabbed.particle;
      // drag the grabbed particle toward the pointer with a soft spring
      p.x += (pos.x - p.x) * 0.4;
      p.y += (pos.y - p.y) * 0.4;
      return;
    }
    if (ts.dragging && ts.dragStart) {
      const sp = snapPoint(snap(pos.x, e.shiftKey), snap(pos.y, e.shiftKey));
      ts.dragCurrent = { x: sp.x, y: sp.y };
      updateGhost(ts, pos.x, pos.y, e.shiftKey);
    } else {
      updateGhost(ts, pos.x, pos.y, e.shiftKey);
    }
  });

  canvas.addEventListener('pointerup', (e) => {
    const ts = game.toolState;
    const pos = canvasPos(e);
    if (ts.dragging && ts.dragStart && TOOLS[ts.tool].drag && ts.tool !== 'grab') {
      const x1 = ts.dragStart.x, y1 = ts.dragStart.y;
      const sp = snapPoint(snap(pos.x, e.shiftKey), snap(pos.y, e.shiftKey));
      const x2 = sp.x, y2 = sp.y;
      const len = Math.hypot(x2 - x1, y2 - y1);
      if (len >= 18) {
        if (game.partsUsed + 1 > PART_BUDGET) { showToast('Part budget reached — delete something first.'); }
        else {
          const part = placePart(game.world, game.parts, ts.tool, x1, y1, x2, y2);
          if (part) {
            part.levelPart = false;
            game.partsUsed += part.cost;
            sfx.place();
            updateHud();
          }
        }
      }
    }
    ts.dragging = false;
    ts.dragStart = null;
    ts.dragCurrent = null;
    ts.grabbed = null;
    game.mouse.down = false;
    updateGhost(ts, pos.x, pos.y, e.shiftKey);
  });
  canvas.addEventListener('pointerleave', () => { game.toolState.ghost = null; });
}

// ---- demo scenes (for screenshots; also reachable from the Help panel) -------
function demoCollapse() {
  // Tower challenge: a tall, wobbly tower of crates and beams, a wrecking ball
  // swinging in — captured mid-collapse after the quake.
  $('levelSelect').value = 'tower';
  loadLevelIntoGame('tower');
  const W = game.world.width, H = game.world.height, gy = H - 70;
  const px = W * 0.66, py = gy - 170;
  // a tall rickety tower on the platform: beams + crates stacked high
  const post1 = makeBeam(game.world, px + 10, py, px + 10, py - 150);
  const post2 = makeBeam(game.world, px + 200, py, px + 200, py - 150);
  post1.particles[0].fixed = true; post1.particles[0].invMass = 0;
  post2.particles[0].fixed = true; post2.particles[0].invMass = 0;
  makeBeam(game.world, px + 10, py - 150, px + 200, py - 150);
  makeBeam(game.world, px + 10, py - 75, px + 200, py - 75);
  const c1 = makeCrate(game.world, px + 60, py - 180, 44);
  const c2 = makeCrate(game.world, px + 150, py - 180, 44);
  const c3 = makeCrate(game.world, px + 105, py - 225, 44);
  for (const c of [c1, c2, c3]) { c.levelPart = true; game.parts.push(c); }
  // wrecking ball on a rope from a crane beam
  const crane = makeBeam(game.world, W * 0.3, 60, W * 0.52, 60);
  crane.levelPart = true; game.parts.push(crane);
  for (const pt of crane.particles) { pt.fixed = true; pt.invMass = 0; pt.px = pt.x; pt.py = pt.y; }
  const rope = makeRope(game.world, W * 0.5, 60, W * 0.5, 240);
  rope.levelPart = true; game.parts.push(rope);
  const wreck = makeBall(game.world, W * 0.5, 260, 26, true);
  wreck.levelPart = true; game.parts.push(wreck);
  wreck.particles[0].px = wreck.particles[0].x - 0.85; // swing it toward the tower (~300 px/s)
  game.running = true;
  updatePlayButton();
  setTimeout(() => quake(), 1400);
}

function demoVehicle() {
  // Bridge challenge: a wheeled vehicle mid-flight over the canyon.
  $('levelSelect').value = 'bridge';
  loadLevelIntoGame('bridge');
  const W = game.world.width, H = game.world.height, gy = H - 70;
  // a plank bridge, half-built, sagging into the canyon
  const b1 = makeBeam(game.world, W * 0.30, gy, W * 0.44, gy);
  const b2 = makeBeam(game.world, W * 0.44, gy, W * 0.60, gy + 30);
  const b3 = makeBeam(game.world, W * 0.60, gy + 30, W * 0.66, gy);
  for (const b of [b1, b2, b3]) { b.levelPart = true; game.parts.push(b); }
  // a little car: chassis beam + two motor wheels, airborne over the gap
  const carX = W * 0.52, carY = gy - 120;
  const chassis = makeBeam(game.world, carX - 46, carY, carX + 46, carY);
  chassis.levelPart = true; game.parts.push(chassis);
  const w1 = makeWheel(game.world, carX - 30, carY + 26, 22);
  const w2 = makeWheel(game.world, carX + 30, carY + 26, 22);
  for (const w of [w1, w2]) { w.levelPart = true; game.parts.push(w); }
  for (const w of [w1, w2]) {
    w.particles.forEach((p) => { p.py = p.y + 1; }); // gentle upward fling (~360 px/s)
  }
  chassis.particles.forEach((p) => { p.py = p.y + 1; });
  game.drive = 1;
  game.running = true;
  updatePlayButton();
}

function demoBuild() {
  // Free sandbox: a busy yard — crane, tower under construction, balls in motion.
  $('levelSelect').value = 'free';
  loadLevelIntoGame('free');
  const W = game.world.width, H = game.world.height, gy = H - 70;
  // a tower going up, braced with triangles
  const tx = W * 0.62;
  const t1 = makeBeam(game.world, tx, gy, tx, gy - 220);
  const t2 = makeBeam(game.world, tx + 120, gy, tx + 120, gy - 220);
  const t3 = makeBeam(game.world, tx, gy - 220, tx + 120, gy - 220);
  const t4 = makeBeam(game.world, tx, gy - 110, tx + 120, gy - 110);
  const t5 = makeBeam(game.world, tx, gy, tx + 120, gy - 110);
  const t6 = makeBeam(game.world, tx + 120, gy, tx, gy - 110);
  const t7 = makeBeam(game.world, tx, gy - 110, tx + 120, gy - 220);
  for (const t of [t1, t2, t3, t4, t5, t6, t7]) { t.levelPart = true; game.parts.push(t); }
  const top = makeCrate(game.world, tx + 60, gy - 245, 44);
  top.levelPart = true; game.parts.push(top);
  // a rope swing with a ball, a fan blowing, a keg on a crate
  const rope = makeRope(game.world, W * 0.3, 90, W * 0.3, 260);
  rope.levelPart = true; game.parts.push(rope);
  const swing = makeBall(game.world, W * 0.3, 280, 18, false);
  swing.levelPart = true; game.parts.push(swing);
  swing.particles[0].px = swing.particles[0].x - 0.75; // ~270 px/s swing
  const fan = makeFan(game.world, W * 0.18, gy - 30, -Math.PI / 3);
  fan.levelPart = true; game.parts.push(fan);
  const keg = makeTnt(game.world, W * 0.82, gy - 90);
  keg.levelPart = true; game.parts.push(keg);
  const spring = makeSpring(game.world, W * 0.44, gy, W * 0.44, gy - 90);
  spring.levelPart = true; game.parts.push(spring);
  const b1 = makeBall(game.world, W * 0.44, gy - 130, 15, false);
  b1.levelPart = true; game.parts.push(b1);
  game.partsUsed = 9;
  game.running = true;
  updatePlayButton();
}

function demoKnockdown() {
  // Tower challenge again, from the other side: balls flying at the target crates.
  $('levelSelect').value = 'tower';
  loadLevelIntoGame('tower');
  const W = game.world.width, H = game.world.height, gy = H - 70;
  const b1 = makeBall(game.world, W * 0.42, gy - 220, 16, true);
  const b2 = makeBall(game.world, W * 0.36, gy - 300, 16, true);
  for (const b of [b1, b2]) {
    b.levelPart = true; game.parts.push(b);
    b.particles[0].px = b.particles[0].x - 1.4; // ~500 px/s toward the tower
    b.particles[0].py = b.particles[0].y + 0.2;
  }
  const keg = makeTnt(game.world, W * 0.55, gy - 60);
  keg.levelPart = true; game.parts.push(keg);
  keg.fuse = 1.2;
  game.running = true;
  updatePlayButton();
}

function runDemo(name) {
  if (name === 'collapse') demoCollapse();
  else if (name === 'vehicle') demoVehicle();
  else if (name === 'build') demoBuild();
  else if (name === 'knockdown') demoKnockdown();
  else if (name === 'beamload') demoBeamLoad();
  else if (name === 'bridgewin') demoBridgeWin();
  // the HUD budget meter counts what is actually on screen (level + demo parts)
  game.partsUsed = game.parts.length;
  updateHud();
}

// Win-path test: a braced two-beam bridge; the goal ball is pushed so it rolls
// across to the flag. Validates that the bridge challenge is winnable.
function demoBridgeWin() {
  $('levelSelect').value = 'bridge';
  loadLevelIntoGame('bridge');
  const W = game.world.width, H = game.world.height, gy = H - 70;
  const b1 = makeBeam(game.world, W * 0.30, gy, W * 0.52, gy);
  const b2 = makeBeam(game.world, W * 0.52, gy, W * 0.70, gy);
  const brace = makeBeam(game.world, W * 0.52, gy + 88, W * 0.52, gy);
  for (const b of [b1, b2, brace]) { b.levelPart = true; game.parts.push(b); }
  const ball = game.levelState.ball;
  ball.px = ball.x - 1.25; // ~450 px/s roll toward the flag
  game.running = true;
  updatePlayButton();
}

// Load test: one long beam spanning the canyon with a heavy ball on its middle,
// so the beam's solver load can be read from #debug and the break threshold tuned.
function demoBeamLoad() {
  $('levelSelect').value = 'bridge';
  loadLevelIntoGame('bridge');
  const W = game.world.width, H = game.world.height, gy = H - 70;
  const beam = makeBeam(game.world, W * 0.30, gy, W * 0.66, gy);
  beam.levelPart = true; game.parts.push(beam);
  const heavy = makeBall(game.world, W * 0.48, gy - 60, 18, true);
  heavy.levelPart = true; game.parts.push(heavy);
  game.running = true;
  updatePlayButton();
}

// ---- main loop ----------------------------------------------------------------
let lastT = performance.now();
let acc = 0;
const STEP = 1 / 60;

// TNT fuses tick down with simulated time, not wall time.
function tickFuses(simAdvanced) {
  const world = game.world;
  if (simAdvanced <= 0) return;
  for (const part of [...game.parts]) {
    if (part.kind === 'tnt' && part.fuse >= 0) {
      part.fuse -= simAdvanced;
      if (part.fuse <= 0) {
        const c = partCenter(part);
        explode(world, c.x, c.y, 190, 900);
        removePart(world, part, game.parts);
        game.parts.splice(game.parts.indexOf(part), 1);
        sfx.boom();
      }
    }
  }
}

function renderFrame() {
  const world = game.world;
  if (!world) return;
  const W = world.width, H = world.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const scale = canvas.width / W;
  ctx.scale(scale, scale);
  drawBackground(ctx, W, H, world.time, world.wind);
  drawGround(ctx, world);
  for (const part of game.parts) drawPart(ctx, part, world.time);
  drawEffects(ctx, world);
  drawGhost(ctx, game.toolState.ghost);
  updateDebug();
}

function frame(now) {
  const dtMs = fastForward ? 1000 / 60 : Math.min(50, now - lastT);
  lastT = now;
  const world = game.world;
  if (world) {
    // motor wheels keep their anchor on the hub
    for (const part of game.parts) if (part.kind === 'wheel' && part.updateMotor) part.updateMotor();
    if (game.running) {
      acc += (dtMs / 1000) * (game.slowMo ? 0.35 : 1);
      let steps = 0;
      while (acc >= STEP) {
        stepWorld(world, STEP, game.drive);
        acc -= STEP;
        steps++;
      }
      tickFuses(steps * STEP);
      checkWin();
    }
    renderFrame();
  }
  requestAnimationFrame(frame);
}

function updateDebug() {
  const world = game.world;
  const el = $('debug');
  if (!el || !world) return;
  const moving = world.particles.filter((p) => Math.abs(p.x - p.px) + Math.abs(p.y - p.py) > 0.05).length;
  let maxLoad = 0;
  for (const c of world.constraints) if (c.load > maxLoad) maxLoad = c.load;
  el.textContent = JSON.stringify({
    running: game.running,
    level: game.levelKey,
    W: world.width, H: world.height,
    particles: world.particles.length,
    constraints: world.constraints.length,
    parts: game.parts.length,
    moving,
    broken: world.brokenCount,
    breakLog: world.breakLog,
    simTime: Number(world.time.toFixed(2)),
    maxStrain: Number(world.maxStrainSeen.toFixed(3)),
    maxLoad: Number(maxLoad.toFixed(3)),
    ballX: game.levelState && game.levelState.ball ? Math.round(game.levelState.ball.x) : null,
    ballY: game.levelState && game.levelState.ball ? Math.round(game.levelState.ball.y) : null,
    won: game.won,
    errors: window.__gameErrors || 0,
  });
}

window.addEventListener('error', (e) => {
  window.__gameErrors = (window.__gameErrors || 0) + 1;
  const el = $('debug');
  if (el) el.textContent = `ERROR: ${e.message}`;
});

// ---- boot ----------------------------------------------------------------------
resizeCanvas();
setupUi();
setupPointer();
loadLevelIntoGame('bridge');
selectTool('beam');
if (demoName) runDemo(demoName);
// snap=N: deterministically advance the simulation N fixed steps right now and
// render once, so a headless screenshot shows the game mid-action without
// depending on requestAnimationFrame timing.
const snapSteps = Number(params.get('snap') || 0);
if (snapSteps > 0 && game.world) {
  let quaked = false;
  for (let i = 0; i < snapSteps; i++) {
    if (demoName === 'collapse' && !quaked && game.world.time >= 1.4) { quake(); quaked = true; }
    for (const part of game.parts) if (part.kind === 'wheel' && part.updateMotor) part.updateMotor();
    stepWorld(game.world, STEP, game.drive);
    tickFuses(STEP);
    checkWin();
  }
  renderFrame();
}
requestAnimationFrame(frame);
