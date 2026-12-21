import { BUG_SPECS, BugKind, HEISENBUG_OBSERVE_RADIUS, ZERO_DAY_SURFACE_RADIUS } from "./bugs";
import { DIFFICULTIES } from "./difficulty";
import { CASTLE_RADIUS, CLAWD_RADIUS, ISLAND_RADIUS, SPAWN_RADIUS } from "./layout";
import { telegraphSlam } from "./hazards";
import type { Bug, GameState } from "./state";
import { aroundTowers, isRevealed, slowAt } from "./towers";
import { directionTo, distance, length, moveBy, normalize, vec, type Vec2 } from "./vec";
import { MutatorId } from "./waves";

const CASTLE_POS = vec(0, 0);
const HEISENBUG_CYCLE_SECONDS = 3.2;
const HEISENBUG_SOLID_SECONDS = 1.4;
const FORK_SECONDS = 4;
const FORKS_PER_BOMB = 2;
const MONOLITH_SPAWN_SECONDS = 3;
const FEATURE_LIFETIME_SECONDS = 14;
const FEATURE_FLEE_RADIUS = 5;
const BOSS_KNOCKBACK_RADIUS = 9;
const DUCK_LURE_RADIUS = 9;
const DUCK_CROWD_RADIUS = 0.8;
const REGRESSION_PULSE_SECONDS = 2.5;
const REGRESSION_RADIUS = 3.2;
const REGRESSION_HEAL_FRACTION = 0.34;
const MONOLITH_SLAM_SECONDS = 4;
const MONOLITH_SLAM_RADIUS = 2.4;
const TENTACLE_SECONDS = 3.4;
const TENTACLE_RADIUS = 1.9;
const ENRAGED_TENTACLES = 3;
const ENRAGE_HP_FRACTION = 0.5;

/** Bugs get tougher and faster every wave so upgrades never outrun them for good. */
export const waveSpeedMultiplier = (wave: number): number => 1 + Math.max(0, wave - 1) * 0.025;
export const waveHpMultiplier = (wave: number): number => {
  const past = Math.max(0, wave - 1);
  return 1 + past * 0.07 + past ** 2 * 0.04;
};

export function spawnBug(state: GameState, kind: BugKind, pos: Vec2): Bug {
  const spec = BUG_SPECS[kind];
  const legacyHp = state.mutator === MutatorId.LegacyCode ? 1.5 : 1;
  const maxHp = Math.max(1, Math.round(spec.maxHp * waveHpMultiplier(state.wave) * DIFFICULTIES[state.config.difficulty].bugHp * legacyHp));
  const bug: Bug = {
    id: state.nextId++,
    kind,
    pos: { ...pos },
    hp: maxHp,
    maxHp,
    age: state.rng.range(0, 1),
    hitFlash: 0,
    isIntangible: kind === BugKind.ZeroDay,
    forksLeft: kind === BugKind.ForkBomb ? FORKS_PER_BOMB : 0,
    abilityTimer: 0,
    burnTimer: 0,
    isBounty: false,
    isEnraged: false,
  };
  state.bugs.push(bug);
  if (spec.isBoss) state.events.push({ type: "boss-spawned", kind });
  return bug;
}

export function updateBugs(state: GameState, dt: number): void {
  const removed = new Set<Bug>();
  const isFrozen = state.freezeTimeLeft > 0;
  for (const bug of [...state.bugs]) {
    if (bug.hp <= 0) continue;
    bug.hitFlash = Math.max(0, bug.hitFlash - dt);
    bug.burnTimer = Math.max(0, bug.burnTimer - dt);
    if (isFrozen) continue;
    bug.age += dt;
    updateTangibility(state, bug);
    enrageBoss(state, bug);
    useAbility(state, bug, dt);
    bug.pos = moveBy(bug.pos, steer(state, bug), speedOf(state, bug) * dt);
    if (!bug.isIntangible) {
      pushOutOfClawd(state, bug);
      if (!BUG_SPECS[bug.kind].isBoss) bug.pos = aroundTowers(state, bug.pos, BUG_SPECS[bug.kind].radius);
    }

    if (bug.kind === BugKind.Feature) {
      if (bug.age > FEATURE_LIFETIME_SECONDS) {
        removed.add(bug);
        state.events.push({ type: "feature-escaped", pos: { ...bug.pos } });
      }
      continue;
    }
    const spec = BUG_SPECS[bug.kind];
    if (length(bug.pos) > CASTLE_RADIUS + spec.radius * 0.5) continue;
    state.castleHp = Math.max(0, state.castleHp - spec.castleDamage);
    state.wasCastleHitThisWave = true;
    state.events.push({ type: "castle-hit", damage: spec.castleDamage, pos: { ...bug.pos } });
    if (spec.isBoss) bug.pos = moveBy(CASTLE_POS, outward(bug.pos), BOSS_KNOCKBACK_RADIUS);
    else removed.add(bug);
  }
  state.bugs = state.bugs.filter((b) => !removed.has(b));
}

