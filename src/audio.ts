/** Tiny WebAudio synth: every sound is generated, so there are no asset files. */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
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
    const length = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = filterFreq;
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    source.connect(filter).connect(gain).connect(this.master);
    source.start();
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
