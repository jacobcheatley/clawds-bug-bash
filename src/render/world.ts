import * as THREE from "three";
import { ISLAND_RADIUS } from "../sim/layout";
import { createRng } from "../sim/rng";
import type { Vec2 } from "../sim/vec";
import { Atmosphere } from "./atmosphere";
import { CLAWD_ORANGE } from "./clawd";
import { shared } from "./entityViews";
import { plaqueSprite } from "./labels";

const SAND = 0xf2d39b;
const SAND_WET = 0xc9a56f;
const PALM_FADE_OPACITY = 0.25;
const PALM_SPOTS = [[-9.5, -5], [9.8, -4.5], [-6, -9.6], [4, -11.2], [-11.8, 1.5], [11.6, 2.5]] as const;
const FAIRY_COLORS = [0xff5b5b, 0xffd35c, 0x6be675, 0x6bb8ff, 0xff8df0];

export interface WorldView {
  time: number;
  dt: number;
  wave: number;
  castleHealth: number;
  clawdPos: Vec2;
  isFestive: boolean;
  allowFlashing: boolean;
}

export class World {
  readonly scene = new THREE.Scene();
  readonly atmosphere = new Atmosphere(this.scene);
  private readonly ocean = new Ocean();
  private readonly foam = buildFoamRing();
  private readonly palms = PALM_SPOTS.map(([x, z], i) => new Palm(x, z, i));
  private readonly castle = new Castle();
  private readonly gulls = [0, 1, 2].map((i) => buildGull(i));

  constructor() {
    this.scene.add(this.ocean.mesh, buildIsland(), this.foam, this.castle.group);
    for (const palm of this.palms) this.scene.add(palm.group);
    for (const gull of this.gulls) this.scene.add(gull);
    const rng = createRng(1234);
    for (let i = 0; i < 9; i++) {
      const angle = rng.range(0, Math.PI * 2);
      const radius = rng.range(5, ISLAND_RADIUS - 0.5);
      this.scene.add(buildRock(Math.cos(angle) * radius, Math.sin(angle) * radius, rng.range(0.2, 0.45)));
    }
    for (let i = 0; i < 22; i++) {
      const angle = rng.range(0, Math.PI * 2);
      const radius = rng.range(3.5, ISLAND_RADIUS - 0.6);
      const [x, z] = [Math.cos(angle) * radius, Math.sin(angle) * radius];
      this.scene.add(i % 4 === 0 ? buildStarfish(x, z, angle) : buildShell(x, z, angle * 3));
    }
  }

  update(view: WorldView): void {
    const { time, dt } = view;
    this.atmosphere.update(time, dt, view.wave, view.allowFlashing);
    const { colors, levels } = this.atmosphere;
    this.ocean.update(time, colors.water, levels.waveHeight, levels.night);
    const swell = Math.sin(time * 0.8);
    this.foam.scale.setScalar(1 + swell * 0.02 * levels.waveHeight);
    this.foam.material.opacity = 0.45 + swell * 0.15;
    for (const palm of this.palms) palm.update(time, view.clawdPos, view.isFestive, levels.rain);
    this.castle.update(time, view.castleHealth, view.wave, levels.night, view.isFestive);
    this.gulls.forEach((gull, i) => poseGull(gull, time, i, levels.night + levels.rain > 0.4));
  }

  celebrateGrowth(): void {
    this.castle.pop();
  }
}

class Ocean {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private readonly base: Float32Array;

  constructor() {
    const geometry = new THREE.PlaneGeometry(220, 220, 90, 90).rotateX(-Math.PI / 2);
    this.base = Float32Array.from(geometry.attributes.position.array);
    this.mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ roughness: 0.28, metalness: 0.1, flatShading: true }));
    this.mesh.position.y = -0.55;
    this.mesh.receiveShadow = true;
  }

  update(time: number, color: THREE.Color, waveHeight: number, night: number): void {
    const { geometry, material } = this.mesh;
    material.color.copy(color);
    material.emissive.copy(color).multiplyScalar(night * 0.08);
    const positions = geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < positions.count; i++) {
      const x = this.base[i * 3];
      const z = this.base[i * 3 + 2];
      positions.setY(i, (Math.sin(x * 0.35 + time * 1.3) * 0.18 + Math.cos(z * 0.42 + time * 1.1) * 0.16) * waveHeight);
    }
    positions.needsUpdate = true;
  }
}

