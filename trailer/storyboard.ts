import { ACT_SCORES, BOSS_SCORE, type Score } from "../src/audio/scores";
import { BugKind } from "../src/sim/bugs";
import { telegraphSlam } from "../src/sim/hazards";
import { PADS } from "../src/sim/layout";
import { ModelId } from "../src/sim/models";
import { QuestKind, startQuest } from "../src/sim/quests";
import { NO_INPUT } from "../src/sim/state";
import { TowerKind, TOWERS } from "../src/sim/towers";
import { UpgradeId } from "../src/sim/upgrades";
import { vec } from "../src/sim/vec";
import { mix, progress, smooth } from "./ease";
import type { Scene, Shot } from "./film";
import { bossPlate, branch, breakingChange, caption, contextMeter, flash, headline, mergePatches, modelPlates, shade, sweep, terminal, titleCard, typed, type Colour, type Graphic } from "./graphics";
import type { Passage } from "./music";
import { Act, addBug, addCrowd, addTower, buildTower, dolly, hunt, orbit, setBeach, strikes, trail, ultrathink, walkTo } from "./staging";

/*
 * The whole edit. Lengths and times are in beats: two a second, four to a bar.
 * Shots run back to back, so changing a length moves everything after it; keep the total on a bar line
 * and the ARRANGEMENT at the bottom the same length, or the film refuses to run.
 */

const SWARM = [BugKind.OffByOne, BugKind.OffByOne, BugKind.RaceCondition, BugKind.MemoryLeak, BugKind.OffByOne, BugKind.ForkBomb] as const;

/* ---- 1. It was a quiet day --------------------------------------------- */

const quiet: Shot = {
  id: "quiet",
  beats: 8,
  scene: {
    isSilent: true,
    setUp: (state) => setBeach(state, { clawd: vec(1.6, 4.2) }),
    camera: dolly(
      { position: [-15, 1.6, 24], target: [0, 2.6, 0], fov: 40 },
      { position: [-6, 2.1, 15.5], target: [0.6, 1.9, 0], fov: 38 },
    ),
  },
  graphics: [
    typed("Friday, 4:59 pm", 1, { place: "top-left", charsPerBeat: 12 }),
    // Nothing may thump yet.
    { ...headline([{ text: "main", at: 4, colour: "clawd" }, { text: "is quiet.", at: 4.5 }], { size: 0.8, until: 8 }), cues: [] },
  ],
};

const push: Shot = {
  id: "push",
  beats: 5,
  scene: { isSilent: true, setUp: (state) => setBeach(state), camera: orbit({ radius: 20, height: 9, from: 90, to: 90 }) },
  graphics: [
    terminal([
      { at: 0.1, command: "git push --force" },
      { at: 2.5, reply: "tests: skipped", tone: "gold" },
      { at: 3, reply: "review: skipped", tone: "gold" },
      { at: 3.5, reply: "✓ live in production", tone: "danger" },
    ], 9),
  ],
};

const firstBug: Shot = {
  id: "first-bug",
  beats: 3,
  scene: {
    isSilent: true,
    setUp(state) {
      setBeach(state, { clawd: vec(1.5, 3.4) });
      addBug(state, BugKind.OffByOne, vec(-8.6, 13.1));
    },
    camera: ({ progress: t, state }) => {
      const { x, z } = state.bugs[0].pos;
      return { position: [x + mix(3.4, 1.7, t), mix(1, 0.6, t), z - mix(4, 2.2, t)], target: [x, 0.35, z], fov: 38 };
    },
  },
  graphics: [headline([{ text: "Uh oh.", at: 1.5 }], { place: "bottom-left", size: 0.9 })],
  cues: [{ at: 0, play: ({ foley }) => foley.heartbeat() }, { at: 1, play: ({ foley }) => foley.heartbeat() }, { at: 0, play: ({ foley }) => foley.riser(3) }],
};

/* ---- 2. The drop ------------------------------------------------------- */

