import * as THREE from "three";
import { CASTLE_MAX_HP, ISLAND_RADIUS } from "../sim/game";
import { createRng } from "../sim/rng";
import type { Vec2 } from "../sim/vec";
import { CLAWD_ORANGE } from "./clawd";

const SAND = 0xf2d39b;
const SAND_WET = 0xc9a56f;
const WATER = 0x2a9db5;

export interface World {
  scene: THREE.Scene;
  update(time: number, castleHp: number, clawdPos: Vec2): void;
  castle: THREE.Group;
}

export function buildWorld(): World {
  const scene = new THREE.Scene();
  scene.background = buildSkyTexture();
  scene.fog = new THREE.Fog(0xf6b48f, 38, 90);

  const hemi = new THREE.HemisphereLight(0xffe7d1, 0x3b6e8f, 1.1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0dd, 2.2);
  sun.position.set(-12, 22, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const shadowExtent = ISLAND_RADIUS + 4;
  Object.assign(sun.shadow.camera, { left: -shadowExtent, right: shadowExtent, top: shadowExtent, bottom: -shadowExtent, near: 1, far: 70 });
  sun.shadow.bias = -0.0008;
  scene.add(sun);

  const ocean = buildOcean();
  scene.add(ocean.mesh);
  scene.add(buildIsland());
  const foam = buildFoamRing();
  scene.add(foam);

  const rng = createRng(1234);
  const palmSpots = [
    [-9.5, -5], [9.8, -4.5], [-6, -9.6], [4, -11.2], [-11.8, 1.5], [11.6, 2.5],
  ];
  const palms = palmSpots.map(([x, z]) => buildPalm(x, z, rng.range(0, Math.PI * 2), rng.range(0.85, 1.15)));
  for (const palm of palms) scene.add(palm.group);
  for (let i = 0; i < 9; i++) {
    const angle = rng.range(0, Math.PI * 2);
    const r = rng.range(5, ISLAND_RADIUS - 0.5);
    scene.add(buildRock(Math.cos(angle) * r, Math.sin(angle) * r, rng.range(0.25, 0.6)));
  }
  for (let i = 0; i < 14; i++) {
    const angle = rng.range(0, Math.PI * 2);
    const r = rng.range(3.5, ISLAND_RADIUS - 1);
    scene.add(buildShell(Math.cos(angle) * r, Math.sin(angle) * r, rng.range(0, Math.PI * 2)));
  }

  const castle = buildCastle();
  scene.add(castle);
  const towers = castle.children.filter((c) => c.userData.isTower) as THREE.Mesh[];
  const flag = castle.getObjectByName("flag") as THREE.Mesh;

  return {
    scene,
    castle,
    update(time, castleHp, clawdPos) {
      for (const palm of palms) palm.fadeIfHiding(clawdPos);
      ocean.update(time);
      foam.scale.setScalar(1 + Math.sin(time * 0.8) * 0.025);
      (foam.material as THREE.MeshBasicMaterial).opacity = 0.55 + Math.sin(time * 0.8) * 0.2;
      const health = castleHp / CASTLE_MAX_HP;
      towers.forEach((tower, i) => {
        const crumbleOrder = (i + 1) / (towers.length + 1);
        const target = health < crumbleOrder ? 0.35 : 1;
        tower.scale.y += (target - tower.scale.y) * 0.08;
      });
      flag.rotation.y = Math.sin(time * 3) * 0.3;
      flag.scale.y = 0.4 + health * 0.6;
    },
  };
}

function buildSkyTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 2;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, "#5b4b8a");
  gradient.addColorStop(0.45, "#e98a7a");
  gradient.addColorStop(0.75, "#f6c08f");
  gradient.addColorStop(1, "#f6b48f");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 2, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function buildOcean(): { mesh: THREE.Mesh; update(time: number): void } {
  const geometry = new THREE.PlaneGeometry(200, 200, 90, 90);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.MeshStandardMaterial({
    color: WATER, roughness: 0.25, metalness: 0.1, flatShading: true, transparent: true, opacity: 0.92,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = -0.45;
  mesh.receiveShadow = true;
  const positions = geometry.attributes.position as THREE.BufferAttribute;
  const base = Float32Array.from(positions.array as Float32Array);
  return {
    mesh,
    update(time) {
      for (let i = 0; i < positions.count; i++) {
        const x = base[i * 3];
        const z = base[i * 3 + 2];
        positions.setY(i, Math.sin(x * 0.35 + time * 1.3) * 0.18 + Math.cos(z * 0.42 + time * 1.1) * 0.16);
      }
      positions.needsUpdate = true;
      geometry.computeVertexNormals();
    },
  };
}

function buildIsland(): THREE.Group {
  const group = new THREE.Group();
  const top = new THREE.CylinderGeometry(ISLAND_RADIUS + 1, ISLAND_RADIUS + 4.5, 1.6, 48, 3);
  const rng = createRng(99);
  const positions = top.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < positions.count; i++) {
    const y = positions.getY(i);
    if (y < 0.79) {
      positions.setX(i, positions.getX(i) * rng.range(0.96, 1.04));
      positions.setZ(i, positions.getZ(i) * rng.range(0.96, 1.04));
    }
  }
  top.computeVertexNormals();
  const island = new THREE.Mesh(top, new THREE.MeshStandardMaterial({ color: SAND, roughness: 0.95, flatShading: true }));
  island.position.y = -0.8;
  island.receiveShadow = true;
  group.add(island);

  const wetRing = new THREE.Mesh(
    new THREE.RingGeometry(ISLAND_RADIUS + 0.6, ISLAND_RADIUS + 1.2, 64),
    new THREE.MeshStandardMaterial({ color: SAND_WET, roughness: 0.6 }),
  );
  wetRing.rotation.x = -Math.PI / 2;
  wetRing.position.y = 0.005;
  wetRing.receiveShadow = true;
  group.add(wetRing);
  return group;
}

function buildFoamRing(): THREE.Mesh {
  const foam = new THREE.Mesh(
    new THREE.RingGeometry(ISLAND_RADIUS + 1.6, ISLAND_RADIUS + 2.3, 64),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 }),
  );
  foam.rotation.x = -Math.PI / 2;
  foam.position.y = -0.05;
  return foam;
}