function buildIsland(): THREE.Group {
  const group = new THREE.Group();
  const geometry = new THREE.CylinderGeometry(ISLAND_RADIUS + 1, ISLAND_RADIUS + 4.5, 1.6, 48, 3);
  const rng = createRng(99);
  const positions = geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < positions.count; i++) {
    if (positions.getY(i) > 0.79) continue;
    positions.setX(i, positions.getX(i) * rng.range(0.96, 1.04));
    positions.setZ(i, positions.getZ(i) * rng.range(0.96, 1.04));
  }
  const island = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: SAND, roughness: 0.95, flatShading: true }));
  island.position.y = -0.8;
  const wetSand = new THREE.Mesh(
    new THREE.RingGeometry(ISLAND_RADIUS + 0.1, ISLAND_RADIUS + 0.95, 64),
    new THREE.MeshStandardMaterial({ color: SAND_WET, roughness: 0.6 }),
  );
  wetSand.rotation.x = -Math.PI / 2;
  wetSand.position.y = 0.006;
  island.receiveShadow = wetSand.receiveShadow = true;
  group.add(island, wetSand);
  return group;
}

function buildFoamRing() {
  const foam = new THREE.Mesh(
    new THREE.RingGeometry(ISLAND_RADIUS + 1.7, ISLAND_RADIUS + 2.4, 64),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 }),
  );
  foam.rotation.x = -Math.PI / 2;
  foam.position.y = -0.12;
  return foam;
}

class Palm {
  readonly group = new THREE.Group();
  private readonly trunk = new THREE.MeshStandardMaterial({ color: 0x8a5a3b, roughness: 0.9, flatShading: true, transparent: true });
  private readonly leaf = new THREE.MeshStandardMaterial({ color: 0x3f9a4f, roughness: 0.8, flatShading: true, side: THREE.DoubleSide, transparent: true });
  private readonly crown = new THREE.Group();
  private readonly fairyLights = new THREE.Group();

