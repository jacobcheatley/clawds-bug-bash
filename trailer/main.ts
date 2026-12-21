import { createRng } from "../src/sim/rng";
import { byId } from "../src/ui/dom";
import { Stage } from "../src/stage";
import { Film } from "./film";
import { musicCues } from "./music";
import { renderSoundtrack, toWav } from "./soundtrack";
import { ARRANGEMENT, STORYBOARD } from "./storyboard";
import { BEATS_PER_BAR, toBeats, TICKS_PER_SECOND } from "./tempo";

/** What the renderer drives, from outside the page. */
interface TrailerApi {
  totalTicks: number;
  shots: { id: string; start: number; end: number }[];
  show(tick: number): void;
  /** The soundtrack as a WAV file, in base64. */
  soundtrack(): Promise<string>;
}
declare global {
  interface Window {
    trailer: TrailerApi;
  }
}

Math.random = createRng(0).next;
const stage = new Stage(byId("scene") as HTMLCanvasElement, byId("float-layer"));
const film = new Film(STORYBOARD, stage, byId("graphics"));
const seconds = film.totalTicks / TICKS_PER_SECOND;

const musicBars = ARRANGEMENT.reduce((sum, { bars }) => sum + bars, 0);
const filmBars = toBeats(seconds) / BEATS_PER_BAR;
if (musicBars !== filmBars) throw new Error(`The film is ${filmBars} bars long but the music is ${musicBars}`);

const soundtrack = (): Promise<AudioBuffer> => renderSoundtrack([...musicCues(ARRANGEMENT), ...film.listen()], ARRANGEMENT, seconds);

function toBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += CHUNK) binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(binary);
}

window.trailer = {
  totalTicks: film.totalTicks,
  shots: film.shotRanges,
  show: (tick) => film.show(tick),
  soundtrack: async () => toBase64(new Uint8Array(toWav(await soundtrack()))),
};

async function startPlayer(): Promise<void> {
  const player = byId("player");
  const play = byId("play") as HTMLButtonElement;
  const scrub = byId("scrub") as HTMLInputElement;
  const position = byId("position");
  player.hidden = false;
  scrub.max = String(film.totalTicks - 1);

  const buffer = await soundtrack();
  const ctx = new AudioContext();
  let source: AudioBufferSourceNode | null = null;
  let startedAt = 0;
  let tick = Number(new URLSearchParams(location.search).get("t") ?? 0) * TICKS_PER_SECOND;

  const show = (next: number) => {
    tick = Math.max(0, Math.min(film.totalTicks - 1, Math.floor(next)));
    film.show(tick);
    const shot = film.shotRanges.find(({ end }) => tick < end)!;
    scrub.value = String(tick);
    position.textContent = `${(tick / TICKS_PER_SECOND).toFixed(2)}s  ${shot.id} @ ${toBeats((tick - shot.start) / TICKS_PER_SECOND).toFixed(2)}`;
  };
  const stop = () => {
    source?.stop();
    source = null;
    play.textContent = "Play";
  };
  const toggle = () => {
    if (source) return stop();
    void ctx.resume();
    if (tick >= film.totalTicks - 1) tick = 0;
    source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    startedAt = ctx.currentTime - tick / TICKS_PER_SECOND;
    source.start(0, tick / TICKS_PER_SECOND);
    play.textContent = "Pause";
    requestAnimationFrame(follow);
  };
  const follow = () => {
    if (!source) return;
    show((ctx.currentTime - startedAt) * TICKS_PER_SECOND);
    if (tick >= film.totalTicks - 1) stop();
    else requestAnimationFrame(follow);
  };

  play.disabled = false;
  play.textContent = "Play";
  play.addEventListener("click", toggle);
  scrub.addEventListener("input", () => {
    stop();
    show(Number(scrub.value));
  });
  window.addEventListener("keydown", (event) => {
    if (event.code === "Space") {
      event.preventDefault();
      toggle();
    }
    if (event.code === "ArrowRight" || event.code === "ArrowLeft") {
      event.preventDefault();
      stop();
      show(tick + (event.code === "ArrowRight" ? 1 : -1) * (event.shiftKey ? TICKS_PER_SECOND / 2 : 1));
    }
  });
  show(tick);
}

// The renderer asks for frames itself and must not film the controls.
if (!new URLSearchParams(location.search).has("render")) void startPlayer();
