import { describe, expect, it } from "vitest";
import { BugKind } from "../src/sim/bugs";
import { step } from "../src/sim/game";
import { ModelId } from "../src/sim/models";
import { NO_PERKS } from "../src/sim/perks";
import { dropPowerUp } from "../src/sim/pickups";
import { createRng } from "../src/sim/rng";
import { NO_INPUT, PowerUpKind } from "../src/sim/state";
import { chestUpgrade, deriveStats, offerUpgrades, UpgradeId, UPGRADES, type UpgradeLevels } from "../src/sim/upgrades";
import { distance, vec } from "../src/sim/vec";
import { busyBeach, DT, input, placeBug, run } from "./helpers";

const FULL = { hp: 20, maxHp: 20 };
const offeredIds = (levels: UpgradeLevels, castle = FULL, seed = 1) => offerUpgrades(levels, castle, createRng(seed)).map((u) => u.id);

describe("upgrade offers", () => {
  it("never repeats a card or repairs a castle at full HP", () => {
    for (let seed = 0; seed < 50; seed++) {
      const ids = offeredIds({}, FULL, seed);
      expect(new Set(ids).size).toBe(3);
      expect(ids).not.toContain(UpgradeId.Patch);
    }
  });

  it("an evolution appears only once both ingredients are ready, and is then guaranteed", () => {
    const almost = { [UpgradeId.Subagents]: 2, [UpgradeId.Scuttle]: 1 };
    const ready = { [UpgradeId.Subagents]: 2, [UpgradeId.Scuttle]: 2 };
    for (let seed = 0; seed < 30; seed++) {
      expect(offeredIds(almost, FULL, seed)).not.toContain(UpgradeId.AgentSwarm);
      expect(offeredIds(ready, FULL, seed)).toContain(UpgradeId.AgentSwarm);
    }
  });

  it("cards that continue the build come up more often", () => {
    const seeds = Array.from({ length: 400 }, (_, seed) => seed);
    const appearances = (levels: UpgradeLevels) => seeds.filter((seed) => offeredIds(levels, FULL, seed).includes(UpgradeId.Linter)).length;
    expect(appearances({ [UpgradeId.DoubleSnip]: 1 })).toBeGreaterThan(appearances({}) * 1.2);
  });

  it("a chest completes a ready evolution, else levels something owned, else is empty", () => {
    const rng = createRng(5);
    expect(chestUpgrade({ [UpgradeId.Subagents]: 2, [UpgradeId.Scuttle]: 2 }, rng)?.id).toBe(UpgradeId.AgentSwarm);
    expect(chestUpgrade({ [UpgradeId.Linter]: 1 }, rng)?.id).toBe(UpgradeId.Linter);
    expect(chestUpgrade(Object.fromEntries(UPGRADES.map((u) => [u.id, u.maxLevel])), rng)).toBeUndefined();
  });

  it("still offers something once everything is maxed out", () => {
    const maxed = Object.fromEntries(UPGRADES.map((u) => [u.id, u.maxLevel]));
    expect(offeredIds(maxed)).toEqual([UpgradeId.FreshContext]);
  });

  it("every upgrade except the instant ones changes Clawd's stats", () => {
    const base = deriveStats({}, NO_PERKS, ModelId.Sonnet);
    const instant = [UpgradeId.Patch, UpgradeId.FreshContext];
    for (const upgrade of UPGRADES.filter((u) => !instant.includes(u.id))) {
      const ingredients = Object.fromEntries((upgrade.evolvesFrom ?? []).map((id) => [id, 2]));
      const before = upgrade.evolvesFrom ? deriveStats(ingredients, NO_PERKS, ModelId.Sonnet) : base;
      expect(deriveStats({ ...ingredients, [upgrade.id]: 1 }, NO_PERKS, ModelId.Sonnet), upgrade.title).not.toEqual(before);
    }
  });
});