  constructor(private readonly x: number, private readonly z: number, private readonly index: number) {
    const top = new THREE.Vector3();
    const bulb = shared(new THREE.SphereGeometry(0.09, 6, 5));
    for (let i = 0; i < 6; i++) {
      const segment = new THREE.Mesh(new THREE.CylinderGeometry(0.2 - i * 0.015, 0.25 - i * 0.015, 0.75, 7), this.trunk);
      segment.position.set(top.x + i * 0.05, top.y + 0.37, 0);
      segment.rotation.z = -0.1;
      segment.castShadow = true;
      this.group.add(segment);
      top.set(segment.position.x, top.y + 0.7, 0);
      for (let j = 0; j < 3; j++) {
        const angle = (i * 3 + j) * 0.9;
        const color = FAIRY_COLORS[(i * 3 + j) % FAIRY_COLORS.length];
        const light = new THREE.Mesh(bulb, new THREE.MeshBasicMaterial({ color, transparent: true }));
        light.position.set(segment.position.x + Math.cos(angle) * 0.29, segment.position.y - 0.25 + j * 0.23, Math.sin(angle) * 0.29);
        this.fairyLights.add(light);
      }
    }
    this.crown.position.copy(top);
    for (let i = 0; i < 8; i++) {
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.42, 2.3, 4, 1).translate(0, 1.15, 0), this.leaf);
      leaf.scale.z = 0.2;
      leaf.rotation.set(0, (i / 8) * Math.PI * 2, Math.PI / 2 + (i % 2 === 0 ? 0.12 : 0.4), "YZX");
      leaf.castShadow = true;
      this.crown.add(leaf);
    }
    const nutMaterial = new THREE.MeshStandardMaterial({ color: 0x5b3a22, roughness: 0.8 });
    for (let i = 0; i < 3; i++) {
      const nut = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), nutMaterial);
      nut.position.set(Math.cos(i * 2.1) * 0.24, -0.15, Math.sin(i * 2.1) * 0.24);
      this.crown.add(nut);
    }
    this.group.add(this.crown, this.fairyLights);
    this.group.position.set(x, 0, z);
    this.group.rotation.y = index * 1.7;
    this.group.scale.setScalar(0.9 + (index % 3) * 0.1);
  }

  update(time: number, clawdPos: Vec2, isFestive: boolean, wind: number): void {
    const sway = 0.03 + wind * 0.1;
    this.crown.rotation.z = Math.sin(time * (1.2 + wind * 2) + this.index) * sway;
    const isHidingClawd = clawdPos.z < this.z + 1 && this.z - clawdPos.z < 5 && Math.abs(clawdPos.x - this.x) < 2.5;
    for (const material of [this.trunk, this.leaf]) {
      material.opacity += ((isHidingClawd ? PALM_FADE_OPACITY : 1) - material.opacity) * 0.15;
      material.depthWrite = material.opacity > 0.95;
    }
    this.fairyLights.visible = isFestive;
    if (!isFestive) return;
    this.fairyLights.children.forEach((light, i) => {
      const glow = 0.45 + 0.55 * Math.max(0, Math.sin(time * 2 + i * 2.1));
      ((light as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = glow * this.trunk.opacity;
    });
  }
}

/** The castle gains a new piece in every act, and its towers crumble as it is damaged. */
class Castle {
  readonly group = new THREE.Group();
  private readonly towers: THREE.Mesh[] = [];
  private readonly flag: THREE.Mesh;
  private readonly tiers: THREE.Group[] = [];
  private readonly windowGlow = new THREE.MeshBasicMaterial({ color: 0x5a3b22 });
  private readonly star: THREE.Mesh;
  private popAmount = 0;

  constructor() {
    const sand = new THREE.MeshStandardMaterial({ color: 0xe8c286, roughness: 1, flatShading: true });
    const block = (geometry: THREE.BufferGeometry, x: number, y: number, z: number, parent: THREE.Object3D = this.group) => {
      const mesh = new THREE.Mesh(geometry, sand);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    block(new THREE.BoxGeometry(1.8, 1.4, 1.8), 0, 0.7, 0);
    for (let i = 0; i < 4; i++) {
      const corner = (i / 4) * Math.PI * 2 + Math.PI / 4;
      block(new THREE.BoxGeometry(0.4, 0.3, 0.4), Math.cos(corner) * 0.9, 1.55, Math.sin(corner) * 0.9);
      const angle = (i / 4) * Math.PI * 2;
      const tower = block(new THREE.CylinderGeometry(0.42, 0.55, 2.1, 8).translate(0, 1.05, 0), Math.cos(angle) * 1.25, 0, Math.sin(angle) * 1.25);
      block(new THREE.ConeGeometry(0.5, 0.6, 8), 0, 2.4, 0, tower);
      this.towers.push(tower);
    }
    for (const x of [-0.35, 0.35]) {
      const window = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.32, 0.05), this.windowGlow);
      window.position.set(x, 1.05, 0.91);
      this.group.add(window);
    }

    const [battlement, spire, moat] = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
    block(new THREE.CylinderGeometry(0.62, 0.75, 1.0, 8), 0, 1.9, 0, battlement);
    for (let i = 0; i < 6; i++) block(new THREE.BoxGeometry(0.22, 0.25, 0.22), Math.cos(i * 1.047) * 0.55, 2.5, Math.sin(i * 1.047) * 0.55, battlement);
    block(new THREE.CylinderGeometry(0.4, 0.5, 0.9, 8), 0, 2.95, 0, spire);
    block(new THREE.ConeGeometry(0.55, 0.9, 8), 0, 3.85, 0, spire);
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshStandardMaterial({ color: 0xfbe3e0, roughness: 0.2 }));
      pearl.position.set(Math.cos(angle) * 1.95, 0.1, Math.sin(angle) * 1.95);
      moat.add(pearl);
    }
    this.tiers.push(battlement, spire, moat);
    this.group.add(battlement, spire, moat);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.4, 6), new THREE.MeshStandardMaterial({ color: 0x6b4a32 }));
    pole.position.y = 0;
    this.flag = new THREE.Mesh(
      new THREE.PlaneGeometry(0.7, 0.42).translate(0.35, 0, 0),
      new THREE.MeshStandardMaterial({ color: CLAWD_ORANGE, side: THREE.DoubleSide }),
    );
    this.flag.position.y = 0.45;
    const label = plaqueSprite("main");
    label.position.y = 1.15;
    this.star = new THREE.Mesh(new THREE.OctahedronGeometry(0.22), new THREE.MeshBasicMaterial({ color: 0xffe27a }));
    this.star.position.y = 0.78;
    this.mast.add(pole, this.flag, label, this.star);
    this.group.add(this.mast);
  }

  private readonly mast = new THREE.Group();

  pop(): void {
    this.popAmount = 1;
  }

  update(time: number, health: number, wave: number, night: number, isFestive: boolean): void {
    const act = Math.floor(Math.max(0, wave - 1) / 5);
    this.tiers.forEach((tier, i) => {
      const target = act > i ? 1 : 0.001;
      tier.scale.setScalar(tier.scale.x + (target - tier.scale.x) * 0.06);
      tier.visible = tier.scale.x > 0.01;
    });
    const mastHeight = 2.1 + (act > 0 ? 0.8 : 0) + (act > 1 ? 1.6 : 0);
    this.mast.position.y += (mastHeight - this.mast.position.y) * 0.06;
    this.towers.forEach((tower, i) => {
      const standsAbove = (i + 1) / (this.towers.length + 1);
      tower.scale.y += ((health < standsAbove ? 0.35 : 1) - tower.scale.y) * 0.08;
    });
    this.flag.rotation.y = Math.sin(time * 3) * 0.3;
    this.star.visible = isFestive;
    this.star.rotation.y = time * 1.5;
    this.windowGlow.color.setRGB(0.25 + night * 1.0, 0.14 + night * 0.65, 0.07 + night * 0.2);
    this.popAmount *= 0.92;
    this.group.scale.set(1 + this.popAmount * 0.12, 1 - this.popAmount * 0.15, 1 + this.popAmount * 0.12);
  }
}

