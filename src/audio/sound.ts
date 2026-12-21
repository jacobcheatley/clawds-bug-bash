import { PowerUpKind } from "../sim/state";
import { TowerKind } from "../sim/towers";
import { Music, type Accompaniment, type MusicMood } from "./music";
import { midiToHz, Synth, type Noise, type Tone } from "./synth";

type Effect = Tone & { delay?: number };

/** Relative loudness at full slider: music sits under the effects. */
const MUSIC_LEVEL = 0.5;
const EFFECTS_LEVEL = 0.55;
const PITCH_JITTER = 0.04;
/** Tokens picked up in quick succession climb the chord. */
const LADDER_RESET_SECONDS = 0.9;
const LADDER_TOP = 9;

export interface Performers {
  synth: Synth;
  music: Accompaniment;
}
interface Rig extends Performers {
  effects: GainNode;
}

function livePerformers(): Performers {
  const synth = new Synth(new AudioContext());
  return { synth, music: new Music(synth) };
}

/** Every noise the game makes. Effects take a stereo position from -1 (left) to 1 (right). */
export class Sound {
  /** Null until the first key or pointer press, because browsers block audio before one. */
  private rig: Rig | null = null;
  private musicVolume = 0;
  private effectsVolume = 0;
  private mood: MusicMood | null = null;
  private readonly lastPlayedAt = new Map<string, number>();
  private ladder = 0;

  constructor(private readonly hirePerformers: () => Performers = livePerformers) {}

  unlock(): void {
    if (this.rig) return;
    const { synth, music } = this.hirePerformers();
    const effects = synth.gain(0, synth.output, synth.gain(0.12, synth.reverb));
    this.rig = { synth, music, effects };
    this.setVolumes(this.musicVolume, this.effectsVolume);
    if (this.mood) this.rig.music.setMood(this.mood);
  }

  setVolumes(music: number, effects: number): void {
    this.musicVolume = music;
    this.effectsVolume = effects;
    this.rig?.music.setVolume(music * MUSIC_LEVEL);
    if (this.rig) this.rig.effects.gain.value = effects * EFFECTS_LEVEL;
  }

  /** Cheap to call every frame: nothing happens until the mood changes. */
  setMood(mood: MusicMood): void {
    const { mood: current } = this;
    if (current && (Object.keys(mood) as Array<keyof MusicMood>).every((key) => mood[key] === current[key])) return;
    this.mood = mood;
    this.rig?.music.setMood(mood);
  }

  /** Stops the audio clock, so a throttled background tab cannot pile up overdue notes. */
  suspend(): void {
    void this.liveContext()?.suspend();
  }

  resume(): void {
    void this.liveContext()?.resume();
  }

  private liveContext(): AudioContext | null {
    const ctx = this.rig?.synth.ctx;
    return ctx instanceof AudioContext ? ctx : null;
  }

  /** True when this effect just played; dozens at once would be mud rather than impact. */
  private isCrowded(name: string, gapSeconds: number): boolean {
    const now = this.rig?.synth.ctx.currentTime ?? 0;
    if (now - (this.lastPlayedAt.get(name) ?? -Infinity) < gapSeconds) return true;
    this.lastPlayedAt.set(name, now);
    return false;
  }

  private output({ synth, effects }: Rig, pan: number): AudioNode {
    if (pan === 0) return effects;
    const panner = synth.ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    panner.connect(effects);
    return panner;
  }

  private play(pan: number, ...tones: Effect[]): void {
    if (!this.rig || this.effectsVolume === 0) return;
    const { synth } = this.rig;
    const out = this.output(this.rig, pan);
    const jitter = 1 + (Math.random() - 0.5) * 2 * PITCH_JITTER;
    for (const { delay = 0, ...tone } of tones) {
      synth.tone({ ...tone, from: tone.from * jitter, to: (tone.to ?? tone.from) * jitter }, synth.ctx.currentTime + delay, out);
    }
  }

  private hiss(pan: number, seconds: number, volume: number, frequency: number, filter: Noise["filter"] = "lowpass"): void {
    if (!this.rig || this.effectsVolume === 0) return;
    const { synth } = this.rig;
    synth.noise({ seconds, volume, filter, frequency }, synth.ctx.currentTime, this.output(this.rig, pan));
  }

  /** Notes of the chord the music is playing, by index, so jingles are always in key. */
  private jingle(indexes: readonly number[], gap: number, seconds: number, volume = 0.3): void {
    if (!this.rig || this.effectsVolume === 0) return;
    const { synth, music, effects } = this.rig;
    indexes.forEach((index, i) => {
      const from = midiToHz(music.chordNote(index));
      const at = synth.ctx.currentTime + i * gap;
      synth.tone({ from, seconds, wave: "triangle", volume }, at, effects);
      synth.tone({ from: from * 2, seconds: seconds * 0.6, wave: "sine", volume: volume * 0.35 }, at, effects);
    });
  }

  private note(index: number): number {
    return midiToHz(this.rig?.music.chordNote(index) ?? 60);
  }

