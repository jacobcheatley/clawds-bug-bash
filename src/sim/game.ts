import { updateBubbles, updateFirewall, updateSubagents } from "./abilities";
import { BUG_SPECS, BugKind } from "./bugs";
import { updateBugs, spawnBug } from "./bugBehaviour";
import { CONTEXT_MAX, damageBug, isTargetable, removeDeadBugs } from "./combat";
import { DIFFICULTIES } from "./difficulty";
import { CASTLE_RADIUS, CLAWD_RADIUS, ISLAND_RADIUS, SPAWN_RADIUS } from "./layout";
import { PerkId } from "./perks";
import { collectToken, updatePowerUps, updateTokens } from "./pickups";
import { createRng } from "./rng";
import { Phase, type GameState, type InputFrame, type RunConfig } from "./state";
import { deriveStats, offerUpgrades, UpgradeId } from "./upgrades";
import { clampToRadius, directionTo, distance, length, moveBy, normalize, vec, type Vec2 } from "./vec";
import { FINAL_WAVE, planWave } from "./waves";

export const BASE_CASTLE_HP = 20;
export const WAVE_INTRO_SECONDS = 2;
export const ULTRATHINK_DAMAGE = 5;
export const COFFEE_BOOST = 1.45;
const DASH_SECONDS = 0.2;
const DASH_SPEED_MULTIPLIER = 3.4;
const SNAP_KNOCKBACK = 0.8;
const PATCH_HP = 6;

export function createGame(config: RunConfig): GameState {
  const { perks } = config;
  const castleMaxHp = BASE_CASTLE_HP + DIFFICULTIES[config.difficulty].castleBonusHp + 3 * perks[PerkId.Foundations];
  const levels = perks[PerkId.Intern] > 0 ? { [UpgradeId.Subagents]: 1 } : {};
  return {
    phase: Phase.Title,
    config,
    rng: createRng(config.seed),
    wave: 0,
    mutator: null,
    phaseTimer: 0,
    spawnQueue: [],
    spawnInterval: 1,
    spawnTimer: 0,
    castleHp: castleMaxHp,
    castleMaxHp,
    castleHpAtWaveStart: castleMaxHp,
    score: 0,
    combo: 0,
    bestCombo: 0,
    comboTimer: 0,
    context: 0,
    levels,
    stats: deriveStats(levels, perks),
    rerollsLeft: 1 + perks[PerkId.SecondOpinion],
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
    powerUps: [],
    bubbles: [],
    bubbleTimer: 0,
    subagents: [],
    ducks: [],
    coffeeTimeLeft: 0,
    freezeTimeLeft: 0,
    upgradeChoices: [],
    nextId: 1,
    events: [],
    bugsSquashed: 0,
    tokensCollected: 0,
    bossesSquashed: 0,
  };
}

function requirePhase(state: GameState, expected: Phase, action: string): void {
  if (state.phase !== expected) throw new Error(`${action}: expected phase ${expected}, got ${state.phase}`);
}

export function startGame(state: GameState): void {
  requirePhase(state, Phase.Title, "startGame");
  startNextWave(state);
}

function startNextWave(state: GameState): void {
  state.wave += 1;
  const plan = planWave(state.wave, state.rng);
  state.spawnQueue = plan.spawns;
  state.spawnInterval = plan.spawnIntervalSeconds;
  state.mutator = plan.mutator;
  state.spawnTimer = 0;
  state.phase = Phase.WaveIntro;
  state.phaseTimer = WAVE_INTRO_SECONDS;
  state.upgradeChoices = [];
  state.castleHpAtWaveStart = state.castleHp;
  state.events.push({ type: "wave-start", wave: state.wave });
}

export function chooseUpgrade(state: GameState, id: UpgradeId): void {
  requirePhase(state, Phase.Upgrade, "chooseUpgrade");
  if (!state.upgradeChoices.some((u) => u.id === id)) throw new Error(`chooseUpgrade: ${id} was not offered`);
  if (id === UpgradeId.Patch) {
    state.castleHp = Math.min(state.castleMaxHp, state.castleHp + PATCH_HP);
  } else if (id === UpgradeId.FreshContext) {
    state.context = CONTEXT_MAX;
  } else {
    state.levels = { ...state.levels, [id]: (state.levels[id] ?? 0) + 1 };
    state.stats = deriveStats(state.levels, state.config.perks);
  }
  state.events.push({ type: "upgrade-chosen", id });
  startNextWave(state);
}

export function rerollUpgrades(state: GameState): void {
  requirePhase(state, Phase.Upgrade, "rerollUpgrades");
  if (state.rerollsLeft === 0) return;
  state.rerollsLeft -= 1;
  offerChoices(state);
}

/** After the final wave the player may keep going; the upgrade earned for that wave still applies. */
export function continueEndless(state: GameState): void {
  requirePhase(state, Phase.Victory, "continueEndless");
  state.phase = Phase.Upgrade;
  offerChoices(state);
}

function offerChoices(state: GameState): void {
  state.upgradeChoices = offerUpgrades(state.levels, { hp: state.castleHp, maxHp: state.castleMaxHp }, state.rng);
}

