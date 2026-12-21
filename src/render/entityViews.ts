import * as THREE from "three";

/** Frees an object's GPU resources. Geometry and materials marked `userData.isShared` are kept. */
export function disposeTree(root: THREE.Object3D): void {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh || object instanceof THREE.Sprite)) return;
    if (object instanceof THREE.Mesh && !object.geometry.userData.isShared) object.geometry.dispose();
    const material = object.material as THREE.Material & { map?: THREE.Texture | null };
    if (material.userData.isShared) return;
    material.map?.dispose();
    material.dispose();
  });
}

export function shared<T extends THREE.BufferGeometry | THREE.Material>(resource: T): T {
  resource.userData.isShared = true;
  return resource;
}

interface ViewSpec<T, V extends { root: THREE.Object3D }> {
  build(item: T): V;
  pose(view: V, item: T, time: number): void;
  onAppear?(item: T): void;
}

/** Keeps one scene object per simulation entity, matched by id. */
export class EntityViews<T extends { id: number }, V extends { root: THREE.Object3D }> {
  private readonly views = new Map<number, V>();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly spec: ViewSpec<T, V>,
  ) {}

  sync(items: readonly T[], time: number): void {
    const alive = new Set(items.map((item) => item.id));
    for (const [id, view] of this.views) {
      if (alive.has(id)) continue;
      this.scene.remove(view.root);
      disposeTree(view.root);
      this.views.delete(id);
    }
    for (const item of items) {
      let view = this.views.get(item.id);
      if (!view) {
        view = this.spec.build(item);
        this.views.set(item.id, view);
        this.scene.add(view.root);
        this.spec.onAppear?.(item);
      }
      this.spec.pose(view, item, time);
    }
  }

  /** Forget everything; needed when a new run starts and ids begin again from one. */
  clear(): void {
    this.sync([], 0);
  }
}
