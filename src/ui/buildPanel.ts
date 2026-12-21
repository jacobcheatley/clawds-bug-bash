import { Phase, type GameState } from "../sim/state";
import { buildCost, buildTower, canBuild, padInReach, recycleTower, recycleValue, TowerKind, towerOnPad, TOWERS, towerUpgradeCost, upgradeTower } from "../sim/towers";
import { h } from "./dom";

export interface BuildOption {
  icon: string;
  title: string;
  note: string;
  isAvailable: boolean;
  choose(): boolean;
}

/** What Clawd can do at the pad beside it; empty when there is no pad in reach. */
export function buildOptions(state: GameState): BuildOption[] {
  const pad = canBuild(state) ? padInReach(state) : null;
  if (pad === null) return [];
  const tower = towerOnPad(state, pad);
  if (!tower) {
    return Object.values(TowerKind).map((kind) => {
      const cost = buildCost(state, kind);
      return { icon: TOWERS[kind].icon, title: TOWERS[kind].displayName, note: `🪙 ${cost}`, isAvailable: state.bank >= cost, choose: () => buildTower(state, pad, kind) };
    });
  }
  const cost = towerUpgradeCost(state, tower);
  return [
    {
      icon: "⬆️", title: cost === null ? "Top level" : `Level ${tower.level + 1}`, note: cost === null ? "maxed" : `🪙 ${cost}`,
      isAvailable: cost !== null && state.bank >= cost, choose: () => upgradeTower(state, tower),
    },
    { icon: "♻️", title: "Recycle", note: `+🪙 ${recycleValue(tower)}`, isAvailable: true, choose: () => recycleTower(state, tower) },
  ];
}

function panelTitle(state: GameState): string {
  const pad = padInReach(state);
  const tower = pad === null ? undefined : towerOnPad(state, pad);
  return tower ? `${TOWERS[tower.kind].displayName}, level ${tower.level}: ${TOWERS[tower.kind].description.toLowerCase()}` : "Build a tower";
}

/** The strip of build choices, shared by keyboard, gamepad and touch. */
export class BuildPanel {
  readonly root = h("div", { class: "build-panel" });
  private shown = "";
  private selected = 0;
  private options: BuildOption[] = [];

  constructor(private readonly onChoose: (isDone: boolean) => void) {}

  update(state: GameState): void {
    this.options = buildOptions(state);
    this.selected = Math.min(this.selected, Math.max(0, this.options.length - 1));
    const title = this.options.length > 0 ? panelTitle(state) : "";
    // Rebuilding only on change keeps a button alive for the whole of a tap.
    const signature = JSON.stringify([state.phase, title, this.selected, this.options]);
    if (signature === this.shown) return;
    this.shown = signature;
    this.root.classList.toggle("open", this.options.length > 0);
    this.root.classList.toggle("compact", state.phase === Phase.Playing);
    if (this.options.length === 0) return;
    this.root.replaceChildren(
      h("div", { class: "label" }, title),
      h("div", { class: "row" }, ...this.options.map((option, i) => {
        const classes = ["build-option", option.isAvailable ? "" : "poor", i === this.selected ? "selected" : ""].join(" ");
        const hint = Object.values(TOWERS).find((t) => t.displayName === option.title)?.description ?? "";
        return h("button", { class: classes, onClick: () => this.choose(i), title: hint },
          h("kbd", {}, String(i + 1)), h("span", { class: "option-icon" }, option.icon), h("b", {}, option.title), hint ? h("small", {}, hint) : null, h("span", { class: "price" }, option.note));
      })),
    );
  }

  choose(index: number): void {
    const option = this.options[index];
    if (option) this.onChoose(option.choose());
  }

  selectNext(): void {
    if (this.options.length > 0) this.selected = (this.selected + 1) % this.options.length;
  }

  chooseSelected(): void {
    this.choose(this.selected);
  }
}