interface Palm {
  group: THREE.Group;
  /** Palms between the camera and Clawd turn see-through so Clawd is never lost behind one. */
  fadeIfHiding(clawdPos: Vec2): void;
}

const PALM_FADE_OPACITY = 0.25;

function buildPalm(x: number, z: number, yaw: number, scale: number): Palm {
  const palm = new THREE.Group();
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x8a5a3b, roughness: 0.9, flatShading: true, transparent: true });
  const leafMaterial = new THREE.MeshStandardMaterial({ color: 0x3f9a4f, roughness: 0.8, flatShading: true, side: THREE.DoubleSide, transparent: true });
  let top = new THREE.Vector3(0, 0, 0);
  const segments = 6;
  for (let i = 0; i < segments; i++) {
    const segment = new THREE.Mesh(new THREE.CylinderGeometry(0.2 - i * 0.015, 0.25 - i * 0.015, 0.75, 7), trunkMaterial);
    segment.position.set(top.x + i * 0.07, top.y + 0.37, 0);
    segment.rotation.z = -0.1;
    segment.castShadow = true;
    palm.add(segment);
    top = new THREE.Vector3(segment.position.x, top.y + 0.7, 0);
  }
  for (let i = 0; i < 7; i++) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.35, 2.4, 4, 1), leafMaterial);
    leaf.scale.set(1, 1, 0.25);
    leaf.geometry.translate(0, 1.2, 0);
    leaf.position.copy(top);
    leaf.rotation.set(0, (i / 7) * Math.PI * 2, Math.PI / 2 - 0.35);
    leaf.rotation.order = "YZX";
    leaf.castShadow = true;
    palm.add(leaf);
  }
  const coconutMaterial = new THREE.MeshStandardMaterial({ color: 0x5b3a22, roughness: 0.8 });
  for (let i = 0; i < 3; i++) {
    const nut = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), coconutMaterial);
    nut.position.set(top.x + Math.cos(i * 2.1) * 0.22, top.y - 0.15, Math.sin(i * 2.1) * 0.22);
    nut.castShadow = true;
    palm.add(nut);
  }
  palm.position.set(x, 0, z);
  palm.rotation.y = yaw;
  palm.scale.setScalar(scale);
  const materials = [trunkMaterial, leafMaterial];
  return {
    group: palm,
    fadeIfHiding(clawdPos) {
      const isBehind = clawdPos.z < z + 1 && z - clawdPos.z < 7 && Math.abs(clawdPos.x - x) < 3;
      const target = isBehind ? PALM_FADE_OPACITY : 1;
      for (const material of materials) {
        material.opacity += (target - material.opacity) * 0.15;
        material.depthWrite = material.opacity > 0.95;
      }
    },
  };
}

