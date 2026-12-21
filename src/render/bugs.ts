import * as THREE from "three";
import { BUG_SPECS, BugKind } from "../sim/bugs";
import type { Bug } from "../sim/state";
import { EntityViews, shared } from "./entityViews";
import { glyphSprite } from "./labels";

interface BugLook {
  body: number;
  accent: number;
  legs: number;
  scale: number;
}

export const BUG_LOOKS: Record<BugKind, BugLook> = {
  [BugKind.OffByOne]: { body: 0xb03a3a, accent: 0x6a2020, legs: 0x2a0f0f, scale: 0.85 },
  [BugKind.NullPointer]: { body: 0x3a62b8, accent: 0x9fb8ff, legs: 0x141f3d, scale: 1.15 },
  [BugKind.RaceCondition]: { body: 0xf2c230, accent: 0x222222, legs: 0x222222, scale: 0.8 },
  [BugKind.MemoryLeak]: { body: 0x58c46a, accent: 0x2e7a3b, legs: 0x2e7a3b, scale: 1 },
  [BugKind.LeakDroplet]: { body: 0x7fe08f, accent: 0x2e7a3b, legs: 0x2e7a3b, scale: 0.5 },
  [BugKind.ForkBomb]: { body: 0xff7a2f, accent: 0x3a2a2a, legs: 0x3a2a2a, scale: 0.95 },
  [BugKind.ZeroDay]: { body: 0x3d3550, accent: 0xff4d6d, legs: 0x1b1626, scale: 1 },
  [BugKind.Regression]: { body: 0xe86aa6, accent: 0xffd0e4, legs: 0x6e2348, scale: 0.95 },
  [BugKind.Deadlock]: { body: 0x8a94a6, accent: 0xf2b632, legs: 0x3a4150, scale: 1.05 },
  [BugKind.Feature]: { body: 0xffc93c, accent: 0xfff0b3, legs: 0xb8861b, scale: 1 },
  [BugKind.Heisenbug]: { body: 0x8d5bd6, accent: 0xf0e0ff, legs: 0x3b2366, scale: 1.9 },
  [BugKind.Monolith]: { body: 0x6b7280, accent: 0x9ef0ff, legs: 0x2f343d, scale: 1.5 },
  [BugKind.InfiniteLoop]: { body: 0x1fb5a8, accent: 0xff6fa8, legs: 0x0d4a45, scale: 1.4 },
  [BugKind.SpaghettiCode]: { body: 0xe8b04a, accent: 0xc2402a, legs: 0xf2cf7a, scale: 1.7 },
};
export const cssColor = (kind: BugKind): string => `#${BUG_LOOKS[kind].body.toString(16).padStart(6, "0")}`;

interface BugView {
  root: THREE.Group;
  /** Everything that sinks out of sight while a zero-day tunnels. */
  figure: THREE.Group;
  mound: THREE.Mesh | null;
  marker: THREE.Sprite | null;
  legs: THREE.Mesh[];
  wings: THREE.Mesh[];
  tinted: Array<{ material: THREE.MeshStandardMaterial; color: THREE.Color }>;
  healthBar: THREE.Group | null;
}

const legGeometry = shared(new THREE.BoxGeometry(0.05, 0.05, 0.34).translate(0, 0, 0.17));
const HIT_FLASH = new THREE.Color(0xffffff);
const FROZEN = new THREE.Color(0x9fd8ff);
const ENRAGED_GLOW = 0xff2a1a;
const BOUNTY_SCALE = 1.45;

class BugBuilder {
  readonly figure = new THREE.Group();
  readonly legs: THREE.Mesh[] = [];
  readonly wings: THREE.Mesh[] = [];
  readonly body: THREE.MeshStandardMaterial;
  readonly accent: THREE.MeshStandardMaterial;
  private readonly legMaterial: THREE.MeshStandardMaterial;
  private readonly eyeMaterial: THREE.MeshStandardMaterial;

