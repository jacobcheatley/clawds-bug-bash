import { BugKind } from "./bugs";
import { QuestKind } from "./quests";
import { createRng, type Rng } from "./rng";

export enum MutatorId {
  FridayDeploy = "friday-deploy",
  LegacyCode = "legacy-code",
  TokenSurplus = "token-surplus",
  Swarm = "swarm",
}

export interface Mutator {
  title: string;
  description: string;
}

export const MUTATORS: Record<MutatorId, Mutator> = {
  [MutatorId.FridayDeploy]: { title: "Friday Deploy", description: "bugs move 25% faster" },
  [MutatorId.LegacyCode]: { title: "Legacy Code", description: "bugs are tougher, and worth double" },
  [MutatorId.TokenSurplus]: { title: "Token Surplus", description: "bugs drop twice the tokens" },
  [MutatorId.Swarm]: { title: "Swarm", description: "far more bugs, all of them simple" },
};

export interface Spawn {
  kind: BugKind;
  /** Bearing from the castle, in radians. */
  angle: number;
}

export interface WavePlan {
  spawns: Spawn[];
  landings: readonly number[];
  quest: { kind: QuestKind; angle: number } | null;
  spawnIntervalSeconds: number;
  mutator: MutatorId | null;
}

export const BOSS_WAVE_EVERY = 5;
export const FINAL_WAVE = 15;
const BOSS_ORDER = [BugKind.Heisenbug, BugKind.Monolith, BugKind.InfiniteLoop, BugKind.SpaghettiCode] as const;
const FIRST_MUTATOR_WAVE = 3;
const MUTATOR_CHANCE = 0.45;
const FEATURE_CHANCE = 0.4;
const FIRST_QUEST_WAVE = 2;
const QUEST_CHANCE = 0.7;
const LANDING_SHARE = 0.8;
const LANDING_SPREAD_RADIANS = 0.28;
const MIN_LANDING_GAP_RADIANS = 1.2;
const WAVE_SEED_STRIDE = 0x9e3779b1;

export function isBossWave(wave: number): boolean {
  return wave % BOSS_WAVE_EVERY === 0;
}

export function bossForWave(wave: number): BugKind {
  return BOSS_ORDER[(wave / BOSS_WAVE_EVERY - 1) % BOSS_ORDER.length];
}

/**
 * A wave depends only on the run's seed and its number, never on how the run has gone,
 * so it can be shown in advance and is the same for everyone on a daily seed.
 */
export const wavePlanFor = (seed: number, wave: number): WavePlan => planWave(wave, createRng(seed + Math.imul(wave, WAVE_SEED_STRIDE)));

const landingCount = (wave: number): number => (wave <= 2 ? 1 : wave < 9 ? 2 : 3);

function pickLandings(wave: number, rng: Rng): number[] {
  const count = landingCount(wave);
  const first = rng.range(0, Math.PI * 2);
  const slack = (Math.PI * 2) / count - MIN_LANDING_GAP_RADIANS;
  return Array.from({ length: count }, (_, i) => (first + (i / count) * Math.PI * 2 + (i === 0 ? 0 : rng.range(-slack / 2, slack / 2))) % (Math.PI * 2));
}

function pickAngle(kind: BugKind, landings: readonly number[], rng: Rng): number {
  // Tunnellers and treasure ignore the crowd, so no side of the castle is ever perfectly safe.
  const isLoner = kind === BugKind.ZeroDay || kind === BugKind.Feature;
  if (isLoner || rng.next() > LANDING_SHARE) return rng.range(0, Math.PI * 2);
  return rng.pick(landings) + rng.range(-LANDING_SPREAD_RADIANS, LANDING_SPREAD_RADIANS);
}

export function planWave(wave: number, rng: Rng): WavePlan {
  const mutator = !isBossWave(wave) && wave >= FIRST_MUTATOR_WAVE && rng.next() < MUTATOR_CHANCE ? rng.pick(Object.values(MutatorId)) : null;
  const count = Math.round((5 + wave * 3 + wave ** 2 * 0.12) * (mutator === MutatorId.Swarm ? 1.8 : 1) * (isBossWave(wave) ? 0.7 : 1));
  const kinds: BugKind[] = [];
  for (let i = 0; i < count; i++) {
    kinds.push(mutator === MutatorId.Swarm ? BugKind.OffByOne : pickKind(wave, rng));
  }
  if (wave >= 2 && rng.next() < FEATURE_CHANCE) kinds.splice(rng.int(kinds.length), 0, BugKind.Feature);
  if (isBossWave(wave)) kinds.splice(Math.floor(kinds.length / 3), 0, bossForWave(wave));
  const landings = pickLandings(wave, rng);
  const hasQuest = wave >= FIRST_QUEST_WAVE && !isBossWave(wave) && rng.next() < QUEST_CHANCE;
  return {
    spawns: kinds.map((kind) => ({ kind, angle: pickAngle(kind, landings, rng) })),
    landings,
    quest: hasQuest ? { kind: rng.pick(Object.values(QuestKind)), angle: rng.range(0, Math.PI * 2) } : null,
    spawnIntervalSeconds: Math.max(0.22, 1.4 - wave * 0.085) * (mutator === MutatorId.Swarm ? 0.55 : 1),
    mutator,
  };
}

function pickKind(wave: number, rng: Rng): BugKind {
  const weighted: Array<[BugKind, number]> = [
    [BugKind.OffByOne, 6],
    [BugKind.NullPointer, wave >= 2 ? 2 + wave * 0.3 : 0],
    [BugKind.RaceCondition, wave >= 3 ? 2 + wave * 0.3 : 0],
    [BugKind.MemoryLeak, wave >= 4 ? 1.5 + wave * 0.2 : 0],
    [BugKind.ForkBomb, wave >= 6 ? 1.5 + wave * 0.1 : 0],
    [BugKind.Regression, wave >= 7 ? 1 + wave * 0.08 : 0],
    [BugKind.Deadlock, wave >= 9 ? 1 + wave * 0.08 : 0],
    [BugKind.ZeroDay, wave >= 8 ? 1.5 + wave * 0.15 : 0],
  ];
  const total = weighted.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = rng.next() * total;
  for (const [kind, weight] of weighted) {
    roll -= weight;
    if (roll < 0) return kind;
  }
  return BugKind.OffByOne;
}
