import { describe, expect, it } from "vitest";
import { BugKind, BUG_SPECS, HEISENBUG_OBSERVE_RADIUS } from "../src/sim/bugs";
import {
  CASTLE_MAX_HP,
  chooseUpgrade,
  comboMultiplier,
  CONTEXT_MAX,
  createGame,
  ISLAND_RADIUS,
  isHeisenbugPhased,
  NO_INPUT,
  Phase,
  spawnBug,
  startGame,
  step,
  WAVE_INTRO_SECONDS,
  type GameState,
  type InputFrame,
} from "../src/sim/game";
import { createRng } from "../src/sim/rng";
import { applyUpgrade, BASE_STATS, offerUpgrades, UpgradeId } from "../src/sim/upgrades";
import { vec } from "../src/sim/vec";
import { planWave } from "../src/sim/waves";

const DT = 1 / 60;

function playingGame(): GameState {
  const state = createGame(42);
  startGame(state);
  step(state, NO_INPUT, WAVE_INTRO_SECONDS + 0.01);
  state.spawnQueue = [];
  state.events = [];
  return state;
}

function input(overrides: Partial<InputFrame>): InputFrame {
  return { ...NO_INPUT, ...overrides };
}

function run(state: GameState, seconds: number, frame: InputFrame = NO_INPUT): void {
  for (let t = 0; t < seconds; t += DT) step(state, frame, DT);
}

describe("game flow", () => {
  it("stays on the title screen until started", () => {
    const state = createGame(1);
    run(state, 1, input({ move: vec(1, 0) }));
    expect(state.phase).toBe(Phase.Title);
    expect(state.clawd.pos).toEqual(vec(0, 3.5));
  });

  it("starting shows the wave intro, then begins playing", () => {
    const state = createGame(1);
    startGame(state);
    expect(state.phase).toBe(Phase.WaveIntro);
    expect(state.wave).toBe(1);
    run(state, WAVE_INTRO_SECONDS + 0.05);
    expect(state.phase).toBe(Phase.Playing);
  });

  it("clearing every bug offers three upgrades, and choosing one starts the next wave", () => {
    const state = playingGame();
    step(state, NO_INPUT, DT);
    expect(state.phase).toBe(Phase.Upgrade);
    expect(state.upgradeChoices).toHaveLength(3);
    chooseUpgrade(state, state.upgradeChoices[0].id);
    expect(state.wave).toBe(2);
    expect(state.phase).toBe(Phase.WaveIntro);
  });

  it("refuses an upgrade that was not offered", () => {
    const state = playingGame();
    step(state, NO_INPUT, DT);
    const notOffered = Object.values(UpgradeId).find((id) => !state.upgradeChoices.some((u) => u.id === id))!;
    expect(() => chooseUpgrade(state, notOffered)).toThrow(/not offered/);
  });

  it("ends the game when the sandcastle runs out of HP", () => {
    const state = playingGame();
    state.castleHp = 1;
    spawnBug(state, BugKind.OffByOne, vec(0, -2.0));
    run(state, 1);
    expect(state.phase).toBe(Phase.GameOver);
    expect(state.events.some((e) => e.type === "game-over")).toBe(true);
  });
});

describe("Clawd movement", () => {
  it("cannot leave the island", () => {
    const state = playingGame();
    spawnBug(state, BugKind.OffByOne, vec(0, -16)); // keeps the wave alive
    run(state, 10, input({ move: vec(0, 1) }));
    expect(Math.hypot(state.clawd.pos.x, state.clawd.pos.z)).toBeLessThanOrEqual(ISLAND_RADIUS + 1e-9);
  });

  it("cannot walk into the sandcastle", () => {
    const state = playingGame();
    spawnBug(state, BugKind.OffByOne, vec(16, 0));
    run(state, 2, input({ move: vec(0, -1) }));
    expect(Math.hypot(state.clawd.pos.x, state.clawd.pos.z)).toBeGreaterThan(1.8);
  });

  it("dashing covers more ground than walking", () => {
    const walker = playingGame();
    const dasher = playingGame();
    for (const s of [walker, dasher]) {
      s.clawd.pos = vec(-10, 6);
      spawnBug(s, BugKind.OffByOne, vec(0, -16));
    }
    step(dasher, input({ move: vec(1, 0), dash: true }), DT);
    run(dasher, 0.3, input({ move: vec(1, 0) }));
    step(walker, input({ move: vec(1, 0) }), DT);
    run(walker, 0.3, input({ move: vec(1, 0) }));
    expect(dasher.clawd.pos.x).toBeGreaterThan(walker.clawd.pos.x + 1);
  });
});

