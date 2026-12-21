import * as THREE from "three";
import type { Vec2 } from "../sim/vec";

const EDGE_MARGIN_PX = 28;

export interface EdgeMarker {
  pos: Vec2;
  color: string;
  isLarge: boolean;
}

/** Arrows pinned to the screen edge pointing at things the camera cannot see. */
export class OffscreenIndicators {
  private readonly pool: HTMLDivElement[] = [];
  private readonly projected = new THREE.Vector3();

  constructor(private readonly layer: HTMLElement) {}

  update(markers: readonly EdgeMarker[], camera: THREE.Camera, width: number, height: number): void {
    let used = 0;
    const [halfWidth, halfHeight] = [width / 2, height / 2];
    for (const marker of markers) {
      this.projected.set(marker.pos.x, 0.3, marker.pos.z).project(camera);
      const isBehindCamera = this.projected.z > 1;
      const flip = isBehindCamera ? -1 : 1;
      const x = this.projected.x * halfWidth * flip;
      const y = -this.projected.y * halfHeight * flip;
      if (!isBehindCamera && Math.abs(x) < halfWidth && Math.abs(y) < halfHeight) continue;
      const toEdge = Math.min((halfWidth - EDGE_MARGIN_PX) / Math.max(1, Math.abs(x)), (halfHeight - EDGE_MARGIN_PX) / Math.max(1, Math.abs(y)));
      const arrow = this.arrow(used++);
      const size = marker.isLarge ? 1.7 : 1;
      arrow.style.transform = `translate(${halfWidth + x * toEdge}px, ${halfHeight + y * toEdge}px) translate(-50%, -50%) rotate(${Math.atan2(y, x)}rad) scale(${size})`;
      arrow.style.color = marker.color;
      arrow.style.display = "block";
    }
    for (const arrow of this.pool.slice(used)) arrow.style.display = "none";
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
