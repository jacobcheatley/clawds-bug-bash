import { PerkId, type PerkLevels } from "./perks";
import { MODELS, type ModelId } from "./models";
import type { Rng } from "./rng";
import { UpgradeId } from "./upgradeIds";

export { UpgradeId };

export interface Upgrade {
  id: UpgradeId;
  title: string;
  icon: string;
  description: string;
  maxLevel: number;
  /** Present on evolutions: both ingredients must have reached EVOLUTION_INGREDIENT_LEVEL. */
  evolvesFrom?: readonly [UpgradeId, UpgradeId];
}

export const EVOLUTION_INGREDIENT_LEVEL = 2;

export const UPGRADES: readonly Upgrade[] = [
  { id: UpgradeId.BiggerClaws, icon: "🦀", title: "Bigger Claws", description: "Snap reaches 18% further.", maxLevel: 4 },
  { id: UpgradeId.QuickSnap, icon: "⚡", title: "Quick Snap", description: "Snap 20% more often.", maxLevel: 4 },
  { id: UpgradeId.Scuttle, icon: "💨", title: "Sideways Sprint", description: "Scuttle 12% faster.", maxLevel: 4 },
  { id: UpgradeId.DoubleSnip, icon: "✂️", title: "Double Snip", description: "Snaps deal +1 damage.", maxLevel: 4 },
  { id: UpgradeId.TokenMagnet, icon: "🧲", title: "Token Magnet", description: "Pull tokens from further away.", maxLevel: 3 },
  { id: UpgradeId.TidalDash, icon: "🌊", title: "Tidal Dash", description: "Dashing through bugs deals 2 damage.", maxLevel: 3 },
  { id: UpgradeId.Subagents, icon: "🤖", title: "Subagent", description: "A mini Clawd joins and hunts bugs.", maxLevel: 3 },
  { id: UpgradeId.BubbleCannon, icon: "🫧", title: "Bubble Cannon", description: "Fires bubbles at the nearest bug.", maxLevel: 3 },
  { id: UpgradeId.Firewall, icon: "🔥", title: "Firewall", description: "A burning ring guards the castle.", maxLevel: 3 },
  { id: UpgradeId.Linter, icon: "🔎", title: "Linter", description: "+12% chance to deal triple damage.", maxLevel: 3 },
  { id: UpgradeId.LongContext, icon: "🧠", title: "Long Context", description: "Ultrathink charges faster and hits wider.", maxLevel: 3 },
  { id: UpgradeId.Revert, icon: "🪃", title: "Git Revert", description: "Throws a claw that cuts through bugs and comes back.", maxLevel: 3 },
  { id: UpgradeId.DevOps, icon: "🛠️", title: "DevOps", description: "Towers work 20% faster and reach 8% further.", maxLevel: 3 },
  { id: UpgradeId.Caching, icon: "🗃️", title: "Prompt Caching", description: "+20% chance for a token to count double when building.", maxLevel: 3 },
  {
    id: UpgradeId.AgentSwarm, icon: "🐝", title: "Agent Swarm", description: "Two more subagents, and all of them hit twice as hard.",
    maxLevel: 1, evolvesFrom: [UpgradeId.Subagents, UpgradeId.Scuttle],
  },
  {
    id: UpgradeId.BubbleStorm, icon: "🌀", title: "Bubble Storm", description: "Bubbles fire twice as fast and burst in an area.",
    maxLevel: 1, evolvesFrom: [UpgradeId.BubbleCannon, UpgradeId.QuickSnap],
  },
  {
    id: UpgradeId.GreatFirewall, icon: "☄️", title: "Inferno Firewall", description: "The ring grows much wider and burns for double.",
    maxLevel: 1, evolvesFrom: [UpgradeId.Firewall, UpgradeId.BiggerClaws],
  },
  {
    id: UpgradeId.Riptide, icon: "🌪️", title: "Riptide", description: "Dash recharges twice as fast and cuts a wide path for double damage.",
    maxLevel: 1, evolvesFrom: [UpgradeId.TidalDash, UpgradeId.TokenMagnet],
  },
  {
    id: UpgradeId.ChainOfThought, icon: "🔗", title: "Chain of Thought", description: "Critical hits arc to three nearby bugs.",
    maxLevel: 1, evolvesFrom: [UpgradeId.Linter, UpgradeId.DoubleSnip],
  },
  {
    id: UpgradeId.Bisect, icon: "🪓", title: "Git Bisect", description: "Throws three claws at once, and each hits twice as hard.",
    maxLevel: 1, evolvesFrom: [UpgradeId.Revert, UpgradeId.LongContext],
  },
  {
    id: UpgradeId.Autoscaling, icon: "📈", title: "Autoscaling", description: "Towers fire at two bugs at once, and building costs a third less.",
    maxLevel: 1, evolvesFrom: [UpgradeId.DevOps, UpgradeId.Caching],
  },
  { id: UpgradeId.Patch, icon: "🩹", title: "Hotfix", description: "Repair the sandcastle by 6 HP.", maxLevel: Infinity },
  { id: UpgradeId.FreshContext, icon: "📄", title: "Fresh Context", description: "Start the wave with a full context window.", maxLevel: Infinity },
];