describe("snapping", () => {
  it("kills a bug in reach and scores its points", () => {
    const state = playingGame();
    state.clawd.pos = vec(5, 5);
    const target = spawnBug(state, BugKind.OffByOne, vec(6, 5));
    spawnBug(state, BugKind.OffByOne, vec(0, -16));
    step(state, input({ snap: true }), DT);
    expect(state.bugs).not.toContain(target);
    expect(state.score).toBe(BUG_SPECS[BugKind.OffByOne].points);
    expect(state.tokens).toHaveLength(1);
  });

  it("does not reach a bug beyond the snap radius", () => {
    const state = playingGame();
    state.clawd.pos = vec(5, 5);
    spawnBug(state, BugKind.OffByOne, vec(5 + BASE_STATS.snapRadius + 1, 5));
    step(state, input({ snap: true }), DT);
    expect(state.bugs).toHaveLength(1);
  });

  it("respects the cooldown between snaps", () => {
    const state = playingGame();
    state.clawd.pos = vec(5, 5);
    spawnBug(state, BugKind.NullPointer, vec(6, 5));
    step(state, input({ snap: true }), DT);
    step(state, input({ snap: true }), DT);
    expect(state.bugs[0].hp).toBe(BUG_SPECS[BugKind.NullPointer].maxHp - 1);
  });

  it("popping a memory leak releases droplets", () => {
    const state = playingGame();
    state.clawd.pos = vec(5, 5);
    const leak = spawnBug(state, BugKind.MemoryLeak, vec(6, 5));
    leak.hp = 1;
    step(state, input({ snap: true }), DT);
    expect(state.bugs.map((b) => b.kind)).toEqual([BugKind.LeakDroplet, BugKind.LeakDroplet]);
  });

  it("chained kills build a combo multiplier", () => {
    expect(comboMultiplier(1)).toBe(1);
    expect(comboMultiplier(5)).toBe(2);
    expect(comboMultiplier(12)).toBe(3);
    const state = playingGame();
    state.clawd.pos = vec(5, 5);
    spawnBug(state, BugKind.OffByOne, vec(0, -16));
    for (let i = 0; i < 6; i++) {
      spawnBug(state, BugKind.OffByOne, vec(6, 5));
      step(state, input({ snap: true }), DT);
      run(state, BASE_STATS.snapCooldownSeconds);
    }
    expect(state.combo).toBe(6);
    expect(state.score).toBe(10 * 4 + 20 * 2);
  });
});

describe("bugs", () => {
  it("walk to the sandcastle and damage it", () => {
    const state = playingGame();
    state.clawd.pos = vec(10, 10);
    spawnBug(state, BugKind.OffByOne, vec(-6, 0));
    run(state, 6);
    expect(state.castleHp).toBe(CASTLE_MAX_HP - BUG_SPECS[BugKind.OffByOne].castleDamage);
    expect(state.bugs).toHaveLength(0);
  });

  it("are blocked by Clawd standing in their path", () => {
    const state = playingGame();
    state.clawd.pos = vec(-4, 0);
    spawnBug(state, BugKind.OffByOne, vec(-8, 0));
    run(state, 6);
    expect(state.castleHp).toBe(CASTLE_MAX_HP);
  });

  it("the Heisenbug only phases out while observed", () => {
    const state = playingGame();
    const boss = spawnBug(state, BugKind.Heisenbug, vec(0, 8));
    boss.age = 2.0;
    expect(isHeisenbugPhased(boss, vec(0, 8 + HEISENBUG_OBSERVE_RADIUS + 1))).toBe(false);
    expect(isHeisenbugPhased(boss, vec(0, 9))).toBe(true);
    boss.age = 0.5;
    expect(isHeisenbugPhased(boss, vec(0, 9))).toBe(false);
  });

  it("a phased Heisenbug cannot be snapped", () => {
    const state = playingGame();
    state.clawd.pos = vec(0, 9);
    const boss = spawnBug(state, BugKind.Heisenbug, vec(0, 10));
    boss.age = 2.0;
    step(state, input({ snap: true }), DT);
    expect(boss.hp).toBe(BUG_SPECS[BugKind.Heisenbug].maxHp);
  });
});

