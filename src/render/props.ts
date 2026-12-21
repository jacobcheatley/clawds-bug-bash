import * as THREE from "three";
import { POWER_UP_LIFETIME_SECONDS, TOKEN_LIFETIME_SECONDS } from "../sim/pickups";
import { PowerUpKind, type Bubble, type Duck, type PowerUp, type Subagent, type ThrownClaw, type Token } from "../sim/state";
import { buildClawd, poseClawd, type ClawdRig } from "./clawd";
import { EntityViews, shared } from "./entityViews";
import { buildDuck } from "./hats";

const EXPIRY_WARNING_SECONDS = 3;
const isBlinkedOff = (age: number, lifetime: number): boolean => age > lifetime - EXPIRY_WARNING_SECONDS && Math.sin(age * 25) > 0.2;

const tokenGeometry = shared(new THREE.OctahedronGeometry(0.22, 0));
const tokenMaterial = shared(new THREE.MeshStandardMaterial({ color: 0xffc27a, emissive: 0xd97757, emissiveIntensity: 0.8, flatShading: true }));
const bubbleGeometry = shared(new THREE.SphereGeometry(0.3, 12, 10));
const bubbleMaterial = shared(new THREE.MeshStandardMaterial({ color: 0xbfeaff, emissive: 0x4aa8d8, emissiveIntensity: 0.5, transparent: true, opacity: 0.65, roughness: 0.05 }));

const clawGeometry = shared(new THREE.BoxGeometry(0.75, 0.16, 0.2));
const clawMaterial = shared(new THREE.MeshStandardMaterial({ color: 0xff9a6b, emissive: 0xd97757, emissiveIntensity: 0.5, flatShading: true }));

const matte = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, flatShading: true });

const POWER_UP_GLOW: Record<PowerUpKind, number> = {
  [PowerUpKind.Coffee]: 0xffa94d,
  [PowerUpKind.Breakpoint]: 0xff5b5b,
  [PowerUpKind.RubberDuck]: 0xffe14d,
  [PowerUpKind.SandBucket]: 0x6be6a0,
  [PowerUpKind.Chest]: 0xffd35c,
};
export const powerUpColor = (kind: PowerUpKind): number => POWER_UP_GLOW[kind];

function buildPowerUpModel(kind: PowerUpKind): THREE.Object3D {
  const group = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, color: number, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, matte(color));
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    group.add(mesh);
    return mesh;
  };
  switch (kind) {
    case PowerUpKind.Coffee:
      add(new THREE.CylinderGeometry(0.32, 0.25, 0.55, 12), 0xffffff, 0, 0, 0);
      add(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 12), 0x5b3420, 0, 0.27, 0);
      add(new THREE.TorusGeometry(0.16, 0.05, 6, 12), 0xffffff, 0.36, 0, 0);
      break;
    case PowerUpKind.Breakpoint:
      add(new THREE.SphereGeometry(0.36, 16, 12), 0xe23b3b, 0, 0, 0);
      for (const side of [-1, 1]) add(new THREE.BoxGeometry(0.1, 0.34, 0.1), 0xffffff, side * 0.12, 0, 0.32);
      break;
    case PowerUpKind.RubberDuck: {
      const duck = buildDuck();
      duck.scale.setScalar(0.75);
      duck.position.y = -0.35;
      group.add(duck);
      break;
    }
    case PowerUpKind.SandBucket:
      add(new THREE.CylinderGeometry(0.36, 0.26, 0.5, 10), 0x3fa7e0, 0, 0, 0);
      add(new THREE.SphereGeometry(0.33, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), 0xf2d39b, 0, 0.24, 0);
      add(new THREE.TorusGeometry(0.34, 0.03, 5, 14, Math.PI), 0xffffff, 0, 0.24, 0);
      break;
    case PowerUpKind.Chest: {
      add(new THREE.BoxGeometry(0.95, 0.5, 0.65), 0xc2402a, 0, -0.1, 0);
      add(new THREE.BoxGeometry(1.0, 0.2, 0.7), 0xd95a3f, 0, 0.24, 0);
      add(new THREE.BoxGeometry(0.16, 0.74, 0.72), 0xffd35c, 0, 0, 0);
      add(new THREE.BoxGeometry(1.02, 0.74, 0.14), 0xffd35c, 0, 0, 0);
      for (const side of [-1, 1]) add(new THREE.TorusGeometry(0.14, 0.05, 5, 10), 0xffd35c, side * 0.15, 0.46, 0).rotation.z = side * 0.6;
      break;
    }
  }
  return group;
}

