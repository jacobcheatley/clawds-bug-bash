import { describe, expect, it } from "vitest";
import { layerLevels, Scene, scoreFor, type MusicMood } from "../src/audio/music";
import { ACT_SCORES, BOSS_SCORE, chordAt, FESTIVE_MENU_SCORE, MENU_SCORE, noteAt, STEPS_PER_BAR } from "../src/audio/scores";

const mood = (overrides: Partial<MusicMood>): MusicMood => ({ scene: Scene.Wave, actIndex: 0, intensity: 0, isCastleInDanger: false, isFestive: false, isMuffled: false, ...overrides });

describe("scores", () => {
  it("every pattern fills its bar", () => {
    for (const { kick, snare, bass } of [...ACT_SCORES, BOSS_SCORE, MENU_SCORE, FESTIVE_MENU_SCORE]) {
      expect([kick, snare, bass].map((pattern) => pattern.length)).toEqual([STEPS_PER_BAR, STEPS_PER_BAR, STEPS_PER_BAR]);
    }
  });

  it("scale degrees run past the octave in both directions", () => {
    const major = ACT_SCORES[0];
    expect([-1, 0, 7, 9].map((degree) => noteAt(major, degree))).toEqual([59, 60, 72, 76]);
    expect(chordAt(major, 0)).toEqual([60, 64, 67]);
  });
});

describe("adaptive layers", () => {
  it("drums stay out of the preparation and build with the crowd", () => {
    expect(layerLevels(mood({ scene: Scene.Prep })).drums).toBe(0);
    expect(layerLevels(mood({ intensity: 1 })).drums).toBeGreaterThan(layerLevels(mood({ intensity: 0.1 })).drums);
  });

  it("a boss brings its own tune, and December changes the menu", () => {
    expect(scoreFor(mood({ scene: Scene.Boss }))).toBe(BOSS_SCORE);
    expect(scoreFor(mood({ scene: Scene.Menu, isFestive: true }))).toBe(FESTIVE_MENU_SCORE);
    expect(scoreFor(mood({ actIndex: 2 }))).toBe(ACT_SCORES[2]);
  });
});
