import { BugKind } from "../sim/bugs";
import { Difficulty } from "../sim/difficulty";
import { ModelId, MODELS } from "../sim/models";
import { NO_PERKS, PerkId, PERKS, type PerkLevels } from "../sim/perks";
import { AchievementId } from "./achievements";
import { HatId, HATS } from "./hats";

export enum Quality {
  Low = "low",
  High = "high",
}

export interface Settings {
  musicVolume: number;
  sfxVolume: number;
  screenShake: number;
  quality: Quality;
  reduceFlashing: boolean;
  showDamageNumbers: boolean;
  festiveDecorations: boolean;
  /** Snap whenever something is in reach, so the button need not be held. */
  autoSnap: boolean;
  difficulty: Difficulty;
  model: ModelId;
}

/** Everything remembered between runs. */
export interface Profile {
  shells: number;
  bestScore: number;
  bestWave: number;
  runs: number;
  dailyDate: string;
  dailyBest: number;
  bugsSquashed: Partial<Record<BugKind, number>>;
  achievements: AchievementId[];
  perks: PerkLevels;
  hatsBought: HatId[];
  hat: HatId;
  settings: Settings;
}

const DECEMBER = 11;

export function newProfile(today: Date): Profile {
  const isFestive = today.getMonth() === DECEMBER;
  return {
    shells: 0,
    bestScore: 0,
    bestWave: 0,
    runs: 0,
    dailyDate: "",
    dailyBest: 0,
    bugsSquashed: {},
    achievements: [],
    perks: { ...NO_PERKS },
    hatsBought: [],
    hat: isFestive ? HatId.Festive : HatId.None,
    settings: {
      musicVolume: 0.6,
      sfxVolume: 0.8,
      screenShake: 1,
      quality: Quality.High,
      reduceFlashing: false,
      showDamageNumbers: true,
      festiveDecorations: isFestive,
      autoSnap: false,
      difficulty: Difficulty.Normal,
      model: ModelId.Haiku,
    },
  };
}

type Json = Record<string, unknown>;
const asObject = (value: unknown): Json => (typeof value === "object" && value !== null ? (value as Json) : {});
const asCount = (value: unknown, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;
const asFraction = (value: unknown, fallback: number): number =>
  typeof value === "number" && value >= 0 && value <= 1 ? value : fallback;
const asBoolean = (value: unknown, fallback: boolean): boolean => (typeof value === "boolean" ? value : fallback);
const asMember = <T extends string>(members: Record<string, T>, value: unknown, fallback: T): T =>
  Object.values(members).find((m) => m === value) ?? fallback;
const asMembers = <T extends string>(members: Record<string, T>, value: unknown): T[] =>
  Array.isArray(value) ? Object.values(members).filter((m) => value.includes(m)) : [];

/** Reads a stored profile field by field, so an old or damaged save keeps whatever is still valid. */
export function parseProfile(text: string | null, today: Date): Profile {
  const defaults = newProfile(today);
  if (text === null) return defaults;
  let stored: Json;
  try {
    stored = asObject(JSON.parse(text));
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    console.warn("Saved profile is not valid JSON; starting fresh.", error);
    return defaults;
  }
  const settings = asObject(stored.settings);
  const perks = asObject(stored.perks);
  const squashed = asObject(stored.bugsSquashed);
  const bestWave = asCount(stored.bestWave, 0);
  const model = asMember(ModelId, settings.model, defaults.settings.model);
  return {
    shells: asCount(stored.shells, 0),
    bestScore: asCount(stored.bestScore, 0),
    bestWave,
    runs: asCount(stored.runs, 0),
    dailyDate: typeof stored.dailyDate === "string" ? stored.dailyDate : "",
    dailyBest: asCount(stored.dailyBest, 0),
    bugsSquashed: Object.fromEntries(Object.values(BugKind).map((kind) => [kind, asCount(squashed[kind], 0)])),
    achievements: asMembers(AchievementId, stored.achievements),
    perks: Object.fromEntries(
      Object.values(PerkId).map((id) => [id, Math.min(PERKS[id].costs.length, asCount(perks[id], 0))]),
    ) as PerkLevels,
    hatsBought: asMembers(HatId, stored.hatsBought),
    hat: asMember(HatId, stored.hat, defaults.hat),
    settings: {
      musicVolume: asFraction(settings.musicVolume, defaults.settings.musicVolume),
      sfxVolume: asFraction(settings.sfxVolume, defaults.settings.sfxVolume),
      screenShake: asFraction(settings.screenShake, defaults.settings.screenShake),
      quality: asMember(Quality, settings.quality, defaults.settings.quality),
      reduceFlashing: asBoolean(settings.reduceFlashing, defaults.settings.reduceFlashing),
      showDamageNumbers: asBoolean(settings.showDamageNumbers, defaults.settings.showDamageNumbers),
      festiveDecorations: asBoolean(settings.festiveDecorations, defaults.settings.festiveDecorations),
      autoSnap: asBoolean(settings.autoSnap, defaults.settings.autoSnap),
      difficulty: asMember(Difficulty, settings.difficulty, defaults.settings.difficulty),
      model: isModelUnlocked({ bestWave }, model) ? model : defaults.settings.model,
    },
  };
}

export function perkCost(profile: Profile, id: PerkId): number | null {
  return PERKS[id].costs[profile.perks[id]] ?? null;
}

/** Returns false, changing nothing, when the perk is maxed or too expensive. */
export function buyPerk(profile: Profile, id: PerkId): boolean {
  const cost = perkCost(profile, id);
  if (cost === null || cost > profile.shells) return false;
  profile.shells -= cost;
  profile.perks[id] += 1;
  return true;
}

export function ownsHat(profile: Profile, id: HatId): boolean {
  const { source } = HATS[id];
  switch (source.kind) {
    case "free":
      return true;
    case "shells":
      return profile.hatsBought.includes(id);
    case "achievement":
      return profile.achievements.includes(source.id);
  }
}

/** Wears an owned hat, buying it first when it is for sale and affordable. */
export function wearHat(profile: Profile, id: HatId): boolean {
  if (!ownsHat(profile, id)) {
    const { source } = HATS[id];
    if (source.kind !== "shells" || source.cost > profile.shells) return false;
    profile.shells -= source.cost;
    profile.hatsBought.push(id);
  }
  profile.hat = id;
  return true;
}

export const isModelUnlocked = (profile: Pick<Profile, "bestWave">, id: ModelId): boolean => profile.bestWave >= MODELS[id].unlockWave;

export const lifetimeBugs = (profile: Profile): number => Object.values(profile.bugsSquashed).reduce((sum, n) => sum + n, 0);

export function localDateKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Everyone playing on the same calendar day gets the same bugs. */
export const dailySeed = (dateKey: string): number => Number(dateKey.replaceAll("-", ""));
