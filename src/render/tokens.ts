import * as THREE from "three";
import { TOKEN_LIFETIME_SECONDS, type Token } from "../sim/game";

const tokenGeometry = new THREE.OctahedronGeometry(0.2, 0);
const tokenMaterial = new THREE.MeshStandardMaterial({ color: 0xffc27a, emissive: 0xd97757, emissiveIntensity: 0.6, flatShading: true });

export class TokenViews {
  private readonly meshes = new Map<number, THREE.Mesh>();

  constructor(private readonly scene: THREE.Scene) {}

  sync(tokens: readonly Token[], time: number): void {
    const alive = new Set<number>();
    for (const token of tokens) {
      alive.add(token.id);
      let mesh = this.meshes.get(token.id);
      if (!mesh) {
        mesh = new THREE.Mesh(tokenGeometry, tokenMaterial);
        mesh.castShadow = true;
        this.meshes.set(token.id, mesh);
        this.scene.add(mesh);
      }
      const popIn = Math.min(1, token.age * 5);
      mesh.position.set(token.pos.x, 0.45 + Math.sin(time * 4 + token.id) * 0.12, token.pos.z);
      mesh.rotation.y = time * 3 + token.id;
      const isExpiring = token.age > TOKEN_LIFETIME_SECONDS - 3 && Math.sin(token.age * 25) > 0;
      mesh.visible = !isExpiring;
      mesh.scale.setScalar(popIn);
    }
    for (const [id, mesh] of this.meshes) {
      if (alive.has(id)) continue;
      this.scene.remove(mesh);
      this.meshes.delete(id);
    }
  }
}
