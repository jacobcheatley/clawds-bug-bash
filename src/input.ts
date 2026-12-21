import type { InputFrame } from "./sim/state";
import { clampToRadius, length, vec, type Vec2 } from "./sim/vec";

enum Action {
  Up,
  Down,
  Left,
  Right,
  Snap,
  Dash,
  Ultrathink,
}

const KEY_ACTIONS: Record<string, Action> = {
  KeyW: Action.Up, ArrowUp: Action.Up,
  KeyS: Action.Down, ArrowDown: Action.Down,
  KeyA: Action.Left, ArrowLeft: Action.Left,
  KeyD: Action.Right, ArrowRight: Action.Right,
  Space: Action.Snap, KeyJ: Action.Snap,
  ShiftLeft: Action.Dash, ShiftRight: Action.Dash, KeyK: Action.Dash,
  KeyQ: Action.Ultrathink, KeyE: Action.Ultrathink, KeyL: Action.Ultrathink,
};
const STICK_DEADZONE = 0.2;
const TOUCH_STICK_RADIUS_PX = 56;
/** Indexes in the standard gamepad mapping. */
const PAD = { a: 0, b: 1, x: 2, y: 3, leftBumper: 4, rightBumper: 5, view: 8, start: 9, up: 12, down: 13, left: 14, right: 15 } as const;

export interface MenuInput {
  /** -1 previous, 1 next, 0 none. */
  step: number;
  isConfirm: boolean;
  isPause: boolean;
  isNextBuild: boolean;
  isBuild: boolean;
  isCallWave: boolean;
}

/** Merges keyboard, gamepad and touch into one frame of intent. */
export class Controls {
  private readonly down = new Set<Action>();
  /** Taps shorter than a frame must still register, so presses latch until read. */
  private readonly latched = new Set<Action>();
  private touchMove: Vec2 = vec(0, 0);
  private padWasDown: boolean[] = [];

  constructor(private readonly isPlaying: () => boolean, private readonly touchLayer: HTMLElement) {
    window.addEventListener("keydown", (event) => {
      const action = KEY_ACTIONS[event.code];
      // In menus the browser keeps its own keys: arrows for sliders, Space for buttons.
      if (action === undefined || !this.isPlaying()) return;
      event.preventDefault();
      if (!event.repeat) this.latched.add(action);
      this.down.add(action);
    });
    window.addEventListener("keyup", (event) => {
      const action = KEY_ACTIONS[event.code];
      if (action !== undefined) this.down.delete(action);
    });
    window.addEventListener("blur", () => this.release());
    window.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "touch") touchLayer.classList.add("enabled");
    });
    this.bindTouch(touchLayer);
  }

  release(): void {
    this.down.clear();
    this.latched.clear();
    this.touchMove = vec(0, 0);
  }

  private bindTouch(layer: HTMLElement): void {
    const pad = layer.querySelector<HTMLElement>(".touch-stick")!;
    const nub = pad.querySelector<HTMLElement>("i")!;
    const moveStick = (event: PointerEvent) => {
      const box = pad.getBoundingClientRect();
      const offset = vec((event.clientX - box.left - box.width / 2) / TOUCH_STICK_RADIUS_PX, (event.clientY - box.top - box.height / 2) / TOUCH_STICK_RADIUS_PX);
      this.touchMove = clampToRadius(offset, 1);
      nub.style.transform = `translate(${this.touchMove.x * TOUCH_STICK_RADIUS_PX}px, ${this.touchMove.z * TOUCH_STICK_RADIUS_PX}px)`;
    };
    const letGo = () => {
      this.touchMove = vec(0, 0);
      nub.style.transform = "";
    };
    pad.addEventListener("pointerdown", (event) => {
      pad.setPointerCapture(event.pointerId);
      moveStick(event);
    });
    pad.addEventListener("pointermove", (event) => {
      if (pad.hasPointerCapture(event.pointerId)) moveStick(event);
    });
    pad.addEventListener("pointerup", letGo);
    pad.addEventListener("pointercancel", letGo);

    const buttons: Array<[string, Action]> = [[".touch-snap", Action.Snap], [".touch-dash", Action.Dash], [".touch-think", Action.Ultrathink]];
    for (const [selector, action] of buttons) {
      const button = layer.querySelector<HTMLElement>(selector)!;
      button.addEventListener("pointerdown", () => {
        this.down.add(action);
        this.latched.add(action);
      });
      for (const end of ["pointerup", "pointercancel", "pointerleave"]) button.addEventListener(end, () => this.down.delete(action));
    }
  }

  private gamepad(): Gamepad | null {
    return navigator.getGamepads().find((pad) => pad !== null && pad.mapping === "standard") ?? null;
  }

  read(): InputFrame {
    const isHeld = (action: Action) => this.down.has(action) || this.latched.has(action);
    const axis = (positive: Action, negative: Action) => Number(isHeld(positive)) - Number(isHeld(negative));
    let move = vec(axis(Action.Right, Action.Left) + this.touchMove.x, axis(Action.Down, Action.Up) + this.touchMove.z);
    const pad = this.gamepad();
    const isPadDown = (index: number) => pad?.buttons[index]?.pressed ?? false;
    if (pad) {
      const stick = vec(pad.axes[0] ?? 0, pad.axes[1] ?? 0);
      if (length(stick) > STICK_DEADZONE) move = stick;
      const dpad = vec(Number(isPadDown(PAD.right)) - Number(isPadDown(PAD.left)), Number(isPadDown(PAD.down)) - Number(isPadDown(PAD.up)));
      if (length(dpad) > 0) move = dpad;
    }
    const frame: InputFrame = {
      move: clampToRadius(move, 1),
      snap: isHeld(Action.Snap) || isPadDown(PAD.a) || isPadDown(PAD.rightBumper),
      dash: isHeld(Action.Dash) || isPadDown(PAD.b),
      ultrathink: isHeld(Action.Ultrathink) || isPadDown(PAD.y),
    };
    this.latched.clear();
    return frame;
  }

  /** Shakes the gamepad, or the phone, where there is one. */
  rumble(strength: number, milliseconds: number): void {
    if (strength === 0) return;
    void this.gamepad()?.vibrationActuator?.playEffect("dual-rumble", { duration: milliseconds, strongMagnitude: strength, weakMagnitude: strength * 0.5 });
    if (this.isTouch) navigator.vibrate?.(milliseconds * strength);
  }

  get isTouch(): boolean {
    return this.touchLayer.classList.contains("enabled");
  }

  /** Gamepad buttons pressed since the last call, for driving menus. */
  readMenu(): MenuInput {
    const isDown = this.gamepad()?.buttons.map((b) => b.pressed) ?? [];
    const isNew = (index: number) => Boolean(isDown[index]) && !this.padWasDown[index];
    const menu: MenuInput = {
      step: Number(isNew(PAD.right) || isNew(PAD.down)) - Number(isNew(PAD.left) || isNew(PAD.up)),
      isConfirm: isNew(PAD.a),
      isPause: isNew(PAD.start),
      isNextBuild: isNew(PAD.leftBumper),
      isBuild: isNew(PAD.x),
      isCallWave: isNew(PAD.view),
    };
    this.padWasDown = isDown;
    return menu;
  }
}