  snap(hits: number, pan: number): void {
    // Two quick clicks: the claw closes, then connects.
    this.play(pan, { from: 950, to: 420, seconds: 0.045, wave: "square", volume: 0.1 });
    this.hiss(pan, 0.03, 0.2, 3800, "highpass");
    if (hits > 0) {
      this.play(pan, { from: 190, to: 70, seconds: 0.11, wave: "sine", volume: 0.5 }, { from: 1300, to: 500, seconds: 0.06, wave: "square", volume: 0.1, delay: 0.02 });
      this.hiss(pan, 0.07, 0.4, 2400);
    }
  }

  squash(combo: number, pan: number): void {
    if (this.isCrowded("squash", 0.025)) return;
    const pitch = this.note(Math.min(3 + Math.floor(combo / 3), 11));
    this.play(pan, { from: pitch, to: pitch * 1.5, seconds: 0.1, wave: "triangle", volume: 0.3 });
    this.hiss(pan, 0.06, 0.25, 900);
  }

  crit(pan: number): void {
    if (this.isCrowded("crit", 0.05)) return;
    this.play(pan, { from: 1500, to: 2600, seconds: 0.1, wave: "square", volume: 0.1 });
  }

  chain(pan: number): void {
    if (this.isCrowded("chain", 0.05)) return;
    this.hiss(pan, 0.12, 0.3, 4500, "highpass");
  }

  token(pan: number): void {
    const now = this.rig?.synth.ctx.currentTime ?? 0;
    const isRun = now - (this.lastPlayedAt.get("token") ?? -Infinity) < LADDER_RESET_SECONDS;
    if (this.isCrowded("token", 0.035)) return;
    this.ladder = isRun ? Math.min(LADDER_TOP, this.ladder + 1) : 0;
    this.play(pan, { from: this.note(3 + this.ladder), seconds: 0.12, wave: "sine", volume: 0.16 });
  }

  bubble(pan: number): void {
    this.play(pan, { from: 420, to: 900, seconds: 0.08, wave: "sine", volume: 0.16 });
  }

  bubblePop(pan: number): void {
    if (this.isCrowded("bubble-pop", 0.04)) return;
    this.play(pan, { from: 900, to: 300, seconds: 0.05, wave: "sine", volume: 0.18 });
  }

  clawThrown(pan: number): void {
    this.hiss(pan, 0.22, 0.22, 1600, "bandpass");
    this.play(pan, { from: 300, to: 640, seconds: 0.2, wave: "triangle", volume: 0.12 });
  }

  dash(pan: number): void {
    this.hiss(pan, 0.2, 0.4, 1100);
    this.play(pan, { from: 240, to: 520, seconds: 0.14, wave: "sine", volume: 0.16 });
  }

  castleHit(damage: number): void {
    this.rig?.music.duck(0.15);
    this.play(0, { from: 150, to: 45, seconds: 0.3 + damage * 0.05, wave: "sawtooth", volume: 0.32 });
    this.hiss(0, 0.35, 0.5, 500);
  }

  ultrathink(): void {
    this.rig?.music.duck(0.6);
    this.play(0, ...[0, 2, 4, 6].map((index, i) => ({ from: this.note(index), to: this.note(index + 3), seconds: 0.55, wave: "sawtooth" as const, volume: 0.1, delay: i * 0.05, detune: 10 })));
    this.play(0, { from: 90, to: 32, seconds: 0.9, wave: "sine", volume: 0.7 });
    this.hiss(0, 0.8, 0.45, 1500);
  }

  powerUp(kind: PowerUpKind): void {
    if (kind === PowerUpKind.Chest) return;
    if (kind === PowerUpKind.RubberDuck) {
      this.play(0, { from: 700, to: 1300, seconds: 0.09, wave: "sawtooth", volume: 0.18 }, { from: 1300, to: 600, seconds: 0.12, wave: "sawtooth", volume: 0.18, delay: 0.1 });
    } else if (kind === PowerUpKind.Breakpoint) {
      this.play(0, { from: 1200, to: 120, seconds: 0.5, wave: "triangle", volume: 0.35 });
    } else {
      this.jingle([0, 1, 2, 3], 0.05, 0.14);
    }
  }

  towerBuilt(level: number): void {
    // Knock, knock, then a chord that grows with the tower.
    this.play(0, { from: 220, to: 160, seconds: 0.07, wave: "square", volume: 0.18 }, { from: 260, to: 190, seconds: 0.07, wave: "square", volume: 0.18, delay: 0.09 });
    this.jingle([2, 3, 4, 5, 6].slice(0, level + 2), 0.07, 0.25, 0.22);
  }

  towerRecycled(): void {
    this.hiss(0, 0.3, 0.35, 900);
    this.jingle([3, 1], 0.08, 0.15, 0.2);
  }

  towerFired(kind: TowerKind, pan: number): void {
    if (this.isCrowded(kind, 0.07)) return;
    if (kind === TowerKind.GarbageCollector) this.play(pan, { from: 130, to: 260, seconds: 0.13, wave: "sine", volume: 0.3 });
    else this.play(pan, { from: 1150, to: 700, seconds: 0.05, wave: "triangle", volume: 0.12 });
  }

