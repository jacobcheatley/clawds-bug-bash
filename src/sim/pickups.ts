import { openChest } from "./chests";
import { CONTEXT_MAX } from "./combat";
import { ISLAND_RADIUS } from "./layout";
import { PerkId } from "./perks";
import { PowerUpKind, type GameState, type Token } from "./state";
import { clampToRadius, directionTo, distance, moveBy, type Vec2 } from "./vec";

/** Chests are earned, never dropped at random. */
const RANDOM_DROPS = [PowerUpKind.Coffee, PowerUpKind.Breakpoint, PowerUpKind.RubberDuck, PowerUpKind.SandBucket] as const;
export const TOKEN_LIFETIME_SECONDS = 14;
export const POWER_UP_LIFETIME_SECONDS = 14;
export const COFFEE_SECONDS = 8;
export const FREEZE_SECONDS = 4;
export const DUCK_SECONDS = 7;
const TOKEN_PICKUP_RADIUS = 0.8;
const POWER_UP_PICKUP_RADIUS = 1.3;
const TOKEN_PULL_SPEED = 11;
const BUCKET_HP = 3;
const POWER_UP_CHANCE = 0.045;
const POWER_UP_CHANCE_PER_LUCK = 0.02;

export function collectToken(state: GameState, token: Token): void {
  state.context = Math.min(CONTEXT_MAX, state.context + state.stats.contextPerToken);
  state.tokensCollected += 1;
  state.bank += state.rng.next() < state.stats.doubleTokenChance ? 2 : 1;
  state.events.push({ type: "token-collected", pos: { ...token.pos } });
}

export function updateTokens(state: GameState, dt: number): void {
  state.tokens = state.tokens.filter((token) => {
    token.age += dt;
    const gap = distance(token.pos, state.clawd.pos);
    if (gap <= TOKEN_PICKUP_RADIUS) {
      collectToken(state, token);
      return false;
    }
    if (gap <= state.stats.magnetRadius) token.pos = moveBy(token.pos, directionTo(token.pos, state.clawd.pos), TOKEN_PULL_SPEED * dt);
    return token.age < TOKEN_LIFETIME_SECONDS;
  });
}

export function maybeDropPowerUp(state: GameState, pos: Vec2, isGuaranteed: boolean): void {
  const chance = POWER_UP_CHANCE + POWER_UP_CHANCE_PER_LUCK * state.config.perks[PerkId.LuckyShell];
  if (!isGuaranteed && state.rng.next() >= chance) return;
  dropPowerUp(state, state.rng.pick(RANDOM_DROPS), pos);
}

export function dropPowerUp(state: GameState, kind: PowerUpKind, pos: Vec2): void {
  // Bugs can die at sea, where Clawd could never reach the drop.
  state.powerUps.push({ id: state.nextId++, kind, pos: { ...clampToRadius(pos, ISLAND_RADIUS) }, age: 0 });
}

export function updatePowerUps(state: GameState, dt: number): void {
  for (const duck of state.ducks) duck.timeLeft -= dt;
  state.ducks = state.ducks.filter((d) => d.timeLeft > 0);
  state.powerUps = state.powerUps.filter((powerUp) => {
    powerUp.age += dt;
    if (distance(powerUp.pos, state.clawd.pos) > POWER_UP_PICKUP_RADIUS) return powerUp.kind === PowerUpKind.Chest || powerUp.age < POWER_UP_LIFETIME_SECONDS;
    usePowerUp(state, powerUp.kind, powerUp.pos);
    return false;
  });
}

/** A chest left on the beach when the wave ends still counts. */
export function openLeftoverChests(state: GameState): void {
  for (const chest of state.powerUps.filter((p) => p.kind === PowerUpKind.Chest)) usePowerUp(state, chest.kind, chest.pos);
  state.powerUps = state.powerUps.filter((p) => p.kind !== PowerUpKind.Chest);
}

function usePowerUp(state: GameState, kind: PowerUpKind, pos: Vec2): void {
  state.events.push({ type: "power-up-collected", kind, pos: { ...pos } });
  switch (kind) {
    case PowerUpKind.Coffee:
      state.coffeeTimeLeft = COFFEE_SECONDS;
      break;
    case PowerUpKind.Breakpoint:
      state.freezeTimeLeft = FREEZE_SECONDS;
      break;
    case PowerUpKind.RubberDuck:
      state.ducks.push({ id: state.nextId++, pos: { ...pos }, timeLeft: DUCK_SECONDS });
      break;
    case PowerUpKind.SandBucket:
      state.castleHp = Math.min(state.castleMaxHp, state.castleHp + BUCKET_HP);
      break;
    case PowerUpKind.Chest:
      openChest(state);
      break;
  }
}
