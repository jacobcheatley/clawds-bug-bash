import * as THREE from "three";
import { ModelId } from "../sim/models";

export const CLAWD_ORANGE = 0xd97757;
const CLAWD_ORANGE_DARK = 0xb85c3e;

interface ModelLook {
  body: number;
  dark: number;
  scale: number;
}
export const MODEL_LOOKS: Record<ModelId, ModelLook> = {
  [ModelId.Sonnet]: { body: CLAWD_ORANGE, dark: CLAWD_ORANGE_DARK, scale: 1 },
  [ModelId.Haiku]: { body: 0xf2b45e, dark: 0xcf8a35, scale: 0.82 },
  [ModelId.Opus]: { body: 0xb0527a, dark: 0x7d3355, scale: 1.18 },
  [ModelId.Fable]: { body: 0x3f9c8f, dark: 0x27695f, scale: 1.1 },
  [ModelId.Mythos]: { body: 0x5b4bb5, dark: 0x3a2f80, scale: 1.25 },
};
const EYE_BLACK = 0x1a1410;
const HIP_HEIGHT = 0.52;

export interface ClawdRig {
  root: THREE.Group;
  /** Bobs and squashes; child of root so root can be positioned by the sim. */
  body: THREE.Group;
  legs: THREE.Mesh[];
  claws: Array<{ arm: THREE.Group; upperPincer: THREE.Mesh; lowerPincer: THREE.Mesh }>;
  eyes: THREE.Mesh[];
  /** Hats attach here, on top of the head. */
  hatAnchor: THREE.Group;
  wearModel(model: ModelId): void;
}

function box(w: number, h: number, d: number, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Clawd is built from boxes to keep the pixel-mascot look; front faces +z. */
export function buildClawd(): ClawdRig {
  const bodyMaterial = new THREE.MeshStandardMaterial({ color: CLAWD_ORANGE, roughness: 0.65, flatShading: true });
  const darkMaterial = new THREE.MeshStandardMaterial({ color: CLAWD_ORANGE_DARK, roughness: 0.7, flatShading: true });
  const eyeMaterial = new THREE.MeshStandardMaterial({ color: EYE_BLACK, roughness: 0.3 });

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const torso = box(1.6, 0.95, 1.0, bodyMaterial);
  torso.position.y = HIP_HEIGHT + 0.43;
  body.add(torso);

  const eyes: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const eye = box(0.16, 0.34, 0.06, eyeMaterial);
    eye.position.set(side * 0.34, HIP_HEIGHT + 0.56, 0.51);
    body.add(eye);
    eyes.push(eye);
  }

  const claws: ClawdRig["claws"] = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.8, HIP_HEIGHT + 0.4, 0.05);
    const nub = box(0.34, 0.3, 0.36, bodyMaterial);
    nub.position.x = side * 0.17;
    arm.add(nub);
    const upperPincer = box(0.32, 0.12, 0.3, darkMaterial);
    upperPincer.position.set(side * 0.46, 0.1, 0);
    const lowerPincer = box(0.32, 0.12, 0.3, darkMaterial);
    lowerPincer.position.set(side * 0.46, -0.1, 0);
    arm.add(upperPincer, lowerPincer);
    body.add(arm);
    claws.push({ arm, upperPincer, lowerPincer });
  }

  const legs: THREE.Mesh[] = [];
  const legXs = [-0.6, -0.22, 0.22, 0.6];
  for (const x of legXs) {
    const leg = box(0.18, HIP_HEIGHT, 0.24, darkMaterial);
    leg.geometry.translate(0, -HIP_HEIGHT / 2, 0);
    leg.position.set(x, HIP_HEIGHT, 0.3);
    body.add(leg);
    legs.push(leg);
  }

  const hatAnchor = new THREE.Group();
  hatAnchor.position.y = HIP_HEIGHT + 0.9;
  body.add(hatAnchor);

  const wearModel = (model: ModelId) => {
    const look = MODEL_LOOKS[model];
    bodyMaterial.color.setHex(look.body);
    darkMaterial.color.setHex(look.dark);
    root.scale.setScalar(look.scale);
  };
  return { root, body, legs, claws, eyes, hatAnchor, wearModel };
}

export interface ClawdPose {
  time: number;
  /** 0 when still, 1 at full scuttle speed. */
  moveAmount: number;
  /** 1 at the instant of a snap, decaying to 0. */
  snapAmount: number;
  isDashing: boolean;
  isHappy: boolean;
  isStunned?: boolean;
  /** Claws grow with the Bigger Claws upgrade; 1 is the starting size. */
  clawScale?: number;
}

export function poseClawd(rig: ClawdRig, pose: ClawdPose): void {
  const { time, moveAmount, snapAmount } = pose;
  const scuttle = time * 22;
  rig.legs.forEach((leg, i) => {
    leg.rotation.x = Math.sin(scuttle + i * Math.PI * 0.5) * 0.6 * moveAmount;
    leg.position.y = HIP_HEIGHT + Math.max(0, Math.sin(scuttle + i * Math.PI * 0.5)) * 0.08 * moveAmount;
  });

  const idleBob = Math.sin(time * 3) * 0.03;
  const scuttleBob = Math.abs(Math.sin(scuttle)) * 0.07 * moveAmount;
  const hop = pose.isHappy ? Math.abs(Math.sin(time * 9)) * 0.35 : 0;
  rig.body.position.y = idleBob + scuttleBob + hop;

  rig.body.rotation.z = pose.isStunned ? Math.sin(time * 14) * 0.16 : 0;

  const squash = 1 - snapAmount * 0.12 + (pose.isDashing ? -0.15 : 0);
  rig.body.scale.set(1 + (1 - squash) * 0.7, squash, 1);

  rig.claws.forEach(({ arm, upperPincer, lowerPincer }, i) => {
    const side = i === 0 ? -1 : 1;
    arm.scale.setScalar((pose.clawScale ?? 1) * (1 + snapAmount * 0.35));
    const wave = Math.sin(time * 2.5 + i) * 0.12;
    arm.rotation.z = side * (0.2 + snapAmount * 0.9 + wave);
    const open = 0.35 * (1 - snapAmount) + Math.max(0, Math.sin(time * 4 + i * 2)) * 0.1;
    upperPincer.rotation.z = side * open;
    lowerPincer.rotation.z = -side * open;
  });

  const blinkPhase = (time % 3.7) / 3.7;
  const eyeScale = blinkPhase > 0.96 || pose.isStunned ? 0.15 : 1;
  for (const eye of rig.eyes) eye.scale.y = eyeScale;
}
