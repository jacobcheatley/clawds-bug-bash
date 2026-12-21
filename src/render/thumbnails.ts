import * as THREE from "three";
import { HatId } from "../meta/hats";
import { BugKind } from "../sim/bugs";
import { NO_PERKS } from "../sim/perks";
import { Difficulty } from "../sim/difficulty";
import { spawnBug } from "../sim/bugBehaviour";
import { createGame } from "../sim/game";
import { vec } from "../sim/vec";
import { createBugViews } from "./bugs";
import { buildClawd, poseClawd } from "./clawd";
import { buildHat } from "./hats";

const SIZE_PX = 144;

export interface Thumbnails {
  bugs: Record<BugKind, string>;
  hats: Record<HatId, string>;
}

/** Renders the real in-game models to images for the shop and bug tracker. */
export function renderThumbnails(): Thumbnails {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setSize(SIZE_PX, SIZE_PX);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 30);

  const photograph = (scene: THREE.Scene, subject: THREE.Object3D, distanceScale: number): string => {
    const sun = new THREE.DirectionalLight(0xfff0dd, 2.6);
    sun.position.set(-3, 6, 5);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.6), sun);
    const bounds = new THREE.Box3().setFromObject(subject);
    const center = bounds.getCenter(new THREE.Vector3());
    const reach = bounds.getSize(new THREE.Vector3()).length() * distanceScale;
    camera.position.set(center.x + reach * 0.5, center.y + reach * 0.6, center.z + reach);
    camera.lookAt(center);
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL();
  };

  const bugs = Object.fromEntries(
    Object.values(BugKind).map((kind) => {
      const scene = new THREE.Scene();
      const state = createGame({ seed: 1, difficulty: Difficulty.Normal, perks: NO_PERKS });
      // Bugs walk toward the origin, so standing at -z makes them face the camera.
      const bug = spawnBug(state, kind, vec(0, -5));
      bug.isIntangible = false;
      const views = createBugViews(scene, () => false, () => {});
      views.sync([bug], 0);
      return [kind, photograph(scene, scene.children[0], 1.6)];
    }),
  ) as Record<BugKind, string>;

  const hats = Object.fromEntries(
    Object.values(HatId).map((id) => {
      const scene = new THREE.Scene();
      const rig = buildClawd();
      rig.hatAnchor.add(buildHat(id));
      poseClawd(rig, { time: 0.4, moveAmount: 0, snapAmount: 0, isDashing: false, isHappy: false });
      scene.add(rig.root);
      return [id, photograph(scene, rig.root, 1.5)];
    }),
  ) as Record<HatId, string>;

  renderer.dispose();
  renderer.forceContextLoss();
  return { bugs, hats };
}
