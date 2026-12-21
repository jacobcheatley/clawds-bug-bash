import { BugKind } from "../sim/bugs";
import type { GameState } from "../sim/state";

export enum AchievementId {
  HelloWorld = "hello-world",
  ObserverEffect = "observer-effect",
  Refactored = "refactored",
  LoopBroken = "loop-broken",
  ComboFormatter = "combo-formatter",
  WorkingAsIntended = "working-as-intended",
  AllTestsPass = "all-tests-pass",
  Evolved = "evolved",
  DuckDebugger = "duck-debugger",
  HardMode = "hard-mode",
  BugThousand = "bug-thousand",
}

export interface Achievement {
  title: string;
  description: string;
  icon: string;
}

export const ACHIEVEMENT_SHELLS = 25;

export const ACHIEVEMENTS: Record<AchievementId, Achievement> = {
  [AchievementId.HelloWorld]: { icon: "👋", title: "Hello, World", description: "Clear your first wave" },
  [AchievementId.ObserverEffect]: { icon: "👁️", title: "Observer Effect", description: "Squash a Heisenbug" },
  [AchievementId.Refactored]: { icon: "🧱", title: "Refactored", description: "Break up the Monolith" },
  [AchievementId.LoopBroken]: { icon: "♾️", title: "break;", description: "Escape the Infinite Loop and ship it" },
  [AchievementId.ComboFormatter]: { icon: "🎯", title: "Batch Processing", description: "Reach a 25 combo" },
  [AchievementId.WorkingAsIntended]: { icon: "✨", title: "Working as Intended", description: "Catch a Feature" },
  [AchievementId.AllTestsPass]: { icon: "✅", title: "All Tests Pass", description: "Clear a boss wave without castle damage" },
  [AchievementId.Evolved]: { icon: "🧬", title: "Major Version", description: "Take an evolution" },
  [AchievementId.DuckDebugger]: { icon: "🦆", title: "It Listens", description: "Deploy a rubber duck" },
  [AchievementId.HardMode]: { icon: "🔥", title: "Works in Production", description: "Clear wave 10 on Hard" },
  [AchievementId.BugThousand]: { icon: "🏆", title: "Zero Backlog", description: "Squash 1,000 bugs in total" },
};

/** What the run looks like right now, plus the few facts only events reveal. */
export interface RunFacts {
  state: GameState;
  killedKinds: ReadonlySet<BugKind>;
  wavesCleared: number;
  hasFlawlessBossWave: boolean;
  hasEvolved: boolean;
  hasUsedDuck: boolean;
  isHard: boolean;
  lifetimeBugsSquashed: number;
}

const RULES: Record<AchievementId, (facts: RunFacts) => boolean> = {
  [AchievementId.HelloWorld]: (f) => f.wavesCleared >= 1,
  [AchievementId.ObserverEffect]: (f) => f.killedKinds.has(BugKind.Heisenbug),
  [AchievementId.Refactored]: (f) => f.killedKinds.has(BugKind.Monolith),
  [AchievementId.LoopBroken]: (f) => f.wavesCleared >= 15,
  [AchievementId.ComboFormatter]: (f) => f.state.bestCombo >= 25,
  [AchievementId.WorkingAsIntended]: (f) => f.killedKinds.has(BugKind.Feature),
  [AchievementId.AllTestsPass]: (f) => f.hasFlawlessBossWave,
  [AchievementId.Evolved]: (f) => f.hasEvolved,
  [AchievementId.DuckDebugger]: (f) => f.hasUsedDuck,
  [AchievementId.HardMode]: (f) => f.isHard && f.wavesCleared >= 10,
  [AchievementId.BugThousand]: (f) => f.lifetimeBugsSquashed >= 1000,
};

export function newlyEarned(facts: RunFacts, owned: readonly AchievementId[]): AchievementId[] {
  return Object.values(AchievementId).filter((id) => !owned.includes(id) && RULES[id](facts));
}
