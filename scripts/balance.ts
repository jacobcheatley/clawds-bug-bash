// Plays the simulation headless with a greedy bot and reports how far it gets per seed.
// Usage: npx tsx scripts/balance.ts [skill 0-1] [difficulty]
import { BugKind } from "../src/sim/bugs";
import { Difficulty } from "../src/sim/difficulty";
import { chooseUpgrade, continueEndless, createGame, shellReward, startGame, step } from "../src/sim/game";
import { createRng } from "../src/sim/rng";
import { defaultRun, NO_INPUT, Phase, type GameState, type InputFrame } from "../src/sim/state";
import { directionTo, distance, length, vec } from "../src/sim/vec";

const DT = 1 / 60;
const MAX_WAVE = 40;
const skill = Number(process.argv[2] ?? 0.75);
const difficulty = (process.argv[3] ?? Difficulty.Normal) as Difficulty;

function botInput(state: GameState, roll: number): InputFrame {
  const pos = state.clawd.pos;
  const urgency = (b: GameState["bugs"][number]) => distance(b.pos, pos) + length(b.pos) * 0.8;
  const target = state.bugs.filter((b) => b.kind !== BugKind.Feature && !b.isIntangible).sort((a, b) => urgency(a) - urgency(b))[0];
  if (!target) return NO_INPUT;
  const gap = distance(target.pos, pos);
  return {
    move: roll > skill ? vec(0, 0) : directionTo(pos, target.pos),
    snap: gap < state.stats.snapRadius + 0.3,
    dash: gap > 5 && roll < 0.05,
    ultrathink: state.bugs.length >= 4,
  };
}

const waves: number[] = [];
const shells: number[] = [];
for (let seed = 1; seed <= 30; seed++) {
  const state = createGame({ ...defaultRun(seed), difficulty });
  const botRng = createRng(seed + 1000);
  startGame(state);
  while (state.phase !== Phase.GameOver && state.wave < MAX_WAVE) {
    if (state.phase === Phase.Victory) continueEndless(state);
    if (state.phase === Phase.Upgrade) chooseUpgrade(state, botRng.pick(state.upgradeChoices).id);
    step(state, botInput(state, botRng.next()), DT);
    state.events = [];
  }
  waves.push(state.wave);
  shells.push(shellReward(state));
}
waves.sort((a, b) => a - b);
shells.sort((a, b) => a - b);
console.log(`${difficulty} skill ${skill}: waves ${waves.join(" ")} | median ${waves[15]} | median shells ${shells[15]}`);
