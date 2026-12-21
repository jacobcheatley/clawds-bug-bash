import { presentEvent, type Feedback } from "../src/feedback";
import { HatId } from "../src/meta/hats";
import { newProfile } from "../src/meta/profile";
import type { Sound } from "../src/audio/sound";
import { createGame, step } from "../src/sim/game";
import { createRng } from "../src/sim/rng";
import { defaultRun, NO_INPUT, type GameEvent, type GameState, type InputFrame } from "../src/sim/state";
import { vec } from "../src/sim/vec";
import { Stage, type CameraShot } from "../src/stage";
import { later, type Cue } from "./cues";
import type { Graphic } from "./graphics";
import { BEATS_PER_BAR, toBeats, toSeconds, TICKS_PER_SECOND } from "./tempo";

export interface Moment {
  /** Beats since the shot began. */
  beat: number;
  /** 0 at the start of the shot, 1 at the end. */
  progress: number;
  state: GameState;
  /** Clawd's position, smoothed so that a camera can hang off it. */
  focus: { x: number; z: number };
}

/** Live gameplay to film. */
export interface Scene {
  setUp(state: GameState): void;
  /** Plays Clawd. It may also nudge the state, to keep an appointment with the music. */
  act?(moment: Moment): InputFrame;
  camera(moment: Moment): CameraShot;
  /** How fast time passes; 1 is normal. */
  speed?(beat: number): number;
  /** Seconds of play before the camera rolls, so the shot opens mid-action. */
  warmUpSeconds?: number;
  hat?: HatId;
  /** The scene is seen but not heard. */
  isSilent?: boolean;
}

export interface Shot {
  id: string;
  beats: number;
  scene: Scene;
  graphics?: readonly Graphic[];
  cues?: readonly Cue[];
}

const TICK_SECONDS = 1 / TICKS_PER_SECOND;
/** Long enough for the sky to finish changing from the last shot and its debris to expire. */
const SETTLE_SECONDS = 12;
const DEFAULT_WARM_UP_SECONDS = 0.3;
const FOCUS_PER_SECOND = 5;
/** Any moment will do, as long as the sea and palms are not at rest. */
const WORLD_TIME_AT_CUT = 5;
/** Christmas Day gives the beach its fairy lights. */
const FILMED_ON = new Date(2026, 11, 25);

/** The castle takes a beating in these crowds, and saying so each time would drown everything else. */
const CUT_EVENTS: ReadonlySet<GameEvent["type"]> = new Set(["castle-hit"]);

interface Take {
  shot: Shot;
  startTick: number;
  ticks: number;
  state: GameState;
  tick: number;
  worldTime: number;
  focus: { x: number; z: number };
  updateGraphics: ((beat: number) => void)[];
}

/** Turns the storyboard into pictures and a list of sounds, one tick at a time. */
export class Film {
  readonly totalTicks: number;
  private readonly startTicks: number[] = [];
  private readonly settings = newProfile(FILMED_ON).settings;
  private readonly feedback: Feedback;
  private take: Take | null = null;
  /** Sounds made by the gameplay, collected only while listening. */
  private heard: Cue[] | null = null;
  private nowBeat = 0;

  constructor(private readonly shots: readonly Shot[], private readonly stage: Stage, private readonly graphicsLayer: HTMLElement) {
    let ticks = 0;
    for (const { id, beats } of shots) {
      this.startTicks.push(ticks);
      ticks += toSeconds(beats) * TICKS_PER_SECOND;
      if (!Number.isInteger(ticks)) throw new Error(`Shot "${id}" lasts ${beats} beats, which does not end on a tick`);
    }
    if (toBeats(ticks / TICKS_PER_SECOND) % BEATS_PER_BAR !== 0) throw new Error("The film does not end on a bar line");
    this.totalTicks = ticks;
    const ignore = () => {};
    this.feedback = {
      stage, settings: this.settings, sound: this.recordingSound(), notices: { announce: ignore, toast: ignore },
      slowDown: ignore, pauseOnHit: ignore, flashDanger: ignore, rumble: ignore,
    };
  }

  get shotRanges(): { id: string; start: number; end: number }[] {
    return this.shots.map(({ id }, i) => ({ id, start: this.startTicks[i], end: this.startTicks[i + 1] ?? this.totalTicks }));
  }