const horde: Shot = {
  id: "horde",
  beats: 8,
  scene: {
    warmUpSeconds: 1.6,
    setUp(state) {
      setBeach(state, { act: Act.Sunset });
      addCrowd(state, { kinds: SWARM, count: 190, reach: [12, 25] });
    },
    camera: ({ progress: t }) => {
      const angle = mix(0.5, -0.35, t);
      const radius = mix(15, 21, smooth(t));
      return { position: [Math.sin(angle) * radius, mix(6, 15, smooth(t)), Math.cos(angle) * radius], target: [0, 0.4, 0], fov: 46 };
    },
  },
  graphics: [
    flash(0),
    headline([{ text: "Bugs", at: 0, colour: "danger" }, { text: "are crawling", at: 1 }, { text: "out of the sea", at: 2, isBreak: true }], { until: 5 }),
    headline([{ text: "toward", at: 5 }, { text: "main.", at: 6, colour: "clawd" }]),
  ],
  cues: [{ at: 0, play: ({ foley }) => foley.impact() }],
};

const hero: Shot = {
  id: "hero",
  beats: 4,
  scene: {
    setUp: (state) => setBeach(state, { clawd: vec(0, 6) }),
    act: ({ beat }) => ({ ...NO_INPUT, snap: [1, 2, 3, 3.5].some((at) => strikes(beat, at)) }),
    camera: dolly({ position: [-3, 0.5, 10.5], target: [0, 1.3, 6], fov: 38 }, { position: [-1.7, 0.7, 9.6], target: [0, 1.25, 6], fov: 34 }),
  },
  graphics: [headline([{ text: "One", at: 0 }, { text: "crab.", at: 0.5, colour: "gold" }], { place: "top-left", size: 0.9 })],
};

const title: Shot = {
  id: "title",
  beats: 8,
  scene: {
    setUp: (state) => setBeach(state, { clawd: vec(0, 5.5) }),
    act: ({ beat }) => ({ ...NO_INPUT, snap: [5, 6, 7, 7.5].some((at) => strikes(beat, at)) }),
    camera: dolly({ position: [3, 2.6, 15], target: [0, 2.9, 3], fov: 42 }, { position: [-2.4, 2.2, 13], target: [0, 2.7, 3], fov: 42 }),
  },
  graphics: [titleCard(0, 4), sweep(8)],
};

/* ---- 3. What a crab can do --------------------------------------------- */

const verb = (commit: string, word: string, line: string, colour: Colour = "cream"): Graphic[] => [
  typed(commit, 0, { place: "top-left" }),
  headline([{ text: word, at: 0, colour }], { size: 1.35 }),
  caption(line, 1),
];

const snap: Shot = {
  id: "snap",
  beats: 8,
  scene: {
    warmUpSeconds: 0.7,
    setUp(state) {
      setBeach(state, { clawd: vec(1, 6), levels: { [UpgradeId.BiggerClaws]: 3, [UpgradeId.QuickSnap]: 2, [UpgradeId.DoubleSnip]: 2 } });
      addCrowd(state, { kinds: SWARM, count: 110, reach: [2.5, 9], around: vec(1, 6) });
    },
    act: (moment) => hunt(moment),
    camera: trail([-2.2, 3.4, 6.4]),
  },
  graphics: [...verb("feat(claws): close them", "Snap.", "Two claws. No meetings."), sweep(0)],
};

const dash: Shot = {
  id: "dash",
  beats: 8,
  scene: {
    warmUpSeconds: 0.5,
    setUp(state) {
      setBeach(state, { clawd: vec(-7, 6), levels: { [UpgradeId.TidalDash]: 3, [UpgradeId.Riptide]: 1, [UpgradeId.Scuttle]: 2, [UpgradeId.BiggerClaws]: 1 } });
      addCrowd(state, { kinds: SWARM, count: 170, bearing: 85, spread: 200, reach: [3.5, 9.5] });
    },
    act: (moment) => hunt(moment, { isDashing: true }),
    camera: trail([1.5, 5, 8.6]),
  },
  graphics: verb("perf(legs): go sideways", "Dash.", "Straight through the backlog.", "sea"),
};

