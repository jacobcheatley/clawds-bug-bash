import { Sound } from "./audio";
import { Controls } from "./input";
import { ACHIEVEMENT_SHELLS, ACHIEVEMENTS } from "./meta/achievements";
import { buyPerk, dailySeed, localDateKey, parseProfile, wearHat } from "./meta/profile";
import { RunTracker } from "./meta/runTracker";
import { themeIndexForWave, themeName } from "./render/atmosphere";
import { BUG_LOOKS } from "./render/bugs";
import { powerUpColor } from "./render/props";
import { renderThumbnails, type Thumbnails } from "./render/thumbnails";
import { BUG_SPECS, type BugKind } from "./sim/bugs";
import { Difficulty } from "./sim/difficulty";
import { chooseUpgrade, continueEndless, createGame, rerollUpgrades, startGame, step } from "./sim/game";
import { NO_PERKS } from "./sim/perks";
import { Phase, PowerUpKind, type GameEvent, type GameState, type RunConfig } from "./sim/state";
import { upgradeById, type Upgrade } from "./sim/upgrades";
import { vec } from "./sim/vec";
import { BOSS_WAVE_EVERY, MUTATORS } from "./sim/waves";
import { Stage } from "./stage";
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

const POWER_UP_TEXT: Record<PowerUpKind, [string, string]> = {
  [PowerUpKind.Coffee]: ["Coffee!", "everything is faster"],
  [PowerUpKind.Breakpoint]: ["Breakpoint!", "all bugs are paused"],
  [PowerUpKind.RubberDuck]: ["Rubber duck!", "bugs stop to explain themselves"],
  [PowerUpKind.SandBucket]: ["Bucket of sand!", "the castle is patched up"],
};

const profile = parseProfile(localStorage.getItem(PROFILE_KEY), new Date());
const saveProfile = () => localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));

const sound = new Sound();
const stage = new Stage(byId("scene") as HTMLCanvasElement, byId("float-layer"));
const notices = new Notices(byId("toasts"), byId("banner"));
const screenRoot = byId("screen");
const hud = new Hud(byId("hud"), () => pause());

let run = menuBackdrop();
let tracker = new RunTracker(profile, null);
let lastDailyDate: string | null = null;
let isScreenOpen = false;
/** True only while the pause menu, or settings opened from it, is covering a live run. */
let isPaused = false;
let screenAge = 0;
let slowMotionTime = 0;
let hitStopTime = 0;
let gameOverIn: number | null = null;
let thumbnails: Thumbnails | null = null;
const introducedKinds = new Set<BugKind>();

const isPlaying = () => !isScreenOpen && (run.phase === Phase.Playing || run.phase === Phase.WaveIntro);
const controls = new Controls(isPlaying, byId("touch-controls"));

