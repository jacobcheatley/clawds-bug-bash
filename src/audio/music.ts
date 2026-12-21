import { ACT_SCORES, BOSS_SCORE, chordAt, FESTIVE_MENU_SCORE, MENU_SCORE, noteAt, STEPS_PER_BAR, type Score } from "./scores";
import { midiToHz, type Synth } from "./synth";

export enum Scene {
  Menu = "menu",
  Prep = "prep",
  Wave = "wave",
  Boss = "boss",
}

export interface MusicMood {
  scene: Scene;
  actIndex: number;
  /** 0 when the beach is quiet, 1 when it is overrun. */
  intensity: number;
  isCastleInDanger: boolean;
  isFestive: boolean;
  /** Muffles everything, as if heard from under water. */
  isMuffled: boolean;
}

export type Layer = "pad" | "bass" | "percussion" | "drums" | "arpeggio" | "lead" | "danger" | "sleighBells";
const LAYERS: readonly Layer[] = ["pad", "bass", "percussion", "drums", "arpeggio", "lead", "danger", "sleighBells"];

const LOOKAHEAD_SECONDS = 0.2;
const SCHEDULER_INTERVAL_MS = 50;
const LAYER_FADE_SECONDS = 0.5;
const OPEN_FILTER_HZ = 16000;
const MUFFLED_FILTER_HZ = 480;
const ARPEGGIO = [0, 1, 2, 3, 2, 1, 2, 3] as const;
/** What the lead plays. */
export type Section = "verse" | "chorus" | "rest";
/** Eight-bar sections. The lead sits one out so the tune stays welcome. */
const FORM: readonly Section[] = ["verse", "chorus", "rest", "verse", "chorus", "chorus", "rest"];
const BARS_PER_SECTION = 8;

export function layerLevels({ scene, intensity, isCastleInDanger, isFestive }: MusicMood): Record<Layer, number> {
  const danger = isCastleInDanger && scene !== Scene.Menu ? 1 : 0;
  const sleighBells = isFestive && scene !== Scene.Boss ? 0.6 : 0;
  switch (scene) {
    case Scene.Menu:
      return { pad: 0.8, bass: 0.6, percussion: 0.5, drums: 0, arpeggio: 0.4, lead: 0.8, danger, sleighBells };
    case Scene.Prep:
      return { pad: 1, bass: 0.6, percussion: 0.7, drums: 0, arpeggio: 0.5, lead: 0, danger, sleighBells };
    case Scene.Wave:
      return { pad: 0.7, bass: 1, percussion: 0.8, drums: 0.45 + 0.55 * intensity, arpeggio: 0.3 + 0.7 * intensity, lead: 0.9, danger, sleighBells };
    case Scene.Boss:
      return { pad: 0.6, bass: 1, percussion: 1, drums: 1, arpeggio: 0.9, lead: 1, danger, sleighBells };
  }
}

export function scoreFor({ scene, actIndex, isFestive }: MusicMood): Score {
  if (scene === Scene.Boss) return BOSS_SCORE;
  if (scene === Scene.Menu) return isFestive ? FESTIVE_MENU_SCORE : MENU_SCORE;
  return ACT_SCORES[actIndex];
}

/** One sixteenth note of a performance. */
export interface BandStep {
  score: Score;
  section: Section;
  bar: number;
  /** 0 to 15. */
  beat: number;
  isBoss: boolean;
}

/** The players: turns steps of a score into sound, one gain per layer. */
export class Band {
  private readonly layers: Record<Layer, GainNode>;

  constructor(private readonly synth: Synth, out: AudioNode) {
    this.layers = Object.fromEntries(LAYERS.map((layer) => [layer, synth.gain(0, out)])) as Record<Layer, GainNode>;
  }

  /** Layers that are not mentioned fall silent. */
  setLevels(levels: Partial<Record<Layer, number>>, at: number, fadeSeconds: number): void {
    for (const layer of LAYERS) this.layers[layer].gain.setTargetAtTime(levels[layer] ?? 0, at, fadeSeconds);
  }

