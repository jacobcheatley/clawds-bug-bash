import type { InputFrame } from "./sim/game";
import { normalize, vec } from "./sim/vec";

const UP = ["KeyW", "ArrowUp"];
const DOWN = ["KeyS", "ArrowDown"];
const LEFT = ["KeyA", "ArrowLeft"];
const RIGHT = ["KeyD", "ArrowRight"];
const SNAP = ["Space", "KeyJ"];
const DASH = ["ShiftLeft", "ShiftRight", "KeyK"];
const ULTRATHINK = ["KeyQ", "KeyE", "KeyL"];

export class KeyboardInput {
  private readonly down = new Set<string>();
  /** Taps shorter than a sim step must still register, so presses latch until read. */
  private readonly pressed = new Set<string>();

  constructor(target: Window, onKeyDown: (event: KeyboardEvent) => void) {
    target.addEventListener("keydown", (event) => {
      if ([...SNAP, ...UP, ...DOWN, ...LEFT, ...RIGHT].includes(event.code)) event.preventDefault();
      if (!event.repeat) this.pressed.add(event.code);
      this.down.add(event.code);
      onKeyDown(event);
    });
    target.addEventListener("keyup", (event) => this.down.delete(event.code));
    target.addEventListener("blur", () => this.down.clear());
  }

  private held(codes: readonly string[]): boolean {
    return codes.some((c) => this.down.has(c) || this.pressed.has(c));
  }

  read(): InputFrame {
    const x = (this.held(RIGHT) ? 1 : 0) - (this.held(LEFT) ? 1 : 0);
    const z = (this.held(DOWN) ? 1 : 0) - (this.held(UP) ? 1 : 0);
    const frame: InputFrame = {
      move: normalize(vec(x, z)),
      snap: this.held(SNAP),
      dash: this.held(DASH),
      ultrathink: this.held(ULTRATHINK),
    };
    this.pressed.clear();
    return frame;
  }
}
