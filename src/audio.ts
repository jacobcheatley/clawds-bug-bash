const MUSIC_STEP_SECONDS = 60 / 112 / 2;
/** A sunny I-vi-IV-V loop in C, as MIDI note numbers. */
const CHORDS = [
  [60, 64, 67],
  [57, 60, 64],
  [53, 57, 60],
  [55, 59, 62],
];
const midiToHz = (note: number) => 440 * 2 ** ((note - 69) / 12);

/** Tiny WebAudio synth: every sound is generated, so there are no asset files. */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private nextBeatTime = 0;
  private beat = 0;
  muted = false;

  /** Browsers only allow audio after a user gesture; call from a key or click handler. */
  unlock(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.35;
    this.master.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.32;
    this.musicGain.connect(this.master);
    this.nextBeatTime = this.ctx.currentTime + 0.1;
    window.setInterval(() => this.scheduleMusic(), 50);
  }

  /** Stops the audio clock, so a throttled background tab cannot pile up overdue notes. */
  suspend(): void {
    void this.ctx?.suspend();
  }

  resume(): void {
    void this.ctx?.resume();
  }

  private scheduleMusic(): void {
    const ctx = this.ctx!;
    while (this.nextBeatTime < ctx.currentTime + 0.2) {
      if (!this.muted) this.playMusicStep(this.beat, this.nextBeatTime);
      this.nextBeatTime += MUSIC_STEP_SECONDS;
      this.beat += 1;
    }
  }

  private playMusicStep(beat: number, at: number): void {
    const bar = Math.floor(beat / 8) % CHORDS.length;
    const stepInBar = beat % 8;
    const chord = CHORDS[bar];
    if (stepInBar === 0 || stepInBar === 3 || stepInBar === 6) {
      this.voice(midiToHz(chord[0] - 12), at, 0.28, "triangle", 0.5, this.musicGain!);
    }
    const arpeggio = [0, 1, 2, 1, 2, 3, 2, 1];
    const note = chord[arpeggio[stepInBar] % chord.length] + (arpeggio[stepInBar] === 3 ? 12 : 0);
    this.voice(midiToHz(note + 12), at, 0.12, "square", 0.07, this.musicGain!);
    if (stepInBar % 2 === 1) this.playNoise(at, 0.03, 0.12, "highpass", 7000, this.musicGain!);
  }

  private voice(freq: number, at: number, duration: number, type: OscillatorType, volume: number, out: AudioNode): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    osc.connect(gain).connect(out);
    osc.start(at);
    osc.stop(at + duration + 0.02);
  }

  private tone(freq: number, endFreq: number, duration: number, type: OscillatorType, volume: number, delay = 0): void {
    if (!this.ctx || !this.master || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), t0 + duration);
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  private noise(duration: number, volume: number, filterFreq: number): void {
    if (!this.ctx || !this.master || this.muted) return;
    this.playNoise(this.ctx.currentTime, duration, volume, "lowpass", filterFreq, this.master);
  }

  private playNoise(at: number, duration: number, volume: number, filterType: BiquadFilterType, filterFreq: number, out: AudioNode): void {
    const ctx = this.ctx!;
    const length = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    source.connect(filter).connect(gain).connect(out);
    source.start(at);
  }

  snap(): void {
    this.tone(900, 300, 0.07, "square", 0.15);
    this.noise(0.05, 0.25, 3000);
  }

  squash(combo: number): void {
    const pitch = 300 + Math.min(combo, 12) * 40;
    this.tone(pitch, pitch * 2, 0.09, "triangle", 0.3);
  }

  token(): void {
    this.tone(1200, 1800, 0.06, "sine", 0.12);
  }

  dash(): void {
    this.noise(0.18, 0.3, 900);
  }

  castleHit(): void {
    this.tone(160, 60, 0.3, "sawtooth", 0.3);
    this.noise(0.25, 0.3, 500);
  }

  ultrathink(): void {
    [0, 0.06, 0.12, 0.18].forEach((delay, i) => this.tone(400 + i * 150, 1600, 0.35, "sawtooth", 0.12, delay));
    this.noise(0.6, 0.35, 1500);
  }

  waveStart(): void {
    [523, 659, 784].forEach((f, i) => this.tone(f, f, 0.14, "triangle", 0.22, i * 0.1));
  }

  waveCleared(): void {
    [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, f, 0.16, "triangle", 0.22, i * 0.09));
  }

  gameOver(): void {
    [392, 330, 262, 196].forEach((f, i) => this.tone(f, f * 0.97, 0.3, "triangle", 0.25, i * 0.22));
  }
}