function menuBackdrop(): GameState {
  return createGame({ seed: 1, difficulty: Difficulty.Normal, perks: NO_PERKS });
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
  sound.setMood(0, false);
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
  // The daily build is the same challenge for everyone, so perks and difficulty stay out of it.
  const config: RunConfig = dailyDate
    ? { seed: dailySeed(dailyDate), difficulty: Difficulty.Normal, perks: NO_PERKS }
    : { seed: Date.now(), difficulty: profile.settings.difficulty, perks: { ...profile.perks } };
  lastDailyDate = dailyDate;
  run = createGame(config);
  tracker = new RunTracker(profile, dailyDate);
  gameOverIn = null;
  slowMotionTime = hitStopTime = 0;
  stage.reset();
  notices.clear();
  introducedKinds.clear();
  closeScreen();
  hud.show(true);
  startGame(run);
  if (profile.runs > 0) return;
  notices.toast("Snap bugs", "with Space when they are inside your white ring.");
  notices.toast("Grab tokens", "to fill the context window, then press Q.");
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
  openScreen(upgradeScreen(run, pickUpgrade, () => {
    rerollUpgrades(run);
    sound.click();
    showUpgrades();
  }));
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
    if (isBoss) sound.bossWarning();
    else sound.waveStart();
    if (isNewAct && event.wave > 1) {
      stage.world.celebrateGrowth();
      stage.effects.burst(vec(0, 2), 0xf2d39b, 40, { speed: 5, height: 1.5 });
    }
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
  const { effects } = stage;
  switch (event.type) {
    case "snap":
      stage.playSnap();
      sound.snap(event.hits);
      effects.ring(event.pos, event.radius, 0xffffff, 0.22);
      if (event.hits >= 3) effects.shake(0.2);
      break;
    case "bug-hit":
      effects.burst(event.pos, 0xfff1d6, 4, { speed: 2.5 });
      if (event.isCrit) {
        sound.crit();
        hitStopTime = 0.04;
      }
      if (profile.settings.showDamageNumbers && (event.isCrit || event.damage > 1)) {
        effects.floatText(event.pos, `${event.damage}${event.isCrit ? "!" : ""}`, event.isCrit ? "crit" : "damage");
      }
      break;
    case "chain":
      effects.arc(event.from, event.to, 0xfff27a);
      sound.chain();
      break;
    case "bug-killed": {
      const isBoss = BUG_SPECS[event.kind].isBoss;
      effects.burst(event.pos, BUG_LOOKS[event.kind].body, isBoss ? 90 : 14, { speed: isBoss ? 8 : 4.5 });
      effects.floatText(event.pos, `+${event.points}`, event.points >= 100 ? "big" : "");
      sound.squash(run.combo);
      if (isBoss) {
        effects.shake(1);
        effects.ring(event.pos, 9, BUG_LOOKS[event.kind].body, 0.8);
        slowMotionTime = 0.9;
        sound.bossDefeated();
        notices.announce(`${BUG_SPECS[event.kind].displayName} squashed!`, "", 2);
      }
      break;
    }
    case "bug-forked":
      effects.burst(event.pos, 0xff7a2f, 8, { speed: 3 });
      break;
    case "bug-surfaced":
      effects.burst(event.pos, 0xd9b678, 18, { speed: 4, height: 0 });
      sound.surfaced();
      break;
    case "boss-spawned":
      effects.shake(0.5);
      notices.announce(BUG_SPECS[event.kind].displayName, BUG_SPECS[event.kind].description, 3.2);
      introducedKinds.add(event.kind);
      break;
    case "feature-escaped":
      effects.burst(event.pos, 0xffc93c, 12);
      notices.toast("The Feature got away.", "It has been moved to the next sprint.");
      break;
    case "castle-hit":
      effects.burst(event.pos, 0xe8c286, 18);
      effects.floatText(event.pos, `-${event.damage}`, "hurt");
      effects.shake(0.35 + event.damage * 0.08);
      sound.castleHit();
      if (!profile.settings.reduceFlashing) {
        byId("vignette").animate([{ opacity: 0.8 }, { opacity: 0 }], { duration: 450 });
      }
      break;
    case "token-collected":
      sound.token();
      break;
    case "power-up-collected": {
      const [title, text] = POWER_UP_TEXT[event.kind];
      notices.toast(title, text);
      sound.powerUp(event.kind);
      effects.ring(event.pos, 3, powerUpColor(event.kind), 0.5);
      if (event.kind === PowerUpKind.Breakpoint) effects.disc(event.pos, 18, 0x9fd8ff, 0.7);
      break;
    }
    case "bubble-fired":
      sound.bubble();
      break;
    case "bubble-popped":
      sound.bubblePop();
      effects.ring(event.pos, event.radius, 0xbfeaff, 0.2);
      break;
    case "dash":
      effects.burst(event.pos, 0xf2d39b, 10, { speed: 3, height: 0.1 });
      sound.dash();
      break;
    case "ultrathink":
      effects.disc(event.pos, event.radius, 0xc38bff, 0.6);
      effects.ring(event.pos, event.radius, 0xc38bff, 0.6);
      effects.ring(event.pos, event.radius * 0.7, 0x8fb8ff, 0.45);
      effects.burst(event.pos, 0xc38bff, 50, { speed: 8 });
      effects.shake(0.7);
      slowMotionTime = 0.25;
      sound.ultrathink();
      break;
    case "upgrade-chosen": {
      const { evolvesFrom, title, description } = upgradeById(event.id);
      sound.upgrade(evolvesFrom !== undefined);
      effects.ring(run.clawd.pos, 4, evolvesFrom ? 0xffd35c : 0xd97757, 0.6);
      if (evolvesFrom) {
        effects.confetti(run.clawd.pos, 80);
        notices.toast(`Evolved: ${title}!`, description);
      }
      break;
    }
    default:
      onPhaseEvent(event);
  }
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
  if (!isScreenOpen || screenAge < MENU_GRACE_SECONDS) return;
  if (run.phase === Phase.Upgrade) {
    const upgrade = run.upgradeChoices[["Digit1", "Digit2", "Digit3"].indexOf(event.code)];
    if (upgrade) pickUpgrade(upgrade);
    else if (event.code === "KeyR" && run.rerollsLeft > 0) {
      rerollUpgrades(run);
      sound.click();
      showUpgrades();
    }
  } else if (event.code === "Enter" && document.activeElement === document.body) {
    screenRoot.querySelector<HTMLButtonElement>(".primary")?.click();
  }
});
window.addEventListener("pointerdown", () => sound.unlock());
window.addEventListener("blur", () => pause());
document.addEventListener("visibilitychange", () => (document.hidden ? sound.suspend() : sound.resume()));

let lastFrameAt = performance.now();
let accumulator = 0;

function frame(now: number): void {
  const realDt = Math.min(MAX_FRAME_SECONDS, (now - lastFrameAt) / 1000);
  lastFrameAt = now;
  const time = now / 1000;
  screenAge += realDt;
  driveMenuWithGamepad();

  slowMotionTime = Math.max(0, slowMotionTime - realDt);
  hitStopTime = Math.max(0, hitStopTime - realDt);
  const dt = hitStopTime > 0 ? 0 : realDt * (slowMotionTime > 0 ? 0.3 : 1);
  if (isPlaying()) {
    const intent = controls.read();
    accumulator += dt;
    while (accumulator >= SIM_DT) {
      step(run, intent, SIM_DT);
      accumulator -= SIM_DT;
    }
  }
  drainEvents();
  introduceNewBugs();
  if (run.phase === Phase.Upgrade && !isScreenOpen) showUpgrades();
  if (gameOverIn !== null) {
    gameOverIn -= realDt;
    if (gameOverIn <= 0) endRun(false);
  }

  const act = themeIndexForWave(run.wave);
  if (run.phase !== Phase.Title) {
    hud.update(run);
    sound.setMood(act, run.bugs.some((b) => BUG_SPECS[b.kind].isBoss));
  }
  stage.render(run, time, realDt, profile.settings);
  if (stage.world.atmosphere.didThunder) sound.thunder();
  requestAnimationFrame(frame);
}

applySettings();
showMenu();
requestAnimationFrame(frame);

declare global {
  interface Window {
    /** Debug handle for poking at the running game from the devtools console. */
    clawdGame: { state: () => GameState };
  }
}
window.clawdGame = { state: () => run };