  /** Stands in for the game's sound, noting what would have been played and when. */
  private recordingSound(): Sound {
    return new Proxy({} as Sound, {
      get: (_, method: keyof Sound) => (...args: unknown[]) => {
        this.heard?.push({ at: this.nowBeat, play: ({ sound }) => (sound[method] as (...args: unknown[]) => void)(...args) });
      },
    });
  }

  /** Draws the film as it is at this tick, playing the shot up to it first if need be. */
  show(tick: number): void {
    const index = this.startTicks.filter((start) => start <= tick).length - 1;
    const localTick = tick - this.startTicks[index];
    if (this.take?.shot !== this.shots[index] || this.take.tick > localTick) this.take = this.startTake(index);
    while (this.take.tick < localTick) this.advance(this.take);
    this.stage.draw();
    for (const update of this.take.updateGraphics) update(this.beatOf(this.take));
  }

  /** Plays the whole film unseen and returns every sound in it. */
  listen(): Cue[] {
    this.heard = [];
    this.shots.forEach((_, index) => {
      const take = this.startTake(index);
      while (take.tick < take.ticks - 1) this.advance(take);
    });
    const { heard } = this;
    this.heard = this.take = null;
    const written = this.shots.flatMap(({ cues = [], graphics = [] }, i) => {
      const start = toBeats(this.startTicks[i] / TICKS_PER_SECOND);
      return later([...cues, ...graphics.flatMap((graphic) => graphic.cues)], start);
    });
    return [...heard, ...written];
  }

  private beatOf({ tick }: Take): number {
    return toBeats(tick / TICKS_PER_SECOND);
  }

  private startTake(index: number): Take {
    const shot = this.shots[index];
    Math.random = createRng(index + 1).next;
    const state = createGame(defaultRun(index + 1));
    shot.scene.setUp(state);
    this.stage.reset();
    this.stage.applySettings(this.settings, shot.scene.hat ?? HatId.Festive);
    this.graphicsLayer.replaceChildren();
    const updateGraphics = (shot.graphics ?? []).map(({ mount }) => {
      const layer = document.createElement("div");
      layer.className = "layer";
      this.graphicsLayer.append(layer);
      return mount(layer);
    });
    const ticks = toSeconds(shot.beats) * TICKS_PER_SECOND;
    const warmUpTicks = Math.round((shot.scene.warmUpSeconds ?? DEFAULT_WARM_UP_SECONDS) * TICKS_PER_SECOND);
    const take: Take = {
      shot, state, ticks, startTick: this.startTicks[index], tick: -warmUpTicks, updateGraphics,
      worldTime: WORLD_TIME_AT_CUT, focus: vec(state.clawd.pos.x, state.clawd.pos.z),
    };
    this.stage.cameraShot = shot.scene.camera(this.momentOf(take));
    this.stage.update(state, take.worldTime, SETTLE_SECONDS, this.settings);
    while (take.tick < 0) this.advance(take);
    return take;
  }

  private momentOf(take: Take): Moment {
    return { beat: this.beatOf(take), progress: Math.max(0, take.tick / take.ticks), state: take.state, focus: take.focus };
  }

  private advance(take: Take): void {
    const { shot: { scene }, state, focus } = take;
    take.tick += 1;
    const moment = this.momentOf(take);
    const dt = TICK_SECONDS * (scene.speed?.(moment.beat) ?? 1);
    take.worldTime += dt;
    step(state, scene.act?.(moment) ?? NO_INPUT, dt);
    const ease = 1 - Math.exp(-dt * FOCUS_PER_SECOND);
    focus.x += (state.clawd.pos.x - focus.x) * ease;
    focus.z += (state.clawd.pos.z - focus.z) * ease;

    this.nowBeat = toBeats((take.startTick + take.tick) / TICKS_PER_SECOND);
    const { events } = state;
    state.events = [];
    // Drops would pull focus from the shot.
    state.powerUps = [];
    const { heard } = this;
    if (scene.isSilent || take.tick < 0) this.heard = null;
    for (const event of events) if (!CUT_EVENTS.has(event.type)) presentEvent(event, state, this.feedback);
    this.heard = heard;
    this.stage.cameraShot = scene.camera(moment);
    this.stage.update(state, take.worldTime, dt, this.settings);
  }
}
