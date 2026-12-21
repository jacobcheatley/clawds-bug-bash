import { BUG_SPECS, type BugKind } from "../src/sim/bugs";
import { MODEL_LOOKS } from "../src/render/clawd";
import { MODELS, type ModelId } from "../src/sim/models";
import { evolutionUsing, upgradeById, type UpgradeId } from "../src/sim/upgrades";
import { h } from "../src/ui/dom";
import type { Cue } from "./cues";
import { easeIn, easeOut, mix, progress, smooth, spring } from "./ease";

/** Something drawn over the film. Every time is in beats from the start of its shot. */
export interface Graphic {
  /** Builds it in an empty layer and returns what redraws it for a given beat. */
  mount(layer: HTMLElement): (beat: number) => void;
  cues: readonly Cue[];
}

export type Colour = "cream" | "clawd" | "gold" | "think" | "sea" | "danger" | "ink";
type Place = "bottom-left" | "top-left" | "center" | "bottom" | "top";

const NEVER = Infinity;
const EXIT_BEATS = 0.4;

const show = (element: HTMLElement, transform: string, opacity: number): void => {
  element.style.transform = transform;
  element.style.opacity = String(opacity);
};

interface Word {
  text: string;
  at: number;
  colour?: Colour;
  /** Starts a new line. */
  isBreak?: boolean;
}

interface Placement {
  place?: Place;
  /** Multiplies the usual size. */
  size?: number;
  until?: number;
}

/** Big words that land one at a time. */
export function headline(words: readonly Word[], { place = "bottom-left", size = 1, until = NEVER }: Placement = {}): Graphic {
  return {
    cues: words.map(({ at }) => ({ at, play: ({ foley }) => foley.thud() })),
    mount(layer) {
      layer.classList.add(place);
      const lines: HTMLElement[] = [h("div", { class: "line" })];
      const elements = words.map(({ text, colour = "cream", isBreak }) => {
        const element = h("span", { class: `word ${colour}` }, text);
        if (isBreak) lines.push(h("div", { class: "line" }));
        lines[lines.length - 1].append(element);
        return element;
      });
      const block = h("div", { class: "headline" }, ...lines);
      block.style.fontSize = `${size}em`;
      layer.append(block);
      return (beat) => {
        const exit = progress(beat, until - EXIT_BEATS, EXIT_BEATS, easeIn);
        words.forEach(({ at }, i) => {
          const land = progress(beat, at, 0.45, easeOut);
          show(elements[i], `translateY(${exit * 40}%) scale(${mix(1.9, 1, land)}) rotate(${mix(-5, 0, land)}deg)`, beat < at ? 0 : Math.min(1, land * 2.5) * (1 - exit));
        });
      };
    },
  };
}

/** A line of monospace that types itself, such as a commit message. */
export function typed(text: string, at: number, { place = "bottom-left", until = NEVER, charsPerBeat = 22 }: Placement & { charsPerBeat?: number } = {}): Graphic {
  const characters = [...text];
  return {
    // Every other key is enough to sound like typing.
    cues: characters.flatMap((char, i) => (char === " " || i % 2 ? [] : [{ at: at + i / charsPerBeat, play: ({ foley }) => foley.key() }])),
    mount(layer) {
      layer.classList.add(place, "typed-layer");
      const written = h("span");
      const caret = h("i", { class: "caret" });
      const pill = h("div", { class: "typed" }, written, caret);
      layer.append(pill);
      return (beat) => {
        const count = Math.floor((beat - at) * charsPerBeat);
        written.textContent = characters.slice(0, Math.max(0, count)).join("");
        const isTyping = count < characters.length;
        caret.style.opacity = isTyping || beat % 1 < 0.5 ? "1" : "0";
        const exit = progress(beat, until - EXIT_BEATS, EXIT_BEATS, easeIn);
        show(pill, `translateX(${exit * -6}%)`, beat < at ? 0 : 1 - exit);
      };
    },
  };
}

/** One quiet line under a headline. */
export function caption(text: string, at: number, { place = "bottom-left", until = NEVER, size = 1 }: Placement = {}): Graphic {
  return {
    cues: [],
    mount(layer) {
      layer.classList.add(place, "caption-layer");
      const line = h("div", { class: "caption" }, text);
      line.style.fontSize = `${size}em`;
      layer.append(line);
      return (beat) => {
        const enter = progress(beat, at, 0.8, easeOut);
        const exit = progress(beat, until - EXIT_BEATS, EXIT_BEATS, easeIn);
        show(line, `translateY(${mix(60, 0, enter)}%)`, enter * (1 - exit));
      };
    },
  };
}

export function flash(at: number, colour: Colour = "cream", beats = 1): Graphic {
  return {
    cues: [],
    mount(layer) {
      layer.classList.add("fill", `on-${colour}`);
      return (beat) => {
        layer.style.opacity = beat < at ? "0" : String(1 - progress(beat, at, beats, easeOut));
      };
    },
  };
}