  coconut(pan: number): void {
    if (this.isCrowded("coconut", 0.06)) return;
    this.play(pan, { from: 170, to: 50, seconds: 0.18, wave: "sine", volume: 0.42 });
    this.hiss(pan, 0.14, 0.3, 700);
  }

  regression(pan: number): void {
    if (this.isCrowded("regression", 0.4)) return;
    this.play(pan, { from: 330, to: 262, seconds: 0.25, wave: "sine", volume: 0.18 }, { from: 262, to: 330, seconds: 0.25, wave: "sine", volume: 0.18, delay: 0.14 });
  }

  slamWarning(pan: number): void {
    if (this.isCrowded("slam-warning", 0.2)) return;
    this.play(pan, ...[0, 0.18, 0.32, 0.42].map((delay) => ({ from: 520, seconds: 0.06, wave: "square" as const, volume: 0.12, delay })));
  }

  slam(isClawdHit: boolean, pan: number): void {
    this.play(pan, { from: 110, to: 30, seconds: 0.5, wave: "sine", volume: 0.8 });
    this.hiss(pan, 0.4, 0.5, 400);
    if (isClawdHit) this.play(0, { from: 900, to: 300, seconds: 0.7, wave: "triangle", volume: 0.2 });
  }

  surfaced(pan: number): void {
    this.play(pan, { from: 90, to: 220, seconds: 0.18, wave: "sawtooth", volume: 0.22 });
  }

  bossWarning(): void {
    this.rig?.music.duck(1);
    this.play(0, ...[0, 1, 2].map((i) => ({ from: 110, to: 82, seconds: 0.4, wave: "sawtooth" as const, volume: 0.28, delay: i * 0.45, detune: 12 })));
  }

  bossEnraged(): void {
    this.rig?.music.duck(0.5);
    this.play(0, { from: 70, to: 210, seconds: 0.7, wave: "sawtooth", volume: 0.3, detune: 18 });
    this.hiss(0, 0.6, 0.3, 1200, "bandpass");
  }

  bossDefeated(): void {
    this.rig?.music.duck(1.1);
    this.hiss(0, 0.9, 0.6, 700);
    this.jingle([0, 1, 2, 3, 4, 5, 6], 0.08, 0.35);
  }

  /** A conch shell, blown from the beach. */
  waveLanded(): void {
    const pitch = this.note(0) / 2;
    this.play(0, { from: pitch * 0.94, to: pitch, seconds: 0.85, wave: "sawtooth", volume: 0.14, attack: 0.12, detune: 6 }, { from: pitch * 2, seconds: 0.8, wave: "sine", volume: 0.16, attack: 0.15 });
  }

  prepStarted(): void {
    this.jingle([3, 4, 5], 0.1, 0.16, 0.2);
  }

  countdown(): void {
    this.play(0, { from: this.note(3), seconds: 0.07, wave: "square", volume: 0.09 });
  }

  waveCleared(): void {
    this.jingle([3, 4, 5, 6], 0.09, 0.22);
  }

  ticketOpened(): void {
    this.jingle([4, 6], 0.12, 0.3, 0.22);
  }

  ticketClosed(): void {
    this.jingle([3, 5, 6, 8], 0.08, 0.3);
  }

  ticketFailed(): void {
    this.play(0, { from: 300, to: 220, seconds: 0.2, wave: "triangle", volume: 0.2 }, { from: 230, to: 160, seconds: 0.3, wave: "triangle", volume: 0.2, delay: 0.18 });
  }

  chest(levels: number): void {
    this.rig?.music.duck(0.7);
    this.hiss(0, 0.5, 0.16, 5000, "highpass");
    this.jingle(Array.from({ length: 6 + levels * 2 }, (_, i) => i), 0.06, 0.4);
  }

  upgrade(isEvolution: boolean): void {
    if (isEvolution) this.jingle([0, 2, 3, 4, 5, 6, 7, 9], 0.07, 0.4);
    else this.jingle([2, 3, 5], 0.06, 0.18);
  }

  achievement(): void {
    this.jingle([4, 5, 6, 7], 0.08, 0.28, 0.22);
  }

  purchase(): void {
    this.jingle([6, 8], 0.07, 0.22);
  }

  click(): void {
    this.play(0, { from: 600, to: 700, seconds: 0.04, wave: "square", volume: 0.07 });
  }

  refuse(): void {
    if (this.isCrowded("refuse", 0.15)) return;
    this.play(0, { from: 200, to: 140, seconds: 0.14, wave: "square", volume: 0.12 });
  }

  thunder(): void {
    this.hiss((Math.random() - 0.5) * 1.4, 1.4, 0.5, 220);
  }

  victory(): void {
    this.rig?.music.duck(1.6);
    this.jingle([0, 1, 2, 3, 2, 3, 4, 5, 6, 8], 0.12, 0.45);
  }

  gameOver(): void {
    this.rig?.music.duck(2);
    this.jingle([5, 4, 3, 0], 0.24, 0.5);
  }
}
