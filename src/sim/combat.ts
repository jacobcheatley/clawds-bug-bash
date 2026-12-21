import { BUG_SPECS, BugKind } from "./bugs";
import { spawnBug } from "./bugBehaviour";
import { DIFFICULTIES } from "./difficulty";
import { maybeDropPowerUp } from "./pickups";
import type { Bug, DamageSource, GameState } from "./state";
import { exposureAt } from "./towers";
import { distance, vec } from "./vec";
import { MutatorId } from "./waves";

export const CONTEXT_MAX = 100;
export const COMBO_WINDOW_SECONDS = 2.5;
const CRIT_MULTIPLIER = 3;
const CHAIN_RANGE = 5;
const LEAK_DROPLETS_ON_POP = 2;
const BOSS_TOKENS = 8;

export function comboMultiplier(combo: number): number {
  return 1 + Math.floor(combo / 5);
}

export function isTargetable(bug: Bug): boolean {
  return bug.hp > 0 && !bug.isIntangible;
}

/** Applies damage, rolling for a critical hit. Dead bugs stay in the list until removeDeadBugs. */
export function damageBug(state: GameState, bug: Bug, damage: number, source: DamageSource): void {
  const isCrit = state.rng.next() < state.stats.critChance + exposureAt(state, bug.pos);
  const dealt = isCrit ? damage * CRIT_MULTIPLIER : damage;
  applyDamage(state, bug, dealt, isCrit, source);
  if (!isCrit || state.stats.critChainTargets === 0) return;
  const nearby = state.bugs
    .filter((b) => b !== bug && isTargetable(b) && distance(b.pos, bug.pos) < CHAIN_RANGE)
    .sort((a, b) => distance(a.pos, bug.pos) - distance(b.pos, bug.pos))
    .slice(0, state.stats.critChainTargets);
  for (const target of nearby) {
    state.events.push({ type: "chain", from: { ...bug.pos }, to: { ...target.pos } });
    applyDamage(state, target, dealt, false, source);
  }
}

function applyDamage(state: GameState, bug: Bug, damage: number, isCrit: boolean, source: DamageSource): void {
  if (bug.hp <= 0) return;
  state.damageBySource[source] = (state.damageBySource[source] ?? 0) + Math.min(bug.hp, damage);
  bug.hp -= damage;
  bug.hitFlash = 0.15;
  state.events.push({ type: "bug-hit", pos: { ...bug.pos }, damage, isCrit });
  if (bug.hp <= 0) rewardKill(state, bug);
}

function rewardKill(state: GameState, bug: Bug): void {
  const spec = BUG_SPECS[bug.kind];
  state.combo += 1;
  state.bestCombo = Math.max(state.bestCombo, state.combo);
  state.comboTimer = COMBO_WINDOW_SECONDS;
  const legacyBonus = state.mutator === MutatorId.LegacyCode ? 2 : 1;
  const points = Math.round(spec.points * comboMultiplier(state.combo) * legacyBonus * DIFFICULTIES[state.config.difficulty].rewardMultiplier);
  state.score += points;
  state.bugsSquashed += 1;
  if (spec.isBoss) state.bossesSquashed += 1;
  if (bug.isBounty) state.squashedBountyId = bug.id;
  state.events.push({ type: "bug-killed", kind: bug.kind, pos: { ...bug.pos }, points });

  const isTreasure = spec.isBoss || bug.kind === BugKind.Feature;
  dropTokens(state, bug, isTreasure ? BOSS_TOKENS : state.mutator === MutatorId.TokenSurplus ? 2 : 1);
  maybeDropPowerUp(state, bug.pos, isTreasure);

  if (bug.kind === BugKind.MemoryLeak) {
    for (let i = 0; i < LEAK_DROPLETS_ON_POP; i++) spawnBug(state, BugKind.LeakDroplet, scatter(state, bug, 0.6));
  }
}

function dropTokens(state: GameState, bug: Bug, count: number): void {
  for (let i = 0; i < count; i++) {
    state.tokens.push({ id: state.nextId++, pos: scatter(state, bug, count === 1 ? 0 : 1.2), age: 0 });
  }
}

function scatter(state: GameState, bug: Bug, radius: number) {
  const angle = state.rng.range(0, Math.PI * 2);
  return vec(bug.pos.x + Math.cos(angle) * radius, bug.pos.z + Math.sin(angle) * radius);
}

export function removeDeadBugs(state: GameState): void {
  state.bugs = state.bugs.filter((b) => b.hp > 0);
}
