import { PowerUpKind } from "./sim/state";

interface Mood {
  stepSeconds: number;
  /** One chord per bar, as MIDI note numbers. */
  chords: readonly (readonly number[])[];
  lead: OscillatorType;
}

const eighthNotesAt = (bpm: number): number => 60 / bpm / 2;

/** One mood per act, in the same order as the visual themes. */
const MOODS: readonly Mood[] = [
  { stepSeconds: eighthNotesAt(112), chords: [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]], lead: "square" },
  { stepSeconds: eighthNotesAt(98), chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [52, 55, 59]], lead: "sine" },
  { stepSeconds: eighthNotesAt(126), chords: [[50, 53, 57], [46, 50, 53], [53, 57, 60], [48, 52, 55]], lead: "sawtooth" },
  { stepSeconds: eighthNotesAt(120), chords: [[53, 57, 60], [55, 59, 62], [57, 60, 64], [48, 52, 55]], lead: "triangle" },
];
const ARPEGGIO = [0, 1, 2, 1, 2, 3, 2, 1];
const STEPS_PER_BAR = 8;
const LOOKAHEAD_SECONDS = 0.2;
const midiToHz = (note: number) => 440 * 2 ** ((note - 69) / 12);

interface Tone {
  from: number;
  to?: number;
  seconds: number;
  wave: OscillatorType;
  volume: number;
  delay?: number;
}

/** WebAudio synth: every sound is generated, so there are no asset files. */
export class Sound {
  private ctx: AudioContext | null = null;
  private music!: GainNode;
  private sfx!: GainNode;
  private noiseBuffer!: AudioBuffer;
  private nextStepTime = 0;
  private stepIndex = 0;
  private mood = MOODS[0];
  private musicVolume = 0.6;
  private sfxVolume = 0.8;
  private isTense = false;
  private melody: Array<number | null> = [];

  /** Browsers only allow audio after a user gesture; call from a key or pointer handler. */
  unlock(): void {
    if (this.ctx) return;
    this.ctx = new AudioContext();
    const limiter = this.ctx.createDynamicsCompressor();
    limiter.connect(this.ctx.destination);
    this.music = this.ctx.createGain();
    this.sfx = this.ctx.createGain();
    this.music.connect(limiter);
    this.sfx.connect(limiter);
    this.applyVolumes();
    this.noiseBuffer = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
    const samples = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    this.nextStepTime = this.ctx.currentTime + 0.1;
    window.setInterval(() => this.scheduleMusic(), 50);
  }