function outward(pos: Vec2): Vec2 {
  return length(pos) === 0 ? vec(0, 1) : normalize(pos);
}

function speedOf(state: GameState, bug: Bug): number {
  const rush = state.mutator === MutatorId.FridayDeploy ? 1.25 : 1;
  return BUG_SPECS[bug.kind].speed * waveSpeedMultiplier(state.wave) * DIFFICULTIES[state.config.difficulty].bugSpeed * rush * (1 - slowAt(state, bug));
}

function updateTangibility(state: GameState, bug: Bug): void {
  if (bug.kind === BugKind.Heisenbug) {
    bug.isIntangible = isHeisenbugPhased(bug, state.clawd.pos) && !isRevealed(state, bug.pos);
  } else if (bug.kind === BugKind.ZeroDay && bug.isIntangible && (length(bug.pos) < ZERO_DAY_SURFACE_RADIUS || isRevealed(state, bug.pos))) {
    bug.isIntangible = false;
    state.events.push({ type: "bug-surfaced", pos: { ...bug.pos } });
  }
}

export function isHeisenbugPhased(bug: Bug, observer: Vec2): boolean {
  if (distance(bug.pos, observer) > HEISENBUG_OBSERVE_RADIUS) return false;
  return bug.age % HEISENBUG_CYCLE_SECONDS > HEISENBUG_SOLID_SECONDS;
}

/** Once, at half health: each boss answers with something new. */
function enrageBoss(state: GameState, bug: Bug): void {
  if (!BUG_SPECS[bug.kind].isBoss || bug.isEnraged || bug.hp > bug.maxHp * ENRAGE_HP_FRACTION) return;
  bug.isEnraged = true;
  bug.abilityTimer = 0;
  state.events.push({ type: "boss-enraged", kind: bug.kind, pos: { ...bug.pos } });
  const escort = bug.kind === BugKind.Heisenbug ? BugKind.RaceCondition : bug.kind === BugKind.InfiniteLoop ? BugKind.ForkBomb : null;
  if (escort === null) return;
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2;
    spawnBug(state, escort, vec(bug.pos.x + Math.cos(angle) * 1.8, bug.pos.z + Math.sin(angle) * 1.8));
  }
}

