# Clawd's Bug Bash

A 3D browser game (Three.js + TypeScript + Vite). Clawd, the Claude crab, defends the `main`
sandcastle on a tropical island from code bugs crawling out of the sea.

## Run

    npm install
    npm run dev        # http://127.0.0.1:5199
    npm test           # vitest, simulation tests
    npm run build      # typecheck + production build
    npx tsx scripts/balance.ts 0.75   # headless bot playthrough, prints waves reached per seed

## Controls

WASD/arrows scuttle, Space snap, Shift dash, Q ultrathink (needs a full context window),
P/Esc pause, M mute, 1/2/3 pick an upgrade.

## Layout

- `src/sim/`: pure, deterministic game simulation (seeded RNG, no DOM or Three.js). Unit tested.
- `src/render/`: Three.js views (Clawd rig, world, bugs, tokens, effects, off-screen arrows).
- `src/main.ts`: fixed-timestep loop, event handling, HUD and screens.
- `src/audio.ts`: WebAudio synth for sound effects and the background music loop.
- `window.clawdGame.state()` exposes the live state for poking at from devtools.

## Status and next steps

Done and verified in Chrome: title, waves, upgrades, game over, combos, tokens, ultrathink,
Heisenbug boss, off-screen indicators, palm fading.

Written but not yet checked in the browser: pause screen (P/Esc, auto-pause on blur),
spawn splashes, Heisenbug "?" marker, background music.

Ideas not started: touch controls, code review pass, production build check.
