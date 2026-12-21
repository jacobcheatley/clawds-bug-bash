import { CONTEXT_MAX } from "../sim/combat";
import { Phase, type GameState } from "../sim/state";
import { buildCost, padInReach, TowerKind } from "../sim/towers";

const COACHED_RUNS = 2;

/** One line of advice for the moment, during a player's first few runs. */
export function coachHint(state: GameState, runsPlayed: number, isTouch: boolean): string | null {
  if (runsPlayed >= COACHED_RUNS) return null;
  const key = (keyboard: string, touch: string) => (isTouch ? touch : keyboard);
  if (state.hazards.length > 0) return "Leave the red circle, or dash through the slam";
  if (state.phase === Phase.Prep) {
    if (state.towers.length === 0 && state.bank >= buildCost(state, TowerKind.UnitTest)) {
      return padInReach(state) === null
        ? "Walk to a marked pad beside the castle, on the side the red arrows point from"
        : key("Press 1 to 4 to build a tower here", "Tap a tower to build it here");
    }
    return `Bugs will land at the red arrows. ${key("Press F", "Tap Start wave")} when you are ready`;
  }
  if (state.phase !== Phase.Playing) return null;
  if (state.bugsSquashed < 3) return key("Hold Space to snap bugs inside your white ring", "Hold the crab button to snap bugs inside your white ring");
  if (state.context >= CONTEXT_MAX) return key("Context full: press Q to ultrathink", "Context full: tap the brain to ultrathink");
  if (state.tokensCollected < 5) return "Pick up tokens: they charge ultrathink and pay for towers";
  return null;
}