export function createPropViews(scene: THREE.Scene) {
  const tokens = new EntityViews<Token, { root: THREE.Mesh }>(scene, {
    build: () => ({ root: new THREE.Mesh(tokenGeometry, tokenMaterial) }),
    pose({ root }, token, time) {
      root.position.set(token.pos.x, 0.45 + Math.sin(time * 4 + token.id) * 0.12, token.pos.z);
      root.rotation.y = time * 3 + token.id;
      root.scale.setScalar(Math.min(1, token.age * 5));
      root.visible = !isBlinkedOff(token.age, TOKEN_LIFETIME_SECONDS);
    },
  });

  const powerUps = new EntityViews<PowerUp, { root: THREE.Group; model: THREE.Object3D; beam: THREE.Mesh }>(scene, {
    build(powerUp) {
      const root = new THREE.Group();
      const model = buildPowerUpModel(powerUp.kind);
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.55, 0.55, 5, 16, 1, true).translate(0, 2.5, 0),
        new THREE.MeshBasicMaterial({ color: POWER_UP_GLOW[powerUp.kind], transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }),
      );
      root.add(model, beam);
      return { root, model, beam };
    },
    pose({ root, model, beam }, powerUp, time) {
      root.position.set(powerUp.pos.x, 0, powerUp.pos.z);
      model.position.y = 0.85 + Math.sin(time * 3) * 0.12;
      model.rotation.y = time * 1.6;
      beam.scale.x = beam.scale.z = 1 + Math.sin(time * 5) * 0.08;
      root.visible = powerUp.kind === PowerUpKind.Chest || !isBlinkedOff(powerUp.age, POWER_UP_LIFETIME_SECONDS);
    },
  });

  const bubbles = new EntityViews<Bubble, { root: THREE.Mesh }>(scene, {
    build: () => ({ root: new THREE.Mesh(bubbleGeometry, bubbleMaterial) }),
    pose({ root }, bubble, time) {
      root.position.set(bubble.pos.x, 0.7 + Math.sin(time * 9 + bubble.id) * 0.06, bubble.pos.z);
    },
  });

  const ducks = new EntityViews<Duck, { root: THREE.Group }>(scene, {
    build: () => ({ root: buildDuck() }),
    pose({ root }, duck, time) {
      root.position.set(duck.pos.x, Math.abs(Math.sin(time * 7)) * 0.15, duck.pos.z);
      root.scale.setScalar(Math.min(1.7, duck.timeLeft * 4));
      root.rotation.set(0, Math.sin(time * 2) * 0.5, Math.sin(time * 7) * 0.1);
    },
  });

  const subagents = new EntityViews<Subagent, { root: THREE.Group; rig: ClawdRig; last: { x: number; z: number } }>(scene, {
    build(agent) {
      const rig = buildClawd();
      rig.root.scale.setScalar(0.42);
      return { root: rig.root, rig, last: { ...agent.pos } };
    },
    pose(view, agent, time) {
      const { rig, last } = view;
      const moved = Math.hypot(agent.pos.x - last.x, agent.pos.z - last.z);
      view.last = { ...agent.pos };
      rig.root.position.set(agent.pos.x, 0, agent.pos.z);
      poseClawd(rig, { time: time + agent.id, moveAmount: moved > 0.01 ? 1 : 0, snapAmount: Math.max(0, agent.snapCooldown - 0.55) * 4, isDashing: false, isHappy: false });
    },
  });

  const thrownClaws = new EntityViews<ThrownClaw, { root: THREE.Group }>(scene, {
    build() {
      const root = new THREE.Group();
      for (const side of [-1, 1]) {
        const pincer = new THREE.Mesh(clawGeometry, clawMaterial);
        pincer.position.z = side * 0.16;
        pincer.rotation.y = side * 0.5;
        pincer.castShadow = true;
        root.add(pincer);
      }
      return { root };
    },
    pose({ root }, claw) {
      root.position.set(claw.pos.x, 0.65, claw.pos.z);
      root.rotation.y = claw.age * 22;
    },
  });

  return { tokens, powerUps, bubbles, ducks, subagents, thrownClaws };
}

/** A ring of flickering flames around the castle, sized to the firewall's real reach. */
export class FirewallView {
  private readonly flames: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();
  private static readonly COUNT = 48;

  constructor(scene: THREE.Scene) {
    this.flames = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.16, 0.7, 5).translate(0, 0.35, 0),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8 }),
      FirewallView.COUNT,
    );
    const color = new THREE.Color();
    for (let i = 0; i < FirewallView.COUNT; i++) this.flames.setColorAt(i, color.setHex([0xff7a2f, 0xffb52e, 0xff4d2e][i % 3]));
    this.flames.frustumCulled = false;
    scene.add(this.flames);
  }

  update(radius: number, time: number): void {
    this.flames.visible = radius > 0;
    if (radius === 0) return;
    for (let i = 0; i < FirewallView.COUNT; i++) {
      const angle = (i / FirewallView.COUNT) * Math.PI * 2 + time * 0.15;
      this.dummy.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
      this.dummy.scale.set(1, 0.6 + Math.abs(Math.sin(time * 7 + i * 1.9)) * 0.7, 1);
      this.dummy.updateMatrix();
      this.flames.setMatrixAt(i, this.dummy.matrix);
    }
    this.flames.instanceMatrix.needsUpdate = true;
  }
}