/** Advances the simulation. Events from this step are left in `state.events`; the caller drains them. */
export function step(state: GameState, input: InputFrame, dt: number): void {
  if (state.phase !== Phase.WaveIntro && state.phase !== Phase.Playing) return;
  state.coffeeTimeLeft = Math.max(0, state.coffeeTimeLeft - dt);
  state.freezeTimeLeft = Math.max(0, state.freezeTimeLeft - dt);
  updateClawd(state, input, dt);
  if (state.phase === Phase.WaveIntro) {
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) state.phase = Phase.Playing;
  } else if (state.freezeTimeLeft === 0) {
    updateSpawning(state, dt);
  }
  updateBugs(state, dt);
  if (input.snap) trySnap(state);
  if (input.ultrathink) tryUltrathink(state);
  updateSubagents(state, dt);
  updateBubbles(state, dt);
  updateFirewall(state);
  removeDeadBugs(state);
  updateTokens(state, dt);
  updatePowerUps(state, dt);
  state.comboTimer = Math.max(0, state.comboTimer - dt);
  if (state.comboTimer === 0) state.combo = 0;

  if (state.castleHp === 0) {
    state.phase = Phase.GameOver;
    state.events.push({ type: "game-over" });
  } else {
    checkWaveEnd(state);
  }
}

function updateClawd(state: GameState, input: InputFrame, dt: number): void {
  const { clawd, stats } = state;
  const boost = state.coffeeTimeLeft > 0 ? COFFEE_BOOST : 1;
  clawd.snapCooldown = Math.max(0, clawd.snapCooldown - dt * boost);
  clawd.dashCooldown = Math.max(0, clawd.dashCooldown - dt * boost);

  const moveDir = clampToRadius(input.move, 1);
  if (length(moveDir) > 0.01) clawd.facing = normalize(moveDir);

  if (input.dash && clawd.dashCooldown === 0 && clawd.dashTimeLeft === 0) {
    clawd.dashTimeLeft = DASH_SECONDS;
    clawd.dashCooldown = stats.dashCooldownSeconds;
    clawd.dashDirection = clawd.facing;
    clawd.dashHitIds = new Set();
    state.events.push({ type: "dash", pos: { ...clawd.pos } });
  }

  const isDashing = clawd.dashTimeLeft > 0;
  clawd.dashTimeLeft = Math.max(0, clawd.dashTimeLeft - dt);
  const direction = isDashing ? clawd.dashDirection : moveDir;
  const speed = stats.moveSpeed * boost * (isDashing ? DASH_SPEED_MULTIPLIER : 1);
  clawd.pos = keepOnBeach(moveBy(clawd.pos, direction, speed * dt));

  if (!isDashing || stats.dashDamage === 0) return;
  for (const bug of [...state.bugs]) {
    if (!isTargetable(bug) || clawd.dashHitIds.has(bug.id)) continue;
    if (distance(bug.pos, clawd.pos) > CLAWD_RADIUS + BUG_SPECS[bug.kind].radius + stats.dashReach) continue;
    clawd.dashHitIds.add(bug.id);
    damageBug(state, bug, stats.dashDamage);
  }
}

function keepOnBeach(pos: Vec2): Vec2 {
  const onIsland = clampToRadius(pos, ISLAND_RADIUS);
  const minCastleDistance = CASTLE_RADIUS + CLAWD_RADIUS * 0.6;
  if (length(onIsland) >= minCastleDistance) return onIsland;
  const outward = length(onIsland) === 0 ? vec(0, 1) : normalize(onIsland);
  return vec(outward.x * minCastleDistance, outward.z * minCastleDistance);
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

function trySnap(state: GameState): void {
  const { clawd, stats } = state;
  if (clawd.snapCooldown > 0) return;
  clawd.snapCooldown = stats.snapCooldownSeconds;
  let hits = 0;
  for (const bug of [...state.bugs]) {
    const spec = BUG_SPECS[bug.kind];
    if (!isTargetable(bug) || distance(bug.pos, clawd.pos) > stats.snapRadius + spec.radius) continue;
    hits += 1;
    if (!spec.isBoss) bug.pos = moveBy(bug.pos, directionTo(clawd.pos, bug.pos), SNAP_KNOCKBACK);
    damageBug(state, bug, stats.snapDamage);
  }
  state.events.push({ type: "snap", pos: { ...clawd.pos }, radius: stats.snapRadius, hits });
}

function tryUltrathink(state: GameState): void {
  if (state.context < CONTEXT_MAX) return;
  state.context = 0;
  const origin = { ...state.clawd.pos };
  const radius = state.stats.ultrathinkRadius;
  for (const bug of [...state.bugs]) {
    // Thinking hard enough finds even bugs that are hiding.
    if (bug.hp > 0 && distance(bug.pos, origin) <= radius) damageBug(state, bug, ULTRATHINK_DAMAGE);
  }
  state.events.push({ type: "ultrathink", pos: origin, radius });
}

function checkWaveEnd(state: GameState): void {
  if (state.phase !== Phase.Playing) return;
  // A Feature is a bonus, so it never holds up the end of a wave.
  if (state.spawnQueue.length > 0 || state.bugs.some((b) => b.kind !== BugKind.Feature)) return;
  for (const feature of state.bugs) state.events.push({ type: "feature-escaped", pos: feature.pos });
  state.bugs = [];
  state.bubbles = [];
  for (const token of state.tokens) collectToken(state, token);
  state.tokens = [];
  state.events.push({ type: "wave-cleared", wave: state.wave, isFlawless: state.castleHp >= state.castleHpAtWaveStart });
  if (state.wave === FINAL_WAVE) {
    state.phase = Phase.Victory;
    state.events.push({ type: "victory" });
    return;
  }
  state.phase = Phase.Upgrade;
  offerChoices(state);
}

/** Shells are the currency kept between runs. */
export function shellReward(state: GameState): number {
  const earned = state.tokensCollected * 0.35 + Math.max(0, state.wave - 1) * 4 + state.bossesSquashed * 20;
  return Math.round(earned * DIFFICULTIES[state.config.difficulty].rewardMultiplier);
}