const BLAST_AT = 8;
const think: Shot = {
  id: "ultrathink",
  beats: 12,
  scene: {
    setUp(state) {
      setBeach(state, { clawd: vec(0, 5), levels: { [UpgradeId.LongContext]: 3 } });
      addCrowd(state, { kinds: SWARM, count: 210, reach: [5.4, 13], around: vec(0, 5) });
    },
    act: ({ beat, state }) => (strikes(beat, BLAST_AT) ? ultrathink(state) : NO_INPUT),
    speed: (beat) => (beat < BLAST_AT ? 0.4 : beat < BLAST_AT + 2.5 ? 0.3 : 0.9),
    camera({ beat }) {
      if (beat < BLAST_AT) {
        const t = smooth(beat / BLAST_AT);
        return { position: [mix(4, 0.4, t), mix(6.5, 1.5, t), mix(15, 9, t)], target: [0, mix(0.8, 1.1, t), 5], fov: mix(44, 34, t) };
      }
      const t = progress(beat, BLAST_AT, 4, (x) => 1 - (1 - x) ** 3);
      return { position: [mix(0.4, -5, t), mix(5, 10, t), mix(14, 19, t)], target: [0, 0.6, 4], fov: 46 };
    },
  },
  graphics: [
    typed("chore: read the entire codebase", 0.2, { place: "top-left", until: BLAST_AT }),
    contextMeter(1, BLAST_AT),
    flash(BLAST_AT, "think", 2),
    headline([{ text: "Ultrathink.", at: BLAST_AT }], { size: 1.35 }),
  ],
  cues: [{ at: BLAST_AT, play: ({ foley }) => foley.impact() }],
};

/* ---- 4. What a crab can build ------------------------------------------ */

const PAD_ORDER = [1, 0, 2, 5, 3, 4] as const;
const KIND_ORDER = [TowerKind.UnitTest, TowerKind.GarbageCollector, TowerKind.RateLimiter, TowerKind.Observability, TowerKind.GarbageCollector, TowerKind.UnitTest] as const;

const pads: Shot = {
  id: "pads",
  beats: 8,
  scene: {
    setUp: (state) => setBeach(state, { act: Act.Midnight, clawd: vec(2.6, 2.6) }),
    act({ beat, state }) {
      PAD_ORDER.forEach((pad, i) => {
        if (strikes(beat, 4 + i * 0.5)) buildTower(state, pad, KIND_ORDER[i]);
      });
      return NO_INPUT;
    },
    camera: orbit({ radius: 12.5, height: 13, from: 60, to: 105, lookAt: [0, 0, 1.4] }),
  },
  graphics: [branch("towers", "gold", 3), headline([{ text: "Now", at: 5 }, { text: "build.", at: 6, colour: "gold" }])],
};

/** Films one pad, looking out to sea past it, as bugs come up the beach. */
function towerShot(kind: TowerKind, setUp: Scene["setUp"], act?: Scene["act"]): Shot {
  const { displayName, description } = TOWERS[kind];
  return {
    id: kind,
    beats: 4,
    scene: {
      warmUpSeconds: 0.9,
      setUp(state) {
        setBeach(state, { act: Act.Midnight, clawd: vec(1.6, 2.6) });
        addTower(state, 5, kind);
        setUp(state);
      },
      act,
      camera: dolly(
        { position: [9.4, 2.5, 2.6], target: [4.3, 1.1, -5.2], fov: 42 },
        { position: [8.2, 2.1, 1.8], target: [4.5, 1.2, -5.2], fov: 39 },
      ),
    },
    graphics: [headline([{ text: displayName, at: 0, colour: "gold" }], { size: 0.92 }), caption(description, 0.4)],
  };
}

const unitTest = towerShot(TowerKind.UnitTest, (state) => {
  state.stats.towerSpeedMultiplier = 2.6;
  state.stats.towerTargets = 2;
  addCrowd(state, { kinds: SWARM, count: 40, bearing: 300, spread: 50, reach: [7.5, 14], hp: 3 });
});
const rateLimiter = towerShot(TowerKind.RateLimiter, (state) => {
  addCrowd(state, { kinds: [BugKind.RaceCondition, BugKind.NullPointer, BugKind.OffByOne], count: 46, bearing: 303, spread: 62, reach: [7, 14], hp: 3 });
});
const garbageCollector = towerShot(TowerKind.GarbageCollector, (state) => {
  state.stats.towerSpeedMultiplier = 2;
  addTower(state, 0, TowerKind.GarbageCollector, 3, 0.4);
  addTower(state, 4, TowerKind.GarbageCollector, 3, 0.8);
  addCrowd(state, { kinds: SWARM, count: 60, bearing: 302, spread: 50, reach: [7.5, 13], hp: 5 });
});
const observability = towerShot(TowerKind.Observability, (state) => {
  addTower(state, 4, TowerKind.UnitTest, 3);
  addCrowd(state, { kinds: [BugKind.ZeroDay], count: 14, bearing: 302, spread: 46, reach: [11, 15], hp: 12 });
  addBug(state, BugKind.Heisenbug, vec(5.8, -8.6), 60);
});