  playStep(step: BandStep, at: number): void {
    const { layers, synth } = this;
    const { score, beat, bar } = step;
    const chord = chordAt(score, bar);
    const barSeconds = (60 / score.bpm) * 4;

    if (beat === 0) {
      for (const note of chord) synth.tone({ from: midiToHz(note - 12), seconds: barSeconds * 1.1, wave: "triangle", volume: 0.09, attack: barSeconds * 0.25, detune: 7 }, at, layers.pad);
    }
    if (score.bass[beat] === "x") {
      const note = beat % 8 === 6 ? chord[2] - 24 : chord[0] - 24;
      synth.tone({ from: midiToHz(note), seconds: 0.26, wave: "triangle", volume: 0.42 }, at, layers.bass);
      synth.tone({ from: midiToHz(note + 12), seconds: 0.12, wave: "square", volume: 0.035 }, at, layers.bass);
    }
    if (beat % 2 === 0) {
      const degree = ARPEGGIO[(beat / 2) % ARPEGGIO.length];
      const note = degree === 3 ? chord[0] + 24 : chord[degree] + 12;
      synth.tone({ from: midiToHz(note), seconds: 0.14, wave: "square", volume: 0.035 }, at, layers.arpeggio);
    }
    this.playDrums(step, at);
    this.playLead(step, at);
    if (beat === 0 || beat === 3) synth.tone({ from: 62, to: 44, seconds: 0.2, wave: "sine", volume: 0.8 }, at, layers.danger);
    if (beat % 4 === 0 || beat % 16 === 6) {
      for (const pitch of [5200, 6700]) synth.tone({ from: pitch, seconds: 0.09, wave: "triangle", volume: 0.03 }, at, layers.sleighBells);
      synth.noise({ seconds: 0.07, volume: 0.09, filter: "highpass", frequency: 8500 }, at, layers.sleighBells);
    }
  }

  private playDrums({ score, beat, bar, isBoss }: BandStep, at: number): void {
    const { synth, layers } = this;
    const isFill = bar % 4 === 3 && beat >= 12;
    if (score.kick[beat] === "x") synth.tone({ from: 140, to: 42, seconds: 0.16, wave: "sine", volume: 0.75 }, at, layers.drums);
    if (score.snare[beat] === "x" || isFill) {
      synth.noise({ seconds: 0.1, volume: isFill ? 0.12 : 0.22, filter: "bandpass", frequency: 1900 }, at, layers.drums);
      synth.tone({ from: 210, to: 150, seconds: 0.07, wave: "triangle", volume: 0.18 }, at, layers.drums);
    }
    if (isBoss && beat % 4 === 2) synth.tone({ from: 120, to: 70, seconds: 0.18, wave: "sine", volume: 0.5 }, at, layers.drums);
    // Off-beat shakers are louder: that lilt is most of what makes it a beach.
    synth.noise({ seconds: 0.035, volume: beat % 4 === 2 ? 0.12 : 0.045, filter: "highpass", frequency: 7000 }, at, layers.percussion);
    if (beat === 3 || beat === 11 || beat === 14) {
      const pitch = beat === 14 ? 330 : 245;
      synth.tone({ from: pitch, to: pitch * 0.85, seconds: 0.11, wave: "sine", volume: 0.2 }, at, layers.percussion);
    }
  }

  private playLead({ score, section, beat, bar }: BandStep, at: number): void {
    const { synth, layers } = this;
    if (section === "rest") return;
    const degree = score[section][bar % score[section].length][beat];
    if (degree === null) return;
    const hz = midiToHz(noteAt(score, degree) + (score.root < 56 ? 24 : 12));
    const out = layers.lead;
    switch (score.voice) {
      case "pan":
        // Steel pan: a strong octave and a quick, slightly sharp twelfth over the fundamental.
        synth.tone({ from: hz, seconds: 0.42, wave: "sine", volume: 0.2 }, at, out);
        synth.tone({ from: hz * 2.003, seconds: 0.24, wave: "sine", volume: 0.1 }, at, out);
        return synth.tone({ from: hz * 3.01, seconds: 0.08, wave: "triangle", volume: 0.06 }, at, out);
      case "flute":
        synth.tone({ from: hz, seconds: 0.5, wave: "sine", volume: 0.2, attack: 0.05, detune: 4 }, at, out);
        return synth.noise({ seconds: 0.08, volume: 0.02, filter: "bandpass", frequency: hz * 2 }, at, out);
      case "reed":
        return synth.tone({ from: hz, seconds: 0.24, wave: "sawtooth", volume: 0.06, attack: 0.01, detune: 9 }, at, out);
      case "bell":
        synth.tone({ from: hz, seconds: 0.8, wave: "sine", volume: 0.15 }, at, out);
        return synth.tone({ from: hz * 2.76, seconds: 0.3, wave: "sine", volume: 0.05 }, at, out);
    }
  }
}

