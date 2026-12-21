import { BUG_SPECS, BugKind } from "./bugs";
import { damageBug, isTargetable } from "./combat";
import { CLAWD_RADIUS, PADS, TOWER_RADIUS } from "./layout";
import { DamageSource, Phase, type Bug, type GameState, type Tower } from "./state";
import { directionTo, distance, length, moveBy, vec, type Vec2 } from "./vec";

export enum TowerKind {
  UnitTest = "unit-test",
  RateLimiter = "rate-limiter",
  GarbageCollector = "garbage-collector",
  Observability = "observability",
}

interface TowerLevel {
  range: number;
  damage: number;
  /** Seconds between shots; zero for towers that only project a field. */
  cooldownSeconds: number;
  splashRadius: number;
  /** Fraction of a bug's speed removed while it is in range. */
  slow: number;
  /** Added chance of a critical hit, from any source, on bugs in range. */
  exposure: number;
}

export interface TowerSpec {
  displayName: string;
  icon: string;
  description: string;
  cost: number;
  levels: readonly TowerLevel[];
}

const level = (range: number, rest: Partial<TowerLevel>): TowerLevel => ({
  range, damage: 0, cooldownSeconds: 0, splashRadius: 0, slow: 0, exposure: 0, ...rest,
});

export const TOWERS: Record<TowerKind, TowerSpec> = {
  [TowerKind.UnitTest]: {
    displayName: "Unit Test", icon: "🐚", description: "Quick, accurate shots at one bug", cost: 10,
    levels: [
      level(5, { damage: 1, cooldownSeconds: 0.95 }),
      level(5.6, { damage: 2, cooldownSeconds: 0.85 }),
      level(6.2, { damage: 3, cooldownSeconds: 0.65 }),
    ],
  },
  [TowerKind.RateLimiter]: {
    displayName: "Rate Limiter", icon: "🧊", description: "Slows every bug nearby", cost: 12,
    levels: [level(3.8, { slow: 0.25 }), level(4.4, { slow: 0.35 }), level(5, { slow: 0.45 })],
  },
  [TowerKind.GarbageCollector]: {
    displayName: "Garbage Collector", icon: "🥥", description: "Slow coconuts that hit a whole crowd", cost: 16,
    levels: [
      level(7, { damage: 2, cooldownSeconds: 2.8, splashRadius: 1.6 }),
      level(7.6, { damage: 3, cooldownSeconds: 2.4, splashRadius: 1.9 }),
      level(8.2, { damage: 5, cooldownSeconds: 2, splashRadius: 2.2 }),
    ],
  },
  [TowerKind.Observability]: {
    displayName: "Observability", icon: "🔦", description: "Reveals hidden bugs and exposes them to critical hits", cost: 12,
    levels: [level(5, { exposure: 0.1 }), level(6, { exposure: 0.2 }), level(7, { exposure: 0.3 })],
  },
};

export const STARTING_TOKENS = 12;
export const PAD_REACH = 2.1;
const COCONUT_FLIGHT_SECONDS = 0.7;
const DEADLOCK_RADIUS = 3.5;
const RECYCLE_REFUND = 0.6;
/** Price of levels 2 and 3 as a multiple of the first; steep, so spreading out and digging in compete. */
const LEVEL_COSTS = [2.5, 6] as const;
const BOSS_SLOW_RESISTANCE = 0.5;

export const towerLevel = (tower: Pick<Tower, "kind" | "level">): TowerLevel => TOWERS[tower.kind].levels[tower.level - 1];

const discounted = (state: GameState, cost: number): number => Math.ceil(cost * state.stats.towerCostMultiplier);
export const buildCost = (state: GameState, kind: TowerKind): number => discounted(state, TOWERS[kind].cost);

/** Null once the tower is at its top level. */
export function towerUpgradeCost(state: GameState, tower: Tower): number | null {
  const { cost, levels } = TOWERS[tower.kind];
  return tower.level >= levels.length ? null : discounted(state, cost * LEVEL_COSTS[tower.level - 1]);
}

export const recycleValue = (tower: Tower): number => Math.floor(tower.tokensSpent * RECYCLE_REFUND);

export const towerRange = (state: GameState, tower: Tower): number => towerLevel(tower).range * state.stats.towerRangeMultiplier;
export const canBuild = (state: GameState): boolean => state.phase === Phase.Prep || state.phase === Phase.Playing;

/** The pad Clawd is standing beside, if any. */
export function padInReach(state: GameState): number | null {
  const pad = PADS.findIndex((pos) => distance(pos, state.clawd.pos) <= PAD_REACH);
  return pad === -1 ? null : pad;
}

export const towerOnPad = (state: GameState, pad: number): Tower | undefined => state.towers.find((t) => t.pad === pad);

function spend(state: GameState, cost: number): boolean {
  if (!canBuild(state) || state.bank < cost) return false;
  state.bank -= cost;
  return true;
}

/** Returns false, changing nothing, when the pad is taken or the tokens are not there. */
export function buildTower(state: GameState, pad: number, kind: TowerKind): boolean {
  const cost = buildCost(state, kind);
  if (towerOnPad(state, pad) || !spend(state, cost)) return false;
  const pos = PADS[pad];
  state.towers.push({ id: state.nextId++, pad, kind, level: 1, pos: { ...pos }, cooldown: 0, jamTimeLeft: 0, isDeadlocked: false, tokensSpent: cost });
  state.events.push({ type: "tower-built", pos: { ...pos }, kind, level: 1 });
  return true;
}

