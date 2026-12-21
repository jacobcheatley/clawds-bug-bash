export enum Difficulty {
  Chill = "chill",
  Normal = "normal",
  Hard = "hard",
}

export interface DifficultySpec {
  displayName: string;
  tagline: string;
  bugSpeed: number;
  bugHp: number;
  castleBonusHp: number;
  rewardMultiplier: number;
}

export const DIFFICULTIES: Record<Difficulty, DifficultySpec> = {
  [Difficulty.Chill]: { displayName: "Chill", tagline: "vibe coding", bugSpeed: 0.8, bugHp: 0.8, castleBonusHp: 10, rewardMultiplier: 0.75 },
  [Difficulty.Normal]: { displayName: "Normal", tagline: "code review", bugSpeed: 1, bugHp: 1, castleBonusHp: 0, rewardMultiplier: 1 },
  [Difficulty.Hard]: { displayName: "Hard", tagline: "push to prod on Friday", bugSpeed: 1.15, bugHp: 1.3, castleBonusHp: 0, rewardMultiplier: 1.5 },
};
