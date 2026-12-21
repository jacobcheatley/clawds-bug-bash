import { vec, type Vec2 } from "./vec";

export const ISLAND_RADIUS = 13;
export const SPAWN_RADIUS = 17;
export const CASTLE_RADIUS = 1.8;
export const CLAWD_RADIUS = 0.9;
export const TOWER_RADIUS = 0.55;

const PAD_COUNT = 6;
const PAD_RING_RADIUS = 5.6;

export const onRing = (angle: number, radius: number): Vec2 => vec(Math.cos(angle) * radius, Math.sin(angle) * radius);

/** Fixed spots around the castle where a tower can stand. */
export const PADS: readonly Vec2[] = Array.from({ length: PAD_COUNT }, (_, i) => onRing(((i + 0.5) / PAD_COUNT) * Math.PI * 2, PAD_RING_RADIUS));
