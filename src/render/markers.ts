import * as THREE from "three";
import { ISLAND_RADIUS, onRing } from "../sim/layout";
import { ESCORT_RADIUS, QuestKind, questProgress, REVIEW_RADIUS } from "../sim/quests";
import { Phase, type GameState, type Hazard } from "../sim/state";
import type { Vec2 } from "../sim/vec";
import { EntityViews, shared } from "./entityViews";
import { buildTurtle } from "./hats";

const flat = (color: number, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false });
const ringGeometry = shared(new THREE.RingGeometry(0.93, 1, 48).rotateX(-Math.PI / 2));
const discGeometry = shared(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2));

const LANDING_COLOR = 0xff5b4d;
export const QUEST_COLOR = 0x6bb8ff;
const MAX_LANDINGS = 3;
const ARROWS_PER_LANDING = 3;
const PACKET_POOL = 4;

/** Where the current ticket wants Clawd to be, for the marker at the edge of the screen. */
export function questTargets(state: GameState): readonly Vec2[] {
  const { quest } = state;
  switch (quest?.kind) {
    case undefined:
      return [];
    case QuestKind.CodeReview:
      return [quest.zone];
    case QuestKind.LostPackets:
      return quest.packets;
    case QuestKind.Hatchling:
      return [quest.turtle];
    case QuestKind.BugBounty:
      return state.bugs.filter((b) => b.id === quest.bugId).map((b) => b.pos);
  }
}

/** Everything drawn on the sand to say "here": landings, incoming slams and ticket targets. */
export class MarkerViews {
  private readonly hazards: EntityViews<Hazard, { root: THREE.Group; fill: THREE.Mesh; }>;
  private readonly landings: THREE.Group[];
  private readonly landingMaterial = flat(LANDING_COLOR, 0.8);
  private readonly zone = new THREE.Group();
  private readonly zoneFill = new THREE.Mesh(discGeometry, flat(QUEST_COLOR, 0.35));
  private readonly packets: THREE.Group[];
  private readonly turtle = buildTurtle();

  constructor(scene: THREE.Scene) {
    this.hazards = new EntityViews<Hazard, { root: THREE.Group; fill: THREE.Mesh }>(scene, {
      build() {
        const root = new THREE.Group();
        const fill = new THREE.Mesh(discGeometry, flat(0xff2f1f, 0.45));
        root.add(new THREE.Mesh(ringGeometry, flat(0xff2f1f, 0.95)), new THREE.Mesh(discGeometry, flat(0xff2f1f, 0.16)), fill);
        return { root, fill };
      },
      pose({ root, fill }, { pos, radius, timeLeft, duration }) {
        root.position.set(pos.x, 0.07, pos.z);
        root.scale.setScalar(radius);
        fill.scale.setScalar(1 - timeLeft / duration);
      },
    });

    const arrow = new THREE.Shape([new THREE.Vector2(-0.6, 0), new THREE.Vector2(0, 0.6), new THREE.Vector2(0.6, 0), new THREE.Vector2(0.6, -0.35), new THREE.Vector2(0, 0.25), new THREE.Vector2(-0.6, -0.35)]);
    const arrowGeometry = new THREE.ShapeGeometry(arrow).rotateX(-Math.PI / 2);
    this.landings = Array.from({ length: MAX_LANDINGS }, () => {
      const group = new THREE.Group();
      for (let i = 0; i < ARROWS_PER_LANDING; i++) group.add(new THREE.Mesh(arrowGeometry, this.landingMaterial));
      scene.add(group);
      return group;
    });

    this.zoneFill.position.y = 0.01;
    this.zone.add(new THREE.Mesh(ringGeometry, flat(QUEST_COLOR, 0.95)), new THREE.Mesh(discGeometry, flat(QUEST_COLOR, 0.12)), this.zoneFill);
    this.packets = Array.from({ length: PACKET_POOL }, () => {
      const packet = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 0.6), new THREE.MeshStandardMaterial({ color: 0xc99a62, roughness: 0.9, flatShading: true }));
      const tape = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.52, 0.14), new THREE.MeshStandardMaterial({ color: QUEST_COLOR }));
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 5, 12, 1, true).translate(0, 2.5, 0), flat(QUEST_COLOR, 0.25));
      box.castShadow = true;
      packet.add(box, tape, beam);
      scene.add(packet);
      return packet;
    });
    this.turtle.scale.setScalar(1.25);
    scene.add(this.zone, this.turtle);
  }

  clear(): void {
    this.hazards.clear();
  }

  update(state: GameState, time: number): void {
    this.hazards.sync(state.hazards, time);
    this.updateLandings(state, time);
    this.updateQuest(state, time);
  }

  private updateLandings(state: GameState, time: number): void {
    const isPrep = state.phase === Phase.Prep;
    const isLanding = state.phase === Phase.Playing && state.spawnQueue.length > 0;
    this.landingMaterial.opacity = isPrep ? 0.65 + Math.sin(time * 5) * 0.2 : 0.22;
    this.landings.forEach((group, i) => {
      const angle = state.landings[i];
      group.visible = angle !== undefined && (isPrep || isLanding);
      if (angle === undefined) return;
      group.children.forEach((arrow, j) => {
        const march = (j + (time * 1.2) % 1) / ARROWS_PER_LANDING;
        const { x, z } = onRing(angle, ISLAND_RADIUS - 0.2 - march * 3.2);
        arrow.position.set(x, 0.06, z);
        // The arrow is drawn pointing along -z; turn it to face the castle.
        arrow.rotation.y = Math.atan2(x, z);
        arrow.scale.setScalar(1.25 * Math.sin(Math.min(1, march * 1.1 + 0.1) * Math.PI) + 0.1);
      });
    });
  }

  private updateQuest(state: GameState, time: number): void {
    const { quest } = state;
    const isReview = quest?.kind === QuestKind.CodeReview;
    const isEscort = quest?.kind === QuestKind.Hatchling;
    this.zone.visible = isReview || isEscort;
    this.zoneFill.visible = isReview;
    if (isReview) {
      this.zone.position.set(quest.zone.x, 0.04, quest.zone.z);
      this.zone.scale.setScalar(REVIEW_RADIUS);
      this.zoneFill.scale.setScalar(Math.max(0.001, questProgress(state)));
    } else if (isEscort) {
      this.zone.position.set(quest.turtle.x, 0.04, quest.turtle.z);
      this.zone.scale.setScalar(ESCORT_RADIUS);
    }
    this.turtle.visible = isEscort;
    if (isEscort) {
      this.turtle.position.set(quest.turtle.x, Math.abs(Math.sin(time * 6)) * 0.06, quest.turtle.z);
      this.turtle.rotation.set(0, Math.atan2(quest.turtle.x, quest.turtle.z), Math.sin(time * 6) * 0.08);
    }
    this.packets.forEach((packet, i) => {
      const pos = quest?.kind === QuestKind.LostPackets ? quest.packets[i] : undefined;
      packet.visible = pos !== undefined;
      if (!pos) return;
      packet.position.set(pos.x, 0.45 + Math.sin(time * 3 + i) * 0.1, pos.z);
      packet.rotation.y = time + i;
    });
  }
}
