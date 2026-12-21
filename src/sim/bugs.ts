export enum BugKind {
  OffByOne = "off-by-one",
  NullPointer = "null-pointer",
  RaceCondition = "race-condition",
  MemoryLeak = "memory-leak",
  LeakDroplet = "leak-droplet",
  Heisenbug = "heisenbug",
}

export interface BugSpec {
  displayName: string;
  maxHp: number;
  speed: number;
  radius: number;
  castleDamage: number;
  points: number;
}

export const BUG_SPECS: Record<BugKind, BugSpec> = {
  [BugKind.OffByOne]: { displayName: "Off-by-one", maxHp: 1, speed: 1.6, radius: 0.35, castleDamage: 1, points: 10 },
  [BugKind.NullPointer]: { displayName: "Null Pointer", maxHp: 3, speed: 1.0, radius: 0.5, castleDamage: 2, points: 30 },
  [BugKind.RaceCondition]: { displayName: "Race Condition", maxHp: 1, speed: 3.2, radius: 0.3, castleDamage: 1, points: 25 },
  [BugKind.MemoryLeak]: { displayName: "Memory Leak", maxHp: 2, speed: 1.1, radius: 0.5, castleDamage: 2, points: 20 },
  [BugKind.LeakDroplet]: { displayName: "Leak Droplet", maxHp: 1, speed: 2.0, radius: 0.25, castleDamage: 1, points: 5 },
  [BugKind.Heisenbug]: { displayName: "The Heisenbug", maxHp: 14, speed: 0.75, radius: 0.85, castleDamage: 5, points: 250 },
};

/** Heisenbugs only exist when observed: within this distance of Clawd they become solid and hittable. */
export const HEISENBUG_OBSERVE_RADIUS = 4.5;