describe("abilities", () => {
  it("tidal dash hurts bugs Clawd dashes through, once each", () => {
    const state = busyBeach({ [UpgradeId.TidalDash]: 1 });
    state.clawd.pos = vec(-8, 6);
    const beetle = placeBug(state, BugKind.NullPointer, -6, 6);
    step(state, input({ move: vec(1, 0), dash: true }), DT);
    run(state, 0.25, input({ move: vec(1, 0) }));
    expect(beetle.hp).toBe(beetle.maxHp - 2);
  });

  it("subagents hunt bugs on their own", () => {
    const state = busyBeach({ [UpgradeId.Subagents]: 2 });
    placeBug(state, BugKind.OffByOne, -6, 6);
    placeBug(state, BugKind.OffByOne, -6, -6);
    run(state, 5);
    expect(state.bugsSquashed).toBe(2);
    expect(state.castleHp).toBe(state.castleMaxHp);
  });

  it("the bubble cannon shoots a bug out of snapping range", () => {
    const state = busyBeach({ [UpgradeId.BubbleCannon]: 1 });
    placeBug(state, BugKind.OffByOne, 11, 5);
    run(state, 1.5);
    expect(state.bugsSquashed).toBe(1);
  });

  it("the firewall burns bugs beside the castle", () => {
    const state = busyBeach({ [UpgradeId.Firewall]: 1 });
    placeBug(state, BugKind.OffByOne, -5, 0);
    run(state, 4);
    expect(state.castleHp).toBe(state.castleMaxHp);
    expect(state.bugsSquashed).toBe(1);
  });

  it("a reverted claw hits on the way out and again on the way back", () => {
    const state = busyBeach({ [UpgradeId.Revert]: 1 });
    const boss = placeBug(state, BugKind.Monolith, 8, 5);
    run(state, 1.6);
    expect(boss.hp).toBe(boss.maxHp - 2);
    expect(state.thrownClaws).toHaveLength(0);
  });

  it("chain of thought arcs critical hits to nearby bugs", () => {
    const state = busyBeach({ [UpgradeId.ChainOfThought]: 1 });
    state.stats = { ...state.stats, critChance: 1 };
    placeBug(state, BugKind.OffByOne, 6, 5);
    placeBug(state, BugKind.OffByOne, 9.5, 5);
    step(state, input({ snap: true }), DT);
    expect(state.bugsSquashed).toBe(2);
  });
});

describe("power-ups", () => {
  it("coffee makes Clawd faster", () => {
    const travelled = [true, false].map((hasCoffee) => {
      const state = busyBeach();
      state.clawd.pos = vec(-8, 6);
      if (hasCoffee) dropPowerUp(state, PowerUpKind.Coffee, state.clawd.pos);
      step(state, NO_INPUT, DT);
      run(state, 1, input({ move: vec(1, 0) }));
      return state.clawd.pos.x;
    });
    expect(travelled[0]).toBeGreaterThan(travelled[1] + 1);
  });

  it("a breakpoint freezes bugs, then lets them go", () => {
    const state = busyBeach();
    const bug = placeBug(state, BugKind.OffByOne, -10, 0);
    dropPowerUp(state, PowerUpKind.Breakpoint, state.clawd.pos);
    step(state, NO_INPUT, DT);
    const frozenAt = { ...bug.pos };
    run(state, 3);
    expect(bug.pos).toEqual(frozenAt);
    run(state, 2);
    expect(distance(bug.pos, frozenAt)).toBeGreaterThan(0.5);
  });

  it("a rubber duck lures bugs away from the castle", () => {
    const state = busyBeach();
    state.clawd.pos = vec(-9, 6);
    dropPowerUp(state, PowerUpKind.RubberDuck, state.clawd.pos);
    step(state, NO_INPUT, DT);
    state.clawd.pos = vec(10, 0);
    const bug = placeBug(state, BugKind.OffByOne, -6, 0);
    run(state, 5);
    expect(distance(bug.pos, vec(-9, 6))).toBeLessThan(1);
  });

  it("a sand bucket repairs the castle without exceeding its maximum", () => {
    const state = busyBeach();
    state.castleHp = state.castleMaxHp - 1;
    dropPowerUp(state, PowerUpKind.SandBucket, state.clawd.pos);
    step(state, NO_INPUT, DT);
    expect(state.castleHp).toBe(state.castleMaxHp);
  });

  it("a drop from a bug killed at sea lands where Clawd can reach it", () => {
    const state = busyBeach();
    dropPowerUp(state, PowerUpKind.Coffee, vec(17, 0));
    expect(state.powerUps[0].pos.x).toBeLessThanOrEqual(13);
  });
});