export function upgradeTower(state: GameState, tower: Tower): boolean {
  const cost = towerUpgradeCost(state, tower);
  if (cost === null || !spend(state, cost)) return false;
  tower.level += 1;
  tower.tokensSpent += cost;
  state.events.push({ type: "tower-built", pos: { ...tower.pos }, kind: tower.kind, level: tower.level });
  return true;
}

export function recycleTower(state: GameState, tower: Tower): boolean {
  if (!canBuild(state)) return false;
  state.bank += recycleValue(tower);
  state.towers = state.towers.filter((t) => t !== tower);
  state.events.push({ type: "tower-recycled", pos: { ...tower.pos } });
  return true;
}

export const isTowerWorking = (tower: Tower): boolean => tower.jamTimeLeft === 0 && !tower.isDeadlocked;

function towersCovering(state: GameState, pos: Vec2, kind: TowerKind): Tower[] {
  return state.towers.filter((t) => t.kind === kind && isTowerWorking(t) && distance(t.pos, pos) <= towerRange(state, t));
}

/** Overlapping fields do not stack: the strongest one counts. */
const strongest = (towers: readonly Tower[], field: "slow" | "exposure"): number => Math.max(0, ...towers.map((t) => towerLevel(t)[field]));

export function slowAt(state: GameState, bug: Bug): number {
  const slow = strongest(towersCovering(state, bug.pos, TowerKind.RateLimiter), "slow");
  return BUG_SPECS[bug.kind].isBoss ? slow * BOSS_SLOW_RESISTANCE : slow;
}

export const exposureAt = (state: GameState, pos: Vec2): number => strongest(towersCovering(state, pos, TowerKind.Observability), "exposure");
export const isRevealed = (state: GameState, pos: Vec2): boolean => towersCovering(state, pos, TowerKind.Observability).length > 0;

export function updateTowers(state: GameState, dt: number): void {
  const deadlocks = state.bugs.filter((b) => b.kind === BugKind.Deadlock && b.hp > 0);
  for (const tower of state.towers) {
    tower.jamTimeLeft = Math.max(0, tower.jamTimeLeft - dt);
    tower.isDeadlocked = deadlocks.some((b) => distance(b.pos, tower.pos) < DEADLOCK_RADIUS);
    if (!isTowerWorking(tower)) continue;
    tower.cooldown = Math.max(0, tower.cooldown - dt * state.stats.towerSpeedMultiplier);
    const { cooldownSeconds } = towerLevel(tower);
    if (cooldownSeconds === 0 || tower.cooldown > 0) continue;
    if (fire(state, tower)) tower.cooldown = cooldownSeconds;
  }
  updateCoconuts(state, dt);
}

function fire(state: GameState, tower: Tower): boolean {
  const range = towerRange(state, tower);
  // Whatever is closest to the castle is the most urgent.
  const targets = state.bugs
    .filter((b) => isTargetable(b) && b.kind !== BugKind.Feature && distance(b.pos, tower.pos) <= range + BUG_SPECS[b.kind].radius)
    .sort((a, b) => length(a.pos) - length(b.pos))
    .slice(0, state.stats.towerTargets);
  const { damage, splashRadius } = towerLevel(tower);
  for (const target of targets) {
    if (splashRadius > 0) {
      state.coconuts.push({ id: state.nextId++, from: { ...tower.pos }, target: { ...target.pos }, timeLeft: COCONUT_FLIGHT_SECONDS, duration: COCONUT_FLIGHT_SECONDS, damage, splashRadius });
    } else {
      damageBug(state, target, damage, DamageSource.Towers);
    }
    state.events.push({ type: "tower-fired", kind: tower.kind, from: { ...tower.pos }, to: { ...target.pos } });
  }
  return targets.length > 0;
}

function updateCoconuts(state: GameState, dt: number): void {
  for (const coconut of state.coconuts) {
    coconut.timeLeft -= dt;
    if (coconut.timeLeft > 0) continue;
    for (const bug of [...state.bugs]) {
      if (isTargetable(bug) && distance(bug.pos, coconut.target) <= coconut.splashRadius + BUG_SPECS[bug.kind].radius) damageBug(state, bug, coconut.damage, DamageSource.Towers);
    }
    state.events.push({ type: "coconut-landed", pos: { ...coconut.target }, radius: coconut.splashRadius });
  }
  state.coconuts = state.coconuts.filter((c) => c.timeLeft > 0);
}

/** Moves a walker out of any tower it has bumped into, sideways enough that nothing gets stuck behind one. */
export function aroundTowers(state: GameState, pos: Vec2, radius: number): Vec2 {
  const tower = state.towers.find((t) => distance(t.pos, pos) < TOWER_RADIUS + radius);
  if (!tower) return pos;
  const out = distance(tower.pos, pos) === 0 ? vec(1, 0) : directionTo(tower.pos, pos);
  const separation = TOWER_RADIUS + radius;
  const pushed = moveBy(tower.pos, out, separation);
  return moveBy(pushed, vec(-out.z, out.x), 0.02);
}

export const CLAWD_TOWER_CLEARANCE = CLAWD_RADIUS * 0.6;
