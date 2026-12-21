import { ACHIEVEMENT_SHELLS, AchievementId, ACHIEVEMENTS } from "../meta/achievements";
import { HatId, HATS } from "../meta/hats";
import { localDateKey, ownsHat, perkCost, Quality, type Profile, type Settings } from "../meta/profile";
import type { RunResult } from "../meta/runTracker";
import type { Thumbnails } from "../render/thumbnails";
import { BUG_SPECS, BugKind } from "../sim/bugs";
import { DIFFICULTIES, Difficulty } from "../sim/difficulty";
import { PerkId, PERKS } from "../sim/perks";
import type { GameState } from "../sim/state";
import { evolutionUsing, upgradeById, type Upgrade } from "../sim/upgrades";
import { h, image } from "./dom";
import { buildList } from "./hud";

const shells = (amount: number): string => `🐚 ${amount.toLocaleString()}`;

export interface MenuActions {
  play(): void;
  playDaily(): void;
  openShop(): void;
  openTracker(): void;
  openSettings(): void;
  setDifficulty(difficulty: Difficulty): void;
}

export function menuScreen(profile: Profile, actions: MenuActions): HTMLElement {
  const today = localDateKey(new Date());
  const dailyBest = profile.dailyDate === today ? ` · best ${profile.dailyBest.toLocaleString()}` : "";
  const { difficulty } = profile.settings;
  const stats = profile.runs > 0 ? `Best score ${profile.bestScore.toLocaleString()} · best wave ${profile.bestWave} · ${shells(profile.shells)}` : "Fifteen waves. Three bosses. One very determined crab.";
  return h("div", { class: "screen menu" },
    h("div", { class: "menu-top" },
      h("h1", {}, "Clawd's ", h("span", {}, "Bug Bash")),
      h("p", { class: "tagline" }, "Bugs are crawling out of the sea toward ", h("code", {}, "main"), "."),
    ),
    h("div", { class: "menu-bottom" },
      h("div", { class: "segmented" }, ...Object.values(Difficulty).map((d) =>
        h("button", { class: d === difficulty ? "active" : "", title: DIFFICULTIES[d].tagline, onClick: () => actions.setDifficulty(d) }, DIFFICULTIES[d].displayName),
      )),
      h("p", { class: "hint" }, `${DIFFICULTIES[difficulty].tagline} · shells ×${DIFFICULTIES[difficulty].rewardMultiplier}`),
      h("button", { class: "primary", onClick: actions.play }, "Play"),
      h("div", { class: "row" },
        h("button", { onClick: actions.playDaily, title: "Same bugs for everyone today. Normal difficulty, no shop perks." }, "📅 Daily build"),
        h("button", { onClick: actions.openShop }, "🐚 Shell shop"),
        h("button", { onClick: actions.openTracker }, "🐛 Bug tracker"),
        h("button", { onClick: actions.openSettings }, "⚙️ Settings"),
      ),
      h("p", { class: "hint" }, stats + dailyBest),
      h("p", { class: "keys" },
        h("kbd", {}, "WASD"), " move  ", h("kbd", {}, "Space"), " snap  ", h("kbd", {}, "Shift"), " dash  ", h("kbd", {}, "Q"), " ultrathink  ", h("kbd", {}, "P"), " pause",
      ),
    ),
  );
}

const pageHeader = (title: string, note: string, onBack: () => void): HTMLElement =>
  h("header", {}, h("button", { class: "small", onClick: onBack }, "← Back"), h("h2", {}, title), h("span", { class: "balance" }, note));

export interface ShopActions {
  buyPerk(id: PerkId): void;
  wearHat(id: HatId): void;
  back(): void;
}

