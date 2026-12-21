import { spawnBug } from "../src/sim/bugBehaviour";
import { BugKind } from "../src/sim/bugs";
import { createGame, startGame, step, WAVE_INTRO_SECONDS } from "../src/sim/game";
import { NO_PERKS } from "../src/sim/perks";
import { defaultRun, NO_INPUT, type Bug, type GameState, type InputFrame } from "../src/sim/state";
import { deriveStats, type UpgradeLevels } from "../src/sim/upgrades";
import { vec } from "../src/sim/vec";

export const DT = 1 / 60;

export const input = (overrides: Partial<InputFrame>): InputFrame => ({ ...NO_INPUT, ...overrides });

export function run(state: GameState, seconds: number, frame: InputFrame = NO_INPUT): void {
  for (let t = 0; t < seconds; t += DT) step(state, frame, DT);
}

/** Wave one under way with Clawd at (5, 5), nothing queued, and nothing on the field. */
export function emptyBeach(levels: UpgradeLevels = {}): GameState {
  const state = createGame(defaultRun(42));
  startGame(state);
  step(state, NO_INPUT, WAVE_INTRO_SECONDS + 0.01);
  state.spawnQueue = [];
  state.levels = levels;
  state.stats = deriveStats(levels, NO_PERKS);
  state.clawd.pos = vec(5, 5);
  state.events = [];
  return state;
}

/** A beach whose wave cannot end during the test, because one bug is always still queued. */
export function busyBeach(levels: UpgradeLevels = {}): GameState {
  const state = emptyBeach(levels);
  state.spawnQueue = [BugKind.OffByOne];
  state.spawnTimer = 1e6;
  return state;
}

export function placeBug(state: GameState, kind: BugKind, x: number, z: number): Bug {
  return spawnBug(state, kind, vec(x, z));
}
