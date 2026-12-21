import { BUG_LOOKS } from "./render/bugs";
import { powerUpColor } from "./render/props";
import { TOWER_COLORS } from "./render/towers";
import type { Sound } from "./audio/sound";
import type { Settings } from "./meta/profile";
import { BUG_SPECS } from "./sim/bugs";
import { EMPTY_CHEST_TOKENS } from "./sim/chests";
import { QUESTS } from "./sim/quests";
import { PowerUpKind, type GameEvent, type GameState } from "./sim/state";
import { TowerKind } from "./sim/towers";
import { upgradeById } from "./sim/upgrades";
import type { Vec2 } from "./sim/vec";
import type { Stage } from "./stage";
import type { Notices } from "./ui/notices";

/** Metres from Clawd at which a sound is fully to one side. */
const PAN_WIDTH = 16;

const POWER_UP_TEXT: Record<PowerUpKind, [string, string]> = {
  [PowerUpKind.Coffee]: ["Coffee!", "everything is faster"],
  [PowerUpKind.Breakpoint]: ["Breakpoint!", "all bugs are paused"],
  [PowerUpKind.RubberDuck]: ["Rubber duck!", "bugs stop to explain themselves"],
  [PowerUpKind.SandBucket]: ["Bucket of sand!", "the castle is patched up"],
  [PowerUpKind.Chest]: ["Release notes!", "see what shipped"],
};

/** Everything an event can be felt through. */
export interface Feedback {
  stage: Stage;
  sound: Sound;
  notices: Pick<Notices, "announce" | "toast">;
  settings: Settings;
  slowDown(seconds: number): void;
  /** Holds the action still for an instant so a critical hit lands. */
  pauseOnHit(): void;
  flashDanger(): void;
  rumble(strength: number, milliseconds: number): void;
}

const panFrom = (run: GameState) => (pos: Vec2): number => (pos.x - run.clawd.pos.x) / PAN_WIDTH;

function presentQuestEvent(event: GameEvent, { stage: { effects }, sound, notices }: Feedback): boolean {
  switch (event.type) {
    case "quest-started":
      sound.ticketOpened();
      return true;
    case "packet-collected":
      sound.token(0);
      effects.ring(event.pos, 2, 0x6bb8ff, 0.35);
      return true;
    case "quest-completed":
      sound.ticketClosed();
      effects.confetti(event.pos, 60);
      notices.toast(`Ticket closed: ${QUESTS[event.kind].title}`, "A release is waiting for you.");
      return true;
    case "quest-failed":
      sound.ticketFailed();
      notices.toast("Ticket expired:", QUESTS[event.kind].title);
      return true;
    case "chest-opened": {
      sound.chest(event.ids.length);
      effects.confetti(event.pos, 50 + event.ids.length * 40);
      effects.ring(event.pos, 5, 0xffd35c, 0.7);
      const upgrades = event.ids.map(upgradeById);
      const title = upgrades.some((u) => u.evolvesFrom) ? "Evolved!" : upgrades.length > 1 ? "Major release!" : "Release!";
      notices.announce(title, upgrades.length > 0 ? upgrades.map((u) => `${u.icon} ${u.title}`).join("   ") : `+${EMPTY_CHEST_TOKENS} tokens`, 2.2);
      return true;
    }
    default:
      return false;
  }
}

function presentDefenceEvent(event: GameEvent, run: GameState, { stage: { effects }, sound, notices, rumble }: Feedback): boolean {
  const panOf = panFrom(run);
  switch (event.type) {
    case "tower-built":
      sound.towerBuilt(event.level);
      effects.burst(event.pos, 0xe8c286, 26, { speed: 4, height: 0.3 });
      effects.ring(event.pos, 2, TOWER_COLORS[event.kind], 0.4);
      return true;
    case "tower-recycled":
      sound.towerRecycled();
      effects.burst(event.pos, 0xe8c286, 30, { speed: 3, height: 0.6 });
      return true;
    case "tower-fired":
      sound.towerFired(event.kind, panOf(event.from));
      if (event.kind === TowerKind.UnitTest) effects.tracer(event.from, event.to, TOWER_COLORS[event.kind]);
      return true;
    case "coconut-landed":
      sound.coconut(panOf(event.pos));
      effects.burst(event.pos, 0xf2d39b, 12, { speed: 4, height: 0.1 });
      effects.ring(event.pos, event.radius, 0xc98d4e, 0.25);
      return true;
    case "slam-telegraphed":
      sound.slamWarning(panOf(event.pos));
      return true;
    case "slam-landed":
      sound.slam(event.isClawdHit, panOf(event.pos));
      effects.burst(event.pos, 0xe8c286, 30, { speed: 6, height: 0.1 });
      effects.ring(event.pos, event.radius * 1.3, 0xff5b4d, 0.35);
      effects.shake(event.isClawdHit ? 0.7 : 0.35);
      if (event.isClawdHit) {
        effects.floatText(run.clawd.pos, "stunned!", "hurt");
        rumble(0.8, 260);
      }
      return true;
    case "boss-enraged":
      sound.bossEnraged();
      effects.shake(0.6);
      effects.ring(event.pos, 7, 0xff2a1a, 0.6);
      notices.announce(`${BUG_SPECS[event.kind].displayName} is thrashing!`, "", 1.8);
      return true;
    case "regression-pulse":
      sound.regression(panOf(event.pos));
      effects.ring(event.pos, event.radius, 0xe86aa6, 0.5);
      return true;
    case "claw-thrown":
      sound.clawThrown(panOf(event.pos));
      return true;
    default:
      return false;
  }
}