/** Darkens the picture so that words can be read, or fades it away entirely. */
export function shade(from: number, to: number, opacity: number, colour: Colour = "ink"): Graphic {
  return {
    cues: [],
    mount(layer) {
      layer.classList.add("fill", `on-${colour}`);
      return (beat) => {
        layer.style.opacity = String(progress(beat, from, to - from, smooth) * opacity);
      };
    },
  };
}

const SWEEP_BEATS = 1.1;
const SWEEP_STAGGER = 0.14;

/** Diagonal bands that hide the picture completely at `cut`. Give it to the shots on both sides to join them. */
export function sweep(cut: number, colours: readonly Colour[] = ["gold", "clawd", "ink"]): Graphic {
  const start = cut - (SWEEP_BEATS + SWEEP_STAGGER * (colours.length - 1)) / 2;
  return {
    // The shot that ends with a sweep makes the noise for both.
    cues: cut > 0 ? [{ at: start, play: ({ foley }) => foley.whoosh(1.4) }] : [],
    mount(layer) {
      const bands = colours.map((colour) => h("div", { class: `band on-${colour}` }));
      layer.append(...bands);
      return (beat) => bands.forEach((band, i) => {
        const across = progress(beat, start + i * SWEEP_STAGGER, SWEEP_BEATS, smooth);
        band.style.transform = `translateX(${mix(-115, 115, across)}%) skewX(-18deg)`;
      });
    },
  };
}

/** A shell with a prompt. Commands are typed; replies arrive whole. */
export function terminal(lines: readonly { at: number; command?: string; reply?: string; tone?: Colour }[], charsPerBeat: number): Graphic {
  return {
    cues: lines.flatMap(({ at, command }): Cue[] =>
      command
        ? [...command].map((_, i) => ({ at: at + i / charsPerBeat, play: ({ foley }) => foley.key() }))
        : [{ at, play: ({ foley }) => foley.thud() }]),
    mount(layer) {
      layer.classList.add("fill", "terminal");
      const elements = lines.map(({ command, reply = "", tone = "cream" }) =>
        command ? h("div", { class: "command" }, h("b", {}, "main $ "), h("span"), h("i", { class: "caret" })) : h("div", { class: `reply ${tone}` }, reply));
      layer.append(h("div", { class: "terminal-window" }, h("div", { class: "lights" }, h("i"), h("i"), h("i")), ...elements));
      return (beat) => lines.forEach(({ at, command }, i) => {
        elements[i].style.visibility = beat >= at ? "visible" : "hidden";
        if (!command) return;
        const count = Math.floor((beat - at) * charsPerBeat);
        elements[i].children[1].textContent = command.slice(0, Math.max(0, count));
        (elements[i].children[2] as HTMLElement).style.opacity = count <= command.length + 4 ? "1" : "0";
      });
    },
  };
}

/** The name of the game, one word a beat, over turning sun rays that then open onto the beach. */
export function titleCard(at: number, opensAt: number): Graphic {
  const words: [string, Colour][] = [["Clawd's", "cream"], ["Bug", "ink"], ["Bash", "ink"]];
  return {
    cues: [
      ...words.map((_, i) => ({ at: at + i, play: ({ foley }: { foley: { impact(): void } }) => foley.impact() })),
      { at: opensAt - 0.3, play: ({ foley }) => foley.whoosh(1.5) },
    ],
    mount(layer) {
      const rays = h("div", { class: "rays" });
      const card = h("div", { class: "fill on-clawd iris" }, rays);
      const elements = words.map(([text, colour]) => h("span", { class: `word ${colour}` }, text));
      const title = h("div", { class: "title-words" }, elements[0], h("div", { class: "line" }, elements[1], elements[2]));
      layer.classList.add("center");
      layer.append(card, title);
      return (beat) => {
        card.style.opacity = beat < at ? "0" : "1";
        rays.style.transform = `rotate(${beat * 5}deg)`;
        openIris(card, progress(beat, opensAt, 1.1, easeIn), 50, 50);
        const settle = progress(beat, opensAt, 1, smooth);
        elements.forEach((element, i) => {
          const land = progress(beat, at + i, 0.5, spring);
          show(element, `translateY(${mix(-70, 0, land)}%) rotate(${mix(i % 2 ? 9 : -9, i === 0 ? -3 : 2, land)}deg) scale(${mix(1.6, 1, land)})`, beat < at + i ? 0 : 1);
          if (settle > 0) element.classList.add("on-film");
          else element.classList.remove("on-film");
        });
        title.style.transform = `translateY(${settle * -25}rem) scale(${mix(1, 0.62, settle)})`;
      };
    },
  };
}

