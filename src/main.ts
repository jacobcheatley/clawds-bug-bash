import { Scene, type MusicMood } from "./audio/music";
import { Sound } from "./audio/sound";
import { presentEvent, type Feedback } from "./feedback";
import { Controls } from "./input";
import { ACHIEVEMENT_SHELLS, ACHIEVEMENTS } from "./meta/achievements";
import { buyPerk, dailySeed, localDateKey, parseProfile, wearHat } from "./meta/profile";
import { RunTracker } from "./meta/runTracker";
import { themeIndexForWave, themeName } from "./render/atmosphere";
import { renderThumbnails, type Thumbnails } from "./render/thumbnails";
import { BUG_SPECS, type BugKind } from "./sim/bugs";
import { Difficulty } from "./sim/difficulty";
import { ModelId } from "./sim/models";
import { callWaveEarly, chooseUpgrade, continueEndless, createGame, isSnapUseful, rerollUpgrades, skipUpgrade, startGame, step } from "./sim/game";
import { NO_PERKS } from "./sim/perks";
import { defaultRun, Phase, type GameEvent, type GameState, type RunConfig } from "./sim/state";
import type { Upgrade } from "./sim/upgrades";
import { vec } from "./sim/vec";
import { BOSS_WAVE_EVERY, MUTATORS } from "./sim/waves";
import { Stage } from "./stage";
import { BuildPanel } from "./ui/buildPanel";
import { coachHint } from "./ui/coach";
import { byId } from "./ui/dom";
import { Hud } from "./ui/hud";
import { Notices } from "./ui/notices";
import { menuScreen, pauseScreen, resultsScreen, settingsScreen, shopScreen, trackerScreen, upgradeScreen, victoryScreen } from "./ui/screens";

const SIM_DT = 1 / 60;
const MAX_FRAME_SECONDS = 0.1;
const PROFILE_KEY = "clawd-bug-bash.profile";
/** Mashing the snap button as a wave ends must not pick a card. */
const MENU_GRACE_SECONDS = 0.5;
const GAME_OVER_DELAY_SECONDS = 1.4;
/** This many bugs on the beach is as busy as the music gets. */
const CROWD_FOR_FULL_INTENSITY = 20;
const HIT_STOP_SECONDS = 0.04;
/** Towers can land many critical hits a second; pausing for each would only stutter. */
const HIT_STOP_REST_SECONDS = 0.35;
const COUNTDOWN_FROM_SECONDS = 3;

const savedProfile = localStorage.getItem(PROFILE_KEY);
const profile = parseProfile(savedProfile, new Date());
if (savedProfile === null && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  Object.assign(profile.settings, { screenShake: 0, reduceFlashing: true });
}
const saveProfile = () => localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));

const sound = new Sound();
const stage = new Stage(byId("scene") as HTMLCanvasElement, byId("float-layer"));
const notices = new Notices(byId("toasts"), byId("banner"));
const screenRoot = byId("screen");
const buildPanel = new BuildPanel((isDone) => {
  if (!isDone) sound.refuse();
});
const hud = new Hud(byId("hud"), buildPanel, () => pause(), () => callWave());

let run = menuBackdrop();
let tracker = new RunTracker(profile, null);
let lastDailyDate: string | null = null;
let isScreenOpen = false;
/** True only while the pause menu, or settings opened from it, is covering a live run. */
let isPaused = false;
let screenAge = 0;
let slowMotionTime = 0;
let hitStopTime = 0;
let hitStopRestTime = 0;
let gameOverIn: number | null = null;
let thumbnails: Thumbnails | null = null;
const introducedKinds = new Set<BugKind>();

const isPlaying = () => !isScreenOpen && (run.phase === Phase.Playing || run.phase === Phase.Prep);
const controls = new Controls(isPlaying, byId("touch-controls"));

const feedback: Feedback = {
  stage, sound, notices, settings: profile.settings,
  slowDown(seconds) {
    slowMotionTime = seconds;
  },
  pauseOnHit() {
    if (hitStopRestTime === 0) [hitStopTime, hitStopRestTime] = [HIT_STOP_SECONDS, HIT_STOP_REST_SECONDS];
  },
  flashDanger() {
    byId("vignette").animate([{ opacity: 0.8 }, { opacity: 0 }], { duration: 450 });
  },
  rumble(strength, milliseconds) {
    controls.rumble(strength * profile.settings.screenShake, milliseconds);
  },
};

function menuBackdrop(): GameState {
  return createGame({ ...defaultRun(1), model: profile.settings.model });
}

