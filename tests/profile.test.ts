import { describe, expect, it, vi } from "vitest";
import { AchievementId, newlyEarned, type RunFacts } from "../src/meta/achievements";
import { HatId } from "../src/meta/hats";
import { buyPerk, dailySeed, localDateKey, newProfile, ownsHat, parseProfile, wearHat } from "../src/meta/profile";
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

  it("the daily seed changes with the local date", () => {
    expect(localDateKey(JUNE)).toBe("2026-06-09");
    expect(dailySeed("2026-06-09")).not.toBe(dailySeed("2026-06-10"));
  });
});

describe("achievements", () => {
  it("are earned once", () => {
    const facts: RunFacts = {
      state: emptyBeach(), killedKinds: new Set(), wavesCleared: 1, hasFlawlessBossWave: false,
      hasEvolved: false, hasUsedDuck: false, isHard: false, lifetimeBugsSquashed: 0,
    };
    expect(newlyEarned(facts, [])).toEqual([AchievementId.HelloWorld]);
    expect(newlyEarned(facts, [AchievementId.HelloWorld])).toEqual([]);
  });
});
