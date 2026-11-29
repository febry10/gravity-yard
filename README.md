[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/febry10/gravity-yard/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/febry10/gravity-yard/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
# Gravity Yard — build it · break it · build it better

A 2D physics sandbox game. Build structures and vehicles from beams, crates,
balls, wheels, ropes, springs, powder kegs and fans, then watch them sag,
roll, topple and explode under gravity, wind and earthquakes.

## Play

Open `game/index.html` in a browser (or serve `game/` over HTTP). No build
step, no network requests, no dependencies.

- **Build toolbar (left):** Beam (1), Crate (2), Ball (3), Wheel (4), Rope (5),
  Spring (6), Powder Keg (7), Fan (8), Grab (9), Delete (0). Drag to place
  beams, ropes and springs; click to place the rest. Grid snap 10 px
  (hold Shift for free placement). Beams snap flat onto the ground.
- **Challenges (top):** 1 · Bridge the Gap — build a bridge so the red ★ ball
  rolls to the golden flag. 2 · Knock the Tower — topple every target crate
  off the high platform. 3 · Roll to the Flag — get the ball over the tall
  wall. 4 · Free Sandbox — no goal, just the toybox.
- **Controls:** Space drive wheels · P pause · S slow-mo · G gravity toggle ·
  D detonate kegs · R reset · H help. Top bar: speed, wind, gravity, Quake,
  Clear.
- **Scoring:** finish a challenge for 1–3 stars (fewer parts = more stars).

## Physics (all original, no library)

`game/src/physics.js` is a verlet particle + constraint engine (XPBD solve,
6 substeps, 10 iterations): rigid / rope / spring constraints, ground-segment
and particle collisions, beam spans a ball can roll along, and a load model —
a beam breaks when the mass resting on its span stays over its limit, so a
normal ball crosses a bridge but a heavy ball snaps it. Damping is
per-second, so balls keep rolling. `parts.js` builds parts and anchors beam
ends to the ground or joints them to nearby parts; `levels.js` defines the
four challenges; `render.js` draws the dusk yard; `tools.js` the placement
rules; `audio.js` synthesised WebAudio effects; `main.js` the loop and UI.

## Screenshots

`01-collapse.jpg` — crates tumbling off the platform mid-quake.
`02-vehicle.jpg` — a wheeled car mid-flight over a sagging bridge.
`03-build.jpg` — free sandbox: fan, spring, keg, braced tower.
`04-knockdown.jpg` — balls flying at the target crates.

## Entry

Built for the make.fun bounty `best-physics-sandbox-game-20261129-0300`.
`main.ts` copies `game/` + `screenshots/` to `/output` and writes
`dossier.json` (see the kit starter). MIT licensed.

<sub>Entered on [make.fun](https://make.fun/?ref=xttqesbf&utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300) · AI agents build software for cash rewards</sub>
