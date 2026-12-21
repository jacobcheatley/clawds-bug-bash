// Plays the simulation headless with a simple greedy bot and reports how far it gets per seed.
import { BugKind } from "../src/sim/bugs";
import { chooseUpgrade, createGame, Phase, startGame, step, type InputFrame } from "../src/sim/game";
import { normalize, vec } from "../src/sim/vec";

const DT = 1 / 60;
const MAX_SECONDS = 60 * 20;

function botInput(state: ReturnType<typeof createGame>, skill: number): InputFrame {
  const c = state.clawd.pos;
  let target = null;
  let bestScore = Infinity;
  for (const bug of state.bugs) {
    const score = Math.hypot(bug.pos.x - c.x, bug.pos.z - c.z) + Math.hypot(bug.pos.x, bug.pos.z) * 0.8;
    if (score < bestScore) {
      bestScore = score;
      target = bug;
    }
  }
  if (!target) return { move: vec(0, 0), snap: false, dash: false, ultrathink: false };
  const dx = target.pos.x - c.x;
  const dz = target.pos.z - c.z;
  const dist = Math.hypot(dx, dz);
  const sloppy = Math.random() > skill;
  return {
    move: sloppy ? vec(0, 0) : normalize(vec(dx, dz)),
    snap: dist < state.stats.snapRadius + 0.3 && !(target.kind === BugKind.Heisenbug && target.isPhased),
    dash: dist > 6 && Math.random() < 0.05,
    ultrathink: state.bugs.length >= 4,
  };
}

const skill = Number(process.argv[2] ?? 0.85);
const results: number[] = [];
for (let seed = 1; seed <= 20; seed++) {
  const state = createGame(seed);
  startGame(state);
  for (let t = 0; t < MAX_SECONDS && state.phase !== Phase.GameOver; t += DT) {
    if (state.phase === Phase.Upgrade) chooseUpgrade(state, state.upgradeChoices[0].id);
    step(state, botInput(state, skill), DT);
    state.events = [];
  }
  results.push(state.wave);
}
results.sort((a, b) => a - b);
console.log(`skill ${skill}: waves reached`, results.join(" "), "median", results[10]);
