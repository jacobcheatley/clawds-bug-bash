import { UpgradeId } from "./upgradeIds";

/** In order of strength, which is also the order they unlock in. */
export enum ModelId {
  Haiku = "haiku",
  Sonnet = "sonnet",
  Opus = "opus",
  Fable = "fable",
  Mythos = "mythos",
}

export interface ModelSpec {
  displayName: string;
  tagline: string;
  /** The best wave a player must have reached before this Clawd can be picked. */
  unlockWave: number;
  startsWith: UpgradeId | null;
  moveSpeed: number;
  snapRadius: number;
  snapCooldown: number;
  bonusSnapDamage: number;
  bonusTokens: number;
}

/** Which Clawd to play. Numbers multiply the base stats unless named as a bonus. */
export const MODELS: Record<ModelId, ModelSpec> = {
  [ModelId.Haiku]: {
    displayName: "Haiku", tagline: "Tiny and quick on its feet, with a light snap.", unlockWave: 0, startsWith: null,
    moveSpeed: 1.1, snapRadius: 0.82, snapCooldown: 1.2, bonusSnapDamage: 0, bonusTokens: 0,
  },
  [ModelId.Sonnet]: {
    displayName: "Sonnet", tagline: "Balanced. Starts with 10 extra tokens to build with.", unlockWave: 4, startsWith: null,
    moveSpeed: 1, snapRadius: 1, snapCooldown: 1, bonusSnapDamage: 0, bonusTokens: 10,
  },
  [ModelId.Opus]: {
    displayName: "Opus", tagline: "Big and deliberate. Heavy, wide snaps, starts with Long Context.", unlockWave: 8, startsWith: UpgradeId.LongContext,
    moveSpeed: 0.9, snapRadius: 1.15, snapCooldown: 1.3, bonusSnapDamage: 1, bonusTokens: 4,
  },
  [ModelId.Fable]: {
    displayName: "Fable", tagline: "Never works alone. Heavy snaps, starts with a Subagent.", unlockWave: 12, startsWith: UpgradeId.Subagents,
    moveSpeed: 1.05, snapRadius: 1.2, snapCooldown: 1.1, bonusSnapDamage: 2, bonusTokens: 10,
  },
  [ModelId.Mythos]: {
    displayName: "Mythos", tagline: "The stuff of legend. Huge snaps, starts with a Linter for critical hits.", unlockWave: 15, startsWith: UpgradeId.Linter,
    moveSpeed: 1.12, snapRadius: 1.3, snapCooldown: 0.95, bonusSnapDamage: 2, bonusTokens: 14,
  },
};
