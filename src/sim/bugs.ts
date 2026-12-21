export enum BugKind {
  OffByOne = "off-by-one",
  NullPointer = "null-pointer",
  RaceCondition = "race-condition",
  MemoryLeak = "memory-leak",
  LeakDroplet = "leak-droplet",
  ForkBomb = "fork-bomb",
  ZeroDay = "zero-day",
  Regression = "regression",
  Deadlock = "deadlock",
  Feature = "feature",
  Heisenbug = "heisenbug",
  Monolith = "monolith",
  InfiniteLoop = "infinite-loop",
  SpaghettiCode = "spaghetti-code",
}

export interface BugSpec {
  displayName: string;
  description: string;
  maxHp: number;
  speed: number;
  radius: number;
  castleDamage: number;
  points: number;
  isBoss: boolean;
}

export const BUG_SPECS: Record<BugKind, BugSpec> = {
  [BugKind.OffByOne]: {
    displayName: "Off-by-one", description: "Small, common, and always one step from where you expected.",
    maxHp: 1, speed: 1.6, radius: 0.35, castleDamage: 1, points: 10, isBoss: false,
  },
  [BugKind.NullPointer]: {
    displayName: "Null Pointer", description: "Armoured. Takes a few snaps to dereference.",
    maxHp: 3, speed: 1.0, radius: 0.5, castleDamage: 2, points: 30, isBoss: false,
  },
  [BugKind.RaceCondition]: {
    displayName: "Race Condition", description: "Fast and unpredictable. Timing is everything.",
    maxHp: 1, speed: 3.2, radius: 0.3, castleDamage: 1, points: 25, isBoss: false,
  },
  [BugKind.MemoryLeak]: {
    displayName: "Memory Leak", description: "Pop it and it leaks droplets everywhere.",
    maxHp: 2, speed: 1.1, radius: 0.5, castleDamage: 2, points: 20, isBoss: false,
  },
  [BugKind.LeakDroplet]: {
    displayName: "Leak Droplet", description: "What is left after a leak. Mop it up.",
    maxHp: 1, speed: 2.0, radius: 0.25, castleDamage: 1, points: 5, isBoss: false,
  },
  [BugKind.ForkBomb]: {
    displayName: "Fork Bomb", description: "Copies itself while it lives. Do not leave it running.",
    maxHp: 2, speed: 0.9, radius: 0.4, castleDamage: 1, points: 20, isBoss: false,
  },
  [BugKind.ZeroDay]: {
    displayName: "Zero-Day", description: "Tunnels under the sand, untouchable, until it is nearly at the castle.",
    maxHp: 2, speed: 1.5, radius: 0.4, castleDamage: 3, points: 40, isBoss: false,
  },
  [BugKind.Regression]: {
    displayName: "Regression", description: "Brings back damage you already fixed. Squash it before its friends.",
    maxHp: 3, speed: 0.95, radius: 0.45, castleDamage: 1, points: 45, isBoss: false,
  },
  [BugKind.Deadlock]: {
    displayName: "Deadlock", description: "Towers near it stop working. This one needs a claw.",
    maxHp: 4, speed: 0.9, radius: 0.5, castleDamage: 2, points: 50, isBoss: false,
  },
  [BugKind.Feature]: {
    displayName: "The Feature", description: "It is not a bug! Harmless, golden, runs away. Catch it for treasure.",
    maxHp: 3, speed: 3.6, radius: 0.45, castleDamage: 0, points: 150, isBoss: false,
  },
  [BugKind.Heisenbug]: {
    displayName: "The Heisenbug", description: "Flickers out of existence when you stand near it. Snap while it is solid.",
    maxHp: 16, speed: 0.8, radius: 0.85, castleDamage: 4, points: 250, isBoss: true,
  },
  [BugKind.Monolith]: {
    displayName: "The Monolith", description: "Huge, slow, and constantly shipping microservices.",
    maxHp: 30, speed: 0.55, radius: 1.3, castleDamage: 6, points: 500, isBoss: true,
  },
  [BugKind.InfiniteLoop]: {
    displayName: "The Infinite Loop", description: "Circles the island, closer every lap. Break the loop.",
    maxHp: 38, speed: 4.6, radius: 0.95, castleDamage: 5, points: 800, isBoss: true,
  },
  [BugKind.SpaghettiCode]: {
    displayName: "Spaghetti Code", description: "Tentacles everywhere. Leave the red circles, or dash through the slam.",
    maxHp: 52, speed: 0.42, radius: 1.4, castleDamage: 7, points: 1200, isBoss: true,
  },
};

/** Within this distance of Clawd a Heisenbug starts phasing in and out. */
export const HEISENBUG_OBSERVE_RADIUS = 4.5;
/** Zero-days surface once they are this close to the castle. */
export const ZERO_DAY_SURFACE_RADIUS = 7;