/** Shows and sounds out one event. Returns false for events that are about the run rather than the beach. */
export function presentEvent(event: GameEvent, run: GameState, feedback: Feedback): boolean {
  if (presentQuestEvent(event, feedback) || presentDefenceEvent(event, run, feedback)) return true;
  const { stage, sound, notices, settings, rumble } = feedback;
  const { effects } = stage;
  const panOf = panFrom(run);
  switch (event.type) {
    case "snap":
      stage.playSnap();
      sound.snap(event.hits, panOf(event.pos));
      effects.ring(event.pos, event.radius, 0xffffff, 0.22);
      if (event.hits >= 3) effects.shake(0.2);
      break;
    case "bug-hit":
      effects.burst(event.pos, 0xfff1d6, 4, { speed: 2.5 });
      if (event.isCrit) {
        sound.crit(panOf(event.pos));
        feedback.pauseOnHit();
      }
      if (settings.showDamageNumbers && (event.isCrit || event.damage > 1)) {
        effects.floatText(event.pos, `${Math.round(event.damage)}${event.isCrit ? "!" : ""}`, event.isCrit ? "crit" : "damage");
      }
      break;
    case "chain":
      effects.arc(event.from, event.to, 0xfff27a);
      sound.chain(panOf(event.to));
      break;
    case "bug-killed": {
      const isBoss = BUG_SPECS[event.kind].isBoss;
      effects.burst(event.pos, BUG_LOOKS[event.kind].body, isBoss ? 90 : 14, { speed: isBoss ? 8 : 4.5 });
      effects.floatText(event.pos, `+${event.points}`, event.points >= 100 ? "big" : "");
      sound.squash(run.combo, panOf(event.pos));
      if (isBoss) {
        effects.shake(1);
        effects.ring(event.pos, 9, BUG_LOOKS[event.kind].body, 0.8);
        feedback.slowDown(0.9);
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
      sound.surfaced(panOf(event.pos));
      break;
    case "boss-spawned":
      effects.shake(0.5);
      notices.announce(BUG_SPECS[event.kind].displayName, BUG_SPECS[event.kind].description, 3.2);
      break;
    case "feature-escaped":
      effects.burst(event.pos, 0xffc93c, 12);
      notices.toast("The Feature got away.", "It has been moved to the next sprint.");
      break;
    case "castle-hit":
      effects.burst(event.pos, 0xe8c286, 18);
      effects.floatText(event.pos, `-${event.damage}`, "hurt");
      effects.shake(0.35 + event.damage * 0.08);
      sound.castleHit(event.damage);
      rumble(0.6, 180);
      if (!settings.reduceFlashing) {
        feedback.flashDanger();
      }
      break;
    case "token-collected":
      sound.token(panOf(event.pos));
      break;
    case "power-up-collected": {
      const [title, text] = POWER_UP_TEXT[event.kind];
      if (event.kind !== PowerUpKind.Chest) notices.toast(title, text);
      sound.powerUp(event.kind);
      effects.ring(event.pos, 3, powerUpColor(event.kind), 0.5);
      if (event.kind === PowerUpKind.Breakpoint) effects.disc(event.pos, 18, 0x9fd8ff, 0.7);
      break;
    }
    case "bubble-fired":
      sound.bubble(panOf(event.pos));
      break;
    case "bubble-popped":
      sound.bubblePop(panOf(event.pos));
      effects.ring(event.pos, event.radius, 0xbfeaff, 0.2);
      break;
    case "dash":
      effects.burst(event.pos, 0xf2d39b, 10, { speed: 3, height: 0.1 });
      sound.dash(panOf(event.pos));
      break;
    case "ultrathink":
      effects.disc(event.pos, event.radius, 0xc38bff, 0.6);
      effects.ring(event.pos, event.radius, 0xc38bff, 0.6);
      effects.ring(event.pos, event.radius * 0.7, 0x8fb8ff, 0.45);
      effects.burst(event.pos, 0xc38bff, 50, { speed: 8 });
      effects.shake(0.7);
      feedback.slowDown(0.25);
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
      return false;
  }
  return true;
}
