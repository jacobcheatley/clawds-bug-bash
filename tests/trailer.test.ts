import { describe, expect, it } from "vitest";
import { ARRANGEMENT, STORYBOARD } from "../trailer/storyboard";
import { BEATS_PER_BAR, toSeconds } from "../trailer/tempo";

const filmBeats = STORYBOARD.reduce((sum, { beats }) => sum + beats, 0);

describe("trailer", () => {
  it("runs for 90 seconds, and so does its music", () => {
    expect(toSeconds(filmBeats)).toBe(90);
    expect(ARRANGEMENT.reduce((sum, { bars }) => sum + bars, 0) * BEATS_PER_BAR).toBe(filmBeats);
  });

  it("gives every shot its own name, so that one can be filmed again by itself", () => {
    expect(new Set(STORYBOARD.map(({ id }) => id)).size).toBe(STORYBOARD.length);
  });

  it("no graphic makes a sound before its shot begins or after it ends", () => {
    for (const { id, beats, graphics = [], cues = [] } of STORYBOARD) {
      for (const { at } of [...cues, ...graphics.flatMap((graphic) => graphic.cues)]) {
        expect(at, id).toBeGreaterThanOrEqual(0);
        expect(at, id).toBeLessThan(beats);
      }
    }
  });
});
