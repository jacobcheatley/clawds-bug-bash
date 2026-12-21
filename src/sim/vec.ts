export interface Vec2 {
  x: number;
  z: number;
}

export const vec = (x: number, z: number): Vec2 => ({ x, z });
export const length = (v: Vec2): number => Math.hypot(v.x, v.z);
export const distance = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.z - b.z);

export function normalize(v: Vec2): Vec2 {
  const len = length(v);
  return len === 0 ? { x: 0, z: 0 } : { x: v.x / len, z: v.z / len };
}

export function clampToRadius(v: Vec2, radius: number): Vec2 {
  const len = length(v);
  return len <= radius ? v : { x: (v.x / len) * radius, z: (v.z / len) * radius };
}
