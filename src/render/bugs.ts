import * as THREE from "three";
import { BUG_SPECS, BugKind } from "../sim/bugs";
import type { Bug } from "../sim/game";

interface BugLook {
  bodyColor: number;
  accentColor: number;
  legColor: number;
  scale: number;
}

const LOOKS: Record<BugKind, BugLook> = {
  [BugKind.OffByOne]: { bodyColor: 0x8b2d2d, accentColor: 0x4a1515, legColor: 0x2a0f0f, scale: 0.8 },
  [BugKind.NullPointer]: { bodyColor: 0x2c4a8c, accentColor: 0x9fb8ff, legColor: 0x141f3d, scale: 1.1 },
  [BugKind.RaceCondition]: { bodyColor: 0xf2c230, accentColor: 0x222222, legColor: 0x222222, scale: 0.7 },
  [BugKind.MemoryLeak]: { bodyColor: 0x58c46a, accentColor: 0x2e7a3b, legColor: 0x2e7a3b, scale: 1 },
  [BugKind.LeakDroplet]: { bodyColor: 0x7fe08f, accentColor: 0x2e7a3b, legColor: 0x2e7a3b, scale: 0.5 },
  [BugKind.Heisenbug]: { bodyColor: 0x8d5bd6, accentColor: 0xf0e0ff, legColor: 0x3b2366, scale: 1.9 },
};

interface BugVisual {
  group: THREE.Group;
  legs: THREE.Mesh[];
  wings: THREE.Mesh[];
  materials: THREE.MeshStandardMaterial[];
  baseColors: THREE.Color[];
}

const legGeometry = new THREE.BoxGeometry(0.05, 0.05, 0.34).translate(0, 0, 0.17);

function buildQuestionMark(): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.font = "900 56px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 8;
  ctx.strokeStyle = "#2b1d17";
  ctx.strokeText("?", 32, 36);
  ctx.fillStyle = "#e9d4ff";
  ctx.fillText("?", 32, 36);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.scale.setScalar(0.45);
  return sprite;
}

function buildBug(kind: BugKind): BugVisual {
  const look = LOOKS[kind];
  const group = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color: look.bodyColor, roughness: 0.5, flatShading: true });
  const accent = new THREE.MeshStandardMaterial({ color: look.accentColor, roughness: 0.4, flatShading: true });
  const legMaterial = new THREE.MeshStandardMaterial({ color: look.legColor, roughness: 0.8 });
  const eyeMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: kind === BugKind.Heisenbug ? 0xff66ff : 0x000000 });
  const materials = [body, accent];
  const legs: THREE.Mesh[] = [];
  const wings: THREE.Mesh[] = [];
  const inner = new THREE.Group();
  group.add(inner);

  const addMesh = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    inner.add(mesh);
    return mesh;
  };

  if (kind === BugKind.MemoryLeak || kind === BugKind.LeakDroplet) {
    addMesh(new THREE.SphereGeometry(0.42, 10, 8), body, 0, 0.36, 0).scale.set(1, 0.8, 1);
    addMesh(new THREE.SphereGeometry(0.2, 8, 6), accent, 0.12, 0.55, 0.1);
    for (const side of [-1, 1]) addMesh(new THREE.SphereGeometry(0.07, 6, 5), eyeMaterial, side * 0.14, 0.45, 0.36);
  } else {
    const isBeetle = kind === BugKind.NullPointer || kind === BugKind.Heisenbug;
    addMesh(new THREE.SphereGeometry(0.16, 8, 6), accent, 0, 0.28, 0.36);
    const thorax = addMesh(new THREE.SphereGeometry(0.2, 8, 6), body, 0, 0.3, 0.1);
    thorax.scale.set(1, 0.85, 1);
    const abdomen = addMesh(new THREE.SphereGeometry(isBeetle ? 0.38 : 0.28, 10, 8), isBeetle ? accent : body, 0, 0.32, -0.28);
    abdomen.scale.set(1, isBeetle ? 0.6 : 0.8, 1.2);
    if (isBeetle) {
      const shell = addMesh(new THREE.SphereGeometry(0.4, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), body, 0, 0.32, -0.22);
      shell.scale.set(1, 0.7, 1.25);
    }
    if (kind === BugKind.RaceCondition) {
      for (let i = 0; i < 3; i++) addMesh(new THREE.BoxGeometry(0.5, 0.05, 0.06), accent, 0, 0.38 + 0.02 * i, -0.18 - i * 0.12).scale.x = 1 - i * 0.2;
      const wingMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
      for (const side of [-1, 1]) {
        const wing = addMesh(new THREE.PlaneGeometry(0.5, 0.22).translate(side * 0.25, 0, 0), wingMaterial, side * 0.08, 0.48, 0.02);
        wing.rotation.x = -Math.PI / 2;
        wings.push(wing);
      }
    }
    for (const side of [-1, 1]) {
      addMesh(new THREE.SphereGeometry(0.05, 6, 5), eyeMaterial, side * 0.08, 0.34, 0.49);
      const antenna = addMesh(new THREE.BoxGeometry(0.025, 0.025, 0.32), legMaterial, side * 0.07, 0.42, 0.56);
      antenna.rotation.set(-0.7, side * 0.35, 0);
    }
    for (let i = 0; i < 3; i++) {
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(legGeometry, legMaterial);
        leg.position.set(side * 0.12, 0.22, 0.22 - i * 0.18);
        leg.rotation.set(0.5, side * (Math.PI / 2 + (i - 1) * 0.5), 0, "YXZ");
        leg.userData.baseYaw = leg.rotation.y;
        inner.add(leg);
        legs.push(leg);
      }
    }
  }
  if (kind === BugKind.Heisenbug) {
    const marker = buildQuestionMark();
    marker.position.set(0, 1.1, 0);
    marker.name = "marker";
    group.add(marker);
  }
  group.scale.setScalar(look.scale);
  return { group, legs, wings, materials, baseColors: materials.map((m) => m.color.clone()) };
}