  constructor(private readonly kind: BugKind) {
    const look = BUG_LOOKS[kind];
    const isGolden = kind === BugKind.Feature;
    this.body = new THREE.MeshStandardMaterial({ color: look.body, roughness: isGolden ? 0.2 : 0.5, metalness: isGolden ? 0.4 : 0, flatShading: true });
    this.accent = new THREE.MeshStandardMaterial({ color: look.accent, roughness: 0.4, flatShading: true });
    this.legMaterial = new THREE.MeshStandardMaterial({ color: look.legs, roughness: 0.8 });
    this.eyeMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: BUG_SPECS[kind].isBoss ? 0xff66ff : 0x222222 });
  }

  add(geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    this.figure.add(mesh);
    return mesh;
  }

  eyes(spread: number, y: number, z: number, size: number): void {
    for (const side of [-1, 1]) this.add(new THREE.SphereGeometry(size, 6, 5), this.eyeMaterial, side * spread, y, z);
  }

  blob(): void {
    this.add(new THREE.SphereGeometry(0.42, 10, 8), this.body, 0, 0.36, 0).scale.y = 0.8;
    this.add(new THREE.SphereGeometry(0.16, 8, 6), this.accent, 0.14, 0.62, -0.08);
    this.eyes(0.14, 0.45, 0.36, 0.08);
  }

  insect({ isArmoured = false } = {}): void {
    this.add(new THREE.SphereGeometry(0.17, 8, 6), this.accent, 0, 0.3, 0.36);
    this.add(new THREE.SphereGeometry(0.21, 8, 6), this.body, 0, 0.3, 0.1).scale.y = 0.85;
    const abdomen = this.add(new THREE.SphereGeometry(isArmoured ? 0.38 : 0.29, 10, 8), isArmoured ? this.accent : this.body, 0, 0.32, -0.28);
    abdomen.scale.set(1, isArmoured ? 0.6 : 0.8, 1.2);
    if (isArmoured) {
      this.add(new THREE.SphereGeometry(0.42, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), this.body, 0, 0.32, -0.22).scale.set(1, 0.75, 1.25);
    }
    this.eyes(0.09, 0.37, 0.49, 0.06);
    this.legsAndAntennae(0.12);
  }

  legsAndAntennae(hip: number, y = 0.22): void {
    for (const side of [-1, 1]) {
      this.add(new THREE.BoxGeometry(0.025, 0.025, 0.32), this.legMaterial, side * 0.07, y + 0.22, 0.56).rotation.set(-0.7, side * 0.35, 0);
      for (let i = 0; i < 3; i++) {
        const leg = this.add(legGeometry, this.legMaterial, side * hip, y, 0.22 - i * 0.18);
        leg.rotation.set(0.5, side * (Math.PI / 2 + (i - 1) * 0.5), 0, "YXZ");
        leg.userData.baseYaw = leg.rotation.y;
        this.legs.push(leg);
      }
    }
  }

  addWings(): void {
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
    for (const side of [-1, 1]) {
      const wing = this.add(new THREE.PlaneGeometry(0.55, 0.24).rotateX(-Math.PI / 2).translate(side * 0.28, 0, 0), material, side * 0.08, 0.5, 0.02);
      this.wings.push(wing);
    }
  }

  build(): void {
    switch (this.kind) {
      case BugKind.OffByOne:
        return this.insect();
      case BugKind.NullPointer:
      case BugKind.Heisenbug:
        return this.insect({ isArmoured: true });
      case BugKind.RaceCondition:
      case BugKind.Feature:
        this.insect();
        for (let i = 0; i < 3; i++) this.add(new THREE.BoxGeometry(0.5 - i * 0.09, 0.05, 0.06), this.accent, 0, 0.5 - i * 0.03, -0.2 - i * 0.12);
        return this.addWings();
      case BugKind.MemoryLeak:
      case BugKind.LeakDroplet:
        return this.blob();
      case BugKind.ForkBomb: {
        this.add(new THREE.SphereGeometry(0.36, 10, 8), this.accent, 0, 0.42, 0);
        this.add(new THREE.CylinderGeometry(0.1, 0.12, 0.12, 8), this.body, 0, 0.8, 0);
        for (const side of [-1, 1]) this.add(new THREE.BoxGeometry(0.05, 0.3, 0.05), this.body, side * 0.09, 0.97, 0).rotation.z = -side * 0.5;
        this.eyes(0.13, 0.48, 0.31, 0.08);
        return this.legsAndAntennae(0.22);
      }
      case BugKind.Regression: {
        this.insect();
        // A curved arrow on its back: whatever you fixed is coming round again.
        this.add(new THREE.TorusGeometry(0.2, 0.045, 5, 14, Math.PI * 1.5), this.accent, 0, 0.72, -0.2);
        this.add(new THREE.ConeGeometry(0.1, 0.18, 4), this.accent, 0.2, 0.68, -0.2).rotation.z = Math.PI;
        return;
      }
      case BugKind.Deadlock: {
        this.add(new THREE.BoxGeometry(0.78, 0.6, 0.5), this.accent, 0, 0.45, 0);
        this.add(new THREE.TorusGeometry(0.25, 0.07, 6, 14, Math.PI), this.body, 0, 0.75, 0);
        this.add(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 8).rotateX(Math.PI / 2), this.legMaterial, 0, 0.36, 0.26);
        this.eyes(0.2, 0.58, 0.26, 0.08);
        return this.legsAndAntennae(0.34);
      }
      case BugKind.SpaghettiCode: {
        this.add(new THREE.SphereGeometry(0.55, 12, 10), this.body, 0, 0.75, 0).scale.y = 0.85;
        for (let i = 0; i < 7; i++) {
          const strand = this.add(new THREE.TorusGeometry(0.42 + (i % 3) * 0.06, 0.055, 5, 18), this.legMaterial, 0, 0.75 + (i % 2) * 0.06, 0);
          strand.rotation.set(i * 0.9, i * 1.3, i * 0.5);
        }
        for (const side of [-1, 1]) this.add(new THREE.SphereGeometry(0.2, 8, 6), this.accent, side * 0.26, 1.2, -0.1);
        this.eyes(0.22, 0.9, 0.5, 0.13);
        for (let i = 0; i < 8; i++) {
          const angle = (i / 8) * Math.PI * 2;
          const tentacle = this.add(new THREE.CylinderGeometry(0.03, 0.11, 0.95, 5).rotateX(Math.PI / 2).translate(0, 0, 0.45), this.legMaterial, Math.sin(angle) * 0.4, 0.2, Math.cos(angle) * 0.4);
          tentacle.rotation.y = angle;
          tentacle.userData.baseYaw = angle;
          this.legs.push(tentacle);
        }
        return;
      }
      case BugKind.ZeroDay: {
        this.insect({ isArmoured: true });
        for (const side of [-1, 1]) this.add(new THREE.ConeGeometry(0.07, 0.36, 4).rotateX(Math.PI / 2), this.accent, side * 0.15, 0.24, 0.62).rotation.y = -side * 0.3;
        return;
      }
      case BugKind.Monolith: {
        this.add(new THREE.BoxGeometry(1.0, 1.7, 0.8), this.body, 0, 1.2, 0);
        for (let i = 0; i < 4; i++) this.add(new THREE.BoxGeometry(0.72, 0.06, 0.04), this.accent, 0, 0.65 + i * 0.22, 0.41);
        this.eyes(0.22, 1.75, 0.42, 0.12);
        for (const side of [-1, 1]) {
          for (let i = 0; i < 3; i++) {
            const leg = this.add(new THREE.BoxGeometry(0.16, 0.5, 0.16).translate(0, -0.2, 0), this.legMaterial, side * 0.4, 0.42, 0.28 - i * 0.28);
            leg.userData.baseYaw = 0;
            this.legs.push(leg);
          }
        }
        return;
      }
      case BugKind.InfiniteLoop: {
        for (const side of [-1, 1]) this.add(new THREE.TorusGeometry(0.36, 0.13, 8, 18).rotateX(Math.PI / 2), side < 0 ? this.body : this.accent, 0, 0.45, side * 0.4);
        this.add(new THREE.SphereGeometry(0.22, 8, 6), this.body, 0, 0.5, 0.85);
        this.eyes(0.1, 0.58, 1.03, 0.07);
        return this.legsAndAntennae(0.36, 0.36);
      }
    }
  }
}