/** Cuts a growing round window in an element. Percentages say where. */
function openIris(element: HTMLElement, amount: number, x: number, y: number): void {
  const radius = amount * 125;
  element.style.maskImage = amount === 0 ? "none" : `radial-gradient(circle at ${x}% ${y}%, transparent ${radius}vh, black calc(${radius}vh + 1px))`;
  element.style.visibility = amount === 1 ? "hidden" : "visible";
}

/** A chapter opens as a new branch: the line forks, and its first commit becomes a window onto the film. */
export function branch(name: string, colour: Colour, opensAt: number): Graphic {
  const [nodeX, nodeY] = [74, 34];
  return {
    cues: [
      { at: 0, play: ({ foley }) => foley.whoosh(1) },
      { at: opensAt - 0.4, play: ({ foley }) => foley.thud() },
      { at: opensAt, play: ({ foley }) => foley.whoosh(1.2) },
      ...[...name].map((_, i) => ({ at: 0.3 + i / 20, play: ({ foley }: { foley: { key(): void } }) => foley.key() })),
    ],
    mount(layer) {
      layer.classList.add("fill", "on-ink", "branch");
      layer.innerHTML = `
        <svg viewBox="0 0 1600 900" preserveAspectRatio="none">
          <path class="trunk" pathLength="1" d="M -20 620 H 1620" />
          <path class="fork stroke-${colour}" pathLength="1" d="M 420 620 C 620 620 560 306 780 306 H 1184" />
          ${[140, 420, 980, 1330].map((x) => `<circle class="commit" cx="${x}" cy="620" r="17" />`).join("")}
        </svg>
        <i class="node on-${colour}"></i>
        <div class="branch-label"><b>git checkout -b</b> <span class="${colour}"></span></div>`;
      const [trunk, fork] = layer.querySelectorAll("path");
      const commits = layer.querySelectorAll("circle");
      const node = layer.querySelector<HTMLElement>(".node")!;
      const label = layer.querySelector("span")!;
      return (beat) => {
        const trunkDrawn = progress(beat, 0, 0.9, easeOut);
        trunk.style.strokeDashoffset = String(1 - trunkDrawn);
        fork.style.strokeDashoffset = String(1 - progress(beat, 0.5, opensAt - 1, smooth));
        commits.forEach((commit, i) => commit.setAttribute("r", String(17 * progress(beat, 0.15 + i * 0.15, 0.4, spring))));
        label.textContent = name.slice(0, Math.max(0, Math.floor((beat - 0.3) * 20)));
        node.style.transform = `translate(-50%, -50%) scale(${progress(beat, opensAt - 0.5, 0.45, spring)})`;
        openIris(layer, progress(beat, opensAt, 1, easeIn), nodeX, nodeY);
      };
    },
  };
}

/** The context window filling up, which is what ultrathink waits for. */
export function contextMeter(start: number, fullAt: number): Graphic {
  return {
    cues: [{ at: start, play: ({ foley }) => foley.riser(fullAt - start) }],
    mount(layer) {
      layer.classList.add("bottom");
      const fill = h("div");
      const reading = h("b");
      const meter = h("div", { class: "meter" }, h("div", { class: "meter-head" }, h("span", {}, "Context window"), reading), h("div", { class: "meter-track" }, fill));
      layer.append(meter);
      return (beat) => {
        const amount = progress(beat, start, fullAt - start, smooth);
        fill.style.width = `${amount * 100}%`;
        reading.textContent = `${Math.floor(amount * 100)}%`;
        const tremble = amount > 0.7 && amount < 1 ? Math.sin(beat * 60) * (amount - 0.7) * 1.6 : 0;
        show(meter, `translate(${tremble}rem, ${mix(18, 0, progress(beat, start - 0.4, 0.6, easeOut))}rem)`, beat < fullAt ? 1 : 0);
      };
    },
  };
}

function patchCard(id: UpgradeId, extraClass = ""): HTMLElement {
  const { icon, title, description } = upgradeById(id);
  return h("div", { class: `patch-card ${extraClass}` }, h("i", {}, icon), h("b", {}, title), h("p", {}, description));
}