  setVolumes(music: number, sfx: number): void {
    this.musicVolume = music;
    this.sfxVolume = sfx;
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx) return;
    this.music.gain.value = this.musicVolume * 0.2;
    this.sfx.gain.value = this.sfxVolume * 0.45;
  }

  /** Follows the act, and adds drums and a busier bass while a boss is alive. */
  setMood(actIndex: number, isTense: boolean): void {
    this.mood = MOODS[actIndex];
    this.isTense = isTense;
  }

  /** Stops the audio clock, so a throttled background tab cannot pile up overdue notes. */
  suspend(): void {
    void this.ctx?.suspend();
  }

  resume(): void {
    void this.ctx?.resume();
  }

  private scheduleMusic(): void {
    while (this.nextStepTime < this.ctx!.currentTime + LOOKAHEAD_SECONDS) {
      if (this.musicVolume > 0) this.playMusicStep(this.nextStepTime);
      this.nextStepTime += this.mood.stepSeconds * (this.isTense ? 0.88 : 1);
      this.stepIndex += 1;
    }
  }

  private playMusicStep(at: number): void {
    const { chords, lead } = this.mood;
    const step = this.stepIndex % STEPS_PER_BAR;
    const bar = Math.floor(this.stepIndex / STEPS_PER_BAR);
    const chord = chords[bar % chords.length];
    const note = (midi: number, seconds: number, wave: OscillatorType, volume: number) =>
      this.voice({ from: midiToHz(midi), seconds, wave, volume }, at, this.music);

    if (this.isTense || step === 0 || step === 3 || step === 6) note(chord[0] - 12, 0.28, "triangle", 0.5);
    const degree = ARPEGGIO[step];
    note(chord[degree % 3] + 12 + (degree === 3 ? 12 : 0), 0.12, "square", 0.06);
    if (step % 2 === 1) this.noise({ at, seconds: 0.03, volume: 0.12, filter: "highpass", frequency: 7000, out: this.music });
    if (step === 0 || (this.isTense && step === 4)) this.voice({ from: 130, to: 40, seconds: 0.14, wave: "sine", volume: 0.8 }, at, this.music);
    if (step === 4) this.noise({ at, seconds: 0.09, volume: 0.22, filter: "bandpass", frequency: 1800, out: this.music });

    // A fresh two-bar phrase of chord tones every eight bars, so the loop keeps wandering.
    if (this.stepIndex % (STEPS_PER_BAR * 8) === 0) {
      this.melody = Array.from({ length: STEPS_PER_BAR * 2 }, () => (Math.random() < 0.4 ? Math.floor(Math.random() * 4) : null));
    }
    const phraseNote = this.melody[this.stepIndex % this.melody.length];
    const isMelodyBar = bar % 8 >= 2;
    if (isMelodyBar && phraseNote !== null && phraseNote !== undefined) {
      note(chord[phraseNote % 3] + 24 + (phraseNote === 3 ? 12 : 0), 0.3, lead, lead === "sine" ? 0.16 : 0.05);
    }
  }

  private voice({ from, to = from, seconds, wave, volume }: Tone, at: number, out: AudioNode): void {
    const ctx = this.ctx!;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(from, at);
    oscillator.frequency.exponentialRampToValueAtTime(to, at + seconds);
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    oscillator.connect(gain).connect(out);
    oscillator.start(at);
    oscillator.stop(at + seconds + 0.02);
  }

  private noise(options: { at: number; seconds: number; volume: number; filter: BiquadFilterType; frequency: number; out: AudioNode }): void {
    const ctx = this.ctx!;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = options.filter;
    filter.frequency.value = options.frequency;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(options.volume, options.at);
    gain.gain.exponentialRampToValueAtTime(0.0001, options.at + options.seconds);
    source.connect(filter).connect(gain).connect(options.out);
    source.start(options.at, Math.random() * 0.4, options.seconds);
  }

  private play(...tones: Tone[]): void {
    if (!this.ctx || this.sfxVolume === 0) return;
    for (const tone of tones) this.voice(tone, this.ctx.currentTime + (tone.delay ?? 0), this.sfx);
  }

  private hiss(seconds: number, volume: number, frequency: number, filter: BiquadFilterType = "lowpass"): void {
    if (!this.ctx || this.sfxVolume === 0) return;
    this.noise({ at: this.ctx.currentTime, seconds, volume, filter, frequency, out: this.sfx });
  }

  private jingle(notes: readonly number[], gap: number, seconds: number, volume = 0.3): void {
    this.play(...notes.map((midi, i) => ({ from: midiToHz(midi), seconds, wave: "triangle" as const, volume, delay: i * gap })));
  }

  snap(hits: number): void {
    this.play({ from: hits > 0 ? 1100 : 800, to: 300, seconds: 0.07, wave: "square", volume: 0.14 });
    this.hiss(0.05, hits > 0 ? 0.4 : 0.2, 3000);
  }

  squash(combo: number): void {
    const pitch = 300 * 2 ** (Math.min(combo, 24) / 14);
    this.play({ from: pitch, to: pitch * 2, seconds: 0.09, wave: "triangle", volume: 0.35 });
  }

  crit(): void {
    this.play({ from: 1500, to: 2600, seconds: 0.1, wave: "square", volume: 0.12 });
  }

  chain(): void {
    this.hiss(0.12, 0.3, 4500, "highpass");
  }

  token(): void {
    this.play({ from: 1200, to: 1800, seconds: 0.06, wave: "sine", volume: 0.15 });
  }

  bubble(): void {
    this.play({ from: 420, to: 900, seconds: 0.08, wave: "sine", volume: 0.18 });
  }

  bubblePop(): void {
    this.play({ from: 900, to: 300, seconds: 0.05, wave: "sine", volume: 0.2 });
  }

  dash(): void {
    this.hiss(0.18, 0.4, 900);
  }

  castleHit(): void {
    this.play({ from: 160, to: 50, seconds: 0.35, wave: "sawtooth", volume: 0.35 });
    this.hiss(0.3, 0.5, 500);
  }

  ultrathink(): void {
    this.play(...[0, 1, 2, 3].map((i) => ({ from: 300 + i * 150, to: 1600, seconds: 0.4, wave: "sawtooth" as const, volume: 0.12, delay: i * 0.06 })));
    this.hiss(0.7, 0.5, 1500);
  }

  powerUp(kind: PowerUpKind): void {
    if (kind === PowerUpKind.RubberDuck) {
      this.play({ from: 700, to: 1300, seconds: 0.09, wave: "sawtooth", volume: 0.2 }, { from: 1300, to: 600, seconds: 0.12, wave: "sawtooth", volume: 0.2, delay: 0.1 });
    } else if (kind === PowerUpKind.Breakpoint) {
      this.play({ from: 1200, to: 120, seconds: 0.5, wave: "triangle", volume: 0.35 });
    } else {
      this.jingle([72, 76, 79, 84], 0.05, 0.12);
    }
  }

  surfaced(): void {
    this.play({ from: 90, to: 220, seconds: 0.18, wave: "sawtooth", volume: 0.25 });
  }

  bossWarning(): void {
    this.play(...[0, 1, 2].map((i) => ({ from: 110, to: 82, seconds: 0.4, wave: "sawtooth" as const, volume: 0.3, delay: i * 0.45 })));
  }

  bossDefeated(): void {
    this.hiss(0.9, 0.6, 700);
    this.jingle([60, 64, 67, 72, 76, 79, 84], 0.08, 0.3);
  }

  waveStart(): void {
    this.jingle([72, 76, 79], 0.1, 0.14);
  }

  waveCleared(): void {
    this.jingle([79, 83, 86, 91], 0.09, 0.18);
  }

  upgrade(isEvolution: boolean): void {
    if (isEvolution) this.jingle([60, 67, 72, 76, 79, 84, 88, 91], 0.07, 0.35);
    else this.jingle([67, 74, 79], 0.06, 0.16);
  }

  achievement(): void {
    this.jingle([76, 81, 85, 88], 0.08, 0.25, 0.22);
  }

  purchase(): void {
    this.jingle([84, 91], 0.07, 0.2);
  }

  click(): void {
    this.play({ from: 600, to: 700, seconds: 0.04, wave: "square", volume: 0.08 });
  }

  refuse(): void {
    this.play({ from: 200, to: 140, seconds: 0.14, wave: "square", volume: 0.14 });
  }

  thunder(): void {
    this.hiss(1.0, 0.55, 220);
  }

  victory(): void {
    this.jingle([60, 64, 67, 72, 67, 72, 76, 79, 84, 88], 0.12, 0.4);
  }

  gameOver(): void {
    this.jingle([67, 64, 60, 55], 0.22, 0.35);
  }
}
