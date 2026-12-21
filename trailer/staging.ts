import { spawnBug } from "../src/sim/bugBehaviour";
import { BUG_SPECS, BugKind } from "../src/sim/bugs";
import { CONTEXT_MAX, isTargetable } from "../src/sim/combat";
import { isSnapUseful } from "../src/sim/game";
import { onRing, PADS } from "../src/sim/layout";
import type { ModelId } from "../src/sim/models";
import { NO_PERKS } from "../src/sim/perks";
import { NO_INPUT, Phase, type Bug, type GameState, type InputFrame } from "../src/sim/state";
import type { TowerKind } from "../src/sim/towers";
import { deriveStats, type UpgradeLevels } from "../src/sim/upgrades";
import { directionTo, distance, vec, type Vec2 } from "../src/sim/vec";
import type { CameraShot } from "../src/stage";
import { mix, smooth, type Ease } from "./ease";
import type { Moment } from "./film";

const DEGREES = Math.PI / 180;
/** Enough that nothing that reaches the castle can end the shot. */
const CASTLE_HP = 9999;

/** The first wave of each act, for its sky and the size of its castle. */
export enum Act {
  Sunset = 1,
  Midnight = 6,
  Storm = 11,
  Aurora = 16,
}

interface BeachPlan {
  act?: Act;
  clawd?: Vec2;
  model?: ModelId;
  levels?: UpgradeLevels;
}

/** An empty beach mid-wave. The wave cannot end, because one bug is always still due. */
export function setBeach(state: GameState, { act = Act.Sunset, clawd = vec(0, 3.5), model = state.config.model, levels = {} }: BeachPlan = {}): void {
  state.phase = Phase.Playing;
  state.wave = act;
  state.castleHp = state.castleMaxHp = CASTLE_HP;
  state.spawnQueue = [{ kind: BugKind.OffByOne, angle: 0 }];
  state.spawnTimer = Infinity;
  state.config.model = model;
  state.levels = levels;
  state.stats = deriveStats(levels, NO_PERKS, model);
  state.clawd.pos = { ...clawd };
}

interface Crowd {
  kinds: readonly BugKind[];
  count: number;
  /** Bearing of the middle of the crowd, in degrees; 0 is right, 90 is toward the camera, 270 is out to sea. */
  bearing?: number;
  /** How many degrees it spreads over. */
  spread?: number;
  /** Nearest and furthest distance from `around`. */
  reach?: readonly [number, number];
  around?: Vec2;
  hp?: number;
}

export function addCrowd(state: GameState, { kinds, count, bearing = 90, spread = 360, reach = [8, 14], around = vec(0, 0), hp }: Crowd): Bug[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = (bearing + state.rng.range(-spread / 2, spread / 2)) * DEGREES;
    const offset = onRing(angle, state.rng.range(...reach));
    return addBug(state, kinds[i % kinds.length], vec(around.x + offset.x, around.z + offset.z), hp);
  });
}

export function addBug(state: GameState, kind: BugKind, pos: Vec2, hp = BUG_SPECS[kind].maxHp): Bug {
  const bug = spawnBug(state, kind, pos);
  bug.hp = bug.maxHp = hp;
  state.events = [];
  return bug;
}

export function addTower(state: GameState, pad: number, kind: TowerKind, level = 3, cooldown = 0): void {
  const pos = { ...PADS[pad] };
  state.towers.push({ id: state.nextId++, pad, kind, level, pos, cooldown, jamTimeLeft: 0, isDeadlocked: false, tokensSpent: 0 });
}

/** Raises a tower with the dust and noise of building it. */
export function buildTower(state: GameState, pad: number, kind: TowerKind): void {
  addTower(state, pad, kind, 1);
  state.events.push({ type: "tower-built", pos: { ...PADS[pad] }, kind, level: 1 });
}

/** Plays like someone who has done this before: goes for the nearest bug and never wastes a snap. */
export function hunt({ state }: Moment, { isDashing = false } = {}): InputFrame {
  const { pos } = state.clawd;
  const prey = state.bugs.filter(isTargetable).sort((a, b) => distance(a.pos, pos) - distance(b.pos, pos));
  // When dashing, aim past the nearest few to go through the thick of it.
  const target = isDashing ? prey[Math.min(prey.length - 1, 8)] : prey[0];
  if (!target) return NO_INPUT;
  const move = distance(target.pos, pos) > state.stats.snapRadius * 0.7 ? directionTo(pos, target.pos) : vec(0, 0);
  return { ...NO_INPUT, move, snap: isSnapUseful(state), dash: isDashing };
}

export const walkTo = (state: GameState, goal: Vec2, isCloseEnough = 0.15): InputFrame =>
  distance(state.clawd.pos, goal) < isCloseEnough ? NO_INPUT : { ...NO_INPUT, move: directionTo(state.clawd.pos, goal) };

/** True for the one tick on which a beat falls. */
export function strikes(beat: number, at: number, ticksPerBeat = 30): boolean {
  return Math.round(beat * ticksPerBeat) === Math.round(at * ticksPerBeat);
}

export function ultrathink(state: GameState): InputFrame {
  state.context = CONTEXT_MAX;
  return { ...NO_INPUT, ultrathink: true };
}

const mixPoint = (a: CameraShot["position"], b: CameraShot["position"], t: number): CameraShot["position"] =>
  [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/** Moves from one framing to another over the shot. */
export const dolly = (from: CameraShot, to: CameraShot, ease: Ease = smooth) => ({ progress }: Moment): CameraShot => {
  const t = ease(progress);
  return { position: mixPoint(from.position, to.position, t), target: mixPoint(from.target, to.target, t), fov: mix(from.fov, to.fov, t) };
};

interface Orbit {
  radius: number;
  height: number;
  /** Bearings in degrees, as for a crowd. */
  from: number;
  to: number;
  lookAt?: CameraShot["target"];
  fov?: number;
}
export const orbit = ({ radius, height, from, to, lookAt = [0, 0.6, 0], fov = 45 }: Orbit) => ({ progress }: Moment): CameraShot => {
  const { x, z } = onRing(mix(from, to, progress) * DEGREES, radius);
  return { position: [x, height, z], target: lookAt, fov };
};

/** Trails Clawd at a fixed offset, breathing in slightly on every beat. */
export const trail = (offset: CameraShot["position"], fov = 42, lookUp = 0.7) => ({ focus, beat }: Moment): CameraShot => ({
  position: [focus.x + offset[0], offset[1], focus.z + offset[2]],
  target: [focus.x, lookUp, focus.z],
  fov: fov * (1 - 0.035 * Math.exp(-(beat - Math.floor(beat)) * 5)),
});
