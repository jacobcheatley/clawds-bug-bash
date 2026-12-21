import { BUG_SPECS } from "../sim/bugs";
import { comboMultiplier, COMBO_WINDOW_SECONDS, CONTEXT_MAX } from "../sim/combat";
import { COFFEE_SECONDS, FREEZE_SECONDS } from "../sim/pickups";
import { Phase, type GameState } from "../sim/state";
import { UPGRADES, type UpgradeLevels } from "../sim/upgrades";
import { MUTATORS } from "../sim/waves";
import type { Thumbnails } from "../render/thumbnails";
import { QUESTS, questProgress } from "../sim/quests";
import { earlyBonus } from "../sim/game";
import type { BuildPanel } from "./buildPanel";
import { h } from "./dom";
import { wavePreview } from "./wavePreview";

export function buildList(levels: UpgradeLevels): HTMLElement {
  const owned = UPGRADES.filter((u) => (levels[u.id] ?? 0) > 0);
  return h("div", { class: "build" }, ...owned.map((u) =>
    h("span", { class: u.evolvesFrom ? "chip evolved" : "chip", title: `${u.title}: ${u.description}` }, u.icon, u.maxLevel > 1 ? h("b", {}, String(levels[u.id])) : null),
  ));
}

class Bar {
  private readonly fill = h("div");
  readonly root: HTMLElement;

  constructor(className: string) {
    this.root = h("div", { class: `bar ${className}` }, this.fill);
  }

  set(fraction: number): void {
    this.fill.style.width = `${Math.max(0, Math.min(1, fraction)) * 100}%`;
  }
}

export class Hud {
  private readonly score = h("div", { class: "score" });
  private readonly combo = h("div", { class: "combo" });
  private readonly comboBar = new Bar("combo-bar");
  private readonly wave = h("div", { class: "wave" });
  private readonly remaining = h("div", { class: "remaining" });
  private readonly castleText = h("span");
  private readonly castleBar = new Bar("castle-bar");
  private readonly contextBar = new Bar("context-bar");
  private readonly contextLabel = h("div", { class: "label" });
  private readonly dashBar = new Bar("dash-bar");
  private readonly bossName = h("div", { class: "label" });
  private readonly bossBar = new Bar("boss-bar");
  private readonly boss = h("div", { class: "boss" }, this.bossName, this.bossBar.root);
  private readonly timers = h("div", { class: "timers" });
  private readonly build = h("div");
  private readonly bank = h("div", { class: "bank", title: "Tokens to build with" });
  private readonly preview = h("div");
  private readonly callWave: HTMLButtonElement;
  private readonly ticketTitle = h("b");
  private readonly ticketTime = h("span");
  private readonly ticketText = h("small");
  private readonly ticketBar = new Bar("ticket-bar");
  private readonly ticket = h("div", { class: "ticket" }, h("div", { class: "ticket-head" }, this.ticketTitle, this.ticketTime), this.ticketText, this.ticketBar.root);
  private readonly hint = h("div", { class: "coach" });
  private shownLevels: UpgradeLevels | null = null;
  private previewedWave = 0;
  private shownBank = 0;

  constructor(private readonly root: HTMLElement, buildPanel: BuildPanel, onPause: () => void, onCallWave: () => void) {
    this.callWave = h("button", { class: "small call-wave", onClick: onCallWave });
    // A button left focused would be pressed again by Enter.
    root.addEventListener("click", () => (document.activeElement as HTMLElement | null)?.blur());
    root.append(
      h("div", { class: "hud-left" }, this.score, this.combo, this.comboBar.root, this.build),
      h("div", { class: "hud-center" }, h("div", { class: "panel" }, this.wave, this.remaining, this.preview, this.callWave), this.boss),
      h("div", { class: "hud-right" },
        h("div", { class: "label" }, "🏰 main ", this.castleText), this.castleBar.root, this.timers,
        h("button", { class: "small pause-button", onClick: onPause, title: "Pause (P)" }, "❚❚"),
        this.ticket,
      ),
      h("div", { class: "hud-bottom" }, this.hint, buildPanel.root,
        h("div", { class: "panel vitals" }, this.bank, h("div", { class: "charge" }, this.contextLabel, this.contextBar.root, this.dashBar.root))),
    );
  }