function buildRock(x: number, z: number, size: number): THREE.Mesh {
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(size, 0), new THREE.MeshStandardMaterial({ color: 0x9c8f86, roughness: 0.9, flatShading: true }));
  rock.position.set(x, size * 0.4, z);
  rock.rotation.set(x, z, x * z);
  rock.castShadow = rock.receiveShadow = true;
  return rock;
}

function buildShell(x: number, z: number, yaw: number): THREE.Mesh {
  const shell = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.12, 6), new THREE.MeshStandardMaterial({ color: 0xfbe3e0, roughness: 0.5, flatShading: true }));
  shell.position.set(x, 0.05, z);
  shell.rotation.set(Math.PI / 2.4, yaw, 0);
  return shell;
}

function buildStarfish(x: number, z: number, yaw: number): THREE.Group {
  const starfish = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({ color: 0xe8705a, roughness: 0.8, flatShading: true });
  for (let i = 0; i < 5; i++) {
    const arm = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.34, 4).translate(0, 0.15, 0), material);
    arm.rotation.set(Math.PI / 2, 0, (i / 5) * Math.PI * 2);
    starfish.add(arm);
  }
  starfish.position.set(x, 0.05, z);
  starfish.rotation.y = yaw;
  return starfish;
}

function buildGull(index: number): THREE.Group {
  const gull = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, flatShading: true });
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.8, 5).rotateX(Math.PI / 2), white);
  gull.add(body);
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.35).rotateX(-Math.PI / 2).translate(side * 0.55, 0, 0), white);
    gull.add(wing);
  }
  gull.scale.setScalar(0.7 + index * 0.12);
  return gull;
}

function poseGull(gull: THREE.Group, time: number, index: number, isHiding: boolean): void {
  const angle = time * 0.22 + index * 2.1;
  const radius = 17 + index * 3;
  const height = 7 + index * 1.2 + Math.sin(time + index) * 0.6;
  gull.position.set(Math.cos(angle) * radius, gull.position.y + ((isHiding ? 40 : height) - gull.position.y) * 0.01, Math.sin(angle) * radius);
  gull.rotation.y = -angle;
  const flap = Math.sin(time * 6 + index) * 0.45;
  gull.children[1].rotation.z = -flap;
  gull.children[2].rotation.z = flap;
}
