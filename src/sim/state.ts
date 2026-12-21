import type { BugKind } from "./bugs";
import { Difficulty } from "./difficulty";
import { NO_PERKS, type PerkLevels } from "./perks";
import type { Rng } from "./rng";
import { ModelId } from "./models";
import type { Quest, QuestKind } from "./quests";
import type { TowerKind } from "./towers";
import type { ClawdStats, Upgrade, UpgradeId, UpgradeLevels } from "./upgrades";
import { vec, type Vec2 } from "./vec";
import type { MutatorId, Spawn } from "./waves";

export enum Phase {
  Title = "title",
  /** Time to build before a wave; it can be cut short. */
  Prep = "prep",
  Playing = "playing",
  Upgrade = "upgrade",
  Victory = "victory",
  GameOver = "game-over",
}

export enum PowerUpKind {
  Coffee = "coffee",
  Breakpoint = "breakpoint",
  RubberDuck = "rubber-duck",
  SandBucket = "sand-bucket",
  Chest = "chest",
}

export enum DamageSource {
  Snap = "snap",
  Dash = "dash",
  Ultrathink = "ultrathink",
  Subagents = "subagents",
  Bubbles = "bubbles",
  Firewall = "firewall",
  Revert = "revert",
  Towers = "towers",
}

export interface Bug {
  id: number;
  kind: BugKind;
  pos: Vec2;
  hp: number;
  maxHp: number;
  /** Seconds alive; drives zig-zag, phasing, forking and boss spawns. */
  age: number;
  hitFlash: number;
  /** Phased Heisenbugs and buried zero-days cannot be touched. */
  isIntangible: boolean;
  forksLeft: number;
  abilityTimer: number;
  burnTimer: number;
  /** The target of a bug bounty ticket. */
  isBounty: boolean;
  /** Bosses change tactics once they are down to half health. */
  isEnraged: boolean;
}

export interface Tower {
  id: number;
  /** Index into PADS. */
  pad: number;
  kind: TowerKind;
  /** 1 to 3. */
  level: number;
  pos: Vec2;
  cooldown: number;
  jamTimeLeft: number;
  isDeadlocked: boolean;
  tokensSpent: number;
}

export interface Coconut {
  id: number;
  from: Vec2;
  target: Vec2;
  timeLeft: number;
  duration: number;
  damage: number;
  splashRadius: number;
}

export interface Hazard {
  id: number;
  pos: Vec2;
  radius: number;
  timeLeft: number;
  duration: number;
}

/** A thrown claw: flies out, then homes back to Clawd, hitting each bug once per direction. */
export interface ThrownClaw {
  id: number;
  pos: Vec2;
  direction: Vec2;
  age: number;
  isReturning: boolean;
  hitIds: Set<number>;
}

export interface Token {
  id: number;
  pos: Vec2;
  age: number;
}

export interface PowerUp {
  id: number;
  kind: PowerUpKind;
  pos: Vec2;
  age: number;
}

export interface Bubble {
  id: number;
  pos: Vec2;
  velocity: Vec2;
  timeLeft: number;
}

export interface Subagent {
  id: number;
  pos: Vec2;
  snapCooldown: number;
}

export interface Duck {
  id: number;
  pos: Vec2;
  timeLeft: number;
}

export interface Clawd {
  pos: Vec2;
  facing: Vec2;
  snapCooldown: number;
  dashCooldown: number;
  dashTimeLeft: number;
  dashDirection: Vec2;
  dashHitIds: Set<number>;
  stunTimeLeft: number;
}