export function shopScreen(profile: Profile, thumbnails: Thumbnails, actions: ShopActions): HTMLElement {
  const perkCard = (id: PerkId) => {
    const perk = PERKS[id];
    const level = profile.perks[id];
    const cost = perkCost(profile, id);
    return h("button", { class: "tile", disabled: cost === null || cost > profile.shells, onClick: () => actions.buyPerk(id) },
      h("span", { class: "tile-icon" }, perk.icon),
      h("b", {}, perk.title),
      h("small", {}, perk.description),
      h("span", { class: "pips" }, "●".repeat(level) + "○".repeat(perk.costs.length - level)),
      h("span", { class: "price" }, cost === null ? "maxed" : shells(cost)),
    );
  };
  const hatCard = (id: HatId) => {
    const { title, source } = HATS[id];
    const isOwned = ownsHat(profile, id);
    const isWorn = profile.hat === id;
    const price = isWorn ? "wearing" : isOwned ? "wear" : source.kind === "shells" ? shells(source.cost) : source.kind === "achievement" ? `🔒 ${ACHIEVEMENTS[source.id].title}` : "";
    const canClick = isOwned || (source.kind === "shells" && source.cost <= profile.shells);
    return h("button", { class: isWorn ? "tile active" : "tile", disabled: !canClick, onClick: () => actions.wearHat(id) },
      image(thumbnails.hats[id], title), h("b", {}, title), h("span", { class: "price" }, price));
  };
  return h("div", { class: "screen page" },
    pageHeader("Shell shop", shells(profile.shells), actions.back),
    h("p", { class: "hint" }, "Every run earns shells. Perks are permanent."),
    h("div", { class: "tiles" }, ...Object.values(PerkId).map(perkCard)),
    h("h3", {}, "Hats"),
    h("div", { class: "tiles" }, ...Object.values(HatId).map(hatCard)),
  );
}

export function trackerScreen(profile: Profile, thumbnails: Thumbnails, onBack: () => void): HTMLElement {
  const bugCard = (kind: BugKind) => {
    const count = profile.bugsSquashed[kind] ?? 0;
    const spec = BUG_SPECS[kind];
    const isKnown = count > 0;
    return h("div", { class: isKnown ? "tile" : "tile unknown" },
      image(thumbnails.bugs[kind], isKnown ? spec.displayName : "Undiscovered bug"),
      h("b", {}, isKnown ? spec.displayName : "???"),
      h("small", {}, isKnown ? spec.description : "Not squashed yet."),
      h("span", { class: "price" }, isKnown ? `${count.toLocaleString()} closed` : "open"),
    );
  };
  const achievementCard = (id: AchievementId) => {
    const { icon, title, description } = ACHIEVEMENTS[id];
    const isEarned = profile.achievements.includes(id);
    return h("div", { class: isEarned ? "tile active" : "tile unknown" },
      h("span", { class: "tile-icon" }, icon), h("b", {}, title), h("small", {}, description),
      h("span", { class: "price" }, isEarned ? "earned" : `+${shells(ACHIEVEMENT_SHELLS)}`));
  };
  return h("div", { class: "screen page" },
    pageHeader("Bug tracker", `${profile.achievements.length}/${Object.values(AchievementId).length} achievements`, onBack),
    h("div", { class: "tiles" }, ...Object.values(BugKind).map(bugCard)),
    h("h3", {}, "Achievements"),
    h("div", { class: "tiles" }, ...Object.values(AchievementId).map(achievementCard)),
  );
}

type NumberSetting = "musicVolume" | "sfxVolume" | "screenShake";
type ToggleSetting = "showDamageNumbers" | "reduceFlashing" | "festiveDecorations";

export function settingsScreen(settings: Settings, onChange: () => void, onBack: () => void): HTMLElement {
  const slider = (label: string, key: NumberSetting) => {
    const range = h("input");
    Object.assign(range, { type: "range", min: "0", max: "1", step: "0.05", value: String(settings[key]) });
    const readout = h("output", {}, `${Math.round(settings[key] * 100)}%`);
    range.addEventListener("input", () => {
      settings[key] = Number(range.value);
      readout.textContent = `${Math.round(settings[key] * 100)}%`;
      onChange();
    });
    return h("label", { class: "setting" }, h("span", {}, label), range, readout);
  };
  const checkbox = (label: string, isChecked: boolean, set: (value: boolean) => void) => {
    const box = h("input");
    box.type = "checkbox";
    box.checked = isChecked;
    box.addEventListener("change", () => {
      set(box.checked);
      onChange();
    });
    return h("label", { class: "setting" }, h("span", {}, label), box);
  };
  const toggle = (label: string, key: ToggleSetting) => checkbox(label, settings[key], (value) => (settings[key] = value));
  return h("div", { class: "screen page narrow" },
    pageHeader("Settings", "", onBack),
    slider("Music", "musicVolume"),
    slider("Sound effects", "sfxVolume"),
    slider("Screen shake", "screenShake"),
    checkbox("High quality (shadows, full resolution)", settings.quality === Quality.High, (value) => (settings.quality = value ? Quality.High : Quality.Low)),
    toggle("Damage numbers", "showDamageNumbers"),
    toggle("Reduce flashing", "reduceFlashing"),
    toggle("Festive decorations", "festiveDecorations"),
    h("p", { class: "hint" }, "Gamepad: stick to move, A snap, B dash, Y ultrathink, Start to pause. Touch controls appear on the first tap."),
  );
}

