export const midiToHz = (note: number): number => 440 * 2 ** ((note - 69) / 12);

export interface Tone {
  from: number;
  to?: number;
  seconds: number;
  wave: OscillatorType;
  volume: number;
  attack?: number;
  /** Cents; a second, detuned oscillator is added when set. */
  detune?: number;
}

export interface Noise {
  seconds: number;
  volume: number;
  filter: BiquadFilterType;
  frequency: number;
}

const SILENCE = 0.0001;
const DEFAULT_ATTACK_SECONDS = 0.004;

/** The raw voices everything is played with. No asset files: every sound is generated. */
export class Synth {
  readonly output: AudioNode;
  readonly reverb: ConvolverNode;
  private readonly noiseBuffer: AudioBuffer;

  constructor(readonly ctx: BaseAudioContext) {
    const limiter = ctx.createDynamicsCompressor();
    limiter.connect(ctx.destination);
    this.output = limiter;
    this.noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const samples = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.roomResponse(1.8);
    this.reverb.connect(limiter);
  }

  /** Decaying stereo noise is a convincing enough room. */
  private roomResponse(seconds: number): AudioBuffer {
    const { ctx } = this;
    const buffer = ctx.createBuffer(2, ctx.sampleRate * seconds, ctx.sampleRate);
    for (const channel of [0, 1]) {
      const data = buffer.getChannelData(channel);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
    }
    return buffer;
  }

  gain(value: number, ...outputs: AudioNode[]): GainNode {
    const node = this.ctx.createGain();
    node.gain.value = value;
    for (const output of outputs) node.connect(output);
    return node;
  }

  private envelope(at: number, attack: number, seconds: number, volume: number, out: AudioNode): GainNode {
    const node = this.gain(0, out);
    node.gain.setValueAtTime(SILENCE, at);
    node.gain.exponentialRampToValueAtTime(volume, at + attack);
    node.gain.exponentialRampToValueAtTime(SILENCE, at + Math.max(seconds, attack + 0.01));
    return node;
  }

  tone({ from, to = from, seconds, wave, volume, attack = DEFAULT_ATTACK_SECONDS, detune }: Tone, at: number, out: AudioNode): void {
    const envelope = this.envelope(at, attack, seconds, volume, out);
    for (const cents of detune === undefined ? [0] : [-detune, detune]) {
      const oscillator = this.ctx.createOscillator();
      oscillator.type = wave;
      oscillator.detune.value = cents;
      oscillator.frequency.setValueAtTime(from, at);
      if (to !== from) oscillator.frequency.exponentialRampToValueAtTime(to, at + seconds);
      oscillator.connect(envelope);
      oscillator.start(at);
      oscillator.stop(at + seconds + 0.02);
    }
  }

  noise({ seconds, volume, filter, frequency }: Noise, at: number, out: AudioNode): void {
    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const tone = this.ctx.createBiquadFilter();
    tone.type = filter;
    tone.frequency.value = frequency;
    source.connect(tone).connect(this.envelope(at, 0.002, seconds, volume, out));
    source.start(at, Math.random() * 0.4, seconds);
  }
}
