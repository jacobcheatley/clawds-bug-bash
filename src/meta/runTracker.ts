import { BugKind } from "../sim/bugs";
import { Difficulty } from "../sim/difficulty";
import { shellReward } from "../sim/game";
import { QuestKind } from "../sim/quests";
import type { GameEvent, GameState } from "../sim/state";
import { PowerUpKind } from "../sim/state";
import { upgradeById } from "../sim/upgrades";
import { isBossWave } from "../sim/waves";
import { ACHIEVEMENT_SHELLS, newlyEarned, type AchievementId } from "./achievements";
import { lifetimeBugs, type Profile } from "./profile";

export interface RunResult {
  shellsEarned: number;
  isBestScore: boolean;
  isDailyBest: boolean;
}

/** Watches one run and writes what it earned into the profile. */
export class RunTracker {
  private readonly killedKinds = new Set<BugKind>();
  private wavesCleared = 0;
  private hasFlawlessBossWave = false;
  private hasEvolved = false;
  private hasUsedDuck = false;
  private hasReleasedHatchling = false;
  private isFinished = false;

  constructor(private readonly profile: Profile, private readonly dailyDate: string | null) {}

  /** Returns achievements unlocked by these events; their shells are paid immediately. */
  record(events: readonly GameEvent[], state: GameState): AchievementId[] {
    for (const event of events) {
      if (event.type === "bug-killed") {
        this.killedKinds.add(event.kind);
        this.profile.bugsSquashed[event.kind] = (this.profile.bugsSquashed[event.kind] ?? 0) + 1;
      } else if (event.type === "wave-cleared") {
        this.wavesCleared = event.wave;
        if (event.isFlawless && isBossWave(event.wave)) this.hasFlawlessBossWave = true;
      } else if (event.type === "upgrade-chosen") {
        if (upgradeById(event.id).evolvesFrom) this.hasEvolved = true;
      } else if (event.type === "power-up-collected") {
        if (event.kind === PowerUpKind.RubberDuck) this.hasUsedDuck = true;
      } else if (event.type === "chest-opened") {
        if (event.ids.some((id) => upgradeById(id).evolvesFrom)) this.hasEvolved = true;
      } else if (event.type === "quest-completed") {
        if (event.kind === QuestKind.Hatchling) this.hasReleasedHatchling = true;
      }
    }
    const earned = newlyEarned(
      {
        state,
        killedKinds: this.killedKinds,
        wavesCleared: this.wavesCleared,
        hasFlawlessBossWave: this.hasFlawlessBossWave,
        hasEvolved: this.hasEvolved,
        hasUsedDuck: this.hasUsedDuck,
        hasReleasedHatchling: this.hasReleasedHatchling,
        isHard: state.config.difficulty === Difficulty.Hard,
        lifetimeBugsSquashed: lifetimeBugs(this.profile),
      },
      this.profile.achievements,
    );
    this.profile.achievements.push(...earned);
    this.profile.shells += earned.length * ACHIEVEMENT_SHELLS;
    return earned;
  }

  finish(state: GameState): RunResult {
    if (this.isFinished) throw new Error("RunTracker.finish: this run was already paid out");
    this.isFinished = true;
    const { profile } = this;
    const shellsEarned = shellReward(state);
    profile.shells += shellsEarned;
    profile.runs += 1;
    const isBestScore = state.score > profile.bestScore;
    profile.bestScore = Math.max(profile.bestScore, state.score);
    profile.bestWave = Math.max(profile.bestWave, state.wave);
    let isDailyBest = false;
    if (this.dailyDate !== null) {
      const previous = profile.dailyDate === this.dailyDate ? profile.dailyBest : 0;
      isDailyBest = state.score > previous;
      profile.dailyDate = this.dailyDate;
      profile.dailyBest = Math.max(previous, state.score);
    }
    return { shellsEarned, isBestScore, isDailyBest };
  }
}
