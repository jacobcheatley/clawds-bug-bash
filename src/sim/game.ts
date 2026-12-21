import { BUG_SPECS, BugKind, HEISENBUG_OBSERVE_RADIUS } from "./bugs";
import { createRng, type Rng } from "./rng";
import { applyUpgrade, BASE_STATS, offerUpgrades, UpgradeId, type ClawdStats, type Upgrade } from "./upgrades";
import { clampToRadius, distance, length, normalize, vec, type Vec2 } from "./vec";
import { planWave } from "./waves";

export const ISLAND_RADIUS = 13;
export const SPAWN_RADIUS = 17;
export const CASTLE_RADIUS = 1.8;
export const CASTLE_MAX_HP = 20;
export const CLAWD_RADIUS = 0.9;
export const WAVE_INTRO_SECONDS = 2;
export const COMBO_WINDOW_SECONDS = 2;
export const CONTEXT_MAX = 100;
export const ULTRATHINK_RADIUS = 7;
export const ULTRATHINK_DAMAGE = 4;
const DASH_SECONDS = 0.2;
const DASH_SPEED_MULTIPLIER = 3.4;
const TOKEN_PICKUP_RADIUS = 0.7;
export const TOKEN_LIFETIME_SECONDS = 12;
const CONTEXT_PER_TOKEN = 6;
const SNAP_KNOCKBACK = 0.8;
const HEISENBUG_PHASE_CYCLE_SECONDS = 3.2;
const HEISENBUG_SOLID_SECONDS = 1.2;
const LEAK_DROPLETS_ON_POP = 2;

export enum Phase {
  Title = "title",
  WaveIntro = "wave-intro",
  Playing = "playing",
  Upgrade = "upgrade",
  GameOver = "game-over",
}

export interface Bug {
  id: number;
  kind: BugKind;
  pos: Vec2;
  hp: number;
  /** Seconds alive; drives zig-zag and phasing. */
  age: number;
  /** Seconds left of the red hit flash. */
  hitFlash: number;
  isPhased: boolean;
}

export interface Token {
  id: number;
  pos: Vec2;
  age: number;
}

export interface Clawd {
  pos: Vec2;
  facing: Vec2;
  snapCooldown: number;
  dashCooldown: number;
  dashTimeLeft: number;
  dashDirection: Vec2;
  dashHitIds: Set<number>;
}

export type GameEvent =
  | { type: "snap"; pos: Vec2; radius: number; hits: number }
  | { type: "bug-hit"; bugId: number; pos: Vec2 }
  | { type: "bug-killed"; kind: BugKind; pos: Vec2; points: number }
  | { type: "castle-hit"; damage: number; pos: Vec2 }
  | { type: "token-collected"; pos: Vec2 }
  | { type: "dash"; pos: Vec2 }
  | { type: "ultrathink"; pos: Vec2; radius: number }
  | { type: "wave-start"; wave: number }
  | { type: "wave-cleared"; wave: number }
  | { type: "game-over"; score: number };

export interface InputFrame {
  move: Vec2;
  snap: boolean;
  dash: boolean;
  ultrathink: boolean;
}

export const NO_INPUT: InputFrame = { move: vec(0, 0), snap: false, dash: false, ultrathink: false };

export interface GameState {
  phase: Phase;
  rng: Rng;
  wave: number;
  phaseTimer: number;
  spawnQueue: BugKind[];
  spawnInterval: number;
  spawnTimer: number;
  castleHp: number;
  score: number;
  combo: number;
  comboTimer: number;
  context: number;
  stats: ClawdStats;
  clawd: Clawd;
  bugs: Bug[];
  tokens: Token[];
  upgradeChoices: Upgrade[];
  nextId: number;
  events: GameEvent[];
  bugsSquashed: number;
}

export function createGame(seed: number): GameState {
  return {
    phase: Phase.Title,
    rng: createRng(seed),
    wave: 0,
    phaseTimer: 0,
    spawnQueue: [],
    spawnInterval: 1,
    spawnTimer: 0,
    castleHp: CASTLE_MAX_HP,
    score: 0,
    combo: 0,
    comboTimer: 0,
    context: 0,
    stats: { ...BASE_STATS },
    clawd: {
      pos: vec(0, 3.5),
      facing: vec(0, 1),
      snapCooldown: 0,
      dashCooldown: 0,
      dashTimeLeft: 0,
      dashDirection: vec(0, 1),
      dashHitIds: new Set(),
    },
    bugs: [],
    tokens: [],
    upgradeChoices: [],
    nextId: 1,
    events: [],
    bugsSquashed: 0,
  };
}

