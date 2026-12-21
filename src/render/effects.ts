import * as THREE from "three";
import type { Vec2 } from "../sim/vec";

interface Particle {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  life: number;
  maxLife: number;
}

interface Ring {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxRadius: number;
}

interface FloatingText {
  element: HTMLDivElement;
  world: THREE.Vector3;
  life: number;
}

const particleGeometry = new THREE.BoxGeometry(0.12, 0.12, 0.12);
const ringGeometry = new THREE.RingGeometry(0.9, 1, 48);

export class Effects {
  private particles: Particle[] = [];
  private rings: Ring[] = [];
  private texts: FloatingText[] = [];
  private shakeTime = 0;
  private shakeStrength = 0;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly textLayer: HTMLElement,
  ) {}

  burst(pos: Vec2, color: number, count: number, speed = 4, y = 0.4): void {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(particleGeometry, new THREE.MeshBasicMaterial({ color, transparent: true }));
      mesh.position.set(pos.x, y, pos.z);
      const angle = Math.random() * Math.PI * 2;
      const horizontal = speed * (0.4 + Math.random() * 0.6);
      const velocity = new THREE.Vector3(Math.cos(angle) * horizontal, speed * (0.6 + Math.random()), Math.sin(angle) * horizontal);
      const maxLife = 0.5 + Math.random() * 0.4;
      this.scene.add(mesh);
      this.particles.push({ mesh, velocity, life: maxLife, maxLife });
    }
  }

  ring(pos: Vec2, radius: number, color: number, duration = 0.3): void {
    const mesh = new THREE.Mesh(ringGeometry, new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, 0.08, pos.z);
    this.scene.add(mesh);
    this.rings.push({ mesh, life: duration, maxLife: duration, maxRadius: radius });
  }

  floatText(pos: Vec2, text: string, className: string): void {
    const element = document.createElement("div");
    element.className = `float-text ${className}`;
    element.textContent = text;
    this.textLayer.appendChild(element);
    this.texts.push({ element, world: new THREE.Vector3(pos.x, 1.2, pos.z), life: 0.9 });
  }

  shake(strength: number, duration: number): void {
    this.shakeStrength = Math.max(this.shakeStrength, strength);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  update(dt: number, camera: THREE.Camera, viewport: { width: number; height: number }): THREE.Vector3 {
    this.particles = this.particles.filter((p) => {
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        return false;
      }
      p.velocity.y -= 14 * dt;
      p.mesh.position.addScaledVector(p.velocity, dt);
      if (p.mesh.position.y < 0.05) {
        p.mesh.position.y = 0.05;
        p.velocity.multiplyScalar(0.5);
        p.velocity.y = Math.abs(p.velocity.y) * 0.3;
      }
      p.mesh.rotation.x += dt * 8;
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(1, (p.life / p.maxLife) * 2);
      return true;
    });

    this.rings = this.rings.filter((r) => {
      r.life -= dt;
      if (r.life <= 0) {
        this.scene.remove(r.mesh);
        (r.mesh.material as THREE.Material).dispose();
        return false;
      }
      const t = 1 - r.life / r.maxLife;
      r.mesh.scale.setScalar(0.2 + t * r.maxRadius);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - t;
      return true;
    });

    const projected = new THREE.Vector3();
    this.texts = this.texts.filter((t) => {
      t.life -= dt;
      if (t.life <= 0) {
        t.element.remove();
        return false;
      }
      t.world.y += dt * 1.5;
      projected.copy(t.world).project(camera);
      const x = (projected.x * 0.5 + 0.5) * viewport.width;
      const y = (-projected.y * 0.5 + 0.5) * viewport.height;
      t.element.style.transform = `translate(-50%, -50%) translate(${x}px, ${y}px)`;
      t.element.style.opacity = String(Math.min(1, t.life * 2.5));
      return true;
    });

    if (this.shakeTime <= 0) return new THREE.Vector3();
    this.shakeTime -= dt;
    const s = this.shakeStrength * Math.max(0, this.shakeTime) * 4;
    if (this.shakeTime <= 0) this.shakeStrength = 0;
    return new THREE.Vector3((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  }
}