export type GameEvent =
  | { type: "snap"; pos: Vec2; radius: number; hits: number }
  | { type: "bug-hit"; pos: Vec2; damage: number; isCrit: boolean }
  | { type: "chain"; from: Vec2; to: Vec2 }
  | { type: "bug-killed"; kind: BugKind; pos: Vec2; points: number }
  | { type: "bug-forked"; pos: Vec2 }
  | { type: "bug-surfaced"; pos: Vec2 }
  | { type: "boss-spawned"; kind: BugKind }
  | { type: "boss-enraged"; kind: BugKind; pos: Vec2 }
  | { type: "regression-pulse"; pos: Vec2; radius: number }
  | { type: "slam-telegraphed"; pos: Vec2 }
  | { type: "slam-landed"; pos: Vec2; radius: number; isClawdHit: boolean }
  | { type: "tower-built"; pos: Vec2; kind: TowerKind; level: number }
  | { type: "tower-recycled"; pos: Vec2 }
  | { type: "tower-fired"; kind: TowerKind; from: Vec2; to: Vec2 }
  | { type: "coconut-landed"; pos: Vec2; radius: number }
  | { type: "claw-thrown"; pos: Vec2 }
  | { type: "quest-started"; kind: QuestKind }
  | { type: "quest-completed"; kind: QuestKind; pos: Vec2 }
  | { type: "quest-failed"; kind: QuestKind }
  | { type: "packet-collected"; pos: Vec2 }
  | { type: "chest-opened"; pos: Vec2; ids: readonly UpgradeId[] }
  | { type: "feature-escaped"; pos: Vec2 }
  | { type: "castle-hit"; damage: number; pos: Vec2 }
  | { type: "token-collected"; pos: Vec2 }
  | { type: "power-up-collected"; kind: PowerUpKind; pos: Vec2 }
  | { type: "bubble-fired"; pos: Vec2 }
  | { type: "bubble-popped"; pos: Vec2; radius: number }
  | { type: "dash"; pos: Vec2 }
  | { type: "ultrathink"; pos: Vec2; radius: number }
  | { type: "wave-start"; wave: number }
  | { type: "wave-landed"; bonusTokens: number }
  | { type: "wave-cleared"; wave: number; isFlawless: boolean }
  | { type: "upgrade-chosen"; id: UpgradeId }
  | { type: "victory" }
  | { type: "game-over" };

export interface InputFrame {
  move: Vec2;
  snap: boolean;
  dash: boolean;
  ultrathink: boolean;
}

export const NO_INPUT: InputFrame = { move: vec(0, 0), snap: false, dash: false, ultrathink: false };

export interface RunConfig {
  seed: number;
  difficulty: Difficulty;
  perks: PerkLevels;
  model: ModelId;
}

export const defaultRun = (seed: number): RunConfig => ({ seed, difficulty: Difficulty.Normal, perks: NO_PERKS, model: ModelId.Sonnet });

export interface GameState {
  phase: Phase;
  config: RunConfig;
  rng: Rng;
  wave: number;
  mutator: MutatorId | null;
  phaseTimer: number;
  spawnQueue: Spawn[];
  /** Bearings, in radians, where most of this wave comes ashore. */
  landings: readonly number[];
  spawnInterval: number;
  spawnTimer: number;
  castleHp: number;
  castleMaxHp: number;
  wasCastleHitThisWave: boolean;
  score: number;
  combo: number;
  bestCombo: number;
  comboTimer: number;
  context: number;
  /** Tokens to spend on towers. */
  bank: number;
  levels: UpgradeLevels;
  stats: ClawdStats;
  rerollsLeft: number;
  clawd: Clawd;
  bugs: Bug[];
  tokens: Token[];
  powerUps: PowerUp[];
  bubbles: Bubble[];
  bubbleTimer: number;
  towers: Tower[];
  coconuts: Coconut[];
  hazards: Hazard[];
  thrownClaws: ThrownClaw[];
  clawTimer: number;
  quest: Quest | null;
  squashedBountyId: number | null;
  subagents: Subagent[];
  ducks: Duck[];
  coffeeTimeLeft: number;
  freezeTimeLeft: number;
  upgradeChoices: Upgrade[];
  nextId: number;
  events: GameEvent[];
  bugsSquashed: number;
  tokensCollected: number;
  bossesSquashed: number;
  questsCompleted: number;
  earlyStarts: number;
  damageBySource: Partial<Record<DamageSource, number>>;
}