  show(isVisible: boolean): void {
    this.root.classList.toggle("hidden", !isVisible);
  }

  update(state: GameState, thumbnails: Thumbnails, hint: string | null): void {
    this.score.textContent = state.score.toLocaleString();
    const hasCombo = state.combo >= 2;
    this.combo.textContent = hasCombo ? `${state.combo} combo  ×${comboMultiplier(state.combo)}` : "";
    this.comboBar.root.style.visibility = hasCombo ? "visible" : "hidden";
    this.comboBar.set(state.comboTimer / COMBO_WINDOW_SECONDS);

    const mutator = state.mutator ? ` · ${MUTATORS[state.mutator].title}` : "";
    this.wave.textContent = `Wave ${state.wave}${mutator}`;
    const count = state.spawnQueue.length + state.bugs.length;
    this.remaining.textContent = state.phase === Phase.Playing ? `${count} bug${count === 1 ? "" : "s"} left` : state.phase === Phase.Prep ? `lands in ${Math.ceil(state.phaseTimer)}s` : "";
    this.updatePrep(state, thumbnails);
    this.updateTicket(state);
    this.hint.textContent = hint ?? "";
    this.hint.style.display = hint === null ? "none" : "";

    this.bank.textContent = `🪙 ${state.bank}`;
    if (state.bank > this.shownBank) this.bank.animate([{ transform: "scale(1.18)" }, { transform: "none" }], { duration: 160 });
    this.shownBank = state.bank;

    this.castleText.textContent = `${state.castleHp}/${state.castleMaxHp}`;
    this.castleBar.set(state.castleHp / state.castleMaxHp);
    this.root.classList.toggle("castle-low", state.castleHp / state.castleMaxHp <= 0.3);

    const isFull = state.context >= CONTEXT_MAX;
    this.contextLabel.textContent = isFull ? "ultrathink ready! [Q]" : "context window";
    this.contextBar.set(state.context / CONTEXT_MAX);
    this.root.classList.toggle("context-full", isFull);
    this.dashBar.set(1 - state.clawd.dashCooldown / state.stats.dashCooldownSeconds);

    const boss = state.bugs.find((b) => BUG_SPECS[b.kind].isBoss);
    this.boss.style.display = boss ? "" : "none";
    if (boss) {
      this.bossName.textContent = BUG_SPECS[boss.kind].displayName;
      this.bossBar.set(boss.hp / boss.maxHp);
    }

    const timers: Array<[string, number]> = [["☕", state.coffeeTimeLeft / COFFEE_SECONDS], ["⏸", state.freezeTimeLeft / FREEZE_SECONDS]];
    this.timers.textContent = timers.filter(([, left]) => left > 0).map(([icon, left]) => `${icon} ${"▮".repeat(Math.ceil(left * 8))}`).join("  ");

    if (this.shownLevels !== state.levels) {
      this.shownLevels = state.levels;
      this.build.replaceChildren(buildList(state.levels));
    }
  }

  private updatePrep(state: GameState, thumbnails: Thumbnails): void {
    const isPrep = state.phase === Phase.Prep;
    this.preview.style.display = this.callWave.style.display = isPrep ? "" : "none";
    if (!isPrep) return;
    const bonus = earlyBonus(state);
    this.callWave.textContent = `Start wave${bonus > 0 ? ` +🪙 ${bonus}` : ""}`;
    if (this.previewedWave === state.wave) return;
    this.previewedWave = state.wave;
    this.preview.replaceChildren(wavePreview(state.config.seed, state.wave, thumbnails));
  }

  /** A new run may have the same wave number but a different seed. */
  reset(): void {
    this.previewedWave = 0;
  }

  private updateTicket(state: GameState): void {
    const { quest } = state;
    this.ticket.style.display = quest ? "" : "none";
    if (!quest) return;
    const { icon, title, instruction } = QUESTS[quest.kind];
    this.ticketTitle.textContent = `${icon} ${title}`;
    this.ticketTime.textContent = `${Math.ceil(quest.timeLeft)}s`;
    this.ticketText.textContent = instruction;
    this.ticketBar.set(questProgress(state));
  }
}