function openScreen(screen: HTMLElement): void {
  screenRoot.replaceChildren(screen);
  isScreenOpen = true;
  screenAge = 0;
  controls.release();
  document.body.classList.remove("playing");
}

function closeScreen(): void {
  isPaused = false;
  screenRoot.replaceChildren();
  isScreenOpen = false;
  document.body.classList.add("playing");
  // A focused, now removed, button would otherwise leave Space with nothing to do.
  (document.activeElement as HTMLElement | null)?.blur();
}

function applySettings(): void {
  sound.setVolumes(profile.settings.musicVolume, profile.settings.sfxVolume);
  stage.applySettings(profile.settings, profile.hat);
}

function showMenu(): void {
  run = menuBackdrop();
  stage.reset();
  hud.show(false);
  notices.clear();
  openScreen(menuScreen(profile, {
    play: () => startRun(null),
    playDaily: () => startRun(localDateKey(new Date())),
    openShop: showShop,
    openTracker: () => openScreen(trackerScreen(profile, getThumbnails(), showMenu)),
    openSettings: () => showSettings(showMenu),
    setDifficulty(difficulty) {
      profile.settings.difficulty = difficulty;
      saveProfile();
      showMenu();
    },
    setModel(model) {
      profile.settings.model = model;
      saveProfile();
      showMenu();
    },
  }));
}

function getThumbnails(): Thumbnails {
  thumbnails ??= renderThumbnails();
  return thumbnails;
}

function showShop(): void {
  const refresh = (isBought: boolean) => {
    if (isBought) sound.purchase();
    else sound.refuse();
    saveProfile();
    stage.applySettings(profile.settings, profile.hat);
    const scroll = screenRoot.firstElementChild?.scrollTop ?? 0;
    showShop();
    screenRoot.firstElementChild!.scrollTop = scroll;
  };
  openScreen(shopScreen(profile, getThumbnails(), {
    buyPerk: (id) => refresh(buyPerk(profile, id)),
    wearHat: (id) => refresh(wearHat(profile, id)),
    back: showMenu,
  }));
}

function showSettings(onBack: () => void): void {
  openScreen(settingsScreen(profile.settings, () => {
    applySettings();
    saveProfile();
  }, onBack));
}

function startRun(dailyDate: string | null): void {
  // The daily build is the same challenge for everyone, so perks, model and difficulty stay out of it.
  const config: RunConfig = dailyDate
    ? { seed: dailySeed(dailyDate), difficulty: Difficulty.Normal, perks: NO_PERKS, model: ModelId.Sonnet }
    : { seed: Date.now(), difficulty: profile.settings.difficulty, perks: { ...profile.perks }, model: profile.settings.model };
  lastDailyDate = dailyDate;
  run = createGame(config);
  tracker = new RunTracker(profile, dailyDate);
  gameOverIn = null;
  slowMotionTime = hitStopTime = 0;
  stage.reset();
  notices.clear();
  introducedKinds.clear();
  closeScreen();
  hud.reset();
  hud.show(true);
  startGame(run);
}

function callWave(): void {
  if (isPlaying() && run.phase === Phase.Prep) callWaveEarly(run);
}

function endRun(isVictory: boolean): void {
  gameOverIn = null;
  isPaused = false;
  const result = tracker.finish(run);
  saveProfile();
  openScreen(resultsScreen(run, result, isVictory, () => startRun(lastDailyDate), showMenu));
}

function pause(): void {
  if (!isPlaying()) return;
  isPaused = true;
  openScreen(pauseScreen(run, { resume: closeScreen, settings: () => showSettings(reopenPause), endRun: () => endRun(false) }));
}

function reopenPause(): void {
  closeScreen();
  pause();
}

function showUpgrades(): void {
  openScreen(upgradeScreen(run, getThumbnails(), { choose: pickUpgrade, reroll, skip }));
}

function reroll(): void {
  rerollUpgrades(run);
  sound.click();
  showUpgrades();
}

function skip(): void {
  skipUpgrade(run);
  sound.purchase();
  closeScreen();
}

function pickUpgrade(upgrade: Upgrade): void {
  chooseUpgrade(run, upgrade.id);
  closeScreen();
}

