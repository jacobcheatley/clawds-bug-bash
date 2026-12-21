import * as THREE from "three";
import { Sfx } from "./audio";
import { KeyboardInput } from "./input";
import { BugViews } from "./render/bugs";
import { buildClawd, poseClawd } from "./render/clawd";
import { Effects } from "./render/effects";
import { OffscreenIndicators } from "./render/offscreen";
import { TokenViews } from "./render/tokens";
import { buildWorld } from "./render/world";
import { BugKind } from "./sim/bugs";
import {
  CASTLE_MAX_HP,
  ISLAND_RADIUS,
  chooseUpgrade,
  comboMultiplier,
  CONTEXT_MAX,
  createGame,
  Phase,
  startGame,
  step,
  type GameEvent,
  type GameState,
} from "./sim/game";
import { length } from "./sim/vec";

const SIM_DT = 1 / 60;
const MAX_FRAME_SECONDS = 0.1;
const HIGH_SCORE_KEY = "clawd-bug-bash.high-score";

const BUG_INTROS: Partial<Record<BugKind, string>> = {
  [BugKind.OffByOne]: "<b>Off-by-one</b>: small, common, always one step from where you expected.",
  [BugKind.NullPointer]: "<b>Null Pointer</b>: armoured. Takes a few snaps to dereference.",
  [BugKind.RaceCondition]: "<b>Race Condition</b>: fast and unpredictable. Timing is everything.",
  [BugKind.MemoryLeak]: "<b>Memory Leak</b>: pop it and it leaks droplets everywhere.",
  [BugKind.Heisenbug]: "<b>The Heisenbug</b>: flickers out of existence when you look at it closely. Snap while it's solid!",
};

const KILL_COLORS: Record<BugKind, number> = {
  [BugKind.OffByOne]: 0xb83b3b,
  [BugKind.NullPointer]: 0x4f7be0,
  [BugKind.RaceCondition]: 0xf2c230,
  [BugKind.MemoryLeak]: 0x58c46a,
  [BugKind.LeakDroplet]: 0x7fe08f,
  [BugKind.Heisenbug]: 0xb07cff,
};

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const canvas = $<HTMLCanvasElement>("scene");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
const world = buildWorld();
const scene = world.scene;
const clawdRig = buildClawd();
scene.add(clawdRig.root);
const snapRingMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false });
const reachRing = new THREE.Mesh(new THREE.RingGeometry(0.96, 1, 48), snapRingMaterial);
reachRing.rotation.x = -Math.PI / 2;
reachRing.position.y = 0.03;
scene.add(reachRing);

const bugViews = new BugViews(scene, (bug) => {
  const isFromSea = Math.hypot(bug.pos.x, bug.pos.z) > ISLAND_RADIUS + 1;
  if (isFromSea) effects.burst(bug.pos, 0xd8f4ff, 10, 3, 0);
});
const tokenViews = new TokenViews(scene);
const effects = new Effects(scene, $("float-layer"));
const sfx = new Sfx();
const offscreen = new OffscreenIndicators($("float-layer"));

let state: GameState = createGame(Date.now());
let snapAmount = 0;
let celebrateTime = 0;
let shownPhase: Phase | null = null;
let isPaused = false;
const seenKinds = new Set<BugKind>();
let toastTimeout = 0;
let bannerTimeout = 0;

const input = new KeyboardInput(window, (event) => {
  sfx.unlock();
  if (event.code === "KeyM") toggleMute();
  if (event.code === "KeyP" || event.code === "Escape") setPaused(!isPaused);
  if (event.code === "Enter" || event.code === "NumpadEnter") {
    if (state.phase === Phase.Title) beginRun();
    else if (state.phase === Phase.GameOver) restart();
  }
  if (state.phase === Phase.Upgrade) {
    const index = ["Digit1", "Digit2", "Digit3"].indexOf(event.code);
    if (index >= 0 && state.upgradeChoices[index]) pickUpgrade(index);
  }
});

$("start-button").addEventListener("click", () => {
  sfx.unlock();
  beginRun();
});
$("restart-button").addEventListener("click", () => {
  sfx.unlock();
  restart();
});
$("mute").addEventListener("click", () => {
  toggleMute();
  $("mute").blur();
});
document.addEventListener("visibilitychange", () => (document.hidden ? sfx.suspend() : sfx.resume()));

function setPaused(paused: boolean): void {
  const isPausable = state.phase === Phase.Playing || state.phase === Phase.WaveIntro;
  isPaused = paused && isPausable;
  $("paused").classList.toggle("hidden", !isPaused);
}
window.addEventListener("blur", () => setPaused(true));

function toggleMute(): void {
  sfx.muted = !sfx.muted;
  $("mute").textContent = `sound: ${sfx.muted ? "off" : "on"}`;
}

function beginRun(): void {
  // Enter on a focused start button arrives as both a keydown and a click.
  if (state.phase !== Phase.Title) return;
  startGame(state);
}

