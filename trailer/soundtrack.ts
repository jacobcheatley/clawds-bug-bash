import { Sound } from "../src/audio/sound";
import { Synth } from "../src/audio/synth";
import type { Cue, SoundStage } from "./cues";
import { Foley } from "./foley";
import { TrailerMusic, type Passage } from "./music";
import { toSeconds } from "./tempo";

const SAMPLE_RATE = 48000;
/** An offline context can only stop at whole blocks of this many samples. */
const BLOCK_SAMPLES = 128;
const MUSIC_VOLUME = 1;
const EFFECTS_VOLUME = 0.55;

/** Plays every cue against a clock that waits for each one, so the result is the same on any machine. */
export async function renderSoundtrack(cues: readonly Cue[], arrangement: readonly Passage[], seconds: number): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * SAMPLE_RATE), SAMPLE_RATE);
  const synth = new Synth(ctx);
  const music = new TrailerMusic(synth, arrangement);
  const sound = new Sound(() => ({ synth, music }));
  sound.setVolumes(MUSIC_VOLUME, EFFECTS_VOLUME);
  sound.unlock();
  const stage: SoundStage = { sound, music, foley: new Foley(synth) };

  const byBlock = new Map<number, Cue[]>();
  for (const cue of cues) {
    const block = Math.floor((toSeconds(cue.at) * SAMPLE_RATE) / BLOCK_SAMPLES);
    byBlock.set(block, [...(byBlock.get(block) ?? []), cue]);
  }
  for (const [block, due] of byBlock) {
    const playAll = () => due.forEach((cue) => cue.play(stage));
    const at = (block * BLOCK_SAMPLES) / SAMPLE_RATE;
    if (block === 0) playAll();
    else if (at < seconds) {
      void ctx.suspend(at).then(() => {
        playAll();
        return ctx.resume();
      });
    }
  }
  return ctx.startRendering();
}

/** 16-bit PCM in a WAV container. */
export function toWav(buffer: AudioBuffer): ArrayBuffer {
  const { numberOfChannels, length, sampleRate } = buffer;
  const frameBytes = numberOfChannels * 2;
  const wav = new ArrayBuffer(44 + length * frameBytes);
  const view = new DataView(wav);
  const text = (offset: number, value: string) => [...value].forEach((char, i) => view.setUint8(offset + i, char.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + length * frameBytes, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numberOfChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * frameBytes, true);
  view.setUint16(32, frameBytes, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, length * frameBytes, true);
  for (let channel = 0; channel < numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel);
    for (let i = 0; i < length; i++) view.setInt16(44 + i * frameBytes + channel * 2, Math.max(-1, Math.min(1, samples[i])) * 0x7fff, true);
  }
  return wav;
}