/** What sound effects need from the music: a chord to agree with, and room when they are loud. */
export interface Accompaniment {
  setVolume(volume: number): void;
  setMood(mood: MusicMood): void;
  duck(seconds: number): void;
  chordNote(index: number): number;
}

/** Plays one score at a time in synchronised layers that fade with the action. */
export class Music implements Accompaniment {
  private readonly bus: GainNode;
  /** Reverb send; it follows the music volume, or muting would leave an echo. */
  private readonly wet: GainNode;
  private readonly filter: BiquadFilterNode;
  private readonly band: Band;
  private mood: MusicMood = { scene: Scene.Menu, actIndex: 0, intensity: 0, isCastleInDanger: false, isFestive: false, isMuffled: false };
  private score = MENU_SCORE;
  private step = 0;
  private nextStepAt: number;
  private volume = 0;

  constructor(private readonly synth: Synth) {
    this.bus = synth.gain(0, synth.output);
    this.filter = synth.ctx.createBiquadFilter();
    this.filter.frequency.value = OPEN_FILTER_HZ;
    this.filter.connect(this.bus);
    this.wet = synth.gain(0, synth.reverb);
    this.filter.connect(synth.gain(0.22, this.wet));
    this.band = new Band(synth, this.filter);
    this.nextStepAt = synth.ctx.currentTime + 0.1;
    window.setInterval(() => this.schedule(), SCHEDULER_INTERVAL_MS);
  }

  setVolume(volume: number): void {
    this.volume = volume;
    for (const node of [this.bus, this.wet]) {
      node.gain.cancelScheduledValues(0);
      node.gain.value = volume;
    }
  }

  setMood(mood: MusicMood): void {
    this.mood = mood;
    const now = this.synth.ctx.currentTime;
    this.band.setLevels(layerLevels(mood), now, LAYER_FADE_SECONDS);
    this.filter.frequency.setTargetAtTime(mood.isMuffled ? MUFFLED_FILTER_HZ : OPEN_FILTER_HZ, now, 0.12);
  }

  /** Steps back for a moment so a big sound effect lands. */
  duck(seconds: number): void {
    const now = this.synth.ctx.currentTime;
    this.bus.gain.cancelScheduledValues(now);
    this.bus.gain.setTargetAtTime(this.volume * 0.25, now, 0.02);
    this.bus.gain.setTargetAtTime(this.volume, now + seconds, 0.25);
  }

  /** A note of the chord sounding now, so effects always agree with the music. */
  chordNote(index: number): number {
    const chord = chordAt(this.score, Math.floor(this.step / STEPS_PER_BAR));
    return chord[index % chord.length] + 12 * Math.floor(index / chord.length);
  }

  private schedule(): void {
    while (this.nextStepAt < this.synth.ctx.currentTime + LOOKAHEAD_SECONDS) {
      const nextScore = scoreFor(this.mood);
      // Changes of tune wait for the bar line.
      if (nextScore !== this.score && this.step % STEPS_PER_BAR === 0) {
        this.score = nextScore;
        this.step = 0;
      }
      if (this.volume > 0) this.band.playStep(this.currentStep(), this.nextStepAt);
      this.nextStepAt += 60 / this.score.bpm / 4;
      this.step += 1;
    }
  }

  private currentStep(): BandStep {
    const bar = Math.floor(this.step / STEPS_PER_BAR);
    const section = FORM[Math.floor(bar / BARS_PER_SECTION) % FORM.length];
    return { score: this.score, section, bar, beat: this.step % STEPS_PER_BAR, isBoss: this.mood.scene === Scene.Boss };
  }
}