export function comboMultiplier(combo: number): number {
  return 1 + Math.floor(combo / 5);
}

export function startNextWave(state: GameState): void {
  state.wave += 1;
  const plan = planWave(state.wave, state.rng);
  state.spawnQueue = plan.spawns;
  state.spawnInterval = plan.spawnIntervalSeconds;
  state.spawnTimer = 0;
  state.phase = Phase.WaveIntro;
  state.phaseTimer = WAVE_INTRO_SECONDS;
  state.upgradeChoices = [];
  state.events.push({ type: "wave-start", wave: state.wave });
}

export function chooseUpgrade(state: GameState, id: UpgradeId): void {
  if (state.phase !== Phase.Upgrade) {
    throw new Error(`chooseUpgrade: expected phase ${Phase.Upgrade}, got ${state.phase}`);
  }
  if (!state.upgradeChoices.some((u) => u.id === id)) {
    throw new Error(`chooseUpgrade: ${id} was not offered`);
  }
  if (id === UpgradeId.Patch) {
    state.castleHp = Math.min(CASTLE_MAX_HP, state.castleHp + 4);
  }
  if (id === UpgradeId.FreshContext) state.context = CONTEXT_MAX;
  state.stats = applyUpgrade(state.stats, id);
  startNextWave(state);
}

/** Advances the simulation. Events from this step are left in `state.events`; the caller drains them. */
export function step(state: GameState, input: InputFrame, dt: number): void {
  if (state.phase === Phase.Title || state.phase === Phase.GameOver || state.phase === Phase.Upgrade) {
    return;
  }
  updateClawd(state, input, dt);
  if (state.phase === Phase.WaveIntro) {
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) state.phase = Phase.Playing;
    return;
  }
  updateSpawning(state, dt);
  updateBugs(state, dt);
  if (input.snap) trySnap(state);
  if (input.ultrathink) tryUltrathink(state);
  updateTokens(state, dt);
  updateCombo(state, dt);
  checkWaveEnd(state);
}

function updateClawd(state: GameState, input: InputFrame, dt: number): void {
  const clawd = state.clawd;
  clawd.snapCooldown = Math.max(0, clawd.snapCooldown - dt);
  clawd.dashCooldown = Math.max(0, clawd.dashCooldown - dt);

  const moveDir = clampToRadius(input.move, 1);
  if (length(moveDir) > 0.01) clawd.facing = normalize(moveDir);

  if (input.dash && clawd.dashCooldown === 0 && clawd.dashTimeLeft === 0) {
    clawd.dashTimeLeft = DASH_SECONDS;
    clawd.dashCooldown = state.stats.dashCooldownSeconds;
    clawd.dashDirection = clawd.facing;
    clawd.dashHitIds = new Set();
    state.events.push({ type: "dash", pos: { ...clawd.pos } });
  }

  let velocity: Vec2;
  if (clawd.dashTimeLeft > 0) {
    clawd.dashTimeLeft = Math.max(0, clawd.dashTimeLeft - dt);
    const speed = state.stats.moveSpeed * DASH_SPEED_MULTIPLIER;
    velocity = vec(clawd.dashDirection.x * speed, clawd.dashDirection.z * speed);
  } else {
    velocity = vec(moveDir.x * state.stats.moveSpeed, moveDir.z * state.stats.moveSpeed);
  }

  let next = vec(clawd.pos.x + velocity.x * dt, clawd.pos.z + velocity.z * dt);
  next = clampToRadius(next, ISLAND_RADIUS);
  const fromCastle = length(next);
  const minCastleDistance = CASTLE_RADIUS + CLAWD_RADIUS * 0.6;
  if (fromCastle < minCastleDistance) {
    const away = fromCastle === 0 ? vec(0, 1) : normalize(next);
    next = vec(away.x * minCastleDistance, away.z * minCastleDistance);
  }
  clawd.pos = next;
}