function buildRock(x: number, z: number, size: number): THREE.Mesh {
  const rock = new THREE.Mesh(
    new THREE.DodecahedronGeometry(size, 0),
    new THREE.MeshStandardMaterial({ color: 0x9c8f86, roughness: 0.9, flatShading: true }),
  );
  rock.position.set(x, size * 0.4, z);
  rock.rotation.set(x, z, x * z);
  rock.castShadow = true;
  rock.receiveShadow = true;
  return rock;
}

function buildShell(x: number, z: number, yaw: number): THREE.Mesh {
  const shell = new THREE.Mesh(
    new THREE.ConeGeometry(0.14, 0.12, 6),
    new THREE.MeshStandardMaterial({ color: 0xfbe3e0, roughness: 0.5, flatShading: true }),
  );
  shell.position.set(x, 0.05, z);
  shell.rotation.set(Math.PI / 2.4, yaw, 0);
  return shell;
}

function buildCastle(): THREE.Group {
  const castle = new THREE.Group();
  const sandMaterial = new THREE.MeshStandardMaterial({ color: 0xe8c286, roughness: 1, flatShading: true });
  const keep = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.4, 1.8), sandMaterial);
  keep.position.y = 0.7;
  keep.castShadow = keep.receiveShadow = true;
  castle.add(keep);
  for (let i = 0; i < 4; i++) {
    const crenel = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.3, 0.4), sandMaterial);
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    crenel.position.set(Math.cos(a) * 0.65, 1.55, Math.sin(a) * 0.65);
    crenel.castShadow = true;
    castle.add(crenel);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.55, 2.1, 8), sandMaterial);
    tower.geometry.translate(0, 1.05, 0);
    tower.position.set(Math.cos(a) * 1.25, 0, Math.sin(a) * 1.25);
    tower.castShadow = tower.receiveShadow = true;
    tower.userData.isTower = true;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.6, 8), sandMaterial);
    roof.position.y = 2.4;
    roof.castShadow = true;
    tower.add(roof);
    castle.add(tower);
  }
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.4, 6), new THREE.MeshStandardMaterial({ color: 0x6b4a32 }));
  pole.position.y = 2.1;
  castle.add(pole);
  const flag = new THREE.Mesh(
    new THREE.PlaneGeometry(0.7, 0.42).translate(0.35, 0, 0),
    new THREE.MeshStandardMaterial({ color: CLAWD_ORANGE, side: THREE.DoubleSide }),
  );
  flag.name = "flag";
  flag.position.set(0.02, 2.55, 0);
  flag.castShadow = true;
  castle.add(flag);
  const label = buildFlagLabel();
  label.position.set(0, 3.25, 0);
  castle.add(label);
  return castle;
}

function buildFlagLabel(): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "rgba(40,24,18,0.75)";
  ctx.beginPath();
  ctx.roundRect(8, 8, 240, 48, 20);
  ctx.fill();
  ctx.fillStyle = "#ffe9d6";
  ctx.font = "bold 28px ui-monospace, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("main", 128, 33);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false }));
  sprite.scale.set(1.6, 0.4, 1);
  return sprite;
}
