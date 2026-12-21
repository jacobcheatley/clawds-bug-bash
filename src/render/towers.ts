import * as THREE from "three";
import { PADS } from "../sim/layout";
import { Phase, type Coconut, type GameState, type Tower } from "../sim/state";
import { isTowerWorking, padInReach, towerLevel, towerOnPad, towerRange, TowerKind } from "../sim/towers";
import { EntityViews, shared } from "./entityViews";
import { glyphSprite } from "./labels";

const matte = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, flatShading: true });
const sand = shared(matte(0xe8c286));
const gold = shared(new THREE.MeshStandardMaterial({ color: 0xffc93c, roughness: 0.3, metalness: 0.4, flatShading: true }));

/** Colour of each tower's range ring and shots. */
export const TOWER_COLORS: Record<TowerKind, number> = {
  [TowerKind.UnitTest]: 0xffb7d0,
  [TowerKind.RateLimiter]: 0x8fe3ff,
  [TowerKind.GarbageCollector]: 0xc98d4e,
  [TowerKind.Observability]: 0xfff2a8,
};

interface TowerView {
  root: THREE.Group;
  /** Turns, bobs and recoils; the pedestal stays put. */
  head: THREE.Group;
  pips: THREE.Mesh[];
  field: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial> | null;
  jam: THREE.Sprite;
  shownLevel: number;
  bornAt: number;
}

const HEAD_HEIGHT = 0.95;

function buildHead(kind: TowerKind): THREE.Group {
  const head = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    head.add(mesh);
    return mesh;
  };
  switch (kind) {
    case TowerKind.UnitTest: {
      const [pink, cream] = [matte(0xf59ab8), matte(0xfff0e6)];
      for (let i = 0; i < 5; i++) add(new THREE.TorusGeometry(0.3 - i * 0.055, 0.12 - i * 0.017, 6, 12), i % 2 === 0 ? pink : cream, 0, 0.3, -i * 0.13);
      add(new THREE.CylinderGeometry(0.1, 0.16, 0.5, 8).rotateX(Math.PI / 2), cream, 0, 0.3, 0.3);
      break;
    }
    case TowerKind.RateLimiter: {
      const ice = new THREE.MeshStandardMaterial({ color: 0xaeeaff, emissive: 0x3aa6d8, emissiveIntensity: 0.45, roughness: 0.1, flatShading: true, transparent: true, opacity: 0.9 });
      add(new THREE.OctahedronGeometry(0.42), ice, 0, 0.5, 0).scale.y = 1.5;
      for (let i = 0; i < 3; i++) add(new THREE.OctahedronGeometry(0.18), ice, Math.cos(i * 2.1) * 0.4, 0.2, Math.sin(i * 2.1) * 0.4).scale.y = 1.6;
      break;
    }
    case TowerKind.GarbageCollector: {
      const [wood, nut] = [matte(0x8a5a35), matte(0x5b3a22)];
      add(new THREE.BoxGeometry(0.7, 0.16, 0.8), wood, 0, 0.08, 0);
      add(new THREE.BoxGeometry(0.12, 0.12, 1.0), wood, 0, 0.42, -0.1).rotation.x = 0.5;
      for (const side of [-1, 1]) add(new THREE.BoxGeometry(0.1, 0.5, 0.12), wood, side * 0.26, 0.34, 0.1);
      add(new THREE.SphereGeometry(0.22, 8, 6), nut, 0, 0.78, -0.5);
      break;
    }
    case TowerKind.Observability: {
      const [white, red] = [matte(0xfff6ea), matte(0xd9483b)];
      for (let i = 0; i < 4; i++) add(new THREE.CylinderGeometry(0.3 - i * 0.03, 0.33 - i * 0.03, 0.34, 10), i % 2 === 0 ? white : red, 0, 0.1 + i * 0.34, 0);
      add(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff2a8 }), 0, 1.45, 0);
      add(new THREE.ConeGeometry(0.3, 0.28, 10), red, 0, 1.72, 0);
      const beam = new THREE.Mesh(
        new THREE.ConeGeometry(0.8, 3.6, 12, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 1.8),
        new THREE.MeshBasicMaterial({ color: 0xfff2a8, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }),
      );
      beam.position.y = 1.45;
      head.add(beam);
      break;
    }
  }
  return head;
}

function buildTowerView(tower: Tower): TowerView {
  const root = new THREE.Group();
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.68, HEAD_HEIGHT, 8).translate(0, HEAD_HEIGHT / 2, 0), sand);
  pedestal.castShadow = pedestal.receiveShadow = true;
  const head = buildHead(tower.kind);
  head.position.y = HEAD_HEIGHT;
  const pips = [0, 1, 2].map((i) => {
    const pip = new THREE.Mesh(new THREE.OctahedronGeometry(0.11), gold);
    pip.position.set((i - 1) * 0.28, 0.45, 0.66);
    root.add(pip);
    return pip;
  });
  const hasField = towerLevel(tower).cooldownSeconds === 0;
  const field = hasField
    ? new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: TOWER_COLORS[tower.kind], transparent: true, opacity: 0.13, depthWrite: false }))
    : null;
  if (field) {
    field.position.y = 0.025;
    root.add(field);
  }
  const jam = glyphSprite("✖", 0.9, "#ff8a7a");
  jam.position.y = 2.6;
  root.add(pedestal, head, jam);
  return { root, head, pips, field, jam, shownLevel: tower.level, bornAt: -1 };
}

