import * as THREE from "three";
import type { Vec2 } from "../sim/vec";

const MAX_PARTICLES = 700;
const GRAVITY = 14;

interface Particle {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  color: THREE.Color;
  size: number;
  life: number;
  maxLife: number;
  gravity: number;
}

interface Fading {
  object: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  life: number;
  maxLife: number;
  endRadius: number | null;
}

interface FloatingText {
  element: HTMLDivElement;
  world: THREE.Vector3;
  life: number;
}

export interface BurstOptions {
  speed?: number;
  height?: number;
  gravity?: number;
  size?: number;
}

const ringGeometry = new THREE.RingGeometry(0.88, 1, 48).rotateX(-Math.PI / 2);
const discGeometry = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2);

/** Short-lived eye candy. Particles share one instanced mesh, so a busy fight costs one draw call. */
export class Effects {
  private readonly particles: Particle[] = [];
  private readonly mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), new THREE.MeshBasicMaterial(), MAX_PARTICLES);
  private readonly dummy = new THREE.Object3D();
  private fading: Fading[] = [];
  private texts: FloatingText[] = [];
  private trauma = 0;
  shakeScale = 1;

  constructor(private readonly scene: THREE.Scene, private readonly textLayer: HTMLElement) {
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  burst(pos: Vec2, color: number, count: number, { speed = 4, height = 0.4, gravity = GRAVITY, size = 1 }: BurstOptions = {}): void {
    for (let i = 0; i < count && this.particles.length < MAX_PARTICLES; i++) {
      const angle = Math.random() * Math.PI * 2;
      const outward = speed * (0.4 + Math.random() * 0.6);
      const life = 0.5 + Math.random() * 0.4;
      this.particles.push({
        position: new THREE.Vector3(pos.x, height, pos.z),
        velocity: new THREE.Vector3(Math.cos(angle) * outward, speed * (0.6 + Math.random()) * (gravity > 0 ? 1 : 0.4), Math.sin(angle) * outward),
        color: new THREE.Color(color),
        size: size * (0.7 + Math.random() * 0.8),
        life,
        maxLife: life,
        gravity,
      });
    }
  }

  confetti(pos: Vec2, count: number): void {
    const colors = [0xd97757, 0xffd35c, 0x6be675, 0x6bb8ff, 0xff8df0];
    for (const color of colors) this.burst(pos, color, Math.ceil(count / colors.length), { speed: 8, height: 1.5, gravity: 9 });
  }

  ring(pos: Vec2, radius: number, color: number, duration = 0.3): void {
    this.addFading(new THREE.Mesh(ringGeometry, flatMaterial(color, 1)), pos, duration, radius);
  }

  disc(pos: Vec2, radius: number, color: number, duration = 0.3): void {
    this.addFading(new THREE.Mesh(discGeometry, flatMaterial(color, 0.35)), pos, duration, radius);
  }

  arc(from: Vec2, to: Vec2, color: number): void {
    const points = Array.from({ length: 7 }, (_, i) => {
      const t = i / 6;
      const jitter = i === 0 || i === 6 ? 0 : 0.35;
      return new THREE.Vector3(
        from.x + (to.x - from.x) * t + (Math.random() - 0.5) * jitter, 0.5 + (Math.random() - 0.5) * jitter, from.z + (to.z - from.z) * t + (Math.random() - 0.5) * jitter,
      );
    });
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 12, 0.05, 4);
    this.addFading(new THREE.Mesh(tube, flatMaterial(color, 1)), { x: 0, z: 0 }, 0.22, null);
  }

  /** A straight streak for a shot that hits at once. */
  tracer(from: Vec2, to: Vec2, color: number): void {
    const [start, end] = [new THREE.Vector3(from.x, 1.35, from.z), new THREE.Vector3(to.x, 0.4, to.z)];
    const tube = new THREE.TubeGeometry(new THREE.LineCurve3(start, end), 1, 0.06, 4);
    this.addFading(new THREE.Mesh(tube, flatMaterial(color, 0.9)), { x: 0, z: 0 }, 0.12, null);
  }

  private addFading(object: Fading["object"], pos: Vec2, duration: number, endRadius: number | null): void {
    object.position.set(pos.x, endRadius === null ? 0 : 0.08, pos.z);
    object.renderOrder = 1;
    this.scene.add(object);
    this.fading.push({ object, life: duration, maxLife: duration, endRadius });
  }

  floatText(pos: Vec2, text: string, className = ""): void {
    const element = document.createElement("div");
    element.className = `float-text ${className}`;
    element.textContent = text;
    this.textLayer.appendChild(element);
    this.texts.push({ element, world: new THREE.Vector3(pos.x + (Math.random() - 0.5) * 0.5, 1.2, pos.z), life: 0.9 });
  }

  shake(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  update(dt: number): void {
    let kept = 0;
    for (const particle of this.particles) {
      particle.life -= dt;
      if (particle.life <= 0) continue;
      particle.velocity.y -= particle.gravity * dt;
      particle.position.addScaledVector(particle.velocity, dt);
      if (particle.gravity > 0 && particle.position.y < 0.05) {
        particle.position.y = 0.05;
        particle.velocity.set(particle.velocity.x * 0.5, Math.abs(particle.velocity.y) * 0.3, particle.velocity.z * 0.5);
      }
      this.dummy.position.copy(particle.position);
      this.dummy.rotation.set(particle.life * 9, particle.life * 7, 0);
      this.dummy.scale.setScalar(particle.size * Math.min(1, (particle.life / particle.maxLife) * 1.8));
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(kept, this.dummy.matrix);
      this.mesh.setColorAt(kept, particle.color);
      this.particles[kept++] = particle;
    }
    this.particles.length = kept;
    this.mesh.count = kept;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;

    this.fading = this.fading.filter((item) => {
      item.life -= dt;
      const { object, endRadius } = item;
      if (item.life <= 0) {
        this.scene.remove(object);
        object.material.dispose();
        if (endRadius === null) object.geometry.dispose();
        return false;
      }
      const progress = 1 - item.life / item.maxLife;
      if (endRadius !== null) object.scale.setScalar(endRadius * (0.25 + 0.75 * (1 - (1 - progress) ** 3)));
      object.material.opacity = (object.material.userData.startOpacity as number) * (1 - progress);
      return true;
    });
    this.trauma = Math.max(0, this.trauma - dt * 1.8);
  }

  shakeOffset(time: number): THREE.Vector3 {
    const strength = this.trauma ** 2 * 0.7 * this.shakeScale;
    return new THREE.Vector3(Math.sin(time * 91) * strength, Math.sin(time * 77 + 1) * strength, Math.sin(time * 83 + 2) * strength);
  }

  positionTexts(dt: number, camera: THREE.Camera, width: number, height: number): void {
    const projected = new THREE.Vector3();
    this.texts = this.texts.filter((text) => {
      text.life -= dt;
      if (text.life <= 0) {
        text.element.remove();
        return false;
      }
      text.world.y += dt * 1.5;
      projected.copy(text.world).project(camera);
      text.element.style.transform = `translate(-50%, -50%) translate(${(projected.x * 0.5 + 0.5) * width}px, ${(-projected.y * 0.5 + 0.5) * height}px)`;
      text.element.style.opacity = String(Math.min(1, text.life * 2.5));
      return true;
    });
  }
}

function flatMaterial(color: number, opacity: number): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false });
  material.userData.startOpacity = opacity;
  return material;
}