function restart(): void {
  if (state.phase !== Phase.GameOver) return;
  state = createGame(Date.now());
  seenKinds.clear();
  startGame(state);
}

function pickUpgrade(index: number): void {
  chooseUpgrade(state, state.upgradeChoices[index].id);
}

function highScore(): number {
  return Number(localStorage.getItem(HIGH_SCORE_KEY) ?? 0);
}

function showBanner(html: string, seconds: number): void {
  const banner = $("banner");
  banner.innerHTML = html;
  banner.classList.add("show");
  window.clearTimeout(bannerTimeout);
  bannerTimeout = window.setTimeout(() => banner.classList.remove("show"), seconds * 1000);
}

function showToast(html: string): void {
  const toast = $("toast");
  toast.innerHTML = html;
  toast.classList.add("show");
  window.clearTimeout(toastTimeout);
  toastTimeout = window.setTimeout(() => toast.classList.remove("show"), 4500);
}

function renderScreens(): void {
  if (shownPhase === state.phase) return;
  shownPhase = state.phase;
  const isInRun = state.phase !== Phase.Title;
  $("title").classList.toggle("hidden", state.phase !== Phase.Title);
  $("upgrade").classList.toggle("hidden", state.phase !== Phase.Upgrade);
  $("gameover").classList.toggle("hidden", state.phase !== Phase.GameOver);
  $("hud").classList.toggle("hidden", !isInRun);

  if (state.phase === Phase.Title) {
    const best = highScore();
    $("title-best").textContent = best > 0 ? `Best score: ${best.toLocaleString()}` : "";
  }
  if (state.phase === Phase.Upgrade) {
    $("upgrade-title").textContent = `Wave ${state.wave} cleared!`;
    const cards = $("cards");
    cards.innerHTML = "";
    state.upgradeChoices.forEach((upgrade, i) => {
      const card = document.createElement("div");
      card.className = "card";
      card.innerHTML = `<div class="key">[${i + 1}]</div><h3>${upgrade.title}</h3><p>${upgrade.description}</p>`;
      card.addEventListener("click", () => pickUpgrade(i));
      cards.appendChild(card);
    });
  }
  if (state.phase === Phase.GameOver) {
    const previousBest = highScore();
    const isNewBest = state.score > previousBest;
    if (isNewBest) localStorage.setItem(HIGH_SCORE_KEY, String(state.score));
    $("final-stats").innerHTML = `
      <div>Score: <b>${state.score.toLocaleString()}</b> ${isNewBest ? '<span class="new-best">NEW BEST!</span>' : ""}</div>
      <div>Reached wave <b>${state.wave}</b></div>
      <div>Bugs squashed: <b>${state.bugsSquashed}</b></div>
      ${isNewBest ? "" : `<div>Best: ${previousBest.toLocaleString()}</div>`}`;
  }
}

function renderHud(): void {
  $("score").textContent = state.score.toLocaleString();
  $("combo").textContent = state.combo >= 2 ? `${state.combo} combo  x${comboMultiplier(state.combo)}` : "";
  $("wave").textContent = `Wave ${state.wave}`;
  const remaining = state.spawnQueue.length + state.bugs.length;
  $("bugs-left").textContent = state.phase === Phase.Playing ? `${remaining} bug${remaining === 1 ? "" : "s"} left` : "";
  $("castle-fill").style.width = `${(state.castleHp / CASTLE_MAX_HP) * 100}%`;
  $("context-fill").style.width = `${(state.context / CONTEXT_MAX) * 100}%`;
  $("hud").classList.toggle("context-full", state.context >= CONTEXT_MAX);
}

function handleEvent(event: GameEvent): void {
  switch (event.type) {
    case "snap":
      snapAmount = 1;
      sfx.snap();
      effects.ring(event.pos, event.radius, 0xffffff, 0.22);
      break;
    case "bug-hit":
      effects.burst(event.pos, 0xfff1d6, 4, 2.5);
      break;
    case "bug-killed": {
      effects.burst(event.pos, KILL_COLORS[event.kind], event.kind === BugKind.Heisenbug ? 60 : 14, 4.5);
      const isBig = event.points >= 50;
      effects.floatText(event.pos, `+${event.points}`, isBig ? "big" : "");
      sfx.squash(state.combo);
      if (event.kind === BugKind.Heisenbug) {
        effects.shake(0.6, 0.4);
        showBanner("Heisenbug squashed!<small>(it was observed one too many times)</small>", 2.2);
      }
      break;
    }
    case "castle-hit":
      effects.burst(event.pos, 0xe8c286, 18, 4);
      effects.floatText(event.pos, `-${event.damage}`, "hurt");
      effects.shake(0.5, 0.3);
      sfx.castleHit();
      break;
    case "token-collected":
      sfx.token();
      break;
    case "dash":
      effects.burst(event.pos, 0xf2d39b, 10, 3, 0.1);
      sfx.dash();
      break;
    case "ultrathink":
      effects.ring(event.pos, event.radius, 0xc38bff, 0.6);
      effects.ring(event.pos, event.radius * 0.7, 0x8fb8ff, 0.45);
      effects.burst(event.pos, 0xc38bff, 40, 7);
      effects.shake(0.7, 0.4);
      sfx.ultrathink();
      showBanner("ULTRATHINK", 1);
      break;
    case "wave-start": {
      sfx.waveStart();
      const isBossWave = state.spawnQueue.includes(BugKind.Heisenbug);
      showBanner(`Wave ${event.wave}${isBossWave ? "<small>a Heisenbug approaches...</small>" : ""}`, 1.8);
      break;
    }
    case "wave-cleared":
      celebrateTime = 1.2;
      sfx.waveCleared();
      break;
    case "game-over":
      sfx.gameOver();
      break;
  }
}