function onPhaseEvent(event: GameEvent): void {
  if (event.type === "wave-start") {
    const isNewAct = event.wave % BOSS_WAVE_EVERY === 1;
    const mutator = run.mutator ? MUTATORS[run.mutator] : null;
    const isBoss = event.wave % BOSS_WAVE_EVERY === 0;
    const subtitle = mutator ? `${mutator.title}: ${mutator.description}` : isBoss ? "something big is compiling..." : isNewAct ? themeName(event.wave) : "";
    notices.announce(`Wave ${event.wave}`, subtitle, mutator || isNewAct ? 2.4 : 1.7);
    sound.prepStarted();
    if (isNewAct && event.wave > 1) {
      stage.world.celebrateGrowth();
      stage.effects.burst(vec(0, 2), 0xf2d39b, 40, { speed: 5, height: 1.5 });
    }
  } else if (event.type === "wave-landed") {
    if (event.bonusTokens > 0) stage.effects.floatText(run.clawd.pos, `+${event.bonusTokens} 🪙`, "big");
    if (run.wave % BOSS_WAVE_EVERY === 0) sound.bossWarning();
    else sound.waveLanded();
  } else if (event.type === "wave-cleared") {
    stage.celebrate(1.2);
    sound.waveCleared();
    if (event.isFlawless) notices.toast("Flawless!", "Not one bug touched the castle.");
  } else if (event.type === "victory") {
    sound.victory();
    for (const [x, z] of [[-6, 2], [0, 5], [6, 2]]) stage.effects.confetti(vec(x, z), 100);
    openScreen(victoryScreen(run, () => {
      continueEndless(run);
      showUpgrades();
    }, () => endRun(true)));
  } else if (event.type === "game-over") {
    sound.gameOver();
    stage.effects.burst(vec(0, 0), 0xe8c286, 90, { speed: 8, height: 1 });
    stage.effects.shake(1);
    slowMotionTime = GAME_OVER_DELAY_SECONDS;
    gameOverIn = GAME_OVER_DELAY_SECONDS;
  }
}

function onEvent(event: GameEvent): void {
  // The announcement of a boss says what it is, so it needs no second introduction.
  if (event.type === "boss-spawned") introducedKinds.add(event.kind);
  if (!presentEvent(event, run, feedback)) onPhaseEvent(event);
}

function introduceNewBugs(): void {
  for (const { kind } of run.bugs) {
    if (introducedKinds.has(kind)) continue;
    introducedKinds.add(kind);
    // Regulars are only explained until the player has squashed a few.
    if ((profile.bugsSquashed[kind] ?? 0) < 5) notices.toast(BUG_SPECS[kind].displayName, BUG_SPECS[kind].description);
  }
}

function drainEvents(): void {
  if (run.events.length === 0) return;
  const { events } = run;
  run.events = [];
  for (const event of events) onEvent(event);
  const earned = tracker.record(events, run);
  for (const id of earned) {
    notices.toast(`${ACHIEVEMENTS[id].icon} ${ACHIEVEMENTS[id].title}`, `Achievement! +${ACHIEVEMENT_SHELLS} shells`);
    sound.achievement();
  }
  if (earned.length > 0 || events.some((e) => e.type === "wave-cleared")) saveProfile();
}

