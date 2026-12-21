import { AchievementId } from "./achievements";

export enum HatId {
  None = "none",
  Festive = "festive",
  Party = "party",
  Propeller = "propeller",
  Headphones = "headphones",
  Wizard = "wizard",
  Duck = "duck",
  Crown = "crown",
  Antlers = "antlers",
  HardHat = "hard-hat",
  Turtle = "turtle",
}

export type HatSource = { kind: "free" } | { kind: "shells"; cost: number } | { kind: "achievement"; id: AchievementId };

export interface Hat {
  title: string;
  icon: string;
  source: HatSource;
}

export const HATS: Record<HatId, Hat> = {
  [HatId.None]: { title: "Bare shell", icon: "🦀", source: { kind: "free" } },
  [HatId.Festive]: { title: "Festive hat", icon: "🎅", source: { kind: "free" } },
  [HatId.Party]: { title: "Party hat", icon: "🥳", source: { kind: "shells", cost: 60 } },
  [HatId.Propeller]: { title: "Propeller cap", icon: "🚁", source: { kind: "shells", cost: 100 } },
  [HatId.Headphones]: { title: "Deep focus", icon: "🎧", source: { kind: "shells", cost: 140 } },
  [HatId.Wizard]: { title: "10x wizard", icon: "🧙", source: { kind: "shells", cost: 200 } },
  [HatId.Duck]: { title: "Duck on head", icon: "🦆", source: { kind: "achievement", id: AchievementId.DuckDebugger } },
  [HatId.Crown]: { title: "Shipped it", icon: "👑", source: { kind: "achievement", id: AchievementId.LoopBroken } },
  [HatId.Antlers]: { title: "Reindeer antlers", icon: "🦌", source: { kind: "free" } },
  [HatId.HardHat]: { title: "Site engineer", icon: "👷", source: { kind: "achievement", id: AchievementId.FullStack } },
  [HatId.Turtle]: { title: "Hatchling", icon: "🐢", source: { kind: "achievement", id: AchievementId.SafeRelease } },
};
