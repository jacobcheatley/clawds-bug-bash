import { describe, expect, it, vi } from "vitest";
import { AchievementId, newlyEarned, type RunFacts } from "../src/meta/achievements";
import { HatId } from "../src/meta/hats";
import { buyPerk, dailySeed, isModelUnlocked, localDateKey, newProfile, ownsHat, parseProfile, wearHat } from "../src/meta/profile";
import { ModelId, MODELS } from "../src/sim/models";
import { PerkId, PERKS } from "../src/sim/perks";
import { emptyBeach } from "./helpers";

const JUNE = new Date(2026, 5, 9);
const DECEMBER = new Date(2026, 11, 22);

describe("profile", () => {
  it("survives a save and load", () => {
    const profile = newProfile(JUNE);
    profile.shells = 500;
    buyPerk(profile, PerkId.LegDay);
    wearHat(profile, HatId.Party);
    profile.settings.musicVolume = 0;
    const loaded = parseProfile(JSON.stringify(profile), JUNE);
    expect(loaded).toMatchObject({ shells: profile.shells, perks: profile.perks, hat: HatId.Party, settings: profile.settings });
  });

  it("keeps the valid parts of a damaged save", () => {
    const loaded = parseProfile('{"shells": 40, "hat": "fez", "perks": {"leg-day": 999}, "settings": {"musicVolume": 7}}', JUNE);
    expect(loaded.shells).toBe(40);
    expect(loaded.hat).toBe(HatId.None);
    expect(loaded.perks[PerkId.LegDay]).toBe(PERKS[PerkId.LegDay].costs.length);
    expect(loaded.settings).toEqual(newProfile(JUNE).settings);
  });

  it("starts fresh, with a warning, when the save is not JSON", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(parseProfile("{oops", JUNE)).toEqual(newProfile(JUNE));
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it("is festive in December only", () => {
    expect(newProfile(DECEMBER).hat).toBe(HatId.Festive);
    expect(newProfile(JUNE).settings.festiveDecorations).toBe(false);
  });

  it("perks cost shells and stop at their maximum", () => {
    const profile = newProfile(JUNE);
    expect(buyPerk(profile, PerkId.Intern)).toBe(false);
    profile.shells = 1000;
    expect(buyPerk(profile, PerkId.Intern)).toBe(true);
    expect(buyPerk(profile, PerkId.Intern)).toBe(false);
    expect(profile.shells).toBe(1000 - PERKS[PerkId.Intern].costs[0]);
  });

  it("achievement hats cannot be bought", () => {
    const profile = newProfile(JUNE);
    profile.shells = 9999;
    expect(wearHat(profile, HatId.Crown)).toBe(false);
    profile.achievements.push(AchievementId.LoopBroken);
    expect(ownsHat(profile, HatId.Crown)).toBe(true);
  });

  it("a version 2 save keeps its progress and gains defaults for what is new", () => {
    const { model, autoSnap, ...oldSettings } = newProfile(JUNE).settings;
    const loaded = parseProfile(JSON.stringify({ ...newProfile(JUNE), shells: 70, perks: { [PerkId.LegDay]: 2 }, settings: oldSettings }), JUNE);
    expect(loaded.settings).toMatchObject({ model, autoSnap });
    expect(loaded).toMatchObject({ shells: 70, perks: { [PerkId.LegDay]: 2, [PerkId.SeedFunding]: 0 } });
  });

  it("models unlock in order of strength by getting further", () => {
    const profile = newProfile(JUNE);
    const ladder = [ModelId.Haiku, ModelId.Sonnet, ModelId.Opus, ModelId.Fable, ModelId.Mythos];
    const unlockedAt = (bestWave: number) => Object.values(ModelId).filter((id) => isModelUnlocked({ bestWave }, id));
    expect(profile.settings.model).toBe(ModelId.Haiku);
    expect(ladder.map((id) => unlockedAt(MODELS[id].unlockWave))).toEqual(ladder.map((_, i) => ladder.slice(0, i + 1)));
  });

  it("a save that picked a model it has not unlocked falls back to the first one", () => {
    const saved = newProfile(JUNE);
    saved.settings.model = ModelId.Opus;
    expect(parseProfile(JSON.stringify(saved), JUNE).settings.model).toBe(ModelId.Haiku);
    saved.bestWave = MODELS[ModelId.Opus].unlockWave;
    expect(parseProfile(JSON.stringify(saved), JUNE).settings.model).toBe(ModelId.Opus);
  });

  it("the daily seed changes with the local date", () => {
    expect(localDateKey(JUNE)).toBe("2026-06-09");
    expect(dailySeed("2026-06-09")).not.toBe(dailySeed("2026-06-10"));
  });
});

describe("achievements", () => {
  it("are earned once", () => {
    const facts: RunFacts = {
      state: emptyBeach(), killedKinds: new Set(), wavesCleared: 1, hasFlawlessBossWave: false,
      hasEvolved: false, hasUsedDuck: false, hasReleasedHatchling: false, isHard: false, lifetimeBugsSquashed: 0,
    };
    expect(newlyEarned(facts, [])).toEqual([AchievementId.HelloWorld]);
    expect(newlyEarned(facts, [AchievementId.HelloWorld])).toEqual([]);
  });
});