function buildHealthBar(): THREE.Group {
  const bar = new THREE.Group();
  const layer = (color: number, order: number) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ color, depthTest: false, fog: false }));
    sprite.renderOrder = order;
    bar.add(sprite);
    return sprite;
  };
  layer(0x2b1d17, 5).scale.set(1.0, 0.16, 1);
  const fill = layer(0xff6b5b, 6);
  fill.name = "fill";
  // Anchoring at the left edge makes the bar drain toward it.
  fill.center.set(0, 0.5);
  fill.position.x = -0.47;
  return bar;
}

function buildBugView(bug: Bug): BugView {
  const { kind } = bug;
  const builder = new BugBuilder(kind);
  builder.build();
  const root = new THREE.Group();
  root.add(builder.figure);
  builder.figure.scale.setScalar(BUG_LOOKS[kind].scale);

  let mound: THREE.Mesh | null = null;
  if (kind === BugKind.ZeroDay) {
    mound = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xd9b678, roughness: 1, flatShading: true }));
    mound.scale.y = 0.5;
    root.add(mound);
  }
  const marker = bug.isBounty ? glyphSprite("♛", 1.1, "#ffd35c") : kind === BugKind.Heisenbug ? glyphSprite("?", 0.9) : kind === BugKind.Feature ? glyphSprite("!", 0.7, "#fff0b3") : null;
  if (marker) root.add(marker);
  // Bosses have a bar on the HUD; one-hit bugs do not need one.
  const healthBar = bug.maxHp > 1 && !BUG_SPECS[kind].isBoss ? buildHealthBar() : null;
  if (healthBar) root.add(healthBar);
  return {
    root, figure: builder.figure, mound, marker, legs: builder.legs, wings: builder.wings, healthBar,
    tinted: [builder.body, builder.accent].map((material) => ({ material, color: material.color.clone() })),
  };
}

