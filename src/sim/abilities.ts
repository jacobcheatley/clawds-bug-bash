import { BUG_SPECS } from "./bugs";
import { damageBug, isTargetable } from "./combat";
import { CASTLE_RADIUS, SPAWN_RADIUS } from "./layout";
import type { Bug, GameState } from "./state";
import { directionTo, distance, length, moveBy, vec, type Vec2 } from "./vec";

const SUBAGENT_SPEED = 5;
const SUBAGENT_REACH = 0.7;
const SUBAGENT_COOLDOWN_SECONDS = 0.8;
const SUBAGENT_ORBIT_RADIUS = 1.8;
const BUBBLE_RANGE = 10;
const BUBBLE_SPEED = 10;
const BUBBLE_RADIUS = 0.35;
const FIREWALL_TICK_SECONDS = 0.5;

function nearest(bugs: readonly Bug[], pos: Vec2, range: number): Bug | undefined {
  let best: Bug | undefined;
  let bestGap = range;
  for (const bug of bugs) {
    const gap = distance(bug.pos, pos);
    if (!isTargetable(bug) || gap >= bestGap) continue;
    best = bug;
    bestGap = gap;
  }
  return best;
}

export function updateSubagents(state: GameState, dt: number): void {
  while (state.subagents.length < state.stats.subagentCount) {
    state.subagents.push({ id: state.nextId++, pos: { ...state.clawd.pos }, snapCooldown: 0 });
  }
  // Each subagent takes a different bug, most urgent first, so they never pile onto one.
  const urgent = state.bugs
    .filter((b) => isTargetable(b) && length(b.pos) < SPAWN_RADIUS - 2)
    .sort((a, b) => length(a.pos) - length(b.pos));
  state.subagents.forEach((agent, i) => {
    agent.snapCooldown = Math.max(0, agent.snapCooldown - dt);
    const target = urgent[i % Math.max(1, urgent.length)];
    const angle = (i / state.subagents.length) * Math.PI * 2;
    const post = vec(state.clawd.pos.x + Math.cos(angle) * SUBAGENT_ORBIT_RADIUS, state.clawd.pos.z + Math.sin(angle) * SUBAGENT_ORBIT_RADIUS);
    const goal = target?.pos ?? post;
    const reach = target ? SUBAGENT_REACH + BUG_SPECS[target.kind].radius : 0.1;
    const gap = distance(agent.pos, goal);
    if (gap > reach) agent.pos = aroundCastle(moveBy(agent.pos, directionTo(agent.pos, goal), Math.min(gap, SUBAGENT_SPEED * dt)));
    if (!target || !isTargetable(target) || agent.snapCooldown > 0 || distance(agent.pos, target.pos) > reach + 0.1) return;
    agent.snapCooldown = SUBAGENT_COOLDOWN_SECONDS;
    damageBug(state, target, state.stats.subagentDamage);
  });
}

function aroundCastle(pos: Vec2): Vec2 {
  if (length(pos) >= CASTLE_RADIUS || length(pos) === 0) return pos;
  // Slide sideways as well as out, otherwise an agent gets stuck behind the castle.
  const out = directionTo(vec(0, 0), pos);
  return vec(out.x * CASTLE_RADIUS - out.z * 0.1, out.z * CASTLE_RADIUS + out.x * 0.1);
}

export function updateBubbles(state: GameState, dt: number): void {
  const { stats, clawd } = state;
  state.bubbleTimer = Math.max(0, state.bubbleTimer - dt);
  if (stats.bubblesPerSecond > 0 && state.bubbleTimer === 0) {
    const target = nearest(state.bugs, clawd.pos, BUBBLE_RANGE);
    if (target) {
      const direction = directionTo(clawd.pos, target.pos);
      state.bubbles.push({
        id: state.nextId++,
        pos: { ...clawd.pos },
        velocity: vec(direction.x * BUBBLE_SPEED, direction.z * BUBBLE_SPEED),
        timeLeft: BUBBLE_RANGE / BUBBLE_SPEED,
      });
      state.bubbleTimer = 1 / stats.bubblesPerSecond;
      state.events.push({ type: "bubble-fired", pos: { ...clawd.pos } });
    }
  }
  state.bubbles = state.bubbles.filter((bubble) => {
    bubble.timeLeft -= dt;
    bubble.pos = moveBy(bubble.pos, bubble.velocity, dt);
    const hit = state.bugs.find((b) => isTargetable(b) && distance(b.pos, bubble.pos) < BUG_SPECS[b.kind].radius + BUBBLE_RADIUS);
    if (!hit) return bubble.timeLeft > 0;
    const splashed = state.bugs.filter((b) => b !== hit && isTargetable(b) && distance(b.pos, bubble.pos) < stats.bubbleSplashRadius);
    for (const bug of [hit, ...splashed]) damageBug(state, bug, stats.bubbleDamage);
    state.events.push({ type: "bubble-popped", pos: { ...bubble.pos }, radius: Math.max(BUBBLE_RADIUS, stats.bubbleSplashRadius) });
    return false;
  });
}

export function updateFirewall(state: GameState): void {
  if (state.stats.firewallRadius === 0) return;
  for (const bug of [...state.bugs]) {
    if (!isTargetable(bug) || bug.burnTimer > 0 || length(bug.pos) > state.stats.firewallRadius) continue;
    bug.burnTimer = FIREWALL_TICK_SECONDS;
    damageBug(state, bug, state.stats.firewallDamage);
  }
}
