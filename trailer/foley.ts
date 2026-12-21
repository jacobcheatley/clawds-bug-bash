import type { Synth } from "../src/audio/synth";
import { toSeconds } from "./tempo";

/** The sounds of the graphics, which the game itself has no use for. Lengths are in beats. */
export class Foley {
  private readonly out: GainNode;

  constructor(private readonly synth: Synth) {
    this.out = synth.gain(0.5, synth.output, synth.gain(0.18, synth.reverb));
  }

  private get now(): number {
    return this.synth.ctx.currentTime;
  }

  /** Noise swept through a filter, swelling to a peak and gone. */
  private sweep(seconds: number, fromHz: number, toHz: number, volume: number, peakAt: number): void {
    const { synth, now } = this;
    const filter = synth.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(fromHz, now);
    filter.frequency.exponentialRampToValueAtTime(toHz, now + seconds);
    const swell = synth.gain(0.0001, this.out);
    swell.gain.setValueAtTime(0.0001, now);
    swell.gain.exponentialRampToValueAtTime(volume, now + seconds * peakAt);
    swell.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
    filter.connect(swell);
    // The noise buffer is a second long, and each grain fades, so overlapping grains make a steady hiss.
    for (let at = 0; at < seconds; at += 0.1) synth.noise({ seconds: 0.4, volume: 1, filter: "allpass", frequency: 1000 }, now + at, filter);
  }

  whoosh(beats = 1): void {
    this.sweep(toSeconds(beats), 300, 3800, 0.7, 0.6);
  }

  riser(beats: number): void {
    const seconds = toSeconds(beats);
    this.sweep(seconds, 200, 7000, 0.6, 0.97);
    this.synth.tone({ from: 110, to: 880, seconds, wave: "sawtooth", volume: 0.09, attack: seconds * 0.95, detune: 14 }, this.now, this.out);
  }

  impact(): void {
    const { synth, now, out } = this;
    synth.tone({ from: 120, to: 30, seconds: 1.1, wave: "sine", volume: 1.1 }, now, out);
    synth.tone({ from: 220, to: 55, seconds: 0.18, wave: "square", volume: 0.16 }, now, out);
    synth.noise({ seconds: 0.5, volume: 0.6, filter: "lowpass", frequency: 1800 }, now, out);
  }

  thud(): void {
    const { synth, now, out } = this;
    synth.tone({ from: 170, to: 55, seconds: 0.2, wave: "sine", volume: 0.7 }, now, out);
    synth.noise({ seconds: 0.06, volume: 0.3, filter: "bandpass", frequency: 2200 }, now, out);
  }

  key(): void {
    const { synth, now, out } = this;
    synth.noise({ seconds: 0.025, volume: 0.35, filter: "bandpass", frequency: 2600 + Math.random() * 1600 }, now, out);
    synth.tone({ from: 320 + Math.random() * 60, to: 180, seconds: 0.03, wave: "square", volume: 0.05 }, now, out);
  }

  heartbeat(): void {
    const { synth, now, out } = this;
    for (const delay of [0, 0.17]) synth.tone({ from: 66, to: 40, seconds: 0.24, wave: "sine", volume: 1 }, now + delay, out);
  }
}
