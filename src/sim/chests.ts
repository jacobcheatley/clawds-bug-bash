import type { GameState } from "./state";
import { chestUpgrade, deriveStats, type UpgradeId } from "./upgrades";

const TRIPLE_CHANCE = 0.12;
export const EMPTY_CHEST_TOKENS = 15;

/** A chest levels up what the build already has, or completes an evolution; now and then three times over. */
export function openChest(state: GameState): void {
  const ids: UpgradeId[] = [];
  const count = state.rng.next() < TRIPLE_CHANCE ? 3 : 1;
  for (let i = 0; i < count; i++) {
    const upgrade = chestUpgrade(state.levels, state.rng);
    if (!upgrade) break;
    state.levels = { ...state.levels, [upgrade.id]: (state.levels[upgrade.id] ?? 0) + 1 };
    ids.push(upgrade.id);
  }
  state.stats = deriveStats(state.levels, state.config.perks, state.config.model);
  if (ids.length === 0) state.bank += EMPTY_CHEST_TOKENS;
  state.events.push({ type: "chest-opened", pos: { ...state.clawd.pos }, ids });
}