export function upgradeById(id: UpgradeId): Upgrade {
  return UPGRADES.find((u) => u.id === id)!;
}

export type UpgradeLevels = Partial<Record<UpgradeId, number>>;

export interface ClawdStats {
  moveSpeed: number;
  snapRadius: number;
  snapDamage: number;
  snapCooldownSeconds: number;
  critChance: number;
  critChainTargets: number;
  dashCooldownSeconds: number;
  dashDamage: number;
  dashReach: number;
  magnetRadius: number;
  contextPerToken: number;
  ultrathinkRadius: number;
  subagentCount: number;
  subagentDamage: number;
  /** Zero means no cannon. */
  bubblesPerSecond: number;
  bubbleDamage: number;
  bubbleSplashRadius: number;
  /** Zero means no firewall. */
  firewallRadius: number;
  firewallDamage: number;
  clawsPerThrow: number;
  clawDamage: number;
  clawCooldownSeconds: number;
  towerSpeedMultiplier: number;
  towerRangeMultiplier: number;
  towerCostMultiplier: number;
  towerTargets: number;
  doubleTokenChance: number;
}

/** Stats are always derived from levels, so an upgrade can never be half-applied. */
export function deriveStats(levels: UpgradeLevels, perks: PerkLevels, modelId: ModelId): ClawdStats {
  const model = MODELS[modelId];
  const level = (id: UpgradeId) => levels[id] ?? 0;
  const has = (id: UpgradeId) => level(id) > 0;
  const firewall = level(UpgradeId.Firewall);
  const bubble = level(UpgradeId.BubbleCannon);
  return {
    moveSpeed: 5.5 * 1.12 ** level(UpgradeId.Scuttle) * (1 + 0.04 * perks[PerkId.LegDay]) * model.moveSpeed,
    snapRadius: 1.7 * 1.18 ** level(UpgradeId.BiggerClaws) * (1 + 0.07 * perks[PerkId.LongPincers]) * model.snapRadius,
    snapDamage: 1 + model.bonusSnapDamage + level(UpgradeId.DoubleSnip),
    snapCooldownSeconds: 0.45 * 0.8 ** level(UpgradeId.QuickSnap) * model.snapCooldown,
    critChance: 0.12 * level(UpgradeId.Linter),
    critChainTargets: has(UpgradeId.ChainOfThought) ? 3 : 0,
    dashCooldownSeconds: has(UpgradeId.Riptide) ? 0.8 : 1.6,
    dashDamage: 2 * level(UpgradeId.TidalDash) * (has(UpgradeId.Riptide) ? 2 : 1),
    dashReach: has(UpgradeId.Riptide) ? 1.5 : 0.3,
    magnetRadius: 1.4 + 1.5 * level(UpgradeId.TokenMagnet),
    contextPerToken: 3.5 * (1 + 0.25 * level(UpgradeId.LongContext)),
    ultrathinkRadius: 7 + 1.5 * level(UpgradeId.LongContext),
    subagentCount: level(UpgradeId.Subagents) + (has(UpgradeId.AgentSwarm) ? 2 : 0),
    subagentDamage: has(UpgradeId.AgentSwarm) ? 2 : 1,
    bubblesPerSecond: bubble === 0 ? 0 : (0.4 + 0.25 * bubble) * (has(UpgradeId.BubbleStorm) ? 2 : 1),
    bubbleDamage: 1 + Math.floor(bubble / 2),
    bubbleSplashRadius: has(UpgradeId.BubbleStorm) ? 1.8 : 0,
    firewallRadius: firewall === 0 ? 0 : 2.8 + 0.35 * firewall + (has(UpgradeId.GreatFirewall) ? 1.6 : 0),
    firewallDamage: firewall === 0 ? 0 : Math.ceil(firewall / 2) * (has(UpgradeId.GreatFirewall) ? 2 : 1),
    clawsPerThrow: has(UpgradeId.Bisect) ? 3 : Math.min(1, level(UpgradeId.Revert)),
    clawDamage: level(UpgradeId.Revert) * (has(UpgradeId.Bisect) ? 2 : 1),
    clawCooldownSeconds: 2.6 - 0.3 * level(UpgradeId.Revert),
    towerSpeedMultiplier: 1 + 0.2 * level(UpgradeId.DevOps),
    towerRangeMultiplier: 1 + 0.08 * level(UpgradeId.DevOps),
    towerCostMultiplier: has(UpgradeId.Autoscaling) ? 2 / 3 : 1,
    towerTargets: has(UpgradeId.Autoscaling) ? 2 : 1,
    doubleTokenChance: 0.2 * level(UpgradeId.Caching),
  };
}