function announceNewBugKinds(): void {
  for (const bug of state.bugs) {
    if (seenKinds.has(bug.kind)) continue;
    seenKinds.add(bug.kind);
    const intro = BUG_INTROS[bug.kind];
    if (intro) showToast(`New bug! ${intro}`);
  }
}

const cameraTarget = new THREE.Vector3();
const cameraPosition = new THREE.Vector3(0, 18, 16);
let clawdYaw = 0;

function updateCamera(time: number, shake: THREE.Vector3): void {
  if (state.phase === Phase.Title) {
    const angle = time * 0.12;
    cameraTarget.set(0, 0.5, 0);
    cameraPosition.set(Math.sin(angle) * 22, 13, Math.cos(angle) * 22);
  } else {
    const focusX = state.clawd.pos.x * 0.55;
    const focusZ = state.clawd.pos.z * 0.55;
    cameraTarget.lerp(new THREE.Vector3(focusX, 0, focusZ - 0.5), 0.08);
    cameraPosition.lerp(new THREE.Vector3(focusX, 13, focusZ + 13), 0.06);
  }
  camera.position.copy(cameraPosition).add(shake);
  camera.lookAt(cameraTarget);
}

function updateClawdVisual(time: number, frameDt: number, moveAmount: number): void {
  const clawd = state.clawd;
  clawdRig.root.position.set(clawd.pos.x, 0, clawd.pos.z);
  const targetYaw = state.phase === Phase.Title ? Math.sin(time) * 0.3 : clawd.facing.x * 0.55 * Math.max(moveAmount, 0.3);
  clawdYaw += (targetYaw - clawdYaw) * Math.min(1, frameDt * 10);
  clawdRig.root.rotation.y = clawdYaw;
  snapAmount = Math.max(0, snapAmount - frameDt * 6);
  celebrateTime = Math.max(0, celebrateTime - frameDt);
  poseClawd(clawdRig, {
    time,
    moveAmount: state.phase === Phase.Title ? 0.3 + Math.max(0, Math.sin(time * 0.7)) * 0.7 : moveAmount,
    snapAmount: state.phase === Phase.Title ? Math.max(0, Math.sin(time * 5)) ** 8 : snapAmount,
    isDashing: clawd.dashTimeLeft > 0,
    isHappy: celebrateTime > 0 || state.phase === Phase.Upgrade,
  });
  reachRing.position.set(clawd.pos.x, 0.03, clawd.pos.z);
  reachRing.scale.setScalar(state.stats.snapRadius);
  reachRing.visible = state.phase === Phase.Playing || state.phase === Phase.WaveIntro;
  snapRingMaterial.opacity = clawd.snapCooldown > 0 ? 0.08 : 0.22;
}

function resize(): void {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

let lastTime = performance.now();
let accumulator = 0;

function frame(now: number): void {
  const frameDt = Math.min(MAX_FRAME_SECONDS, (now - lastTime) / 1000);
  lastTime = now;
  const time = now / 1000;
  const frameInput = input.read();

  accumulator += isPaused ? 0 : frameDt;
  while (accumulator >= SIM_DT) {
    step(state, frameInput, SIM_DT);
    accumulator -= SIM_DT;
  }
  for (const event of state.events) handleEvent(event);
  state.events = [];
  announceNewBugKinds();

  const moveAmount = state.phase === Phase.Playing || state.phase === Phase.WaveIntro ? Math.min(1, length(frameInput.move)) : 0;
  updateClawdVisual(time, frameDt, state.clawd.dashTimeLeft > 0 ? 1 : moveAmount);
  bugViews.sync(state.bugs, time);
  tokenViews.sync(state.tokens, time);
  world.update(time, state.castleHp, state.clawd.pos);
  const shake = effects.update(frameDt, camera, { width: window.innerWidth, height: window.innerHeight });
  updateCamera(time, shake);
  camera.updateMatrixWorld();
  offscreen.update(state.bugs, camera, window.innerWidth, window.innerHeight, (bug) => `#${KILL_COLORS[bug.kind].toString(16).padStart(6, "0")}`);
  renderScreens();
  if (state.phase !== Phase.Title) renderHud();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

declare global {
  interface Window {
    /** Debug handle for poking at the running game from the devtools console. */
    clawdGame: { state: () => GameState };
  }
}
window.clawdGame = { state: () => state };
