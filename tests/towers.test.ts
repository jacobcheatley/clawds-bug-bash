import { describe, expect, it } from "vitest";
import { isHeisenbugPhased } from "../src/sim/bugBehaviour";
import { BugKind } from "../src/sim/bugs";
import { step } from "../src/sim/game";
import { PADS } from "../src/sim/layout";
import { UpgradeId } from "../src/sim/upgrades";
import { distance, length, vec } from "../src/sim/vec";
import { buildCost, buildTower, isTowerWorking, padInReach, recycleTower, slowAt, TowerKind, TOWERS, towerUpgradeCost, upgradeTower } from "../src/sim/towers";
import { NO_INPUT, type GameState } from "../src/sim/state";
import { busyBeach, DT, placeBug, run } from "./helpers";

function withTower(kind: TowerKind, pad = 0, levels = {}): GameState {
  const state = busyBeach(levels);
  state.clawd.pos = vec(0, -12);
  state.bank = 1000;
  buildTower(state, pad, kind);
  return state;
}
const justOutside = (pad: number) => vec(PADS[pad].x * 1.4, PADS[pad].z * 1.4);

describe("building towers", () => {
  it("costs tokens, and is refused when the pad is taken or the bank is short", () => {
    const state = busyBeach();
    state.bank = TOWERS[TowerKind.UnitTest].cost;
    expect(buildTower(state, 0, TowerKind.UnitTest)).toBe(true);
    expect(state.bank).toBe(0);
    expect(buildTower(state, 1, TowerKind.UnitTest)).toBe(false);
    state.bank = 100;
    expect(buildTower(state, 0, TowerKind.UnitTest)).toBe(false);
    expect(state.bank).toBe(100);
  });

  it("upgrades stop at the top level", () => {
    const state = withTower(TowerKind.UnitTest);
    const [tower] = state.towers;
    expect(upgradeTower(state, tower)).toBe(true);
    expect(upgradeTower(state, tower)).toBe(true);
    expect(towerUpgradeCost(state, tower)).toBeNull();
    expect(upgradeTower(state, tower)).toBe(false);
  });

  it("recycling frees the pad and refunds less than was spent", () => {
    const state = withTower(TowerKind.UnitTest);
    const { bank } = state;
    recycleTower(state, state.towers[0]);
    expect(state.towers).toHaveLength(0);
    expect(state.bank).toBeGreaterThan(bank);
    expect(state.bank).toBeLessThan(1000);
  });

  it("autoscaling makes building cheaper", () => {
    const plain = buildCost(busyBeach(), TowerKind.UnitTest);
    expect(buildCost(busyBeach({ [UpgradeId.Autoscaling]: 1 }), TowerKind.UnitTest)).toBeLessThan(plain);
  });

  it("only the pad beside Clawd is in reach", () => {
    const state = busyBeach();
    state.clawd.pos = vec(0, 0);
    expect(padInReach(state)).toBeNull();
    state.clawd.pos = { ...PADS[3] };
    expect(padInReach(state)).toBe(3);
  });
});

describe("towers at work", () => {
  it("a unit test shoots bugs in range on its own", () => {
    const state = withTower(TowerKind.UnitTest);
    const { x, z } = justOutside(0);
    placeBug(state, BugKind.OffByOne, x, z);
    run(state, 1.5);
    expect(state.bugsSquashed).toBe(1);
  });

  it("a garbage collector hits a whole crowd", () => {
    const state = withTower(TowerKind.GarbageCollector);
    const { x, z } = justOutside(0);
    for (const offset of [-0.4, 0, 0.4]) placeBug(state, BugKind.OffByOne, x + offset, z);
    run(state, 1);
    expect(state.bugsSquashed).toBe(3);
  });

  it("a rate limiter slows bugs, and bosses only half as much", () => {
    const state = withTower(TowerKind.RateLimiter);
    const { x, z } = justOutside(0);
    const [bug, boss] = [placeBug(state, BugKind.OffByOne, x, z), placeBug(state, BugKind.Monolith, x, z)];
    expect(slowAt(state, bug)).toBeGreaterThan(0);
    expect(slowAt(state, boss)).toBe(slowAt(state, bug) / 2);
  });

  it("observability uncovers tunnellers and pins the Heisenbug down", () => {
    const state = withTower(TowerKind.Observability);
    const { x, z } = justOutside(0);
    const tunneller = placeBug(state, BugKind.ZeroDay, x, z);
    const boss = placeBug(state, BugKind.Heisenbug, x, z);
    boss.age = 2;
    state.clawd.pos = vec(x + 1, z);
    expect(isHeisenbugPhased(boss, state.clawd.pos)).toBe(true);
    step(state, NO_INPUT, DT);
    expect([tunneller.isIntangible, boss.isIntangible]).toEqual([false, false]);
  });

  it("a Deadlock stops nearby towers until it is squashed", () => {
    const state = withTower(TowerKind.UnitTest);
    const { x, z } = justOutside(0);
    const deadlock = placeBug(state, BugKind.Deadlock, x, z);
    step(state, NO_INPUT, DT);
    expect(isTowerWorking(state.towers[0])).toBe(false);
    deadlock.hp = 0;
    step(state, NO_INPUT, DT);
    expect(isTowerWorking(state.towers[0])).toBe(true);
  });

  it("a bug walking straight at a tower goes around it and reaches the castle", () => {
    const state = withTower(TowerKind.RateLimiter);
    const { x, z } = justOutside(0);
    placeBug(state, BugKind.NullPointer, x, z);
    run(state, 15);
    expect(state.castleHp).toBeLessThan(state.castleMaxHp);
  });

  it("Clawd cannot walk through a tower", () => {
    const state = withTower(TowerKind.UnitTest);
    state.clawd.pos = justOutside(0);
    const inward = vec(-PADS[0].x / length(PADS[0]), -PADS[0].z / length(PADS[0]));
    for (let i = 0; i < 60; i++) {
      step(state, { ...NO_INPUT, move: inward }, DT);
      expect(distance(state.clawd.pos, PADS[0])).toBeGreaterThan(1);
    }
  });
});
