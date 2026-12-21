import { describe, expect, it } from "vitest";
import { isHeisenbugPhased } from "../src/sim/bugBehaviour";
import { BUG_SPECS, BugKind, HEISENBUG_OBSERVE_RADIUS } from "../src/sim/bugs";
import { step } from "../src/sim/game";
import { length, vec } from "../src/sim/vec";
import { createRng } from "../src/sim/rng";
import { bossForWave, MutatorId, planWave } from "../src/sim/waves";
import { busyBeach, DT, input, placeBug, run } from "./helpers";

const snap = input({ snap: true });

describe("bugs", () => {
  it("walk to the sandcastle and damage it", () => {
    const state = busyBeach();
    placeBug(state, BugKind.OffByOne, -6, 0);
    run(state, 6);
    expect(state.castleHp).toBe(state.castleMaxHp - BUG_SPECS[BugKind.OffByOne].castleDamage);
    expect(state.bugs).toHaveLength(0);
  });

  it("are blocked by Clawd standing in their path", () => {
    const state = busyBeach();
    state.clawd.pos = vec(-4, 0);
    placeBug(state, BugKind.OffByOne, -8, 0);
    run(state, 6);
    expect(state.castleHp).toBe(state.castleMaxHp);
  });

  it("popping a memory leak releases droplets", () => {
    const state = busyBeach();
    placeBug(state, BugKind.MemoryLeak, 6, 5).hp = 1;
    step(state, snap, DT);
    expect(state.bugs.map((b) => b.kind)).toEqual([BugKind.LeakDroplet, BugKind.LeakDroplet]);
  });

  it("a fork bomb left alone becomes exactly four", () => {
    const state = busyBeach();
    state.clawd.pos = vec(12, 0);
    placeBug(state, BugKind.ForkBomb, -16.5, 0);
    run(state, 12.5);
    expect(state.bugs).toHaveLength(4);
  });

  it("a zero-day is untouchable until it surfaces near the castle", () => {
    const state = busyBeach();
    state.clawd.pos = vec(9, 0);
    const buried = placeBug(state, BugKind.ZeroDay, 10, 0);
    step(state, snap, DT);
    expect(buried.hp).toBe(buried.maxHp);
    run(state, 3);
    expect(buried.isIntangible).toBe(false);
    expect(state.events.some((e) => e.type === "bug-surfaced")).toBe(true);
  });

  it("a Feature never hurts the castle and eventually leaves", () => {
    const state = busyBeach();
    placeBug(state, BugKind.Feature, 4, 0);
    run(state, 15);
    expect(state.bugs).toHaveLength(0);
    expect(state.castleHp).toBe(state.castleMaxHp);
    expect(state.events.some((e) => e.type === "feature-escaped")).toBe(true);
  });
});

describe("bosses", () => {
  it("the Heisenbug only phases out while observed", () => {
    const state = busyBeach();
    const boss = placeBug(state, BugKind.Heisenbug, 0, 8);
    boss.age = 2.0;
    expect(isHeisenbugPhased(boss, vec(0, 8 + HEISENBUG_OBSERVE_RADIUS + 1))).toBe(false);
    expect(isHeisenbugPhased(boss, vec(0, 9))).toBe(true);
    boss.age = 0.5;
    expect(isHeisenbugPhased(boss, vec(0, 9))).toBe(false);
  });

  it("a phased Heisenbug cannot be snapped", () => {
    const state = busyBeach();
    const boss = placeBug(state, BugKind.Heisenbug, 6, 5);
    boss.age = 2.0;
    step(state, snap, DT);
    expect(boss.hp).toBe(boss.maxHp);
  });

  it("a boss that reaches the castle is thrown back rather than used up", () => {
    const state = busyBeach();
    const boss = placeBug(state, BugKind.Monolith, -2.6, 0);
    run(state, 1);
    expect(state.castleHp).toBe(state.castleMaxHp - BUG_SPECS[BugKind.Monolith].castleDamage);
    expect(state.bugs).toContain(boss);
    expect(length(boss.pos)).toBeGreaterThan(7);
  });

  it("the Monolith ships microservices", () => {
    const state = busyBeach();
    placeBug(state, BugKind.Monolith, -12, 0);
    run(state, 3.5);
    expect(state.bugs.map((b) => b.kind)).toContain(BugKind.OffByOne);
  });

  it("the Infinite Loop circles inward until it hits the castle", () => {
    const state = busyBeach();
    const boss = placeBug(state, BugKind.InfiniteLoop, -12, 0);
    run(state, 3);
    expect(length(boss.pos)).toBeGreaterThan(6);
    run(state, 27);
    expect(state.castleHp).toBeLessThan(state.castleMaxHp);
  });
});

describe("wave planning", () => {
  it("wave one only has the simplest bugs", () => {
    expect(new Set(planWave(1, createRng(3)).spawns)).toEqual(new Set([BugKind.OffByOne]));
  });

  it("every fifth wave has exactly one boss, in rotation", () => {
    expect([5, 10, 15, 20].map(bossForWave)).toEqual([BugKind.Heisenbug, BugKind.Monolith, BugKind.InfiniteLoop, BugKind.Heisenbug]);
    for (const wave of [5, 10, 15]) {
      const bosses = planWave(wave, createRng(wave)).spawns.filter((k) => BUG_SPECS[k].isBoss);
      expect(bosses).toEqual([bossForWave(wave)]);
    }
  });

  it("mutators never land on the opening waves or on bosses", () => {
    for (let seed = 0; seed < 60; seed++) {
      for (const wave of [1, 2, 5, 10]) expect(planWave(wave, createRng(seed)).mutator).toBeNull();
    }
    const later = Array.from({ length: 60 }, (_, seed) => planWave(7, createRng(seed)).mutator);
    expect(new Set(later.filter(Boolean))).toEqual(new Set(Object.values(MutatorId)));
  });
});
