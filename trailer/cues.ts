import type { Sound } from "../src/audio/sound";
import type { Foley } from "./foley";
import type { TrailerMusic } from "./music";

export interface SoundStage {
  sound: Sound;
  foley: Foley;
  music: TrailerMusic;
}

/** A sound and when it plays, in beats: from the start of the shot in the storyboard, from the start of the film once cut together. */
export interface Cue {
  at: number;
  play(stage: SoundStage): void;
}

export const later = (cues: readonly Cue[], beats: number): Cue[] => cues.map((cue) => ({ ...cue, at: cue.at + beats }));
