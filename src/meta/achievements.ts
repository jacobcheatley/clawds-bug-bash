import { BugKind } from "../sim/bugs";
import { PADS } from "../sim/layout";
import { ModelId } from "../sim/models";
import type { GameState } from "../sim/state";
import { FINAL_WAVE } from "../sim/waves";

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
  TicketMaster = "ticket-master",
  SafeRelease = "safe-release",
  FullStack = "full-stack",
  ShipEarly = "ship-early",
  Untangled = "untangled",
  BigModel = "big-model",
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
  [AchievementId.TicketMaster]: { icon: "🎫", title: "Inbox Zero", description: "Close 5 tickets in one run" },
  [AchievementId.SafeRelease]: { icon: "🐢", title: "Safe Release", description: "Walk a hatchling to the sea" },
  [AchievementId.FullStack]: { icon: "🏗️", title: "Full Stack", description: "Have a tower on every pad" },
  [AchievementId.ShipEarly]: { icon: "⏩", title: "Ship It Early", description: "Call 8 waves early in one run" },
  [AchievementId.Untangled]: { icon: "🍝", title: "Untangled", description: "Squash the Spaghetti Code in endless mode" },
  [AchievementId.BigModel]: { icon: "🎼", title: "Magnum Opus", description: "Ship to production as Opus" },
};

/** What the run looks like right now, plus the few facts only events reveal. */
export interface RunFacts {
  state: GameState;
  killedKinds: ReadonlySet<BugKind>;
  wavesCleared: number;
  hasFlawlessBossWave: boolean;
  hasEvolved: boolean;
  hasUsedDuck: boolean;
  hasReleasedHatchling: boolean;
  isHard: boolean;
  lifetimeBugsSquashed: number;
}

const RULES: Record<AchievementId, (facts: RunFacts) => boolean> = {
  [AchievementId.HelloWorld]: (f) => f.wavesCleared >= 1,
  [AchievementId.ObserverEffect]: (f) => f.killedKinds.has(BugKind.Heisenbug),
  [AchievementId.Refactored]: (f) => f.killedKinds.has(BugKind.Monolith),
  [AchievementId.LoopBroken]: (f) => f.wavesCleared >= FINAL_WAVE,
  [AchievementId.ComboFormatter]: (f) => f.state.bestCombo >= 25,
  [AchievementId.WorkingAsIntended]: (f) => f.killedKinds.has(BugKind.Feature),
  [AchievementId.AllTestsPass]: (f) => f.hasFlawlessBossWave,
  [AchievementId.Evolved]: (f) => f.hasEvolved,
  [AchievementId.DuckDebugger]: (f) => f.hasUsedDuck,
  [AchievementId.HardMode]: (f) => f.isHard && f.wavesCleared >= 10,
  [AchievementId.BugThousand]: (f) => f.lifetimeBugsSquashed >= 1000,
  [AchievementId.TicketMaster]: (f) => f.state.questsCompleted >= 5,
  [AchievementId.SafeRelease]: (f) => f.hasReleasedHatchling,
  [AchievementId.FullStack]: (f) => f.state.towers.length === PADS.length,
  [AchievementId.ShipEarly]: (f) => f.state.earlyStarts >= 8,
  [AchievementId.Untangled]: (f) => f.killedKinds.has(BugKind.SpaghettiCode),
  [AchievementId.BigModel]: (f) => f.state.config.model === ModelId.Opus && f.wavesCleared >= FINAL_WAVE,
};

export function newlyEarned(facts: RunFacts, owned: readonly AchievementId[]): AchievementId[] {
  return Object.values(AchievementId).filter((id) => !owned.includes(id) && RULES[id](facts));
}
