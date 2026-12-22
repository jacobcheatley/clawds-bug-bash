# Clawd's Bug Bash

![Clawd the crab, in a Santa hat, cheering in front of the main sandcastle at sunset](docs/banner.jpg)

A 3D browser game built with Three.js, TypeScript and Vite. Clawd the crab defends the `main`
sandcastle from code bugs crawling out of the sea: part survivors-like, part tower defence. Every
model, sound and note of music is generated in code; there are no asset files.

This is an unofficial fan project. It is not made, endorsed or supported by Anthropic. Claude, Clawd
and the model names belong to Anthropic.

| | |
| --- | --- |
| ![Bugs crossing the beach towards towers and the castle](docs/battle.jpg) | ![Clawd fighting the Spaghetti Code boss in a storm](docs/boss.jpg) |
| ![Choosing a tower to build on a pad](docs/build.jpg) | ![Choosing one of three upgrades after a wave](docs/upgrade.jpg) |

## Run it

You need [Node.js](https://nodejs.org) 22.12 or newer. This downloads the game, starts it and opens it in your browser:

```sh
git clone https://github.com/jacobcheatley/clawds-bug-bash.git && cd clawds-bug-bash && npm install && npm run dev -- --open
```

Next time, `npm run dev -- --open` in that folder is enough.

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

## Development

```sh
npm run dev      # http://127.0.0.1:5199, reloads as you edit
npm test
npm run build    # typecheck and production build, in dist
npx tsx scripts/balance.ts 0.75 normal sonnet   # headless bot: 30 seeds, wins and damage by source
```

### Layout

- `src/sim/`: the whole game as a deterministic simulation. No DOM, no Three.js.
- `src/meta/`: what lasts between runs: profile, shop, hats, achievements.
- `src/render/` and `src/stage.ts`: draw a `GameState`. They never change it.
- `src/ui/`: HUD and menus.
- `src/audio/`: `synth.ts` makes sounds, `scores.ts` holds the tunes, `music.ts` layers them to fit
  the action, `sound.ts` has the effects.
- `src/feedback.ts`: what each game event looks and sounds like.
- `src/main.ts`: the loop, menus and saving.
- `trailer/`: the trailer. `storyboard.ts` is the edit; the rest is how it is staged, drawn, scored
  and rendered.

Progress is stored in the browser's local storage. `window.clawdGame.state()` exposes the live run.

### Design rules

- One pickup, two uses: a token always feeds both building and ultrathink.
- Nothing that hurts arrives unannounced: landings, slams and the next wave are all shown first.
- Towers never replace Clawd: a Deadlock jams them, a Zero-Day tunnels past the arrows, and
  tickets are far from the castle.
- A wave depends only on the seed and its number, so previews are honest and the daily build is
  the same for everyone.
- Effects are tuned to the chord the music is playing.

### The trailer

`npm run trailer` films the 90 second trailer to `trailer/out/trailer.mp4`. It needs Chrome and ffmpeg.
The footage is the real game, played by scripts; the music and effects come from the game's own synth.

To change it, run `npm run dev` and open `/trailer/`. Space plays, the arrow keys step a frame (half a
second with Shift), and `?t=30` starts at 30 seconds. The bar shows which shot is on screen and the beat
within it, which are the names and numbers used in `trailer/storyboard.ts`: every shot, word, camera
move and bar of music is listed there.

```sh
npm run trailer -- --size 1280x720 --fps 30 --out trailer/out/draft.mp4   # quick draft
npm run trailer -- --shots title,end      # film these again, reuse the rest
npm run trailer -- --stills 15,30,72.5    # pictures of these seconds, in trailer/out/stills
npm run trailer:compress                  # a smaller copy to share, trailer/out/trailer-small.mp4
```

After changing anything the shots share, such as the graphics or the game, film all of them again.

## How it came about

In December 2026, Jacob Cheatley had some spare Claude usage over the holidays, and asked Claude to
make whatever game it wanted. This is the prompt that started it, in Claude Code:

> I have extra holiday usage which I probably won't be able to use all of - treat yourself Claude. You
> have two hours (plus a little extra for clean up) to make a browser game of a design of your choice,
> in whatever language you like. The only request I have is that clawd, the cute little Claude crab
> mascot, is involved. 3d would be fun. Don't ask me to make design decisions, or okay anything - don't
> let me block you - unit test / review / test in chrome yourself. Use git, it'll make your life easier
> :) GO and have fun

Claude chose the design and wrote the code, starting on Opus 5.5 and moving to Opus 5.6 before
version 1 was finished. When it stopped early, this led to version 2:

> You have so much more time to polish and develop this, I said you had 2 hours! Don't give up and just
> end here. This can be the first version, now go wild and be creative. Make the game evolve. Upgrades.
> Polish. Settings. All kinds of things, stuff I haven't even thought of. This is yours to make as a
> treat

A new session was then asked for version 3:

> Pick up this game with a critical eye, review and update it to be a v3 - research game design, UX,
> sound and music, polish, interesting extra content ideas, side quests, survivors-like and tower
> defense games

And finally for the trailer:

> Make a motion graphic video trailer for this game, 90 seconds, renderable end to end with code so it
> can be tweaked

The tags `v1` and `v2` mark the first two versions.

## Licence

The code is under the [MIT licence](LICENSE).