function disposeBug(view: BugVisual): void {
  view.group.traverse((object) => {
    if (object instanceof THREE.Sprite) {
      object.material.map?.dispose();
      object.material.dispose();
    } else if (object instanceof THREE.Mesh) {
      if (object.geometry !== legGeometry) object.geometry.dispose();
      object.material.dispose();
    }
  });
}

const HIT_FLASH = new THREE.Color(0xffffff);

export class BugViews {
  private readonly views = new Map<number, BugVisual>();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly onAppear: (bug: Bug) => void,
  ) {}

  sync(bugs: readonly Bug[], time: number): void {
    const alive = new Set<number>();
    for (const bug of bugs) {
      alive.add(bug.id);
      let view = this.views.get(bug.id);
      if (!view) {
        view = buildBug(bug.kind);
        this.views.set(bug.id, view);
        this.scene.add(view.group);
        this.onAppear(bug);
      }
      this.pose(view, bug, time);
    }
    for (const [id, view] of this.views) {
      if (alive.has(id)) continue;
      this.scene.remove(view.group);
      disposeBug(view);
      this.views.delete(id);
    }
  }

  private pose(view: BugVisual, bug: Bug, time: number): void {
    const { group } = view;
    const heading = Math.atan2(-bug.pos.x, -bug.pos.z);
    const wobble = bug.kind === BugKind.RaceCondition ? Math.cos(bug.age * 6) * 0.8 : 0;
    group.position.set(bug.pos.x, 0, bug.pos.z);
    group.rotation.y = heading + wobble;

    const speed = BUG_SPECS[bug.kind].speed;
    view.legs.forEach((leg, i) => {
      leg.rotation.y = leg.userData.baseYaw + Math.sin(bug.age * speed * 14 + i * 1.7) * 0.35;
    });
    view.wings.forEach((wing, i) => {
      wing.rotation.z = Math.sin(time * 60 + i * Math.PI) * 0.5;
    });
    if (bug.kind === BugKind.MemoryLeak || bug.kind === BugKind.LeakDroplet) {
      const squish = 1 + Math.sin(bug.age * 7) * 0.12;
      view.group.children[0].scale.set(squish, 2 - squish, squish);
    }

    const marker = group.getObjectByName("marker");
    if (marker) marker.position.y = 1.1 + Math.sin(time * 3) * 0.08;

    const flash = bug.hitFlash > 0;
    view.materials.forEach((material, i) => {
      material.color.copy(flash ? HIT_FLASH : view.baseColors[i]);
      if (bug.kind === BugKind.Heisenbug) {
        material.transparent = true;
        material.opacity = bug.isPhased ? 0.18 + Math.sin(time * 20) * 0.08 : 1;
      }
    });
  }
}
