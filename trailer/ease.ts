export type Ease = (t: number) => number;

const linear: Ease = (t) => t;
export const smooth: Ease = (t) => t * t * (3 - 2 * t);
export const easeIn: Ease = (t) => t ** 3;
export const easeOut: Ease = (t) => 1 - (1 - t) ** 4;
/** Overshoots, then settles. */
export const spring: Ease = (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;

export const mix = (from: number, to: number, amount: number): number => from + (to - from) * amount;

/** How far along something is that starts at `start` and lasts `length`: 0 before it, 1 after it. */
export const progress = (now: number, start: number, length: number, ease: Ease = linear): number =>
  ease(Math.max(0, Math.min(1, (now - start) / length)));