function updateSpawning(state: GameState, dt: number): void {
  if (state.spawnQueue.length === 0) return;
  state.spawnTimer -= dt;
  if (state.spawnTimer > 0) return;
  state.spawnTimer = state.spawnInterval;
  const kind = state.spawnQueue.shift()!;
  const angle = state.rng.range(0, Math.PI * 2);
  spawnBug(state, kind, vec(Math.cos(angle) * SPAWN_RADIUS, Math.sin(angle) * SPAWN_RADIUS));
}

export function spawnBug(state: GameState, kind: BugKind, pos: Vec2): Bug {
  const bug: Bug = {
    id: state.nextId++,
    kind,
    pos: { ...pos },
    hp: BUG_SPECS[kind].maxHp,
    age: state.rng.range(0, 1),
    hitFlash: 0,
    isPhased: false,
  };
  state.bugs.push(bug);
  return bug;
}

function updateBugs(state: GameState, dt: number): void {
  const clawd = state.clawd;
  const reachedCastle = new Set<number>();
  for (const bug of [...state.bugs]) {
    const spec = BUG_SPECS[bug.kind];
    bug.age += dt;
    bug.hitFlash = Math.max(0, bug.hitFlash - dt);
    bug.isPhased = isHeisenbugPhased(bug, clawd.pos);

    const toCastle = normalize(vec(-bug.pos.x, -bug.pos.z));
    let dir = toCastle;
    if (bug.kind === BugKind.RaceCondition) {
      const sideways = Math.sin(bug.age * 6) * 1.4;
      dir = normalize(vec(toCastle.x - toCastle.z * sideways, toCastle.z + toCastle.x * sideways));
    }
    const speed = spec.speed * waveSpeedMultiplier(state.wave);
    bug.pos = vec(bug.pos.x + dir.x * speed * dt, bug.pos.z + dir.z * speed * dt);

    if (!bug.isPhased) {
      const separation = CLAWD_RADIUS + spec.radius;
      const d = distance(bug.pos, clawd.pos);
      if (d < separation && d > 0) {
        const push = normalize(vec(bug.pos.x - clawd.pos.x, bug.pos.z - clawd.pos.z));
        bug.pos = vec(clawd.pos.x + push.x * separation, clawd.pos.z + push.z * separation);
      }
      if (clawd.dashTimeLeft > 0 && state.stats.dashDamages && d < separation + 0.3 && !clawd.dashHitIds.has(bug.id)) {
        clawd.dashHitIds.add(bug.id);
        damageBug(state, bug, state.stats.snapDamage);
      }
    }

    if (bug.hp <= 0) continue;
    if (length(bug.pos) <= CASTLE_RADIUS + spec.radius * 0.5) {
      state.castleHp = Math.max(0, state.castleHp - spec.castleDamage);
      state.events.push({ type: "castle-hit", damage: spec.castleDamage, pos: { ...bug.pos } });
      reachedCastle.add(bug.id);
    }
  }
  state.bugs = state.bugs.filter((b) => b.hp > 0 && !reachedCastle.has(b.id));

  if (state.castleHp === 0) {
    state.phase = Phase.GameOver;
    state.events.push({ type: "game-over", score: state.score });
  }
}

/** Bugs get a little faster every wave so late runs stay tense even with upgrades. */
export function waveSpeedMultiplier(wave: number): number {
  return 1 + Math.max(0, wave - 1) * 0.03;
}

export function isHeisenbugPhased(bug: Bug, observer: Vec2): boolean {
  if (bug.kind !== BugKind.Heisenbug) return false;
  if (distance(bug.pos, observer) > HEISENBUG_OBSERVE_RADIUS) return false;
  return bug.age % HEISENBUG_PHASE_CYCLE_SECONDS > HEISENBUG_SOLID_SECONDS;
}

