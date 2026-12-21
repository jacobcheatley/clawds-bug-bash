import { Band, type Accompaniment, type Layer, type Section } from "../src/audio/music";
import { chordAt, STEPS_PER_BAR, type Score } from "../src/audio/scores";
import type { Synth } from "../src/audio/synth";
import type { Cue } from "./cues";
import { BEATS_PER_BAR, BPM, SECONDS_PER_BEAT, toSeconds } from "./tempo";

/** A stretch of music. Whatever is not listed in `levels` is silent. */
export interface Passage {
  bars: number;
  score: Score;
  section: Section;
  levels: Partial<Record<Layer, number>>;
  isBoss?: boolean;
  /** Filter cutoff the passage glides to, for shutting the music behind a door. */
  cutoffHz?: number;
}

const OPEN_HZ = 16000;
const SEMIQUAVER = SECONDS_PER_BEAT / 4;

/** Plays a fixed arrangement, one cue per bar, in time with the cuts. */
export class TrailerMusic implements Accompaniment {
  private readonly bus: GainNode;
  private readonly wet: GainNode;
  private readonly filter: BiquadFilterNode;
  private readonly band: Band;
  private readonly bars: ReadonlyArray<{ passage: Passage; bar: number }>;
  private volume = 0;

  constructor(private readonly synth: Synth, arrangement: readonly Passage[]) {
    this.bars = arrangement.flatMap((passage) => Array.from({ length: passage.bars }, (_, bar) => ({ passage, bar })));
    this.bus = synth.gain(0, synth.output);
    this.wet = synth.gain(0, synth.reverb);
    this.filter = synth.ctx.createBiquadFilter();
    this.filter.frequency.value = OPEN_HZ;
    this.filter.connect(this.bus);
    this.filter.connect(synth.gain(0.22, this.wet));
    this.band = new Band(synth, this.filter);
  }

  setVolume(volume: number): void {
    this.volume = volume;
    this.bus.gain.value = this.wet.gain.value = volume;
  }

  /** The arrangement decides the mood. */
  setMood(): void {}

  duck(seconds: number): void {
    const { currentTime } = this.synth.ctx;
    this.bus.gain.setTargetAtTime(this.volume * 0.35, currentTime, 0.02);
    this.bus.gain.setTargetAtTime(this.volume, currentTime + seconds * 0.6, 0.2);
  }

  chordNote(index: number): number {
    const bar = Math.floor(this.synth.ctx.currentTime / toSeconds(BEATS_PER_BAR));
    const { passage, bar: barOfPassage } = this.bars[Math.min(bar, this.bars.length - 1)];
    const chord = chordAt(passage.score, barOfPassage);
    return chord[index % chord.length] + 12 * Math.floor(index / chord.length);
  }

  playBar(index: number): void {
    const { passage, bar } = this.bars[index];
    const start = toSeconds(index * BEATS_PER_BAR);
    if (bar === 0) {
      this.band.setLevels(passage.levels, start, 0.03);
      this.filter.frequency.setTargetAtTime(passage.cutoffHz ?? OPEN_HZ, start, passage.cutoffHz ? 0.4 : 0.02);
    }
    for (let beat = 0; beat < STEPS_PER_BAR; beat++) {
      const { section, isBoss = false } = passage;
      this.band.playStep({ score: { ...passage.score, bpm: BPM }, section, bar, beat, isBoss }, start + beat * SEMIQUAVER);
    }
  }
}

export const musicCues = (arrangement: readonly Passage[]): Cue[] =>
  Array.from({ length: arrangement.reduce((sum, { bars }) => sum + bars, 0) }, (_, bar) => ({
    at: bar * BEATS_PER_BAR,
    play: ({ music }) => music.playBar(bar),
  }));