describe("tokens and ultrathink", () => {
  it("collecting tokens fills the context meter", () => {
    const state = playingGame();
    state.clawd.pos = vec(5, 5);
    spawnBug(state, BugKind.OffByOne, vec(16, 0));
    state.tokens.push({ id: 999, pos: vec(5.3, 5), age: 0 });
    step(state, NO_INPUT, DT);
    expect(state.tokens).toHaveLength(0);
    expect(state.context).toBeGreaterThan(0);
  });

  it("ultrathink needs a full context window and damages every bug nearby", () => {
    const state = playingGame();
    state.clawd.pos = vec(5, 5);
    spawnBug(state, BugKind.NullPointer, vec(9, 5));
    spawnBug(state, BugKind.NullPointer, vec(5, 9));
    const outOfRange = spawnBug(state, BugKind.OffByOne, vec(0, -16));
    step(state, input({ ultrathink: true }), DT);
    expect(state.bugs).toHaveLength(3);
    state.context = CONTEXT_MAX;
    step(state, input({ ultrathink: true }), DT);
    expect(state.bugs).toEqual([outOfRange]);
    expect(state.context).toBe(0);
  });

  it("clearing a wave collects the tokens left lying around", () => {
    const state = playingGame();
    state.tokens.push({ id: 999, pos: vec(-9, -9), age: 0 });
    step(state, NO_INPUT, DT);
    expect(state.phase).toBe(Phase.Upgrade);
    expect(state.context).toBeGreaterThan(0);
  });
});

describe("waves and upgrades", () => {
  it("later waves are bigger and faster, with a boss every fifth wave", () => {
    const rng = createRng(7);
    const w1 = planWave(1, rng);
    const w5 = planWave(5, rng);
    expect(w5.spawns.length).toBeGreaterThan(w1.spawns.length);
    expect(w5.spawnIntervalSeconds).toBeLessThan(w1.spawnIntervalSeconds);
    expect(w1.spawns).not.toContain(BugKind.Heisenbug);
    expect(w5.spawns).toContain(BugKind.Heisenbug);
  });

  it("wave one only has the simplest bugs", () => {
    expect(new Set(planWave(1, createRng(3)).spawns)).toEqual(new Set([BugKind.OffByOne]));
  });

  it("does not offer a castle repair at full HP", () => {
    for (let seed = 0; seed < 50; seed++) {
      const offered = offerUpgrades(BASE_STATS, CASTLE_MAX_HP, CASTLE_MAX_HP, createRng(seed));
      expect(offered.map((u) => u.id)).not.toContain(UpgradeId.Patch);
    }
  });

  it("still offers an upgrade once every stat is maxed out", () => {
    let stats = BASE_STATS;
    for (let i = 0; i < 40; i++) {
      for (const id of Object.values(UpgradeId)) stats = applyUpgrade(stats, id);
    }
    const offered = offerUpgrades(stats, CASTLE_MAX_HP, CASTLE_MAX_HP, createRng(1));
    expect(offered.map((u) => u.id)).toEqual([UpgradeId.FreshContext]);
  });

  it("hotfix repairs the castle without exceeding max HP", () => {
    const state = playingGame();
    state.castleHp = CASTLE_MAX_HP - 2;
    state.phase = Phase.Upgrade;
    state.upgradeChoices = offerUpgrades(state.stats, 0, CASTLE_MAX_HP, createRng(1), 7);
    chooseUpgrade(state, UpgradeId.Patch);
    expect(state.castleHp).toBe(CASTLE_MAX_HP);
  });

  it("tidal dash squashes bugs Clawd dashes through", () => {
    const state = playingGame();
    state.stats = { ...state.stats, dashDamages: true };
    state.clawd.pos = vec(-8, 6);
    spawnBug(state, BugKind.OffByOne, vec(-6, 6));
    spawnBug(state, BugKind.OffByOne, vec(0, -16));
    step(state, input({ move: vec(1, 0), dash: true }), DT);
    run(state, 0.25, input({ move: vec(1, 0) }));
    expect(state.bugsSquashed).toBe(1);
  });
});
