import { BUG_SPECS } from "../sim/bugs";
import { comboMultiplier, COMBO_WINDOW_SECONDS, CONTEXT_MAX } from "../sim/combat";
import { COFFEE_SECONDS, FREEZE_SECONDS } from "../sim/pickups";
import { Phase, type GameState } from "../sim/state";
import { UPGRADES, type UpgradeLevels } from "../sim/upgrades";
import { MUTATORS } from "../sim/waves";
import { h } from "./dom";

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
  private shownLevels: UpgradeLevels | null = null;

  constructor(private readonly root: HTMLElement, onPause: () => void) {
    root.append(
      h("div", { class: "hud-left" }, this.score, this.combo, this.comboBar.root, this.build),
      h("div", { class: "hud-center" }, h("div", { class: "panel" }, this.wave, this.remaining), this.boss),
      h("div", { class: "hud-right" },
        h("div", { class: "label" }, "🏰 main ", this.castleText), this.castleBar.root, this.timers,
        h("button", { class: "small pause-button", onClick: onPause, title: "Pause (P)" }, "❚❚"),
      ),
      h("div", { class: "hud-bottom panel" }, this.contextLabel, this.contextBar.root, this.dashBar.root),
    );
  }

  show(isVisible: boolean): void {
    this.root.classList.toggle("hidden", !isVisible);
  }

  update(state: GameState): void {
    this.score.textContent = state.score.toLocaleString();
    const hasCombo = state.combo >= 2;
    this.combo.textContent = hasCombo ? `${state.combo} combo  ×${comboMultiplier(state.combo)}` : "";
    this.comboBar.root.style.visibility = hasCombo ? "visible" : "hidden";
    this.comboBar.set(state.comboTimer / COMBO_WINDOW_SECONDS);

    const mutator = state.mutator ? ` · ${MUTATORS[state.mutator].title}` : "";
    this.wave.textContent = `Wave ${state.wave}${mutator}`;
    const count = state.spawnQueue.length + state.bugs.length;
    this.remaining.textContent = state.phase === Phase.Playing ? `${count} bug${count === 1 ? "" : "s"} left` : "get ready";

    this.castleText.textContent = `${state.castleHp}/${state.castleMaxHp}`;
    this.castleBar.set(state.castleHp / state.castleMaxHp);
    this.root.classList.toggle("castle-low", state.castleHp / state.castleMaxHp <= 0.3);

    const isFull = state.context >= CONTEXT_MAX;
    this.contextLabel.textContent = isFull ? "press Q to ultrathink!" : "context window";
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
}
