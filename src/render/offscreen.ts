import * as THREE from "three";
import type { Bug } from "../sim/game";

const EDGE_MARGIN_PX = 28;

/** Arrows pinned to the screen edge pointing at bugs the camera cannot see. */
export class OffscreenIndicators {
  private readonly pool: HTMLDivElement[] = [];
  private readonly projected = new THREE.Vector3();

  constructor(private readonly layer: HTMLElement) {}

  update(bugs: readonly Bug[], camera: THREE.Camera, width: number, height: number, colorOf: (bug: Bug) => string): void {
    let used = 0;
    const halfW = width / 2;
    const halfH = height / 2;
    for (const bug of bugs) {
      this.projected.set(bug.pos.x, 0.3, bug.pos.z).project(camera);
      let x = this.projected.x * halfW;
      let y = -this.projected.y * halfH;
      if (this.projected.z > 1) {
        x = -x;
        y = -y;
      }
      const isOnScreen = this.projected.z <= 1 && Math.abs(x) < halfW && Math.abs(y) < halfH;
      if (isOnScreen) continue;
      const scale = Math.min((halfW - EDGE_MARGIN_PX) / Math.abs(x || 1e-6), (halfH - EDGE_MARGIN_PX) / Math.abs(y || 1e-6));
      const arrow = this.arrow(used++);
      const angle = Math.atan2(y, x);
      arrow.style.transform = `translate(${halfW + x * scale}px, ${halfH + y * scale}px) translate(-50%, -50%) rotate(${angle}rad)`;
      arrow.style.color = colorOf(bug);
      arrow.style.display = "block";
    }
    for (let i = used; i < this.pool.length; i++) this.pool[i].style.display = "none";
  }

  private arrow(index: number): HTMLDivElement {
    while (this.pool.length <= index) {
      const element = document.createElement("div");
      element.className = "edge-arrow";
      this.layer.appendChild(element);
      this.pool.push(element);
    }
    return this.pool[index];
  }
}
