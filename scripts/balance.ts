// Plays the simulation headless with a greedy bot and reports how far it gets per seed.
// Usage: npx tsx scripts/balance.ts [skill 0-1] [difficulty] [model] [towers|no-towers]
import { BugKind } from "../src/sim/bugs";
import { Difficulty } from "../src/sim/difficulty";
import { callWaveEarly, chooseUpgrade, continueEndless, createGame, shellReward, startGame, step } from "../src/sim/game";
import { PADS } from "../src/sim/layout";
import { ModelId } from "../src/sim/models";
import { QuestKind } from "../src/sim/quests";
import { createRng, type Rng } from "../src/sim/rng";
import { DamageSource, defaultRun, NO_INPUT, Phase, type GameState, type InputFrame } from "../src/sim/state";
import { buildTower, TowerKind, towerOnPad, upgradeTower } from "../src/sim/towers";
import { directionTo, distance, length, vec, type Vec2 } from "../src/sim/vec";
import { FINAL_WAVE } from "../src/sim/waves";

const DT = 1 / 60;
const MAX_WAVE = 22;
const SEEDS = 60;
const skill = Number(process.argv[2] ?? 0.75);
const difficulty = (process.argv[3] ?? Difficulty.Normal) as Difficulty;
const model = (process.argv[4] ?? ModelId.Sonnet) as ModelId;
const hasTowers = process.argv[5] !== "no-towers";
const TOWER_PLAN = [TowerKind.UnitTest, TowerKind.UnitTest, TowerKind.RateLimiter, TowerKind.GarbageCollector, TowerKind.Observability, TowerKind.GarbageCollector];

function questGoal(state: GameState): Vec2 | null {
  switch (state.quest?.kind) {
    case QuestKind.CodeReview:
      return state.quest.zone;
    case QuestKind.LostPackets:
      return state.quest.packets[0];
    case QuestKind.Hatchling:
      return state.quest.turtle;
    default:
      return null;
  }
}

function botInput(state: GameState, roll: number): InputFrame {
  const pos = state.clawd.pos;
  const slam = state.hazards.find((h) => distance(h.pos, pos) < h.radius);
  if (slam && roll < skill) return { ...NO_INPUT, move: directionTo(slam.pos, vec(pos.x + 0.01, pos.z)), dash: slam.timeLeft < 0.15 };
  const urgency = (b: GameState["bugs"][number]) => distance(b.pos, pos) + length(b.pos) * 0.8;
  const target = state.bugs.filter((b) => b.kind !== BugKind.Feature && !b.isIntangible).sort((a, b) => urgency(a) - urgency(b))[0];
  const goal = questGoal(state);
  const isCastleSafe = !target || length(target.pos) > 9;
  if (goal && isCastleSafe) return { ...NO_INPUT, move: roll > skill || distance(goal, pos) < 1 ? vec(0, 0) : directionTo(pos, goal) };
  if (!target) return NO_INPUT;
  const gap = distance(target.pos, pos);
  return {
    move: roll > skill ? vec(0, 0) : directionTo(pos, target.pos),
    snap: gap < state.stats.snapRadius + 0.3,
    dash: gap > 5 && roll < 0.05,
    ultrathink: state.bugs.length >= 4,
  };
}

/** Fills pads facing the next landing first, then upgrades whatever it can afford. */
function build(state: GameState, rng: Rng): void {
  const landing = state.landings[0] ?? 0;
  const facing = PADS.map((pos, pad) => ({ pad, pos })).sort((a, b) => distance(a.pos, vec(Math.cos(landing) * 6, Math.sin(landing) * 6)) - distance(b.pos, vec(Math.cos(landing) * 6, Math.sin(landing) * 6)));
  const free = facing.find(({ pad }) => !towerOnPad(state, pad));
  if (free && (state.towers.length < 3 || rng.next() < 0.5)) buildTower(state, free.pad, TOWER_PLAN[state.towers.length]);
  else if (state.towers.length > 0) upgradeTower(state, rng.pick(state.towers));
}

const median = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const waves: number[] = [];
const shells: number[] = [];
const quests: number[] = [];
const damage: Partial<Record<DamageSource, number>> = {};
for (let seed = 1; seed <= SEEDS; seed++) {
  const state = createGame({ ...defaultRun(seed), difficulty, model });
  const botRng = createRng(seed + 1000);
  startGame(state);
  let ticks = 0;
  while (state.phase !== Phase.GameOver && state.wave < MAX_WAVE) {
    if (state.phase === Phase.Victory) continueEndless(state);
    if (state.phase === Phase.Upgrade) chooseUpgrade(state, botRng.pick(state.upgradeChoices).id);
    if (hasTowers && ticks++ % 30 === 0) build(state, botRng);
    if (state.phase === Phase.Prep && state.phaseTimer < 2) callWaveEarly(state);
    step(state, botInput(state, botRng.next()), DT);
    state.events = [];
  }
  waves.push(state.wave);
  shells.push(shellReward(state));
  quests.push(state.questsCompleted);
  for (const source of Object.values(DamageSource)) damage[source] = (damage[source] ?? 0) + (state.damageBySource[source] ?? 0);
}
const totalDamage = Object.values(damage).reduce((sum, n) => sum + n, 0);
const wins = waves.filter((w) => w > FINAL_WAVE).length;
console.log(`${difficulty} ${model} skill ${skill}${hasTowers ? "" : " no towers"}: median wave ${median(waves)} | wins ${wins}/${SEEDS} | shells ${median(shells)} | tickets ${median(quests)}`);
console.log(`  waves ${waves.sort((a, b) => a - b).join(" ")}`);
console.log(`  damage ${Object.entries(damage).map(([source, n]) => `${source} ${Math.round((n / totalDamage) * 100)}%`).join(", ")}`);