/** Two upgrade cards crash together and leave the evolution they make in the game. */
export function mergePatches(left: UpgradeId, right: UpgradeId, mergesAt: number): Graphic {
  const evolution = evolutionUsing(left);
  if (!evolution?.evolvesFrom?.includes(right)) throw new Error(`${left} and ${right} do not evolve into anything`);
  return {
    cues: [
      { at: 0, play: ({ foley }) => foley.thud() },
      { at: 1, play: ({ foley }) => foley.thud() },
      { at: mergesAt - 1, play: ({ foley }) => foley.riser(1) },
      { at: mergesAt, play: ({ foley, sound }) => {
        foley.impact();
        sound.upgrade(true);
      } },
    ],
    mount(layer) {
      const rays = h("div", { class: "rays gold-rays" });
      const [a, b, result, plus] = [patchCard(left), patchCard(right), patchCard(evolution.id, "evolved"), h("div", { class: "plus" }, "+")];
      layer.classList.add("fill", "on-ink", "merge");
      layer.append(rays, a, b, plus, result);
      return (beat) => {
        const collide = progress(beat, mergesAt - 0.5, 0.5, easeIn);
        const wait = progress(beat, mergesAt - 1.2, 0.6, smooth) * (1 - collide);
        [a, b].forEach((card, i) => {
          const side = i === 0 ? -1 : 1;
          const enter = progress(beat, i, 0.6, spring);
          const x = side * (mix(120, 31, enter) + wait * 7 - collide * 31);
          show(card, `translate(-50%, -50%) translateX(${x}rem) rotate(${side * (mix(25, 5, enter) - collide * 5)}deg)`, beat < i || beat >= mergesAt ? 0 : 1);
        });
        show(plus, `translate(-50%, -50%) scale(${progress(beat, 1.4, 0.4, spring) * (1 - collide)})`, 1);
        const born = progress(beat, mergesAt, 0.7, spring);
        show(result, `translate(-50%, -50%) scale(${mix(0.4, 1.25, born)}) rotate(${mix(-14, -2, born)}deg)`, beat < mergesAt ? 0 : 1);
        show(rays, `rotate(${beat * 9}deg) scale(${born})`, beat < mergesAt ? 0 : 0.5);
      };
    },
  };
}

/** Hazard tape and two words nobody wants to read in a changelog. */
export function breakingChange(): Graphic {
  return {
    cues: [0, 1].map((at) => ({ at, play: ({ foley }) => foley.impact() })),
    mount(layer) {
      layer.classList.add("fill", "breaking");
      const tapes = [h("div", { class: "tape" }), h("div", { class: "tape" })];
      const words = [h("span", { class: "word danger" }, "Breaking"), h("span", { class: "word cream" }, "change")];
      layer.append(tapes[0], h("div", { class: "breaking-words" }, ...words), tapes[1]);
      return (beat) => {
        tapes.forEach((tape, i) => {
          tape.style.backgroundPositionX = `${(i === 0 ? 1 : -1) * beat * 8}rem`;
        });
        words.forEach((word, i) => {
          const land = progress(beat, i, 0.3, easeOut);
          const jolt = Math.sin(beat * 47) * Math.max(0, 1 - (beat - i) * 1.4);
          show(word, `translate(${jolt}rem, 0) scale(${mix(2.4, 1, land)})`, beat < i ? 0 : 1);
        });
      };
    },
  };
}

/** A boss's name, with its description from the bug tracker. */
export function bossPlate(kind: BugKind): Graphic {
  const { displayName, description } = BUG_SPECS[kind];
  const name = headline([{ text: displayName, at: 0, colour: "danger" }], { size: 0.92 });
  return stack(name, caption(description, 0.4));
}

/** Draws several graphics as one. */
function stack(...graphics: readonly Graphic[]): Graphic {
  return {
    cues: graphics.flatMap(({ cues }) => cues),
    mount(layer) {
      const updates = graphics.map((graphic) => {
        const inner = h("div", { class: "layer" });
        layer.append(inner);
        return graphic.mount(inner);
      });
      return (beat) => updates.forEach((update) => update(beat));
    },
  };
}

/** Each Clawd in turn, on a slab of its own colour. */
export function modelPlates(models: readonly ModelId[], beatsEach: number): Graphic {
  return {
    cues: models.map((_, i) => ({ at: i * beatsEach, play: ({ foley }) => (i === models.length - 1 ? foley.impact() : foley.thud()) })),
    mount(layer) {
      layer.classList.add("models-layer");
      const plates = models.map((id, i) => {
        const { displayName, tagline } = MODELS[id];
        const plate = h("div", { class: "model-plate" }, h("small", {}, `${i + 1}/${models.length}`), h("b", {}, displayName), h("p", {}, tagline));
        plate.style.backgroundColor = `#${MODEL_LOOKS[id].dark.toString(16).padStart(6, "0")}`;
        return plate;
      });
      layer.append(...plates);
      return (beat) => plates.forEach((plate, i) => {
        const enter = progress(beat, i * beatsEach, 0.5, easeOut);
        plate.style.clipPath = `polygon(0 0, ${enter * 100}% 0, ${enter * 100 - 14}% 100%, 0 100%)`;
        plate.style.visibility = beat >= i * beatsEach ? "visible" : "hidden";
        (plate.children[1] as HTMLElement).style.transform = `translateX(${mix(-12, 0, enter)}rem)`;
      });
    },
  };
}
