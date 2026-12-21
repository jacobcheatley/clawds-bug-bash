# Clawd's Bug Bash

A 3D browser game built with Three.js, TypeScript and Vite. Clawd the crab defends the `main`
sandcastle from code bugs crawling out of the sea: part survivors-like, part tower defence. Every
model, sound and note of music is generated in code; there are no asset files.

## Run

    npm install
    npm run dev        # http://127.0.0.1:5199
    npm test
    npm run build      # typecheck and production build
    npx tsx scripts/balance.ts 0.75 normal sonnet   # headless bot: 30 seeds, wins and damage by source

## Play

| Action            | Keyboard      | Gamepad     |
| ----------------- | ------------- | ----------- |
| Move              | WASD / arrows | Stick, pad  |
| Snap              | Space         | A, RB       |
| Dash              | Shift         | B           |
| Ultrathink        | Q             | Y           |
| Build at a pad    | 1 to 4        | LB, then X  |
| Start wave early  | F             | View        |
| Pause             | P / Esc       | Start       |
| Mute              | M             |             |

Touch controls appear on the first tap. Settings has an auto-snap for anyone who would rather not
hold a button.

Each wave starts with time to prepare. Red arrows show where most of it will land; tokens dropped by
bugs pay for towers on the six pads and also charge ultrathink. Starting early pays extra tokens.
Many waves bring an optional ticket whose reward is a chest. Clear 15 waves to win, then carry on in
endless mode. Two upgrades at level 2 can fuse into an evolution; the cards say which.

Reaching further unlocks stronger Clawds: Haiku, Sonnet, Opus, Fable, then Mythos.

## Design rules

- One pickup, two uses: a token always feeds both building and ultrathink.
- Nothing that hurts arrives unannounced: landings, slams and the next wave are all shown first.
- Towers never replace Clawd: a Deadlock jams them, a Zero-Day tunnels past the arrows, and
  tickets are far from the castle.
- A wave depends only on the seed and its number, so previews are honest and the daily build is
  the same for everyone.
- Effects are tuned to the chord the music is playing.

## Layout

- `src/sim/`: the whole game as a deterministic simulation. No DOM, no Three.js.
- `src/meta/`: what lasts between runs: profile, shop, hats, achievements.
- `src/render/` and `src/stage.ts`: draw a `GameState`. They never change it.
- `src/ui/`: HUD and menus.
- `src/audio/`: `synth.ts` makes sounds, `scores.ts` holds the tunes, `music.ts` layers them to fit
  the action, `sound.ts` has the effects.
- `src/feedback.ts`: what each game event looks and sounds like.
- `src/main.ts`: the loop, menus and saving.

Progress is stored in the browser's local storage. `window.clawdGame.state()` exposes the live run.