function useAbility(state: GameState, bug: Bug, dt: number): void {
  bug.abilityTimer += dt;
  if (bug.kind === BugKind.ForkBomb && bug.forksLeft > 0 && bug.abilityTimer >= FORK_SECONDS) {
    bug.abilityTimer = 0;
    bug.forksLeft -= 1;
    const copy = spawnBug(state, BugKind.ForkBomb, vec(bug.pos.x + 0.7, bug.pos.z + 0.7));
    copy.forksLeft = bug.forksLeft;
    copy.hp = bug.hp;
    state.events.push({ type: "bug-forked", pos: { ...bug.pos } });
  }
  if (bug.kind === BugKind.Regression && bug.abilityTimer >= REGRESSION_PULSE_SECONDS) {
    bug.abilityTimer = 0;
    const hurt = state.bugs.filter((b) => b !== bug && b.hp > 0 && b.hp < b.maxHp && !BUG_SPECS[b.kind].isBoss && distance(b.pos, bug.pos) < REGRESSION_RADIUS);
    for (const patient of hurt) patient.hp = Math.min(patient.maxHp, patient.hp + patient.maxHp * REGRESSION_HEAL_FRACTION);
    if (hurt.length > 0) state.events.push({ type: "regression-pulse", pos: { ...bug.pos }, radius: REGRESSION_RADIUS });
  }
  if (bug.kind === BugKind.SpaghettiCode && bug.abilityTimer >= TENTACLE_SECONDS) {
    bug.abilityTimer = 0;
    telegraphSlam(state, state.clawd.pos, TENTACLE_RADIUS);
    for (let i = 1; i < (bug.isEnraged ? ENRAGED_TENTACLES : 1); i++) {
      telegraphSlam(state, state.towers.length > 0 ? state.rng.pick(state.towers).pos : vec(state.clawd.pos.x + i * 3, state.clawd.pos.z), TENTACLE_RADIUS);
    }
  }
  if (bug.kind === BugKind.Monolith && bug.isEnraged) {
    if (bug.abilityTimer < MONOLITH_SLAM_SECONDS) return;
    bug.abilityTimer = 0;
    telegraphSlam(state, state.clawd.pos, MONOLITH_SLAM_RADIUS);
  } else if (bug.kind === BugKind.Monolith && bug.abilityTimer >= MONOLITH_SPAWN_SECONDS) {
    bug.abilityTimer = 0;
    spawnBug(state, BugKind.OffByOne, moveBy(bug.pos, outward(bug.pos), 1.5));
    state.events.push({ type: "bug-forked", pos: { ...bug.pos } });
  }
}

/** Unit direction to walk in, or zero to stand still. */
function steer(state: GameState, bug: Bug): Vec2 {
  if (bug.kind === BugKind.Feature) return fleeClawd(state, bug);

  const lure = BUG_SPECS[bug.kind].isBoss ? undefined : state.ducks.find((d) => distance(d.pos, bug.pos) < DUCK_LURE_RADIUS);
  if (lure) return distance(lure.pos, bug.pos) < DUCK_CROWD_RADIUS ? vec(0, 0) : directionTo(bug.pos, lure.pos);

  const inward = directionTo(bug.pos, CASTLE_POS);
  const sideways = vec(-inward.z, inward.x);
  if (bug.kind === BugKind.RaceCondition) return blend(inward, sideways, Math.sin(bug.age * 6) * 1.4);
  if (bug.kind === BugKind.InfiniteLoop) return blend(inward, sideways, (length(bug.pos) > ISLAND_RADIUS ? 2 : 7) * (bug.isEnraged ? -1 : 1));
  return inward;
}

const blend = (a: Vec2, b: Vec2, amount: number): Vec2 => normalize(vec(a.x + b.x * amount, a.z + b.z * amount));

function fleeClawd(state: GameState, bug: Bug): Vec2 {
  const wander = vec(Math.cos(bug.age * 1.3 + bug.id), Math.sin(bug.age * 1.7 + bug.id));
  const away = directionTo(state.clawd.pos, bug.pos);
  const fear = distance(bug.pos, state.clawd.pos) < FEATURE_FLEE_RADIUS ? 1.2 : 0;
  // Pull back toward a ring between castle and shore, so it can be cornered but never leaves the beach.
  const ringError = (length(bug.pos) - 8) / 4;
  const home = outward(bug.pos);
  const pull = Math.max(-2, Math.min(2, ringError)) * (length(bug.pos) > SPAWN_RADIUS - 3 ? 3 : 1);
  return normalize(vec(wander.x + away.x * fear - home.x * pull, wander.z + away.z * fear - home.z * pull));
}

function pushOutOfClawd(state: GameState, bug: Bug): void {
  const spec = BUG_SPECS[bug.kind];
  const separation = CLAWD_RADIUS + spec.radius;
  const gap = distance(bug.pos, state.clawd.pos);
  // Bosses are too heavy to be body-blocked.
  if (spec.isBoss || gap >= separation || gap === 0) return;
  bug.pos = moveBy(state.clawd.pos, directionTo(state.clawd.pos, bug.pos), separation);
}
