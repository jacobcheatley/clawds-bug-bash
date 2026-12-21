export enum PerkId {
  Foundations = "foundations",
  LegDay = "leg-day",
  LongPincers = "long-pincers",
  LuckyShell = "lucky-shell",
  SecondOpinion = "second-opinion",
  Intern = "intern",
  SeedFunding = "seed-funding",
}

export interface Perk {
  title: string;
  icon: string;
  description: string;
  /** Price of each level in shells; its length is the maximum level. */
  costs: readonly number[];
}

/** Permanent upgrades bought with shells between runs. */
export const PERKS: Record<PerkId, Perk> = {
  [PerkId.Foundations]: { title: "Firm Foundations", icon: "🏰", description: "+3 castle HP per level", costs: [30, 60, 110, 180, 260] },
  [PerkId.LegDay]: { title: "Leg Day", icon: "🦵", description: "+4% scuttle speed per level", costs: [30, 60, 110, 180, 260] },
  [PerkId.LongPincers]: { title: "Long Pincers", icon: "📏", description: "+7% snap reach per level", costs: [40, 90, 170] },
  [PerkId.LuckyShell]: { title: "Lucky Shell", icon: "🍀", description: "power-ups drop more often", costs: [40, 90, 170] },
  [PerkId.SecondOpinion]: { title: "Second Opinion", icon: "🎲", description: "+1 upgrade reroll per run", costs: [50, 120, 220] },
  [PerkId.Intern]: { title: "Eager Intern", icon: "🧑‍💻", description: "start each run with a subagent", costs: [250] },
  [PerkId.SeedFunding]: { title: "Seed Funding", icon: "🌱", description: "+4 tokens to build with at the start", costs: [40, 90, 170] },
};

export type PerkLevels = Record<PerkId, number>;

export const NO_PERKS: PerkLevels = {
  [PerkId.Foundations]: 0,
  [PerkId.LegDay]: 0,
  [PerkId.LongPincers]: 0,
  [PerkId.LuckyShell]: 0,
  [PerkId.SecondOpinion]: 0,
  [PerkId.Intern]: 0,
  [PerkId.SeedFunding]: 0,
};
