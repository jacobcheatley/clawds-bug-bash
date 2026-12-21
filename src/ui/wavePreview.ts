import type { Thumbnails } from "../render/thumbnails";
import { BUG_SPECS, BugKind } from "../sim/bugs";
import { QUESTS } from "../sim/quests";
import { MUTATORS, wavePlanFor } from "../sim/waves";
import { h, image } from "./dom";

/** The bugs, twist and ticket a wave will bring, so building and upgrading are informed choices. */
export function wavePreview(seed: number, wave: number, thumbnails: Thumbnails): HTMLElement {
  const { spawns, mutator, quest } = wavePlanFor(seed, wave);
  const counts = new Map<BugKind, number>();
  // A Feature is a surprise, so it is left out.
  for (const { kind } of spawns) if (kind !== BugKind.Feature) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  const kinds = [...counts].sort(([a], [b]) => BUG_SPECS[b].points - BUG_SPECS[a].points);
  return h("div", { class: "wave-preview" },
    ...kinds.map(([kind, count]) =>
      h("span", { class: BUG_SPECS[kind].isBoss ? "preview-bug boss-bug" : "preview-bug", title: `${BUG_SPECS[kind].displayName}: ${BUG_SPECS[kind].description}` },
        image(thumbnails.bugs[kind], BUG_SPECS[kind].displayName), h("b", {}, BUG_SPECS[kind].isBoss ? BUG_SPECS[kind].displayName : `×${count}`))),
    mutator ? h("span", { class: "preview-note" }, `⚠ ${MUTATORS[mutator].title}: ${MUTATORS[mutator].description}`) : null,
    quest ? h("span", { class: "preview-note ticket-note" }, `${QUESTS[quest.kind].icon} Ticket: ${QUESTS[quest.kind].title}`) : null,
  );
}