function poseBug(view: BugView, bug: Bug, time: number, isFrozen: boolean): void {
  const { root, figure } = view;
  const scale = BUG_LOOKS[bug.kind].scale * (bug.isBounty ? BOUNTY_SCALE : 1);
  const previous = root.userData.lastPos as { x: number; z: number } | undefined;
  const [dx, dz] = previous ? [bug.pos.x - previous.x, bug.pos.z - previous.z] : [-bug.pos.x, -bug.pos.z];
  if (Math.hypot(dx, dz) > 0.002) {
    const turn = Math.atan2(dx, dz) - root.rotation.y;
    root.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (previous ? 0.25 : 1);
  }
  root.userData.lastPos = { ...bug.pos };
  root.position.set(bug.pos.x, 0, bug.pos.z);

  const stride = Math.min(16, BUG_SPECS[bug.kind].speed * 10);
  view.legs.forEach((leg, i) => {
    leg.rotation.y = leg.userData.baseYaw + Math.sin(bug.age * stride + i * 1.7) * 0.35;
  });
  view.wings.forEach((wing, i) => (wing.rotation.z = Math.sin(time * 60 + i * Math.PI) * 0.5));

  const isBuried = bug.kind === BugKind.ZeroDay && bug.isIntangible;
  figure.position.y += ((isBuried ? -1.1 : 0) - figure.position.y) * 0.3;
  if (view.mound) view.mound.visible = isBuried;
  const isBlob = bug.kind === BugKind.MemoryLeak || bug.kind === BugKind.LeakDroplet;
  const wobble = isBlob ? Math.sin(bug.age * 7) * 0.12 : bug.kind === BugKind.ForkBomb ? Math.max(0, bug.abilityTimer - 3) * Math.sin(time * 30) * 0.15 : 0;
  const punch = bug.hitFlash * 1.6;
  figure.scale.set(scale * (1 + wobble + punch), scale * (1 - wobble - punch * 0.6), scale * (1 + wobble + punch));

  const top = bug.kind === BugKind.Heisenbug || bug.isBounty ? 2 : 1.3;
  if (view.marker) view.marker.position.y = top + Math.sin(time * 3) * 0.08;
  if (view.healthBar) {
    view.healthBar.visible = bug.hp < bug.maxHp;
    view.healthBar.position.y = scale * 0.9 + 0.35;
    view.healthBar.rotation.y = -root.rotation.y;
    view.healthBar.getObjectByName("fill")!.scale.set(0.94 * (bug.hp / bug.maxHp), 0.1, 1);
  }
  for (const { material, color } of view.tinted) {
    material.color.copy(bug.hitFlash > 0 ? HIT_FLASH : color);
    if (isFrozen) material.color.lerp(FROZEN, 0.6);
    material.emissive.setHex(ENRAGED_GLOW);
    material.emissiveIntensity = bug.isEnraged ? 0.3 + Math.sin(time * 9) * 0.15 : 0;
    if (bug.kind !== BugKind.Heisenbug) continue;
    material.transparent = true;
    material.opacity = bug.isIntangible ? 0.2 + Math.sin(time * 12) * 0.06 : 1;
  }
}

export function createBugViews(scene: THREE.Scene, isFrozen: () => boolean, onAppear: (bug: Bug) => void) {
  return new EntityViews<Bug, BugView>(scene, { build: buildBugView, pose: (view, bug, time) => poseBug(view, bug, time, isFrozen()), onAppear });
}