function evolutionHint(upgrade: Upgrade): string | null {
  const evolution = evolutionUsing(upgrade.id);
  if (!evolution?.evolvesFrom) return null;
  const partner = evolution.evolvesFrom.find((id) => id !== upgrade.id)!;
  return `Lv 2 with ${upgradeById(partner).title} Lv 2 evolves into ${evolution.icon} ${evolution.title}`;
}

export function upgradeScreen(state: GameState, onChoose: (upgrade: Upgrade) => void, onReroll: () => void): HTMLElement {
  const card = (upgrade: Upgrade, index: number) => {
    const level = state.levels[upgrade.id] ?? 0;
    const badge = upgrade.evolvesFrom ? "EVOLUTION" : upgrade.maxLevel === Infinity ? "instant" : level === 0 ? "new" : `level ${level} → ${level + 1}`;
    const hint = evolutionHint(upgrade);
    return h("button", { class: upgrade.evolvesFrom ? "card evolution" : "card", onClick: () => onChoose(upgrade) },
      h("span", { class: "badge" }, badge), h("kbd", {}, String(index + 1)),
      h("span", { class: "card-icon" }, upgrade.icon), h("b", {}, upgrade.title), h("p", {}, upgrade.description),
      hint ? h("small", {}, hint) : null);
  };
  return h("div", { class: "screen" },
    h("h2", {}, `Wave ${state.wave} cleared!`),
    h("p", {}, "Choose a patch for Clawd"),
    h("div", { class: "cards" }, ...state.upgradeChoices.map(card)),
    h("button", { class: "small", disabled: state.rerollsLeft === 0, onClick: onReroll }, `🎲 Reroll (${state.rerollsLeft} left) [R]`),
    buildList(state.levels),
  );
}

export interface PauseActions {
  resume(): void;
  settings(): void;
  endRun(): void;
}

export function pauseScreen(state: GameState, actions: PauseActions): HTMLElement {
  return h("div", { class: "screen" },
    h("h2", {}, "Paused"),
    h("p", {}, `Wave ${state.wave} · ${state.score.toLocaleString()} points`),
    buildList(state.levels),
    h("button", { class: "primary", onClick: actions.resume }, "Resume"),
    h("div", { class: "row" }, h("button", { onClick: actions.settings }, "⚙️ Settings"), h("button", { onClick: actions.endRun }, "End run, keep shells")),
  );
}

export function victoryScreen(state: GameState, onContinue: () => void, onFinish: () => void): HTMLElement {
  return h("div", { class: "screen" },
    h("h2", {}, "🚢 Shipped to production!"),
    h("p", {}, "The loop is broken and ", h("code", {}, "main"), " is green. The crabs will sing of this release."),
    h("p", { class: "big-score" }, state.score.toLocaleString()),
    h("button", { class: "primary", onClick: onContinue }, "Keep going: endless mode"),
    h("button", { onClick: onFinish }, "Finish here"),
  );
}

export function resultsScreen(state: GameState, result: RunResult, isVictory: boolean, onRetry: () => void, onMenu: () => void): HTMLElement {
  const stat = (label: string, value: string) => h("div", {}, h("b", {}, value), h("small", {}, label));
  return h("div", { class: "screen" },
    h("h2", {}, isVictory ? "Release complete" : "Merge conflict!"),
    h("p", { class: "big-score" }, state.score.toLocaleString()),
    result.isBestScore || result.isDailyBest ? h("p", { class: "new-best" }, result.isDailyBest ? "New daily best!" : "New best score!") : null,
    h("div", { class: "stats" },
      stat("wave", String(state.wave)), stat("bugs squashed", String(state.bugsSquashed)), stat("best combo", String(state.bestCombo)), stat("shells earned", `+${result.shellsEarned}`)),
    buildList(state.levels),
    h("button", { class: "primary", onClick: onRetry }, "Try again"),
    h("button", { onClick: onMenu }, "Menu and shop"),
  );
}
