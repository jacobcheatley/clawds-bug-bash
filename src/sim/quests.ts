import { spawnBug } from "./bugBehaviour";
import { BugKind } from "./bugs";
import { ISLAND_RADIUS, onRing, SPAWN_RADIUS } from "./layout";
import { dropPowerUp } from "./pickups";
import { PowerUpKind, type GameState } from "./state";
import { directionTo, distance, length, moveBy, normalize, vec, type Vec2 } from "./vec";

export enum QuestKind {
  CodeReview = "code-review",
  LostPackets = "lost-packets",
  BugBounty = "bug-bounty",
  Hatchling = "hatchling",
}

export interface QuestSpec {
  title: string;
  icon: string;
  instruction: string;
}

export const QUESTS: Record<QuestKind, QuestSpec> = {
  [QuestKind.CodeReview]: { title: "Code review", icon: "👀", instruction: "Stand in the blue circle until the review is done" },
  [QuestKind.LostPackets]: { title: "Lost packets", icon: "📦", instruction: "Collect the packets washed up on the shore" },
  [QuestKind.BugBounty]: { title: "Bug bounty", icon: "💰", instruction: "Squash the crowned bug before it reaches the castle" },
  [QuestKind.Hatchling]: { title: "Release candidate", icon: "🐢", instruction: "Stay close and walk the hatchling to the sea" },
};

/** Exactly what each kind of ticket needs, so no ticket carries fields that mean nothing to it. */
export type Quest = { timeLeft: number } & (
  | { kind: QuestKind.CodeReview; zone: Vec2; secondsReviewed: number }
  | { kind: QuestKind.LostPackets; packets: Vec2[] }
  | { kind: QuestKind.BugBounty; bugId: number }
  | { kind: QuestKind.Hatchling; turtle: Vec2 }
);

export const QUEST_SECONDS = 40;
/** Once the beach is clear the ticket must be wrapped up quickly, so a wave never drags. */
const OVERTIME_SECONDS = 10;
export const REVIEW_RADIUS = 2.2;
export const REVIEW_SECONDS = 6;
export const PACKET_COUNT = 4;
export const ESCORT_RADIUS = 3.2;
const PACKET_REACH = 1.2;
const TURTLE_SPEED = 1.7;
const BOUNTY_HP_MULTIPLIER = 5;
const REWARD_TOKENS = 6;
export const QUEST_SHELLS = 6;

export function startQuest(state: GameState, kind: QuestKind, angle: number): void {
  const timeLeft = QUEST_SECONDS;
  switch (kind) {
    case QuestKind.CodeReview:
      state.quest = { kind, timeLeft, zone: onRing(angle, 9), secondsReviewed: 0 };
      break;
    case QuestKind.LostPackets:
      state.quest = { kind, timeLeft, packets: Array.from({ length: PACKET_COUNT }, (_, i) => onRing(angle + (i / PACKET_COUNT) * Math.PI * 2, 10.5)) };
      break;
    case QuestKind.BugBounty: {
      const bug = spawnBug(state, BugKind.NullPointer, onRing(angle, SPAWN_RADIUS));
      bug.isBounty = true;
      bug.maxHp = bug.hp = bug.maxHp * BOUNTY_HP_MULTIPLIER;
      state.quest = { kind, timeLeft, bugId: bug.id };
      break;
    }
    case QuestKind.Hatchling:
      state.quest = { kind, timeLeft, turtle: onRing(angle, 3.4) };
      break;
  }
  state.events.push({ type: "quest-started", kind });
}

export function updateQuest(state: GameState, dt: number, isBeachClear: boolean): void {
  const { quest, clawd } = state;
  if (!quest) return;
  quest.timeLeft -= dt;
  if (isBeachClear) quest.timeLeft = Math.min(quest.timeLeft, OVERTIME_SECONDS);
  switch (quest.kind) {
    case QuestKind.CodeReview:
      if (distance(clawd.pos, quest.zone) <= REVIEW_RADIUS) quest.secondsReviewed += dt;
      break;
    case QuestKind.LostPackets: {
      const left = quest.packets.filter((p) => distance(p, clawd.pos) > PACKET_REACH);
      if (left.length < quest.packets.length) state.events.push({ type: "packet-collected", pos: { ...clawd.pos } });
      quest.packets = left;
      break;
    }
    case QuestKind.Hatchling:
      if (distance(clawd.pos, quest.turtle) <= ESCORT_RADIUS) quest.turtle = moveBy(quest.turtle, normalize(quest.turtle), TURTLE_SPEED * dt);
      break;
    case QuestKind.BugBounty:
      break;
  }
  if (questProgress(state) >= 1) completeQuest(state, quest);
  else if (quest.timeLeft <= 0 || hasBountyEscaped(state, quest)) failQuest(state);
}

/** Zero to one, for the HUD and for deciding when the ticket is closed. */
export function questProgress(state: GameState): number {
  const { quest } = state;
  switch (quest?.kind) {
    case undefined:
      return 0;
    case QuestKind.CodeReview:
      return Math.min(1, quest.secondsReviewed / REVIEW_SECONDS);
    case QuestKind.LostPackets:
      return 1 - quest.packets.length / PACKET_COUNT;
    case QuestKind.Hatchling:
      return Math.min(1, length(quest.turtle) / ISLAND_RADIUS);
    case QuestKind.BugBounty: {
      if (state.squashedBountyId === quest.bugId) return 1;
      const bug = state.bugs.find((b) => b.id === quest.bugId);
      return bug ? 1 - bug.hp / bug.maxHp : 0;
    }
  }
}

function hasBountyEscaped(state: GameState, quest: Quest): boolean {
  return quest.kind === QuestKind.BugBounty && !state.bugs.some((b) => b.id === quest.bugId);
}

function completeQuest(state: GameState, { kind }: Quest): void {
  state.quest = null;
  state.questsCompleted += 1;
  state.bank += REWARD_TOKENS;
  const { pos } = state.clawd;
  // Toward the castle and a step away, so the chest is seen before it is opened.
  dropPowerUp(state, PowerUpKind.Chest, moveBy(pos, directionTo(pos, vec(0, 0)), 2));
  state.events.push({ type: "quest-completed", kind, pos: { ...pos } });
}

function failQuest(state: GameState): void {
  if (!state.quest) return;
  state.events.push({ type: "quest-failed", kind: state.quest.kind });
  state.quest = null;
}
