import { BugKind } from "./bugs";
import type { Rng } from "./rng";

export interface WavePlan {
  spawns: BugKind[];
  spawnIntervalSeconds: number;
}

export const BOSS_WAVE_EVERY = 5;

export function planWave(waveNumber: number, rng: Rng): WavePlan {
  const count = 5 + waveNumber * 3;
  const spawns: BugKind[] = [];
  for (let i = 0; i < count; i++) {
    spawns.push(pickKind(waveNumber, rng));
  }
  if (waveNumber % BOSS_WAVE_EVERY === 0) {
    spawns.splice(Math.floor(spawns.length / 2), 0, BugKind.Heisenbug);
  }
  return {
    spawns,
    spawnIntervalSeconds: Math.max(0.35, 1.6 - waveNumber * 0.12),
  };
}

function pickKind(waveNumber: number, rng: Rng): BugKind {
  const weighted: Array<[BugKind, number]> = [
    [BugKind.OffByOne, 6],
    [BugKind.NullPointer, waveNumber >= 2 ? 2 + waveNumber * 0.3 : 0],
    [BugKind.RaceCondition, waveNumber >= 3 ? 2 + waveNumber * 0.4 : 0],
    [BugKind.MemoryLeak, waveNumber >= 4 ? 1.5 + waveNumber * 0.3 : 0],
  ];
  const total = weighted.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = rng.next() * total;
  for (const [kind, weight] of weighted) {
    roll -= weight;
    if (roll < 0) return kind;
  }
  return BugKind.OffByOne;
}