function driveMenuWithGamepad(): void {
  const menu = controls.readMenu();
  if (!isScreenOpen) {
    if (menu.isPause) pause();
    if (menu.isNextBuild) buildPanel.selectNext();
    if (menu.isBuild) buildPanel.chooseSelected();
    if (menu.isCallWave) callWave();
    return;
  }
  if (menu.isPause && isPaused) {
    closeScreen();
    return;
  }
  const buttons = [...screenRoot.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
  const focused = buttons.indexOf(document.activeElement as HTMLButtonElement);
  if (menu.step !== 0) buttons[(Math.max(0, focused + menu.step) + buttons.length) % buttons.length]?.focus();
  if (menu.isConfirm && screenAge > MENU_GRACE_SECONDS) (buttons[focused] ?? screenRoot.querySelector<HTMLButtonElement>(".primary"))?.click();
}

window.addEventListener("keydown", (event) => {
  sound.unlock();
  if (event.repeat) return;
  if (event.code === "KeyM") {
    const isMuted = profile.settings.musicVolume === 0 && profile.settings.sfxVolume === 0;
    Object.assign(profile.settings, isMuted ? { musicVolume: 0.6, sfxVolume: 0.8 } : { musicVolume: 0, sfxVolume: 0 });
    applySettings();
    saveProfile();
    notices.toast("Sound", isMuted ? "on" : "off");
  }
  const isPauseKey = event.code === "KeyP" || event.code === "Escape";
  if (isPauseKey && isPaused) closeScreen();
  else if (isPauseKey) pause();
  if (isPlaying()) {
    if (event.code === "KeyF" || event.code === "Enter") callWave();
    if (/^Digit[1-4]$/.test(event.code)) buildPanel.choose(Number(event.code.at(-1)) - 1);
  }
  if (!isScreenOpen || screenAge < MENU_GRACE_SECONDS) return;
  if (run.phase === Phase.Upgrade) {
    const upgrade = run.upgradeChoices[["Digit1", "Digit2", "Digit3"].indexOf(event.code)];
    if (upgrade) pickUpgrade(upgrade);
    else if (event.code === "KeyR" && run.rerollsLeft > 0) reroll();
    else if (event.code === "KeyT") skip();
  } else if (event.code === "Enter" && document.activeElement === document.body) {
    screenRoot.querySelector<HTMLButtonElement>(".primary")?.click();
  }
});
window.addEventListener("pointerdown", () => sound.unlock());
screenRoot.addEventListener("click", (event) => {
  if (event.target instanceof Element && event.target.closest("button")) sound.click();
});
window.addEventListener("blur", () => pause());
document.addEventListener("visibilitychange", () => (document.hidden ? sound.suspend() : sound.resume()));

let lastFrameAt = performance.now();
let accumulator = 0;

function musicMood(): MusicMood {
  const isBossAlive = run.bugs.some((b) => BUG_SPECS[b.kind].isBoss);
  const scene = run.phase === Phase.Title ? Scene.Menu : isBossAlive ? Scene.Boss : run.phase === Phase.Playing ? Scene.Wave : Scene.Prep;
  return {
    scene,
    actIndex: themeIndexForWave(run.wave),
    // In quarters, so the mix only moves when something has really changed.
    intensity: Math.round(Math.min(1, run.bugs.length / CROWD_FOR_FULL_INTENSITY) * 4) / 4,
    isCastleInDanger: run.castleHp / run.castleMaxHp <= 0.3,
    isFestive: profile.settings.festiveDecorations,
    isMuffled: isPaused || run.clawd.stunTimeLeft > 0,
  };
}

/** Ticks as the last seconds of preparation run out. */
function countDown(previousTimer: number): void {
  if (run.phase === Phase.Prep && run.phaseTimer < COUNTDOWN_FROM_SECONDS && Math.ceil(run.phaseTimer) < Math.ceil(previousTimer)) sound.countdown();
}

function frame(now: number): void {
  const realDt = Math.min(MAX_FRAME_SECONDS, (now - lastFrameAt) / 1000);
  lastFrameAt = now;
  const time = now / 1000;
  screenAge += realDt;
  driveMenuWithGamepad();

  slowMotionTime = Math.max(0, slowMotionTime - realDt);
  hitStopTime = Math.max(0, hitStopTime - realDt);
  hitStopRestTime = Math.max(0, hitStopRestTime - realDt);
  const dt = hitStopTime > 0 ? 0 : realDt * (slowMotionTime > 0 ? 0.3 : 1);
  if (isPlaying()) {
    accumulator += dt;
    // Reading clears latched taps, so only read on frames that will act on them.
    if (accumulator >= SIM_DT) {
      const intent = controls.read();
      const { phaseTimer } = run;
      while (accumulator >= SIM_DT) {
        step(run, { ...intent, snap: intent.snap || (profile.settings.autoSnap && isSnapUseful(run)) }, SIM_DT);
        accumulator -= SIM_DT;
      }
      countDown(phaseTimer);
    }
  }
  drainEvents();
  introduceNewBugs();
  if (run.phase === Phase.Upgrade && !isScreenOpen) showUpgrades();
  if (gameOverIn !== null) {
    gameOverIn -= realDt;
    if (gameOverIn <= 0) endRun(false);
  }

  sound.setMood(musicMood());
  if (run.phase !== Phase.Title) {
    buildPanel.update(run);
    hud.update(run, getThumbnails(), coachHint(run, profile.runs, controls.isTouch));
  }
  stage.render(run, time, realDt, profile.settings);
  if (stage.world.atmosphere.didThunder) sound.thunder();
  requestAnimationFrame(frame);
}

applySettings();
showMenu();
// Rendering these takes long enough to drop frames, so it is done before anything moves.
getThumbnails();
requestAnimationFrame(frame);

declare global {
  interface Window {
    /** Debug handle for poking at the running game from the devtools console. */
    clawdGame: { state: () => GameState };
  }
}
window.clawdGame = { state: () => run };
