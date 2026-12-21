import type { GameState } from "./state";
import { distance, type Vec2 } from "./vec";

export const SLAM_WARNING_SECONDS = 1.1;
const STUN_SECONDS = 1.1;
const TOWER_JAM_SECONDS = 4;

/** Marks the sand where something heavy is about to land, so there is time to move. */
export function telegraphSlam(state: GameState, pos: Vec2, radius: number): void {
  state.hazards.push({ id: state.nextId++, pos: { ...pos }, radius, timeLeft: SLAM_WARNING_SECONDS, duration: SLAM_WARNING_SECONDS });
  state.events.push({ type: "slam-telegraphed", pos: { ...pos } });
}

export function updateHazards(state: GameState, dt: number): void {
  const { clawd } = state;
  clawd.stunTimeLeft = Math.max(0, clawd.stunTimeLeft - dt);
  for (const hazard of state.hazards) {
    hazard.timeLeft -= dt;
    if (hazard.timeLeft > 0) continue;
    // A dash carries Clawd clean through a slam.
    const isClawdHit = clawd.dashTimeLeft === 0 && distance(clawd.pos, hazard.pos) <= hazard.radius;
    if (isClawdHit) clawd.stunTimeLeft = STUN_SECONDS;
    for (const tower of state.towers) {
      if (distance(tower.pos, hazard.pos) <= hazard.radius) tower.jamTimeLeft = TOWER_JAM_SECONDS;
    }
    state.events.push({ type: "slam-landed", pos: { ...hazard.pos }, radius: hazard.radius, isClawdHit });
  }
  state.hazards = state.hazards.filter((h) => h.timeLeft > 0);
}
