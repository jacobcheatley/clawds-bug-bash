import * as THREE from "three";
import type { HatId } from "./meta/hats";
import { Quality, type Settings } from "./meta/profile";
import { createBugViews, cssColor } from "./render/bugs";
import { buildClawd, poseClawd } from "./render/clawd";
import { Effects } from "./render/effects";
import { disposeTree } from "./render/entityViews";
import { buildHat } from "./render/hats";
import { OffscreenIndicators, type EdgeMarker } from "./render/offscreen";
import { MarkerViews, QUEST_COLOR, questTargets } from "./render/markers";
import { createPropViews, FirewallView, powerUpColor } from "./render/props";
import { DefenceViews } from "./render/towers";
import { World } from "./render/world";
import { BUG_SPECS } from "./sim/bugs";
import { ISLAND_RADIUS, onRing, SPAWN_RADIUS } from "./sim/layout";
import { Phase, type GameState } from "./sim/state";
import { UpgradeId } from "./sim/upgrades";

const MAX_PIXEL_RATIO = 2;
/** Narrower windows than this see less of the beach, so the camera backs away. */
const COMFORTABLE_ASPECT = 1.6;
/** Preparation is for planning, so the camera shows the whole beach. */
const PREP_CAMERA_DISTANCE = 1.3;

/** Where to film from, in place of the camera that follows Clawd. */
export interface CameraShot {
  position: readonly [number, number, number];
  target: readonly [number, number, number];
  /** Vertical field of view, in degrees. */
  fov: number;
}