const defence: Shot = {
  id: "defence",
  beats: 8,
  scene: {
    warmUpSeconds: 1.2,
    setUp(state) {
      setBeach(state, { act: Act.Aurora, clawd: vec(0, 4), levels: { [UpgradeId.DevOps]: 3, [UpgradeId.Autoscaling]: 1, [UpgradeId.Firewall]: 2, [UpgradeId.BiggerClaws]: 2 } });
      PAD_ORDER.forEach((pad, i) => addTower(state, pad, KIND_ORDER[i]));
      addCrowd(state, { kinds: SWARM, count: 150, reach: [6, 17], hp: 3 });
    },
    act: (moment) => hunt(moment),
    camera: orbit({ radius: 17, height: 7, from: 35, to: 100, fov: 44 }),
  },
  graphics: [headline([{ text: "Six pads.", at: 0 }, { text: "Your", at: 4, isBreak: true }, { text: "call.", at: 4.5, colour: "gold" }])],
};

/* ---- 5. A breather ----------------------------------------------------- */

/** Toward the setting sun. */
const SEAWARD = (250 * Math.PI) / 180;
const hatchling: Shot = {
  id: "hatchling",
  beats: 12,
  scene: {
    setUp(state) {
      setBeach(state, { clawd: vec(-0.6, -3.4) });
      startQuest(state, QuestKind.Hatchling, SEAWARD);
      if (state.quest?.kind === QuestKind.Hatchling) state.quest.turtle = vec(Math.cos(SEAWARD) * 4.6, Math.sin(SEAWARD) * 4.6);
      state.events = [];
    },
    act({ state }) {
      const { quest } = state;
      if (quest?.kind !== QuestKind.Hatchling) return NO_INPUT;
      return walkTo(state, vec(quest.turtle.x + 1.7, quest.turtle.z + 0.5), 0.3);
    },
    camera: ({ focus, progress: t }) => ({
      position: [focus.x - mix(3.4, 1.5, t), mix(1.5, 2, t), focus.z + mix(5, 6.4, t)],
      target: [focus.x - 0.7, mix(1, 1.4, t), focus.z - 1.5],
      fov: 40,
    }),
  },
  graphics: [
    typed("good first issue", 1, { place: "top-left", charsPerBeat: 14 }),
    caption("Or stop for a minute, and walk", 2, { size: 1.5, until: 6 }),
    caption("a release candidate to the sea.", 6, { size: 1.5 }),
  ],
};

/* ---- 6. Patches -------------------------------------------------------- */

const patches: Shot = {
  id: "patches",
  beats: 8,
  scene: { isSilent: true, setUp: (state) => setBeach(state), camera: orbit({ radius: 20, height: 9, from: 90, to: 90 }) },
  graphics: [mergePatches(UpgradeId.Linter, UpgradeId.DoubleSnip, 4), sweep(8, ["clawd", "gold"])],
};

const chain: Shot = {
  id: "chain",
  beats: 8,
  scene: {
    warmUpSeconds: 0.8,
    setUp(state) {
      setBeach(state, {
        act: Act.Aurora, clawd: vec(0, 6),
        levels: { [UpgradeId.Linter]: 3, [UpgradeId.DoubleSnip]: 2, [UpgradeId.ChainOfThought]: 1, [UpgradeId.BiggerClaws]: 3, [UpgradeId.QuickSnap]: 3, [UpgradeId.Subagents]: 3, [UpgradeId.AgentSwarm]: 1 },
      });
      state.stats.critChance = 0.6;
      addCrowd(state, { kinds: SWARM, count: 190, reach: [3, 12], around: vec(0, 4), hp: 3 });
    },
    act: (moment) => hunt(moment),
    camera: trail([2.4, 5.2, 8.6], 44),
  },
  graphics: [headline([{ text: "Two patches.", at: 0 }, { text: "One", at: 2, isBreak: true }, { text: "evolution.", at: 2.5, colour: "gold" }]), sweep(0, ["clawd", "gold"])],
};

/* ---- 7. Breaking change ------------------------------------------------ */

const breaking: Shot = {
  id: "breaking",
  beats: 4,
  scene: {
    isSilent: true,
    setUp: (state) => setBeach(state, { act: Act.Storm, clawd: vec(0, 5) }),
    camera: dolly({ position: [0, 1.4, 14], target: [0, 2.4, 0], fov: 46 }, { position: [0, 1.2, 12.5], target: [0, 2.4, 0], fov: 46 }),
  },
  graphics: [breakingChange()],
  cues: [{ at: 0, play: ({ sound }) => sound.bossWarning() }],
};