export interface CastleHealth {
  hp: number;
  maxHp: number;
}

function isOfferable(upgrade: Upgrade, levels: UpgradeLevels, castle: CastleHealth): boolean {
  if (upgrade.id === UpgradeId.FreshContext) return false;
  if (upgrade.id === UpgradeId.Patch) return castle.hp < castle.maxHp;
  if ((levels[upgrade.id] ?? 0) >= upgrade.maxLevel) return false;
  return (upgrade.evolvesFrom ?? []).every((id) => (levels[id] ?? 0) >= EVOLUTION_INGREDIENT_LEVEL);
}

/** The evolution this upgrade works toward, for hinting on cards. */
export function evolutionUsing(id: UpgradeId): Upgrade | undefined {
  return UPGRADES.find((u) => u.evolvesFrom?.includes(id));
}

const FAVOURED_WEIGHT = 2;

/** Cards that continue the current build turn up more often, so evolutions stay reachable in a wide pool. */
function offerWeight(upgrade: Upgrade, levels: UpgradeLevels): number {
  const related = [upgrade.id, ...(evolutionUsing(upgrade.id)?.evolvesFrom ?? [])];
  return related.some((id) => (levels[id] ?? 0) > 0) ? FAVOURED_WEIGHT : 1;
}

function takeWeighted(pool: Upgrade[], levels: UpgradeLevels, rng: Rng): Upgrade {
  let roll = rng.next() * pool.reduce((sum, u) => sum + offerWeight(u, levels), 0);
  const index = pool.findIndex((u) => (roll -= offerWeight(u, levels)) < 0);
  return pool.splice(Math.max(0, index), 1)[0];
}

/** Ready evolutions are always offered first; Fresh Context fills any slot nothing else can. */
export function offerUpgrades(levels: UpgradeLevels, castle: CastleHealth, rng: Rng, count = 3): Upgrade[] {
  const available = UPGRADES.filter((u) => isOfferable(u, levels, castle));
  const evolutions = available.filter((u) => u.evolvesFrom);
  const others = available.filter((u) => !u.evolvesFrom);
  const offered: Upgrade[] = [];
  for (const pool of [evolutions, others]) {
    while (offered.length < count && pool.length > 0) offered.push(takeWeighted(pool, levels, rng));
  }
  if (offered.length < count) offered.push(upgradeById(UpgradeId.FreshContext));
  return offered;
}

/** What a chest holds: a ready evolution, else a level of something owned, else something new. */
export function chestUpgrade(levels: UpgradeLevels, rng: Rng): Upgrade | undefined {
  const available = UPGRADES.filter((u) => u.maxLevel !== Infinity && isOfferable(u, levels, { hp: 1, maxHp: 1 }));
  const pools = [available.filter((u) => u.evolvesFrom), available.filter((u) => (levels[u.id] ?? 0) > 0), available];
  const pool = pools.find((p) => p.length > 0);
  return pool && rng.pick(pool);
}
