import { describe, expect, it } from "vitest";
import { BUG_SPECS, BugKind } from "../src/sim/bugs";
import { comboMultiplier, CONTEXT_MAX } from "../src/sim/combat";
import { Difficulty } from "../src/sim/difficulty";
import { callWaveEarly, chooseUpgrade, continueEndless, createGame, rerollUpgrades, SKIP_TOKENS, shellReward, skipUpgrade, startGame, step, PREP_SECONDS } from "../src/sim/game";
import { CASTLE_RADIUS, ISLAND_RADIUS } from "../src/sim/layout";
import { ModelId } from "../src/sim/models";
import { NO_PERKS, PerkId } from "../src/sim/perks";
import { defaultRun, NO_INPUT, Phase } from "../src/sim/state";
import { UpgradeId } from "../src/sim/upgrades";
import { length, vec } from "../src/sim/vec";
import { FINAL_WAVE } from "../src/sim/waves";
import { busyBeach, DT, emptyBeach, input, placeBug, run } from "./helpers";

describe("game flow", () => {
  it("stays on the title screen until started", () => {
    const state = createGame(defaultRun(1));
    run(state, 1, input({ move: vec(1, 0) }));
    expect(state.phase).toBe(Phase.Title);
    expect(state.clawd.pos).toEqual(vec(0, 3.5));
  });

  it("starting gives time to prepare, then begins playing", () => {
    const state = createGame(defaultRun(1));
    startGame(state);
    expect(state.phase).toBe(Phase.Prep);
    run(state, PREP_SECONDS + 0.05);
    expect(state.phase).toBe(Phase.Playing);
  });

  it("cannot be started twice", () => {
    const state = createGame(defaultRun(1));
    startGame(state);
    expect(() => startGame(state)).toThrow(/expected phase title/);
  });

  it("the same seed gives the same first wave", () => {
    const spawned = [1, 2].map(() => {
      const state = createGame(defaultRun(77));
      startGame(state);
      callWaveEarly(state);
      run(state, 6);
      return state.bugs.map((b) => [b.kind, b.pos]);
    });
    expect(spawned[0].length).toBeGreaterThan(0);
    expect(spawned[0]).toEqual(spawned[1]);
  });

  it("clearing every bug offers three upgrades, and choosing one starts the next wave", () => {
    const state = emptyBeach();
    step(state, NO_INPUT, DT);
    expect(state.phase).toBe(Phase.Upgrade);
    expect(state.upgradeChoices).toHaveLength(3);
    chooseUpgrade(state, state.upgradeChoices[0].id);
    expect(state.wave).toBe(2);
    expect(state.phase).toBe(Phase.Prep);
  });

  it("refuses an upgrade that was not offered", () => {
    const state = emptyBeach();
    step(state, NO_INPUT, DT);
    expect(() => chooseUpgrade(state, UpgradeId.AgentSwarm)).toThrow(/not offered/);
  });

  it("rerolls are limited", () => {
    const state = emptyBeach();
    step(state, NO_INPUT, DT);
    rerollUpgrades(state);
    expect(state.rerollsLeft).toBe(0);
    const choices = state.upgradeChoices;
    rerollUpgrades(state);
    expect(state.upgradeChoices).toBe(choices);
  });

  it("ends the game when the sandcastle runs out of HP", () => {
    const state = busyBeach();
    state.castleHp = 1;
    placeBug(state, BugKind.OffByOne, 0, -2.2);
    run(state, 1);
    expect(state.phase).toBe(Phase.GameOver);
    expect(state.events.filter((e) => e.type === "game-over")).toHaveLength(1);
  });

  it("clearing the final wave is a victory that can continue into endless mode", () => {
    const state = emptyBeach();
    state.wave = FINAL_WAVE;
    step(state, NO_INPUT, DT);
    expect(state.phase).toBe(Phase.Victory);
    continueEndless(state);
    chooseUpgrade(state, state.upgradeChoices[0].id);
    expect(state.wave).toBe(FINAL_WAVE + 1);
  });

  it("clearing a wave collects the tokens left lying around", () => {
    const state = emptyBeach();
    state.tokens.push({ id: 999, pos: vec(-9, -9), age: 0 });
    step(state, NO_INPUT, DT);
    expect(state.context).toBeGreaterThan(0);
    expect(state.tokensCollected).toBe(1);
  });

  it("a leftover Feature does not hold up the end of a wave", () => {
    const state = emptyBeach();
    placeBug(state, BugKind.Feature, -8, 0);
    step(state, NO_INPUT, DT);
    expect(state.phase).toBe(Phase.Upgrade);
  });

  it("calling a wave early pays tokens; waiting it out does not", () => {
    const [hasty, patient] = [1, 1].map(() => createGame(defaultRun(1)));
    startGame(hasty);
    startGame(patient);
    const tokens = hasty.bank;
    callWaveEarly(hasty);
    run(patient, PREP_SECONDS + 0.05);
    expect(hasty.phase).toBe(Phase.Playing);
    expect(hasty.bank).toBeGreaterThan(tokens);
    expect(patient.bank).toBe(tokens);
    expect(() => callWaveEarly(hasty)).toThrow(/expected phase prep/);
  });

  it("turning down the upgrade cards pays tokens", () => {
    const state = emptyBeach();
    step(state, NO_INPUT, DT);
    const tokens = state.bank;
    skipUpgrade(state);
    expect(state.bank).toBe(tokens + SKIP_TOKENS);
    expect(state.wave).toBe(2);
  });

  it("repairing the castle does not make a damaged wave flawless", () => {
    const state = busyBeach();
    placeBug(state, BugKind.OffByOne, 0, -2.2);
    run(state, 1);
    state.castleHp = state.castleMaxHp;
    state.spawnQueue = [];
    step(state, NO_INPUT, DT);
    expect(state.events).toContainEqual({ type: "wave-cleared", wave: 1, isFlawless: false });
  });

  it("harder difficulties pay more shells for the same run", () => {
    const [chill, hard] = [Difficulty.Chill, Difficulty.Hard].map((difficulty) => {
      const state = createGame({ ...defaultRun(1), difficulty });
      state.tokensCollected = 100;
      state.wave = 8;
      return shellReward(state);
    });
    expect(hard).toBeGreaterThan(chill);
  });

  it("perks carry into a new run", () => {
    const plain = createGame(defaultRun(1));
    const perked = createGame({ ...defaultRun(1), perks: { ...NO_PERKS, [PerkId.Foundations]: 2, [PerkId.Intern]: 1, [PerkId.LegDay]: 1 } });
    expect(perked.castleHp).toBe(plain.castleHp + 6);
    expect(perked.stats.subagentCount).toBe(1);
    expect(perked.stats.moveSpeed).toBeGreaterThan(plain.stats.moveSpeed);
  });
});