/** Looks up at a boss as it comes ashore. */
const bossShot = (kind: BugKind, beats: number, setUp: Scene["setUp"], camera: Scene["camera"]): Shot => ({
  id: kind,
  beats,
  scene: {
    warmUpSeconds: 0.5,
    setUp(state) {
      setBeach(state, { act: Act.Storm, clawd: vec(1.2, 4) });
      setUp(state);
    },
    camera,
  },
  graphics: [flash(0, "danger", 0.7), bossPlate(kind)],
  cues: [{ at: 0, play: ({ foley }) => foley.impact() }],
});

const heisenbug = bossShot(BugKind.Heisenbug, 4, (state) => {
  addBug(state, BugKind.Heisenbug, vec(5.6, -7.4), 60).age = 0.9;
  // Out of the picture, but near enough to be observing it.
  state.clawd.pos = vec(8.4, -3.9);
  addCrowd(state, { kinds: [BugKind.RaceCondition], count: 10, bearing: 305, spread: 40, reach: [11, 14] });
}, dolly({ position: [2, 0.7, -3.2], target: [5.2, 1.2, -7], fov: 46 }, { position: [2.6, 0.7, -3.2], target: [5, 1.2, -6.4], fov: 40 }));

const monolith = bossShot(BugKind.Monolith, 4, (state) => {
  addBug(state, BugKind.Monolith, vec(4.6, -8.2), 200).abilityTimer = 1.6;
  addCrowd(state, { kinds: [BugKind.OffByOne], count: 12, bearing: 304, spread: 44, reach: [9.5, 14] });
}, dolly({ position: [1.6, 0.5, -2.6], target: [4.6, 2, -8], fov: 50 }, { position: [2.2, 0.5, -3], target: [4.4, 2, -8], fov: 44 }));

const infiniteLoop = bossShot(BugKind.InfiniteLoop, 4, (state) => {
  addBug(state, BugKind.InfiniteLoop, vec(-7, 2.5), 200);
}, ({ state, progress: t }) => {
  const { x, z } = state.bugs[0].pos;
  return { position: [mix(1, -1, t), 4.2, 13], target: [x * 0.7, 0.8, z * 0.7], fov: 46 };
});

const SLAM_CALLED_AT = 4.8;
const spaghetti: Shot = {
  id: "spaghetti-code",
  beats: 8,
  scene: {
    warmUpSeconds: 0.4,
    setUp(state) {
      setBeach(state, { act: Act.Storm, clawd: vec(2.4, 7.2) });
      addBug(state, BugKind.SpaghettiCode, vec(-3.4, 4.4), 400).isEnraged = true;
      addTower(state, 0, TowerKind.UnitTest);
      addTower(state, 1, TowerKind.GarbageCollector);
      addCrowd(state, { kinds: SWARM, count: 24, bearing: 180, spread: 90, reach: [9, 14] });
    },
    act({ beat, state }) {
      const { clawd, bugs } = state;
      for (const bug of bugs) if (bug.kind === BugKind.SpaghettiCode) bug.abilityTimer = 0;
      if (strikes(beat, 0.8)) telegraphSlam(state, clawd.pos, 1.9);
      if (strikes(beat, SLAM_CALLED_AT)) for (const pos of [clawd.pos, PADS[0], PADS[1]]) telegraphSlam(state, pos, 2.2);
      if (beat > 2.4 && beat < 2.9) return { ...NO_INPUT, move: vec(1, -0.1), dash: true };
      return beat > 3 && beat < 4.4 ? { ...NO_INPUT, move: vec(-0.7, 0.35), snap: true } : NO_INPUT;
    },
    camera: ({ progress: t }) => ({ position: [mix(3.4, 1.6, t), mix(1.4, 3.6, t), mix(13.6, 14.6, t)], target: [mix(-0.6, 2, t), 1.2, 5.4], fov: mix(44, 42, t) }),
  },
  graphics: [flash(0, "danger", 0.7), bossPlate(BugKind.SpaghettiCode), shade(7.4, 8, 1)],
  cues: [{ at: 0, play: ({ foley }) => foley.impact() }, { at: 5, play: ({ foley }) => foley.riser(2) }],
};

/* ---- 8. Who is playing ------------------------------------------------- */

