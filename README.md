# Clawd's Bug Bash

A 3D browser game built with Three.js, TypeScript and Vite. Clawd the crab defends the `main`
sandcastle from code bugs crawling out of the sea. Every model, sound and note of music is
generated in code; there are no asset files.

## Run

    npm install
    npm run dev        # http://127.0.0.1:5199
    npm test
    npm run build      # typecheck and production build
    npx tsx scripts/balance.ts 0.75 normal   # headless bot: waves reached over 30 seeds

## Play

| Action     | Keyboard      | Gamepad     |
| ---------- | ------------- | ----------- |
| Move       | WASD / arrows | Stick, pad  |
| Snap       | Space         | A           |
| Dash       | Shift         | B           |
| Ultrathink | Q             | Y           |
| Pause      | P / Esc       | Start       |
| Mute       | M             |             |

Touch controls appear on the first tap. Clear 15 waves to win, then carry on in endless mode.
Two upgrades at level 2 can fuse into an evolution; the cards say which.

## Layout

- `src/sim/`: the whole game as a deterministic simulation. No DOM, no Three.js.
- `src/meta/`: what lasts between runs: profile, shop, hats, achievements.
- `src/render/` and `src/stage.ts`: draw a `GameState`. They never change it.
- `src/ui/`: HUD and menus.
- `src/audio.ts`: synthesised effects and music.
- `src/main.ts`: the loop, and what each game event looks and sounds like.

Progress is stored in the browser's local storage. `window.clawdGame.state()` exposes the live run.
