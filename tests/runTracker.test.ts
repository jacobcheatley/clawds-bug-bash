import { describe, expect, it } from "vitest";
import { ACHIEVEMENT_SHELLS, AchievementId } from "../src/meta/achievements";
import { newProfile } from "../src/meta/profile";
import { RunTracker } from "../src/meta/runTracker";
import { BugKind } from "../src/sim/bugs";
import { vec } from "../src/sim/vec";
import { emptyBeach } from "./helpers";

const profile = () => newProfile(new Date(2026, 5, 9));

describe("run tracking", () => {
  it("counts squashed bugs and pays for new achievements once", () => {
    const saved = profile();
    const tracker = new RunTracker(saved, null);
    const kill = { type: "bug-killed", kind: BugKind.Heisenbug, pos: vec(0, 0), points: 1 } as const;
    expect(tracker.record([kill], emptyBeach())).toEqual([AchievementId.ObserverEffect]);
    expect(tracker.record([kill], emptyBeach())).toEqual([]);
    expect(saved.bugsSquashed[BugKind.Heisenbug]).toBe(2);
    expect(saved.shells).toBe(ACHIEVEMENT_SHELLS);
  });

  it("a flawless ordinary wave does not count as a flawless boss wave", () => {
    const tracker = new RunTracker(profile(), null);
    expect(tracker.record([{ type: "wave-cleared", wave: 4, isFlawless: true }], emptyBeach())).toEqual([AchievementId.HelloWorld]);
    expect(tracker.record([{ type: "wave-cleared", wave: 5, isFlawless: true }], emptyBeach())).toEqual([AchievementId.AllTestsPass]);
  });

  it("pays out a run exactly once and keeps the best score", () => {
    const saved = profile();
    saved.bestScore = 500;
    const state = emptyBeach();
    state.score = 300;
    state.tokensCollected = 100;
    const tracker = new RunTracker(saved, null);
    const result = tracker.finish(state);
    expect(result.isBestScore).toBe(false);
    expect(saved).toMatchObject({ bestScore: 500, runs: 1, shells: result.shellsEarned });
    expect(result.shellsEarned).toBeGreaterThan(0);
    expect(() => tracker.finish(state)).toThrow(/already paid out/);
  });

  it("yesterday's daily best does not block today's", () => {
    const saved = profile();
    Object.assign(saved, { dailyDate: "2026-06-08", dailyBest: 9000 });
    const state = emptyBeach();
    state.score = 100;
    expect(new RunTracker(saved, "2026-06-09").finish(state).isDailyBest).toBe(true);
    expect(saved.dailyBest).toBe(100);
  });
});