function trySnap(state: GameState): void {
  const clawd = state.clawd;
  if (clawd.snapCooldown > 0) return;
  clawd.snapCooldown = state.stats.snapCooldownSeconds;
  let hits = 0;
  for (const bug of [...state.bugs]) {
    if (bug.isPhased || bug.hp <= 0) continue;
    const reach = state.stats.snapRadius + BUG_SPECS[bug.kind].radius;
    if (distance(bug.pos, clawd.pos) > reach) continue;
    hits += 1;
    const away = normalize(vec(bug.pos.x - clawd.pos.x, bug.pos.z - clawd.pos.z));
    bug.pos = vec(bug.pos.x + away.x * SNAP_KNOCKBACK, bug.pos.z + away.z * SNAP_KNOCKBACK);
    damageBug(state, bug, state.stats.snapDamage);
  }
  state.bugs = state.bugs.filter((b) => b.hp > 0);
  state.events.push({ type: "snap", pos: { ...clawd.pos }, radius: state.stats.snapRadius, hits });
}

function tryUltrathink(state: GameState): void {
  if (state.context < CONTEXT_MAX) return;
  state.context = 0;
  const origin = state.clawd.pos;
  for (const bug of [...state.bugs]) {
    if (bug.hp <= 0) continue;
    if (distance(bug.pos, origin) <= ULTRATHINK_RADIUS) damageBug(state, bug, ULTRATHINK_DAMAGE);
  }
  state.bugs = state.bugs.filter((b) => b.hp > 0);
  state.events.push({ type: "ultrathink", pos: { ...origin }, radius: ULTRATHINK_RADIUS });
}

function damageBug(state: GameState, bug: Bug, damage: number): void {
  bug.hp -= damage;
  bug.hitFlash = 0.15;
  state.events.push({ type: "bug-hit", bugId: bug.id, pos: { ...bug.pos } });
  if (bug.hp > 0) return;

  const spec = BUG_SPECS[bug.kind];
  state.combo = state.comboTimer > 0 ? state.combo + 1 : 1;
  state.comboTimer = COMBO_WINDOW_SECONDS;
  const points = spec.points * comboMultiplier(state.combo);
  state.score += points;
  state.bugsSquashed += 1;
  state.events.push({ type: "bug-killed", kind: bug.kind, pos: { ...bug.pos }, points });
  state.tokens.push({ id: state.nextId++, pos: { ...bug.pos }, age: 0 });

  if (bug.kind === BugKind.MemoryLeak) {
    for (let i = 0; i < LEAK_DROPLETS_ON_POP; i++) {
      const angle = state.rng.range(0, Math.PI * 2);
      spawnBug(state, BugKind.LeakDroplet, vec(bug.pos.x + Math.cos(angle) * 0.6, bug.pos.z + Math.sin(angle) * 0.6));
    }
  }
}

function updateTokens(state: GameState, dt: number): void {
  const clawd = state.clawd;
  const remaining: Token[] = [];
  for (const token of state.tokens) {
    token.age += dt;
    const d = distance(token.pos, clawd.pos);
    if (d <= TOKEN_PICKUP_RADIUS) {
      collectToken(state, token);
      continue;
    }
    if (d <= state.stats.magnetRadius) {
      const pull = normalize(vec(clawd.pos.x - token.pos.x, clawd.pos.z - token.pos.z));
      const pullSpeed = 9;
      token.pos = vec(token.pos.x + pull.x * pullSpeed * dt, token.pos.z + pull.z * pullSpeed * dt);
    }
    if (token.age < TOKEN_LIFETIME_SECONDS) remaining.push(token);
  }
  state.tokens = remaining;
}

function collectToken(state: GameState, token: Token): void {
  state.context = Math.min(CONTEXT_MAX, state.context + CONTEXT_PER_TOKEN);
  state.events.push({ type: "token-collected", pos: { ...token.pos } });
}

function updateCombo(state: GameState, dt: number): void {
  if (state.comboTimer <= 0) return;
  state.comboTimer = Math.max(0, state.comboTimer - dt);
  if (state.comboTimer === 0) state.combo = 0;
}

function checkWaveEnd(state: GameState): void {
  if (state.phase !== Phase.Playing) return;
  if (state.spawnQueue.length > 0 || state.bugs.length > 0) return;
  state.events.push({ type: "wave-cleared", wave: state.wave });
  state.phase = Phase.Upgrade;
  state.upgradeChoices = offerUpgrades(state.stats, state.castleHp, CASTLE_MAX_HP, state.rng);
  for (const token of state.tokens) collectToken(state, token);
  state.tokens = [];
}

export function startGame(state: GameState): void {
  startNextWave(state);
}