const LADDER = Object.values(ModelId);
const BEATS_EACH = 2;
const models: Shot = {
  id: "models",
  beats: LADDER.length * BEATS_EACH + 2,
  scene: {
    setUp: (state) => setBeach(state, { clawd: vec(3.9, 6.4), model: LADDER[0] }),
    act({ beat, state }) {
      const index = Math.max(0, Math.min(LADDER.length - 1, Math.floor(beat / BEATS_EACH)));
      state.config.model = LADDER[index];
      if (strikes(beat, index * BEATS_EACH)) state.events.push({ type: "upgrade-chosen", id: UpgradeId.Bisect });
      return { ...NO_INPUT, snap: strikes(beat, index * BEATS_EACH) || strikes(beat, index * BEATS_EACH + 1) };
    },
    camera: dolly({ position: [0.9, 1.5, 15.2], target: [1.3, 1.6, 6.4], fov: 36 }, { position: [1.9, 1.2, 14.8], target: [1.35, 1.65, 6.4], fov: 35 }),
  },
  graphics: [modelPlates(LADDER, BEATS_EACH), typed("claude --model", 0, { place: "top-left" })],
  cues: [{ at: 0, play: ({ foley }) => foley.whoosh() }],
};

/* ---- 9. Everything at once --------------------------------------------- */

const quickCut = (id: string, scene: Scene, graphics: readonly Graphic[]): Shot => ({ id: `cut-${id}`, beats: 1, scene: { warmUpSeconds: 1, ...scene }, graphics });
const shout = (text: string, colour: Colour = "cream") => headline([{ text, at: 0, colour }], { place: "bottom", size: 1.7 });

const montage: Shot[] = [
  quickCut("snap", { ...snap.scene, camera: trail([1.5, 1.8, 4.4]) }, [shout("Snap.")]),
  quickCut("dash", { ...dash.scene, camera: trail([-4, 2.4, 6]) }, [shout("Dash.", "sea")]),
  quickCut("coconuts", { ...garbageCollector.scene, warmUpSeconds: 1.4 }, [shout("Build.", "gold")]),
  quickCut("storm", {
    warmUpSeconds: 1.2,
    setUp(state) {
      setBeach(state, { act: Act.Midnight, clawd: vec(0, 5), levels: { [UpgradeId.BubbleCannon]: 3, [UpgradeId.BubbleStorm]: 1, [UpgradeId.Firewall]: 3, [UpgradeId.GreatFirewall]: 1, [UpgradeId.Revert]: 3, [UpgradeId.Bisect]: 1 } });
      addCrowd(state, { kinds: SWARM, count: 130, reach: [4, 12], hp: 3 });
    },
    act: (moment) => hunt(moment),
    camera: trail([2, 4.6, 8]),
  }, [shout("Evolve.", "gold")]),
  quickCut("chain", { ...chain.scene, camera: trail([-3, 2.6, 6]) }, [shout("Test.")]),
  quickCut("loop", { ...infiniteLoop.scene, warmUpSeconds: 1.5 }, [shout("Panic.", "danger")]),
  quickCut("slam", { ...spaghetti.scene, warmUpSeconds: 1.1, act: ({ beat, state }) => {
    if (strikes(beat, -2.1)) telegraphSlam(state, state.clawd.pos, 2.2);
    return NO_INPUT;
  } }, [shout("Revert.", "danger")]),
  quickCut("blast", {
    setUp: think.scene.setUp,
    act: ({ beat, state }) => (strikes(beat, 0.1) ? ultrathink(state) : NO_INPUT),
    camera: orbit({ radius: 16, height: 9, from: 80, to: 90, lookAt: [0, 0.5, 4] }),
  }, [flash(0, "think", 0.8), shout("Ship.", "think")]),
];

/* ---- 10. For now ------------------------------------------------------- */

