import { describe, expect, it } from "vitest";
import { step } from "../src/sim/game";
import { PACKET_COUNT, QUEST_SECONDS, QuestKind, questProgress, REVIEW_SECONDS, startQuest } from "../src/sim/quests";
import { NO_INPUT, Phase, PowerUpKind, type GameState } from "../src/sim/state";
import { UpgradeId } from "../src/sim/upgrades";
import { vec } from "../src/sim/vec";
import { busyBeach, DT, emptyBeach, run } from "./helpers";

const types = (state: GameState) => state.events.map((e) => e.type);

describe("tickets", () => {
  it("a code review is finished by standing in the circle, and pays with a chest", () => {
    const state = busyBeach();
    startQuest(state, QuestKind.CodeReview, 0);
    const tokens = state.bank;
    run(state, 2);
    expect(questProgress(state)).toBe(0);
    state.clawd.pos = vec(9, 0);
    run(state, REVIEW_SECONDS + 0.1);
    expect(state.quest).toBeNull();
    expect(state.questsCompleted).toBe(1);
    expect(state.bank).toBeGreaterThan(tokens);
    expect(state.powerUps.map((p) => p.kind)).toEqual([PowerUpKind.Chest]);
  });

  it("lost packets are collected by walking over each one", () => {
    const state = busyBeach();
    startQuest(state, QuestKind.LostPackets, 0);
    const { quest } = state;
    if (quest?.kind !== QuestKind.LostPackets) throw new Error("expected a lost packets ticket");
    for (const packet of [...quest.packets]) {
      state.clawd.pos = { ...packet };
      step(state, NO_INPUT, DT);
    }
    expect(types(state).filter((t) => t === "packet-collected")).toHaveLength(PACKET_COUNT);
    expect(state.questsCompleted).toBe(1);
  });

  it("a hatchling only walks while Clawd is close", () => {
    const state = busyBeach();
    state.clawd.pos = vec(-10, 0);
    startQuest(state, QuestKind.Hatchling, 0);
    const start = questProgress(state);
    run(state, 1);
    expect(questProgress(state)).toBe(start);
    state.clawd.pos = vec(5, 0);
    run(state, 1);
    expect(questProgress(state)).toBeGreaterThan(start);
  });

  it("a bounty is won by squashing the crowned bug and lost if it gets to the castle", () => {
    const outcomes = [true, false].map((isSquashed) => {
      const state = busyBeach();
      startQuest(state, QuestKind.BugBounty, 0);
      const crowned = state.bugs.find((b) => b.isBounty)!;
      if (isSquashed) {
        crowned.hp = 0.5;
        crowned.pos = vec(9, 0);
        state.clawd.pos = vec(8, 0);
      } else {
        crowned.pos = vec(1.9, 0);
      }
      run(state, 0.5, { ...NO_INPUT, snap: isSquashed });
      return state.questsCompleted;
    });
    expect(outcomes).toEqual([1, 0]);
  });

  it("an ignored ticket expires", () => {
    const state = busyBeach();
    startQuest(state, QuestKind.CodeReview, 0);
    run(state, QUEST_SECONDS + 0.1);
    expect(state.quest).toBeNull();
    expect(types(state)).toContain("quest-failed");
  });

  it("a clear beach waits for an open ticket, but not for long", () => {
    const state = emptyBeach();
    startQuest(state, QuestKind.CodeReview, 0);
    run(state, 5);
    expect(state.phase).toBe(Phase.Playing);
    run(state, 6);
    expect(state.phase).toBe(Phase.Upgrade);
  });
});

describe("chests", () => {
  it("a chest left on the beach is opened when the wave ends", () => {
    const state = emptyBeach({ [UpgradeId.Linter]: 1 });
    state.powerUps.push({ id: 999, kind: PowerUpKind.Chest, pos: vec(-9, -9), age: 100 });
    step(state, NO_INPUT, DT);
    expect(state.levels[UpgradeId.Linter]).toBeGreaterThan(1);
    expect(state.powerUps).toHaveLength(0);
  });
});