function poseTower(view: TowerView, tower: Tower, time: number, state: GameState): void {
  const { root, head, pips, field, jam } = view;
  if (view.bornAt < 0 || view.shownLevel !== tower.level) {
    view.bornAt = time;
    view.shownLevel = tower.level;
  }
  const settle = Math.min(1, (time - view.bornAt) * 3);
  // Overshoots, then settles: sand slapped out of a bucket.
  const pop = 1 + Math.sin(settle * Math.PI) * 0.25;
  root.position.set(tower.pos.x, 0, tower.pos.z);
  const isWorking = isTowerWorking(tower);
  const { cooldownSeconds } = towerLevel(tower);
  const recoil = cooldownSeconds > 0 ? Math.max(0, tower.cooldown / cooldownSeconds - 0.7) / 0.3 : 0;
  const size = (0.85 + tower.level * 0.13) * pop;
  head.scale.set(size * (1 + recoil * 0.15), size * (1 - recoil * 0.25), size);
  if (cooldownSeconds === 0) {
    if (isWorking) head.rotation.y = time * (tower.kind === TowerKind.Observability ? 1.1 : 0.5);
  } else {
    const target = nearestBug(state, tower);
    if (target && isWorking) {
      const turn = Math.atan2(target.x - tower.pos.x, target.z - tower.pos.z) - head.rotation.y;
      head.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * 0.2;
    }
  }
  head.rotation.z = isWorking ? 0 : Math.sin(time * 20) * 0.06;
  pips.forEach((pip, i) => {
    pip.visible = i < tower.level;
    pip.rotation.y = time * 2 + i;
  });
  if (field) {
    field.visible = isWorking;
    field.scale.setScalar(towerRange(state, tower) * (1 + Math.sin(time * 2) * 0.01));
  }
  jam.visible = !isWorking;
}

function nearestBug(state: GameState, tower: Tower): { x: number; z: number } | null {
  let best: { x: number; z: number } | null = null;
  let bestGap = towerRange(state, tower);
  for (const { pos } of state.bugs) {
    const gap = Math.hypot(pos.x - tower.pos.x, pos.z - tower.pos.z);
    if (gap < bestGap) [best, bestGap] = [pos, gap];
  }
  return best;
}

const coconutGeometry = shared(new THREE.SphereGeometry(0.24, 8, 6));
const coconutMaterial = shared(matte(0x5b3a22));
const COCONUT_ARC_HEIGHT = 4;

/** Towers, what they throw, and the pads they stand on. */
export class DefenceViews {
  private readonly towers: EntityViews<Tower, TowerView>;
  private readonly coconuts: EntityViews<Coconut, { root: THREE.Mesh }>;
  private readonly pads: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>[];
  private readonly rangeRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private state: GameState | null = null;

  constructor(scene: THREE.Scene) {
    this.towers = new EntityViews<Tower, TowerView>(scene, { build: buildTowerView, pose: (view, tower, time) => poseTower(view, tower, time, this.state!) });
    this.coconuts = new EntityViews<Coconut, { root: THREE.Mesh }>(scene, {
      build() {
        const root = new THREE.Mesh(coconutGeometry, coconutMaterial);
        root.castShadow = true;
        return { root };
      },
      pose({ root }, { from, target, timeLeft, duration }, time) {
        const flown = 1 - timeLeft / duration;
        root.position.set(from.x + (target.x - from.x) * flown, 1.6 * (1 - flown) + Math.sin(flown * Math.PI) * COCONUT_ARC_HEIGHT, from.z + (target.z - from.z) * flown);
        root.rotation.set(time * 9, 0, time * 7);
      },
    });
    this.pads = PADS.map(({ x, z }) => {
      const pad = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.8, 6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
      pad.position.set(x, 0.03, z);
      const dimple = new THREE.Mesh(new THREE.CircleGeometry(0.62, 6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x9c7440, transparent: true, opacity: 0.35, depthWrite: false }));
      pad.add(dimple);
      scene.add(pad);
      return pad;
    });
    this.rangeRing = new THREE.Mesh(new THREE.RingGeometry(0.985, 1, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, depthWrite: false }));
    this.rangeRing.position.y = 0.05;
    scene.add(this.rangeRing);
  }

  clear(): void {
    this.towers.clear();
    this.coconuts.clear();
  }

  update(state: GameState, time: number): void {
    this.state = state;
    this.towers.sync(state.towers, time);
    this.coconuts.sync(state.coconuts, time);
    const reached = padInReach(state);
    const isPlayable = state.phase === Phase.Prep || state.phase === Phase.Playing;
    this.pads.forEach((pad, i) => {
      pad.visible = isPlayable && !towerOnPad(state, i);
      const isReached = i === reached;
      pad.material.color.setHex(isReached ? 0xffffff : 0xffe2ad);
      pad.material.opacity = isReached ? 1 : state.phase === Phase.Prep ? 0.65 + Math.sin(time * 4 + i) * 0.2 : 0.35;
      pad.scale.setScalar(isReached ? 1.12 : 1);
    });
    const tower = reached === null ? undefined : towerOnPad(state, reached);
    this.rangeRing.visible = isPlayable && tower !== undefined;
    if (!tower) return;
    this.rangeRing.position.set(tower.pos.x, 0.05, tower.pos.z);
    this.rangeRing.scale.setScalar(towerRange(state, tower));
    this.rangeRing.material.color.setHex(TOWER_COLORS[tower.kind]);
  }
}