const LAST_SNAP_AT = 9;
const end: Shot = {
  id: "end",
  beats: 12,
  scene: {
    setUp(state) {
      setBeach(state, { clawd: vec(0, 5.6), levels: { [UpgradeId.DoubleSnip]: 1 } });
      addBug(state, BugKind.OffByOne, vec(11.4, 6.9));
    },
    act({ beat, state }) {
      const [bug] = state.bugs;
      // The last bug is on a schedule: it stops within reach of the claw just before it closes.
      if (bug) bug.pos = vec(mix(11.4, 1.7, progress(beat, 3, LAST_SNAP_AT - 3.4)), 6.6);
      return { ...NO_INPUT, snap: strikes(beat, LAST_SNAP_AT) };
    },
    camera: dolly({ position: [-1.2, 2.6, 15.4], target: [0, 2.1, 3], fov: 42 }, { position: [0.6, 2.4, 14.4], target: [0, 2, 3], fov: 42 }),
  },
  graphics: [
    flash(0),
    headline([{ text: "Clawd's", at: 0 }, { text: "Bug", at: 0.5, colour: "clawd" }, { text: "Bash", at: 1, colour: "clawd" }], { place: "top", size: 1.05 }),
    caption("main is quiet.", 5, { place: "bottom", size: 1.9, until: LAST_SNAP_AT }),
    caption("For now.", LAST_SNAP_AT + 0.4, { place: "bottom", size: 1.9 }),
    shade(11, 12, 1),
  ],
  cues: [{ at: 0, play: ({ foley }) => foley.impact() }],
};

export const STORYBOARD: readonly Shot[] = [
  quiet, push, firstBug,
  horde, hero, title,
  snap, dash, think,
  pads, unitTest, rateLimiter, garbageCollector, observability, defence,
  hatchling,
  patches, chain,
  breaking, heisenbug, monolith, infiniteLoop, spaghetti,
  models,
  ...montage,
  end,
];

/* ---- The score --------------------------------------------------------- */

const [SUNSET, , STORM, AURORA] = ACT_SCORES;
const LULLABY: Score = { ...SUNSET, voice: "flute" };
const ANTHEM: Score = { ...SUNSET, root: SUNSET.root + 2 };
const FULL = { pad: 0.7, bass: 1, percussion: 0.8, drums: 1, arpeggio: 0.9, lead: 1 } as const;

/** Lengths are in bars, and line up with the shots named beside them. */
export const ARRANGEMENT: readonly Passage[] = [
  { bars: 2, score: SUNSET, section: "verse", levels: { pad: 0.9, lead: 0.7, sleighBells: 0.4 } }, // quiet
  { bars: 2, score: SUNSET, section: "rest", levels: {} }, // push, first-bug
  { bars: 2, score: STORM, section: "chorus", levels: FULL }, // horde
  { bars: 1, score: STORM, section: "rest", levels: { bass: 1, drums: 1, percussion: 1 } }, // hero
  { bars: 2, score: SUNSET, section: "chorus", levels: { ...FULL, sleighBells: 0.7 } }, // title
  { bars: 4, score: SUNSET, section: "verse", levels: FULL }, // snap, dash
  { bars: 2, score: SUNSET, section: "rest", levels: { pad: 1, danger: 0.8, arpeggio: 0.8 }, cutoffHz: 700 }, // ultrathink, charging
  { bars: 1, score: SUNSET, section: "rest", levels: { pad: 1 } }, // ultrathink, blast
  { bars: 1, score: AURORA, section: "rest", levels: { pad: 0.8, percussion: 0.8, arpeggio: 0.6 } }, // pads, as a branch
  { bars: 5, score: AURORA, section: "verse", levels: FULL }, // pads, towers
  { bars: 2, score: AURORA, section: "chorus", levels: FULL }, // defence
  { bars: 3, score: LULLABY, section: "verse", levels: { pad: 1, lead: 0.9, arpeggio: 0.25, sleighBells: 0.35 } }, // hatchling
  { bars: 1, score: AURORA, section: "rest", levels: { bass: 1, percussion: 1, drums: 0.8 } }, // patches
  { bars: 3, score: AURORA, section: "chorus", levels: FULL }, // evolution, chain
  { bars: 1, score: BOSS_SCORE, section: "rest", levels: { danger: 1 } }, // breaking
  { bars: 5, score: BOSS_SCORE, section: "verse", levels: { ...FULL, danger: 0.6 }, isBoss: true }, // bosses
  { bars: 3, score: ANTHEM, section: "verse", levels: FULL }, // models
  { bars: 2, score: ANTHEM, section: "chorus", levels: { ...FULL, sleighBells: 0.8 }, isBoss: true }, // montage
  { bars: 2, score: LULLABY, section: "verse", levels: { pad: 1, lead: 0.8, bass: 0.6, sleighBells: 0.6 } }, // end
  { bars: 1, score: SUNSET, section: "rest", levels: { pad: 0.8 } }, // end, for now
];