/** Draws a GameState. Owns everything three.js; never changes the simulation. */
export class Stage {
  readonly effects: Effects;
  readonly world = new World();
  private readonly renderer: THREE.WebGLRenderer;
  private readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 320);
  private readonly cameraTarget = new THREE.Vector3();
  private readonly cameraPosition = new THREE.Vector3(0, 13, 22);
  private readonly clawd = buildClawd();
  private readonly lantern = new THREE.PointLight(0xffb36b, 0, 11, 1.4);
  private readonly reachRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly firewall: FirewallView;
  private readonly props;
  private readonly bugs;
  private readonly defences: DefenceViews;
  private readonly markers: MarkerViews;
  private readonly offscreen: OffscreenIndicators;
  /** While set, the play camera and the ring showing Clawd's reach are put away. */
  cameraShot: CameraShot | null = null;
  private isFrozen = false;
  private clawdYaw = 0;
  private snapAmount = 0;
  private happyTime = 0;

  constructor(canvas: HTMLCanvasElement, textLayer: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    const { scene } = this.world;
    this.effects = new Effects(scene, textLayer);
    this.offscreen = new OffscreenIndicators(textLayer);
    this.firewall = new FirewallView(scene);
    this.props = createPropViews(scene);
    this.defences = new DefenceViews(scene);
    this.markers = new MarkerViews(scene);
    this.bugs = createBugViews(scene, () => this.isFrozen, (bug) => {
      if (Math.hypot(bug.pos.x, bug.pos.z) > ISLAND_RADIUS + 1) this.effects.burst(bug.pos, 0xd8f4ff, 10, { speed: 3, height: 0 });
    });
    this.reachRing = new THREE.Mesh(
      new THREE.RingGeometry(0.97, 1, 56).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false }),
    );
    this.lantern.position.y = 3;
    this.clawd.root.add(this.lantern);
    scene.add(this.clawd.root, this.reachRing);
    window.addEventListener("resize", () => this.resize());
  }

  applySettings(settings: Settings, hat: HatId): void {
    const isHigh = settings.quality === Quality.High;
    this.renderer.shadowMap.enabled = isHigh;
    this.renderer.setPixelRatio(isHigh ? Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO) : 0.75);
    this.world.atmosphere.setShadows(isHigh);
    this.effects.shakeScale = settings.screenShake;
    const { hatAnchor } = this.clawd;
    disposeTree(hatAnchor);
    hatAnchor.clear();
    hatAnchor.add(buildHat(hat));
    this.resize();
  }

  private resize(): void {
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
  }

  /** Entity ids restart with each run, so views from the last one must go. */
  reset(): void {
    for (const views of [this.bugs, this.defences, this.markers, ...Object.values(this.props)]) views.clear();
  }

  playSnap(): void {
    this.snapAmount = 1;
  }

  celebrate(seconds: number): void {
    this.happyTime = seconds;
  }

  render(state: GameState, time: number, dt: number, settings: Settings): void {
    this.update(state, time, dt, settings);
    this.draw();
  }

  draw(): void {
    this.renderer.render(this.world.scene, this.camera);
  }

  update(state: GameState, time: number, dt: number, settings: Settings): void {
    this.isFrozen = state.freezeTimeLeft > 0;
    this.poseClawd(state, time, dt);
    this.bugs.sync(state.bugs, time);
    this.props.tokens.sync(state.tokens, time);
    this.props.powerUps.sync(state.powerUps, time);
    this.props.bubbles.sync(state.bubbles, time);
    this.props.ducks.sync(state.ducks, time);
    this.props.subagents.sync(state.subagents, time);
    this.props.thrownClaws.sync(state.thrownClaws, time);
    this.defences.update(state, time);
    this.markers.update(state, time);
    this.firewall.update(state.stats.firewallRadius, time);
    this.world.update({
      time, dt, wave: state.wave, castleHealth: state.castleHp / state.castleMaxHp, clawdPos: state.clawd.pos,
      isFestive: settings.festiveDecorations, allowFlashing: !settings.reduceFlashing,
    });
    this.effects.update(dt);
    this.moveCamera(state, time, dt);
    const [width, height] = [window.innerWidth, window.innerHeight];
    this.effects.positionTexts(dt, this.camera, width, height);
    this.offscreen.update(edgeMarkers(state), this.camera, width, height);
  }

  private poseClawd(state: GameState, time: number, dt: number): void {
    const { clawd, stats, phase } = state;
    const { root, hatAnchor } = this.clawd;
    const isTitle = phase === Phase.Title;
    const moved = Math.hypot(clawd.pos.x - root.position.x, clawd.pos.z - root.position.z);
    const moveAmount = isTitle ? 0 : Math.min(1, moved / Math.max(0.0001, dt) / 4);
    this.clawd.wearModel(state.config.model);
    root.position.set(clawd.pos.x, 0, clawd.pos.z);
    // Crabs go sideways: Clawd leans into a turn but keeps facing the player.
    const lean = isTitle ? Math.atan2(this.cameraPosition.x, this.cameraPosition.z) : clawd.facing.x * 0.5 * moveAmount;
    const turn = lean - this.clawdYaw;
    this.clawdYaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 10);
    root.rotation.y = this.clawdYaw;
    this.snapAmount = Math.max(0, this.snapAmount - dt * 6);
    this.happyTime = Math.max(0, this.happyTime - dt);
    poseClawd(this.clawd, {
      time, moveAmount,
      snapAmount: isTitle ? Math.max(0, Math.sin(time * 2.5)) ** 20 : this.snapAmount,
      isDashing: clawd.dashTimeLeft > 0,
      isStunned: clawd.stunTimeLeft > 0,
      isHappy: this.happyTime > 0 || phase === Phase.Upgrade || phase === Phase.Victory,
      clawScale: 1 + 0.18 * (state.levels[UpgradeId.BiggerClaws] ?? 0),
    });
    const spinner = hatAnchor.getObjectByName("spinner");
    if (spinner) spinner.rotation.y = time * (6 + moveAmount * 20);
    this.lantern.intensity = this.world.atmosphere.levels.night * 22;
    if (clawd.dashTimeLeft > 0) this.effects.burst(clawd.pos, stats.dashDamage > 0 ? 0x8fe3ff : 0xf2d39b, 2, { speed: 2, height: 0.3 });
    if (clawd.stunTimeLeft > 0 && Math.random() < dt * 14) this.effects.burst(clawd.pos, 0xfff27a, 1, { speed: 1.5, height: 2, gravity: 0 });
    if (state.coffeeTimeLeft > 0 && Math.random() < dt * 25) this.effects.burst(clawd.pos, 0xffa94d, 1, { speed: 1.2, height: 0.5, gravity: -1 });

    this.reachRing.visible = !this.cameraShot && (phase === Phase.Playing || phase === Phase.Prep);
    this.reachRing.position.set(clawd.pos.x, 0.03, clawd.pos.z);
    this.reachRing.scale.setScalar(stats.snapRadius);
    this.reachRing.material.opacity = clawd.snapCooldown > 0 ? 0.12 : 0.4;
  }

  private moveCamera(state: GameState, time: number, dt: number): void {
    if (this.cameraShot) this.frameShot(this.cameraShot);
    else this.followPlay(state, time, dt);
    this.camera.position.copy(this.cameraPosition).add(this.effects.shakeOffset(time));
    this.camera.lookAt(this.cameraTarget);
    this.camera.updateMatrixWorld();
    this.world.atmosphere.followCamera(this.camera);
  }

  private frameShot({ position, target, fov }: CameraShot): void {
    this.cameraPosition.set(...position);
    this.cameraTarget.set(...target);
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  private followPlay(state: GameState, time: number, dt: number): void {
    const fit = Math.min(1.9, Math.max(1, COMFORTABLE_ASPECT / this.camera.aspect));
    const distance = fit * (state.phase === Phase.Prep ? PREP_CAMERA_DISTANCE : 1);
    if (state.phase === Phase.Title) {
      const angle = Math.sin(time * 0.1) * 0.9;
      this.cameraTarget.set(0, -0.7, 0);
      this.cameraPosition.set(Math.sin(angle) * 13 * distance, 4.6, Math.cos(angle) * 13 * distance);
    } else {
      const [focusX, focusZ] = [state.clawd.pos.x * 0.6, state.clawd.pos.z * 0.6];
      const ease = 1 - Math.exp(-dt * 4.5);
      this.cameraTarget.lerp(new THREE.Vector3(focusX, 0, focusZ + (state.phase === Phase.Prep ? 1.2 : 0.4)), ease);
      this.cameraPosition.lerp(new THREE.Vector3(focusX, 13 * distance, focusZ + 13 * distance + (state.phase === Phase.Prep ? 1.2 : 0.4)), ease);
    }
  }
}

const hex = (color: number): string => `#${color.toString(16).padStart(6, "0")}`;

function edgeMarkers(state: GameState): EdgeMarker[] {
  if (state.phase === Phase.Prep) return state.landings.map((angle) => ({ pos: onRing(angle, SPAWN_RADIUS), color: "#ff5b4d", isLarge: true }));
  if (state.phase !== Phase.Playing) return [];
  return [
    ...questTargets(state).map((pos) => ({ pos, color: hex(QUEST_COLOR), isLarge: true })),
    ...state.bugs.map((bug) => ({ pos: bug.pos, color: cssColor(bug.kind), isLarge: BUG_SPECS[bug.kind].isBoss })),
    ...state.powerUps.map((p) => ({ pos: p.pos, color: hex(powerUpColor(p.kind)), isLarge: false })),
  ];
}
