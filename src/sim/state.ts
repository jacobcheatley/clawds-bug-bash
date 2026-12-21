import type { BugKind } from "./bugs";
import { Difficulty } from "./difficulty";
import { NO_PERKS, type PerkLevels } from "./perks";
import type { Rng } from "./rng";
import type { ClawdStats, Upgrade, UpgradeId, UpgradeLevels } from "./upgrades";
import { vec, type Vec2 } from "./vec";
import type { MutatorId } from "./waves";

export enum Phase {
  Title = "title",
  WaveIntro = "wave-intro",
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
}

export type GameEvent =
  | { type: "snap"; pos: Vec2; radius: number; hits: number }
  | { type: "bug-hit"; pos: Vec2; damage: number; isCrit: boolean }
  | { type: "chain"; from: Vec2; to: Vec2 }
  | { type: "bug-killed"; kind: BugKind; pos: Vec2; points: number }
  | { type: "bug-forked"; pos: Vec2 }
  | { type: "bug-surfaced"; pos: Vec2 }
  | { type: "boss-spawned"; kind: BugKind }
  | { type: "feature-escaped"; pos: Vec2 }
  | { type: "castle-hit"; damage: number; pos: Vec2 }
  | { type: "token-collected"; pos: Vec2 }
  | { type: "power-up-collected"; kind: PowerUpKind; pos: Vec2 }
  | { type: "bubble-fired"; pos: Vec2 }
  | { type: "bubble-popped"; pos: Vec2; radius: number }
  | { type: "dash"; pos: Vec2 }
  | { type: "ultrathink"; pos: Vec2; radius: number }
  | { type: "wave-start"; wave: number }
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
}

export const defaultRun = (seed: number): RunConfig => ({ seed, difficulty: Difficulty.Normal, perks: NO_PERKS });

export interface GameState {
  phase: Phase;
  config: RunConfig;
  rng: Rng;
  wave: number;
  mutator: MutatorId | null;
  phaseTimer: number;
  spawnQueue: BugKind[];
  spawnInterval: number;
  spawnTimer: number;
  castleHp: number;
  castleMaxHp: number;
  castleHpAtWaveStart: number;
  score: number;
  combo: number;
  bestCombo: number;
  comboTimer: number;
  context: number;
  levels: UpgradeLevels;
  stats: ClawdStats;
  rerollsLeft: number;
  clawd: Clawd;
  bugs: Bug[];
  tokens: Token[];
  powerUps: PowerUp[];
  bubbles: Bubble[];
  bubbleTimer: number;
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
}
