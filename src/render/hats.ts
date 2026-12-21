import * as THREE from "three";
import { HatId } from "../meta/hats";

const matte = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, flatShading: true });

/** Hats sit with their brim at y = 0. */
export function buildHat(id: HatId): THREE.Group {
  const hat = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    hat.add(mesh);
    return mesh;
  };
  switch (id) {
    case HatId.None:
      break;
    case HatId.Festive: {
      add(new THREE.CylinderGeometry(0.44, 0.44, 0.16, 12), matte(0xffffff), 0, 0.08, 0);
      add(new THREE.ConeGeometry(0.4, 0.75, 10), matte(0xd23b3b), 0.06, 0.5, 0).rotation.z = -0.18;
      add(new THREE.SphereGeometry(0.13, 8, 6), matte(0xffffff), 0.17, 0.92, 0);
      break;
    }
    case HatId.Party: {
      add(new THREE.ConeGeometry(0.32, 0.85, 10), matte(0x7a5cff), 0, 0.42, 0);
      add(new THREE.TorusGeometry(0.22, 0.04, 6, 12).rotateX(Math.PI / 2), matte(0xffd35c), 0, 0.3, 0);
      add(new THREE.SphereGeometry(0.12, 8, 6), matte(0xff6fa8), 0, 0.88, 0);
      break;
    }
    case HatId.Propeller: {
      const colors = [0xe85555, 0x4f8be0, 0xf2c230, 0x58c46a];
      colors.forEach((color, i) => add(new THREE.SphereGeometry(0.42, 6, 6, (i * Math.PI) / 2, Math.PI / 2, 0, Math.PI / 2), matte(color), 0, 0, 0));
      add(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 5), matte(0x444444), 0, 0.5, 0);
      add(new THREE.BoxGeometry(0.8, 0.04, 0.12), matte(0xffd35c), 0, 0.6, 0).name = "spinner";
      break;
    }
    case HatId.Headphones: {
      add(new THREE.TorusGeometry(0.84, 0.07, 6, 16, Math.PI), matte(0x2b2f3a), 0, -0.35, 0).scale.y = 0.65;
      for (const side of [-1, 1]) add(new THREE.CylinderGeometry(0.24, 0.24, 0.16, 12).rotateZ(Math.PI / 2), matte(0x58d6c9), side * 0.86, -0.32, 0.1);
      break;
    }
    case HatId.Wizard: {
      add(new THREE.CylinderGeometry(0.68, 0.68, 0.06, 14), matte(0x3b3f9e), 0, 0.03, 0);
      add(new THREE.ConeGeometry(0.42, 1.05, 10), matte(0x3b3f9e), 0, 0.55, 0).rotation.z = 0.1;
      add(new THREE.OctahedronGeometry(0.12), matte(0xffe27a), 0, 0.42, 0.36);
      break;
    }
    case HatId.Duck: {
      const duck = buildDuck();
      duck.scale.setScalar(0.6);
      hat.add(duck);
      break;
    }
    case HatId.Crown: {
      const gold = new THREE.MeshStandardMaterial({ color: 0xffc93c, roughness: 0.25, metalness: 0.5, flatShading: true });
      add(new THREE.CylinderGeometry(0.42, 0.38, 0.24, 10), gold, 0, 0.12, 0);
      for (let i = 0; i < 5; i++) {
        const angle = (i / 5) * Math.PI * 2;
        add(new THREE.ConeGeometry(0.1, 0.28, 4), gold, Math.cos(angle) * 0.36, 0.36, Math.sin(angle) * 0.36);
      }
      add(new THREE.OctahedronGeometry(0.09), matte(0xe0416b), 0, 0.14, 0.4);
      break;
    }
    case HatId.Antlers: {
      add(new THREE.TorusGeometry(0.5, 0.05, 5, 14, Math.PI), matte(0xd23b3b), 0, -0.3, 0);
      for (const side of [-1, 1]) {
        add(new THREE.CylinderGeometry(0.04, 0.06, 0.7, 5), matte(0x7a5233), side * 0.38, 0.42, 0).rotation.z = -side * 0.35;
        for (const [height, tilt] of [[0.4, 1.0], [0.62, 0.9]]) add(new THREE.CylinderGeometry(0.03, 0.045, 0.34, 5), matte(0x7a5233), side * (0.42 + height * 0.35), height, 0).rotation.z = -side * tilt;
      }
      add(new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshStandardMaterial({ color: 0xff3b30, emissive: 0xff3b30, emissiveIntensity: 0.6 }), 0, -0.42, 0.58);
      break;
    }
    case HatId.HardHat: {
      add(new THREE.SphereGeometry(0.5, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), matte(0xf5c518), 0, 0.04, 0).scale.y = 0.85;
      add(new THREE.CylinderGeometry(0.62, 0.62, 0.05, 14), matte(0xf5c518), 0, 0.04, 0.06);
      add(new THREE.BoxGeometry(0.12, 0.08, 0.9), matte(0xffe27a), 0, 0.45, 0);
      break;
    }
    case HatId.Turtle:
      hat.add(buildTurtle());
      break;
  }
  return hat;
}

export function buildDuck(): THREE.Group {
  const duck = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, color: number, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, matte(color));
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    duck.add(mesh);
    return mesh;
  };
  add(new THREE.SphereGeometry(0.42, 10, 8), 0xffd21f, 0, 0.34, 0).scale.set(1, 0.8, 1.2);
  add(new THREE.SphereGeometry(0.27, 10, 8), 0xffd21f, 0, 0.82, 0.22);
  add(new THREE.ConeGeometry(0.12, 0.24, 5).rotateX(Math.PI / 2), 0xff8a1f, 0, 0.78, 0.55);
  add(new THREE.ConeGeometry(0.14, 0.3, 4).rotateX(-0.9), 0xffd21f, 0, 0.5, -0.5);
  for (const side of [-1, 1]) add(new THREE.SphereGeometry(0.045, 6, 5), 0x1a1410, side * 0.13, 0.88, 0.44);
  return duck;
}

export function buildTurtle(): THREE.Group {
  const turtle = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, color: number, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, matte(color));
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    turtle.add(mesh);
    return mesh;
  };
  add(new THREE.SphereGeometry(0.4, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), 0x4f8f4a, 0, 0.12, 0).scale.set(1, 0.8, 1.15);
  add(new THREE.CylinderGeometry(0.42, 0.38, 0.08, 10), 0xd9c27a, 0, 0.12, 0).scale.z = 1.15;
  add(new THREE.SphereGeometry(0.17, 8, 6), 0x8fcf6f, 0, 0.24, 0.56);
  for (const side of [-1, 1]) {
    add(new THREE.SphereGeometry(0.035, 6, 5), 0x1a1410, side * 0.09, 0.3, 0.7);
    for (const z of [0.3, -0.3]) add(new THREE.BoxGeometry(0.34, 0.05, 0.17), 0x8fcf6f, side * 0.45, 0.08, z).rotation.y = -side * z * 1.5;
  }
  return turtle;
}
