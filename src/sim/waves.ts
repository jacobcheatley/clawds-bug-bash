import { BugKind } from "./bugs";
import type { Rng } from "./rng";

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

export interface WavePlan {
  spawns: BugKind[];
  spawnIntervalSeconds: number;
  mutator: MutatorId | null;
}

export const BOSS_WAVE_EVERY = 5;
export const FINAL_WAVE = 15;
const BOSS_ORDER = [BugKind.Heisenbug, BugKind.Monolith, BugKind.InfiniteLoop] as const;
const FIRST_MUTATOR_WAVE = 3;
const MUTATOR_CHANCE = 0.45;
const FEATURE_CHANCE = 0.4;

export function isBossWave(wave: number): boolean {
  return wave % BOSS_WAVE_EVERY === 0;
}

export function bossForWave(wave: number): BugKind {
  return BOSS_ORDER[(wave / BOSS_WAVE_EVERY - 1) % BOSS_ORDER.length];
}

export function planWave(wave: number, rng: Rng): WavePlan {
  const mutator = !isBossWave(wave) && wave >= FIRST_MUTATOR_WAVE && rng.next() < MUTATOR_CHANCE ? rng.pick(Object.values(MutatorId)) : null;
  const count = Math.round((5 + wave * 2.6) * (mutator === MutatorId.Swarm ? 1.8 : 1) * (isBossWave(wave) ? 0.7 : 1));
  const spawns: BugKind[] = [];
  for (let i = 0; i < count; i++) {
    spawns.push(mutator === MutatorId.Swarm ? BugKind.OffByOne : pickKind(wave, rng));
  }
  if (wave >= 2 && rng.next() < FEATURE_CHANCE) spawns.splice(rng.int(spawns.length), 0, BugKind.Feature);
  if (isBossWave(wave)) spawns.splice(Math.floor(spawns.length / 3), 0, bossForWave(wave));
  return {
    spawns,
    spawnIntervalSeconds: Math.max(0.35, 1.45 - wave * 0.08) * (mutator === MutatorId.Swarm ? 0.55 : 1),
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
