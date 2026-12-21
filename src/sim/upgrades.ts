import type { Rng } from "./rng";

export interface ClawdStats {
  moveSpeed: number;
  snapRadius: number;
  snapDamage: number;
  snapCooldownSeconds: number;
  dashCooldownSeconds: number;
  dashDamages: boolean;
  magnetRadius: number;
}

export const BASE_STATS: ClawdStats = {
  moveSpeed: 5.5,
  snapRadius: 1.7,
  snapDamage: 1,
  snapCooldownSeconds: 0.45,
  dashCooldownSeconds: 1.6,
  dashDamages: false,
  magnetRadius: 1.2,
};

export enum UpgradeId {
  BiggerClaws = "bigger-claws",
  QuickSnap = "quick-snap",
  Scuttle = "scuttle",
  DoubleSnip = "double-snip",
  TokenMagnet = "token-magnet",
  TidalDash = "tidal-dash",
  Patch = "patch",
  FreshContext = "fresh-context",
}

export interface Upgrade {
  id: UpgradeId;
  title: string;
  description: string;
  /** False when taking it again would do nothing. */
  isAvailable(stats: ClawdStats, castleHp: number, castleMaxHp: number): boolean;
}

export const UPGRADES: readonly Upgrade[] = [
  { id: UpgradeId.BiggerClaws, title: "Bigger Claws", description: "Snap reaches 25% further.", isAvailable: (s) => s.snapRadius < 4 },
  { id: UpgradeId.QuickSnap, title: "Quick Snap", description: "Snap cooldown -25%.", isAvailable: (s) => s.snapCooldownSeconds > 0.12 },
  { id: UpgradeId.Scuttle, title: "Sideways Sprint", description: "Scuttle 15% faster.", isAvailable: (s) => s.moveSpeed < 10 },
  { id: UpgradeId.DoubleSnip, title: "Double Snip", description: "Snaps deal +1 damage.", isAvailable: (s) => s.snapDamage < 5 },
  { id: UpgradeId.TokenMagnet, title: "Token Magnet", description: "Pull tokens from further away.", isAvailable: (s) => s.magnetRadius < 6 },
  { id: UpgradeId.TidalDash, title: "Tidal Dash", description: "Dashing through bugs squashes them.", isAvailable: (s) => !s.dashDamages },
  { id: UpgradeId.Patch, title: "Hotfix", description: "Repair the sandcastle +4 HP.", isAvailable: (_s, hp, max) => hp < max },
  { id: UpgradeId.FreshContext, title: "Fresh Context", description: "Start the wave with a full context window.", isAvailable: () => true },
];

export function applyUpgrade(stats: ClawdStats, id: UpgradeId): ClawdStats {
  switch (id) {
    case UpgradeId.BiggerClaws:
      return { ...stats, snapRadius: stats.snapRadius * 1.25 };
    case UpgradeId.QuickSnap:
      return { ...stats, snapCooldownSeconds: stats.snapCooldownSeconds * 0.75 };
    case UpgradeId.Scuttle:
      return { ...stats, moveSpeed: stats.moveSpeed * 1.15 };
    case UpgradeId.DoubleSnip:
      return { ...stats, snapDamage: stats.snapDamage + 1 };
    case UpgradeId.TokenMagnet:
      return { ...stats, magnetRadius: stats.magnetRadius + 1.5 };
    case UpgradeId.TidalDash:
      return { ...stats, dashDamages: true };
    case UpgradeId.Patch:
    case UpgradeId.FreshContext:
      return stats;
  }
}

export function offerUpgrades(stats: ClawdStats, castleHp: number, castleMaxHp: number, rng: Rng, count = 3): Upgrade[] {
  const pool = UPGRADES.filter((u) => u.isAvailable(stats, castleHp, castleMaxHp));
  const offered: Upgrade[] = [];
  while (offered.length < count && pool.length > 0) {
    offered.push(pool.splice(rng.int(pool.length), 1)[0]);
  }
  return offered;
}
