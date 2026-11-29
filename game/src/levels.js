// levels.js — the four challenges: ground layout, fixed scenery, the goal ball,
// the flag, and the win test. Each level is a fresh yard to build in.

import { addGroundSegment } from './physics.js';
import { makeBall, makeCrate, makeFlag } from './parts.js';

export const LEVELS = {
  bridge: {
    name: 'Bridge the Gap',
    par: 6,
    goalText: 'Build a bridge so the red ★ ball can roll to the golden flag.',
    build(world, W, H) {
      const gy = H - 70;
      // ground left and right of a canyon
      addGroundSegment(world, 0, gy, W * 0.42, gy);
      addGroundSegment(world, W * 0.62, gy, W, gy);
      // canyon walls, so the ball cannot just roll down and out
      addGroundSegment(world, W * 0.42, gy, W * 0.42, gy + 90);
      addGroundSegment(world, W * 0.62, gy, W * 0.62, gy + 90);
      addGroundSegment(world, W * 0.42, gy + 90, W * 0.62, gy + 90);
      const ball = makeBall(world, W * 0.16, gy - 60, 16, false);
      ball.particles[0].star = true; // the goal ball
      const flag = makeFlag(world, W * 0.86, gy - 40);
      return { ball: ball.particles[0], flag, targets: [], levelParts: [ball, flag] };
    },
    checkWin(state) {
      const d = Math.hypot(state.ball.x - state.flag.particles[0].x, state.ball.y - state.flag.particles[0].y);
      return d < 46;
    },
  },

  tower: {
    name: 'Knock the Tower',
    par: 4,
    goalText: 'Topple every target crate off the high platform — balls, kegs or a wrecking ball.',
    build(world, W, H) {
      const gy = H - 70;
      addGroundSegment(world, 0, gy, W, gy);
      // high platform on the right
      const px = W * 0.66, py = gy - 170;
      addGroundSegment(world, px - 10, gy, px - 10, py);
      addGroundSegment(world, px - 10, py, px + 210, py);
      addGroundSegment(world, px + 210, py, px + 210, gy);
      const targets = [];
      // a little pyramid of target crates on the platform
      targets.push(makeCrate(world, px + 40, py - 23, 44));
      targets.push(makeCrate(world, px + 90, py - 23, 44));
      targets.push(makeCrate(world, px + 140, py - 23, 44));
      targets.push(makeCrate(world, px + 65, py - 68, 44));
      targets.push(makeCrate(world, px + 115, py - 68, 44));
      targets.push(makeCrate(world, px + 90, py - 113, 44));
      const ball = makeBall(world, W * 0.12, gy - 60, 16, false);
      ball.particles[0].star = true;
      return { ball: ball.particles[0], flag: null, targets, platformY: py, platformX: [px - 10, px + 210], levelParts: [ball, ...targets] };
    },
    checkWin(state) {
      // every target crate must be off the platform (fallen to the ground or pushed aside)
      return state.targets.every((t) => {
        const c = t.particles[0];
        const cx = (t.particles[0].x + t.particles[2].x) / 2;
        const cy = (t.particles[0].y + t.particles[2].y) / 2;
        const onPlatform = cy < state.platformY + 30 && cx > state.platformX[0] - 10 && cx < state.platformX[1] + 10;
        return !onPlatform || cy > state.platformY + 120;
      });
    },
  },

  wall: {
    name: 'Roll to the Flag',
    par: 5,
    goalText: 'Get the red ★ ball over the tall wall to the golden flag — build a ramp, a catapult or a launcher.',
    build(world, W, H) {
      const gy = H - 70;
      addGroundSegment(world, 0, gy, W, gy);
      // tall wall in the middle
      const wx = W * 0.55;
      addGroundSegment(world, wx, gy, wx, gy - 240);
      addGroundSegment(world, wx, gy - 240, wx + 60, gy - 240);
      addGroundSegment(world, wx + 60, gy - 240, wx + 60, gy);
      const ball = makeBall(world, W * 0.16, gy - 60, 16, false);
      ball.particles[0].star = true;
      const flag = makeFlag(world, W * 0.88, gy - 40);
      return { ball: ball.particles[0], flag, targets: [], levelParts: [ball, flag] };
    },
    checkWin(state) {
      const d = Math.hypot(state.ball.x - state.flag.particles[0].x, state.ball.y - state.flag.particles[0].y);
      return d < 46;
    },
  },

  free: {
    name: 'Free Sandbox',
    par: 0,
    goalText: 'No goal — just the toybox. Build cars, cranes, catapults and towers, then break them.',
    build(world, W, H) {
      const gy = H - 70;
      addGroundSegment(world, 0, gy, W, gy);
      // a couple of starter props so the yard never starts empty
      const c1 = makeCrate(world, W * 0.78, gy - 23, 44);
      const c2 = makeCrate(world, W * 0.78, gy - 68, 44);
      const b = makeBall(world, W * 0.2, gy - 40, 16, false);
      return { ball: null, flag: null, targets: [], levelParts: [c1, c2, b] };
    },
    checkWin() { return false; },
  },
};

export function loadLevel(world, key, W, H) {
  const level = LEVELS[key];
  const state = level.build(world, W, H);
  return { level, state };
}
