import { describe, expect, it } from "vitest";
import { isHeisenbugPhased } from "../src/sim/bugBehaviour";
import { BUG_SPECS, BugKind, HEISENBUG_OBSERVE_RADIUS } from "../src/sim/bugs";
import { chooseUpgrade, step } from "../src/sim/game";
import { SLAM_WARNING_SECONDS, telegraphSlam } from "../src/sim/hazards";
import { length, vec } from "../src/sim/vec";
import { createRng } from "../src/sim/rng";
import { bossForWave, MutatorId, planWave, wavePlanFor } from "../src/sim/waves";
import { busyBeach, DT, emptyBeach, input, placeBug, run } from "./helpers";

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

describe("support bugs", () => {
  it("a Regression heals the bugs around it", () => {
    const state = busyBeach();
    placeBug(state, BugKind.Regression, -10, 0);
    const hurt = placeBug(state, BugKind.NullPointer, -11, 0);
    hurt.hp = 1;
    run(state, 2.6);
    expect(hurt.hp).toBeGreaterThan(1);
    expect(hurt.hp).toBeLessThanOrEqual(hurt.maxHp);
  });
});

describe("bosses", () => {
  it("enrages once, at half health", () => {
    const state = busyBeach();
    const boss = placeBug(state, BugKind.InfiniteLoop, -12, 0);
    run(state, 0.5);
    expect(boss.isEnraged).toBe(false);
    boss.hp = boss.maxHp / 2;
    run(state, 0.5);
    expect(state.events.filter((e) => e.type === "boss-enraged")).toHaveLength(1);
    expect(state.bugs.filter((b) => b.kind === BugKind.ForkBomb)).toHaveLength(4);
  });

  it("a slam stuns Clawd who stands still, but not one who leaves or dashes", () => {
    const outcomes = ["stand", "leave", "dash"].map((reaction) => {
      const state = busyBeach();
      telegraphSlam(state, state.clawd.pos, 2);
      run(state, SLAM_WARNING_SECONDS - 0.05, reaction === "leave" ? input({ move: vec(1, 0) }) : undefined);
      run(state, 0.1, reaction === "dash" ? input({ dash: true }) : undefined);
      return state.clawd.stunTimeLeft > 0;
    });
    expect(outcomes).toEqual([true, false, false]);
  });

  it("a stunned Clawd cannot move or snap", () => {
    const state = busyBeach();
    state.clawd.stunTimeLeft = 1;
    const bug = placeBug(state, BugKind.NullPointer, 6, 5);
    run(state, 0.3, input({ move: vec(1, 0), snap: true }));
    expect(state.clawd.pos).toEqual(vec(5, 5));
    expect(bug.hp).toBe(bug.maxHp);
  });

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
    expect(new Set(planWave(1, createRng(3)).spawns.map((s) => s.kind))).toEqual(new Set([BugKind.OffByOne]));
  });

  it("every fifth wave has exactly one boss, in rotation", () => {
    expect([5, 10, 15, 20].map(bossForWave)).toEqual([BugKind.Heisenbug, BugKind.Monolith, BugKind.InfiniteLoop, BugKind.SpaghettiCode]);
    for (const wave of [5, 10, 15]) {
      const bosses = planWave(wave, createRng(wave)).spawns.map((s) => s.kind).filter((k) => BUG_SPECS[k].isBoss);
      expect(bosses).toEqual([bossForWave(wave)]);
    }
  });

  it("depends only on the seed and wave number, so a daily run is the same however it is played", () => {
    const plans = [0, 300].map((ticks) => {
      const state = emptyBeach();
      for (let i = 0; i < ticks; i++) state.rng.next();
      step(state, input({}), DT);
      chooseUpgrade(state, state.upgradeChoices[0].id);
      return state.spawnQueue;
    });
    expect(plans[0]).toEqual(plans[1]);
    expect(wavePlanFor(1, 4)).not.toEqual(wavePlanFor(2, 4));
  });

  it("most bugs come ashore near a landing, and later waves have more landings", () => {
    const angleGap = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    const plan = wavePlanFor(7, 12);
    const nearLanding = plan.spawns.filter(({ angle }) => plan.landings.some((l) => angleGap(l, angle) < 0.3));
    expect(nearLanding.length / plan.spawns.length).toBeGreaterThan(0.6);
    expect(plan.landings.length).toBeGreaterThan(wavePlanFor(7, 1).landings.length);
  });

  it("mutators never land on the opening waves or on bosses", () => {
    for (let seed = 0; seed < 60; seed++) {
      for (const wave of [1, 2, 5, 10]) expect(planWave(wave, createRng(seed)).mutator).toBeNull();
    }
    const later = Array.from({ length: 60 }, (_, seed) => planWave(7, createRng(seed)).mutator);
    expect(new Set(later.filter(Boolean))).toEqual(new Set(Object.values(MutatorId)));
  });
});