describe("Clawd movement", () => {
  it("cannot leave the island", () => {
    const state = busyBeach();
    run(state, 5, input({ move: vec(0, 1) }));
    expect(length(state.clawd.pos)).toBeCloseTo(ISLAND_RADIUS);
  });

  it("cannot walk into the sandcastle", () => {
    const state = busyBeach();
    state.clawd.pos = vec(0, 5);
    run(state, 2, input({ move: vec(0, -1) }));
    expect(length(state.clawd.pos)).toBeGreaterThan(CASTLE_RADIUS);
  });

  it("dashing covers more ground than walking", () => {
    const distances = [true, false].map((dash) => {
      const state = busyBeach();
      state.clawd.pos = vec(-10, 6);
      step(state, input({ move: vec(1, 0), dash }), DT);
      run(state, 0.3, input({ move: vec(1, 0) }));
      return state.clawd.pos.x;
    });
    expect(distances[0]).toBeGreaterThan(distances[1] + 1);
  });
});

describe("snapping", () => {
  it("kills a bug in reach, scores it and drops a token", () => {
    const state = busyBeach();
    placeBug(state, BugKind.OffByOne, 6, 5);
    step(state, input({ snap: true }), DT);
    expect(state.bugs).toHaveLength(0);
    expect(state.score).toBe(BUG_SPECS[BugKind.OffByOne].points);
    expect(state.tokens).toHaveLength(1);
  });

  it("does not reach a bug beyond the snap radius", () => {
    const state = busyBeach();
    placeBug(state, BugKind.OffByOne, 5 + state.stats.snapRadius + 1, 5);
    step(state, input({ snap: true }), DT);
    expect(state.bugs).toHaveLength(1);
  });

  it("respects the cooldown between snaps", () => {
    const state = busyBeach();
    const beetle = placeBug(state, BugKind.NullPointer, 6, 5);
    step(state, input({ snap: true }), DT);
    step(state, input({ snap: true }), DT);
    expect(beetle.hp).toBe(beetle.maxHp - 1);
  });

  it("chained kills build a combo that multiplies points", () => {
    expect([1, 4, 5, 12].map(comboMultiplier)).toEqual([1, 1, 2, 3]);
    const state = busyBeach();
    for (let i = 0; i < 6; i++) {
      placeBug(state, BugKind.OffByOne, 6, 5);
      step(state, input({ snap: true }), DT);
      run(state, state.stats.snapCooldownSeconds);
    }
    expect(state.combo).toBe(6);
    expect(state.score).toBe(10 * 4 + 20 * 2);
  });

  it("a combo survives the preparation between waves", () => {
    const state = createGame(defaultRun(1));
    startGame(state);
    state.combo = 7;
    state.comboTimer = 1;
    run(state, PREP_SECONDS - 1);
    expect(state.combo).toBe(7);
  });

  it("a combo lapses after a pause", () => {
    const state = busyBeach();
    placeBug(state, BugKind.OffByOne, 6, 5);
    step(state, input({ snap: true }), DT);
    run(state, 3);
    expect(state.combo).toBe(0);
    expect(state.bestCombo).toBe(1);
  });
});

describe("models", () => {
  it("each Clawd starts differently", () => {
    const [haiku, sonnet, opus, fable, mythos] = Object.values(ModelId).map((model) => createGame({ ...defaultRun(1), model }));
    expect(haiku.stats.moveSpeed).toBeGreaterThan(sonnet.stats.moveSpeed);
    expect(opus.stats.snapDamage).toBeGreaterThan(sonnet.stats.snapDamage);
    expect(sonnet.bank).toBeGreaterThan(opus.bank);
    expect([opus.levels[UpgradeId.LongContext], fable.levels[UpgradeId.Subagents], mythos.levels[UpgradeId.Linter]]).toEqual([1, 1, 1]);
  });
});

describe("ultrathink", () => {
  it("does nothing until the context window is full, then hits every bug nearby", () => {
    const state = busyBeach();
    const near = placeBug(state, BugKind.NullPointer, 9, 5);
    const far = placeBug(state, BugKind.NullPointer, -9, -9);
    step(state, input({ ultrathink: true }), DT);
    expect(near.hp).toBe(near.maxHp);
    state.context = CONTEXT_MAX;
    step(state, input({ ultrathink: true }), DT);
    expect(state.bugs).toEqual([far]);
    expect(state.context).toBe(0);
  });
});
