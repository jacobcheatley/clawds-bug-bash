import * as THREE from "three";
import { createRng } from "../sim/rng";
import { BOSS_WAVE_EVERY } from "../sim/waves";

interface Theme {
  name: string;
  skyTop: number;
  skyMiddle: number;
  horizon: number;
  sun: number;
  sunIntensity: number;
  ambientSky: number;
  ambientGround: number;
  ambientIntensity: number;
  water: number;
  waveHeight: number;
  /** 0 to 1 strengths. */
  night: number;
  rain: number;
  aurora: number;
}

const THEMES: readonly Theme[] = [
  {
    name: "Sunset Shore", skyTop: 0x5b4b8a, skyMiddle: 0xe98a7a, horizon: 0xf6b48f, sun: 0xfff0dd, sunIntensity: 2.2,
    ambientSky: 0xffe7d1, ambientGround: 0x3b6e8f, ambientIntensity: 1.1, water: 0x2a9db5, waveHeight: 1, night: 0, rain: 0, aurora: 0,
  },
  {
    name: "Midnight Merge", skyTop: 0x070b26, skyMiddle: 0x1c2a5e, horizon: 0x3a4f8f, sun: 0xa9c4ff, sunIntensity: 1.5,
    ambientSky: 0xa9b4ee, ambientGround: 0x3d3f63, ambientIntensity: 1.15, water: 0x1d4668, waveHeight: 0.8, night: 1, rain: 0, aurora: 0,
  },
  {
    name: "Storm in Production", skyTop: 0x1d2530, skyMiddle: 0x3d4c5a, horizon: 0x64757f, sun: 0xd4e2ea, sunIntensity: 1.3,
    ambientSky: 0xb8cbd6, ambientGround: 0x3d4a52, ambientIntensity: 1.35, water: 0x2f6673, waveHeight: 1.45, night: 0.45, rain: 1, aurora: 0,
  },
  {
    name: "Endless Aurora", skyTop: 0x08142b, skyMiddle: 0x1c4a5c, horizon: 0x5a6fa8, sun: 0xc8ffe9, sunIntensity: 1.6,
    ambientSky: 0xa6f0d6, ambientGround: 0x44366e, ambientIntensity: 1.2, water: 0x1a6a80, waveHeight: 0.7, night: 0.85, rain: 0, aurora: 1,
  },
];

export function themeIndexForWave(wave: number): number {
  return Math.min(THEMES.length - 1, Math.floor(Math.max(0, wave - 1) / BOSS_WAVE_EVERY));
}
export const themeName = (wave: number): string => THEMES[themeIndexForWave(wave)].name;

type ColorKey = "skyTop" | "skyMiddle" | "horizon" | "sun" | "ambientSky" | "ambientGround" | "water";
type LevelKey = "sunIntensity" | "ambientIntensity" | "waveHeight" | "night" | "rain" | "aurora";
const COLOR_KEYS: readonly ColorKey[] = ["skyTop", "skyMiddle", "horizon", "sun", "ambientSky", "ambientGround", "water"];
const LEVEL_KEYS: readonly LevelKey[] = ["sunIntensity", "ambientIntensity", "waveHeight", "night", "rain", "aurora"];
const TRANSITION_PER_SECOND = 0.7;
const RAIN_DROPS = 700;
const RAIN_CEILING = 16;

/** Sky, light and weather. Everything eases toward the current act's theme. */
export class Atmosphere {
  readonly colors: Record<ColorKey, THREE.Color>;
  readonly levels: Record<LevelKey, number>;
  readonly sun: THREE.DirectionalLight;
  private readonly targets = THEMES.map((theme) =>
    Object.fromEntries(COLOR_KEYS.map((key) => [key, new THREE.Color(theme[key])])),
  );
  private readonly hemisphere: THREE.HemisphereLight;
  private readonly sky: THREE.ShaderMaterial;
  private readonly skyDome: THREE.Mesh;
  private readonly fog: THREE.Fog;
  private readonly rain: THREE.LineSegments;
  private readonly rainMaterial: THREE.LineBasicMaterial;
  private readonly fireflies: THREE.Points;
  private readonly clouds: THREE.Group[] = [];
  private readonly cloudMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, transparent: true, opacity: 0.85, fog: false });
  private lightning = 0;
  private nextLightningAt = 0;
  /** Set for one frame when lightning strikes, so the caller can play thunder. */
  didThunder = false;

  constructor(private readonly scene: THREE.Scene) {
    const first = THEMES[0];
    this.colors = Object.fromEntries(COLOR_KEYS.map((key) => [key, new THREE.Color(first[key])])) as Record<ColorKey, THREE.Color>;
    this.levels = Object.fromEntries(LEVEL_KEYS.map((key) => [key, first[key]])) as Record<LevelKey, number>;

    this.hemisphere = new THREE.HemisphereLight();
    this.sun = new THREE.DirectionalLight();
    this.sun.position.set(-8, 17, 16);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 70 });
    this.sun.shadow.bias = -0.0008;
    this.fog = new THREE.Fog(0xffffff, 34, 95);
    scene.fog = this.fog;

    this.sky = buildSkyMaterial(this.colors);
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 20), this.sky);
    this.skyDome.frustumCulled = false;

    const rng = createRng(5);
    const drops = new Float32Array(RAIN_DROPS * 6);
    for (let i = 0; i < RAIN_DROPS; i++) {
      const x = rng.range(-22, 22);
      const y = rng.range(0, RAIN_CEILING);
      const z = rng.range(-22, 22);
      drops.set([x, y, z, x + 0.06, y + 0.6, z], i * 6);
    }
    this.rainMaterial = new THREE.LineBasicMaterial({ color: 0xcfe6f2, transparent: true, opacity: 0 });
    this.rain = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(drops, 3)), this.rainMaterial);
    this.rain.frustumCulled = false;

    const glow = new Float32Array(60 * 3);
    for (let i = 0; i < 60; i++) glow.set([rng.range(-13, 13), rng.range(0.6, 3), rng.range(-13, 13)], i * 3);
    this.fireflies = new THREE.Points(
      new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(glow, 3)),
      new THREE.PointsMaterial({ color: 0xd8ff8a, size: 0.14, transparent: true, opacity: 0, depthWrite: false }),
    );
    for (let i = 0; i < 9; i++) {
      const cloud = buildCloud(this.cloudMaterial, () => rng.next());
      cloud.position.set(rng.range(-80, 80), rng.range(17, 30), rng.range(-85, -45));
      this.clouds.push(cloud);
    }
    scene.add(this.hemisphere, this.sun, this.skyDome, this.rain, this.fireflies, ...this.clouds);
  }

  update(time: number, dt: number, wave: number, allowFlashing: boolean): void {
    const index = themeIndexForWave(wave);
    const ease = 1 - Math.exp(-dt * TRANSITION_PER_SECOND);
    for (const key of COLOR_KEYS) this.colors[key].lerp(this.targets[index][key], ease);
    for (const key of LEVEL_KEYS) this.levels[key] += (THEMES[index][key] - this.levels[key]) * ease;
    const { colors, levels } = this;

    this.updateLightning(time, dt, allowFlashing);
    this.fog.color.copy(colors.horizon);
    this.hemisphere.color.copy(colors.ambientSky);
    this.hemisphere.groundColor.copy(colors.ambientGround);
    this.hemisphere.intensity = levels.ambientIntensity + this.lightning * 1.6;
    this.sun.color.copy(colors.sun);
    this.sun.intensity = levels.sunIntensity;
    Object.assign(this.sky.uniforms.uTime, { value: time });
    Object.assign(this.sky.uniforms.uNight, { value: levels.night });
    Object.assign(this.sky.uniforms.uAurora, { value: levels.aurora });
    Object.assign(this.sky.uniforms.uFlash, { value: this.lightning });

    this.rain.visible = levels.rain > 0.02;
    if (this.rain.visible) {
      this.rainMaterial.opacity = levels.rain * 0.4;
      // Two scrolls of the same column would show a seam at the top, which is above the camera.
      this.rain.position.y = -((time * 22) % 6);
      this.rain.rotation.y = Math.floor((time * 22) / 6) * 1.3;
    }
    (this.fireflies.material as THREE.PointsMaterial).opacity = Math.max(0, levels.night - levels.rain) * (0.65 + Math.sin(time * 2) * 0.3);
    this.fireflies.position.set(Math.sin(time * 0.4) * 0.8, Math.sin(time * 0.9) * 0.3, Math.cos(time * 0.3) * 0.8);
    this.cloudMaterial.color.copy(colors.horizon).lerp(WHITE, 0.45 * (1 - levels.night));
    this.cloudMaterial.emissive.copy(this.cloudMaterial.color).multiplyScalar(0.55 - levels.night * 0.3);
    for (const cloud of this.clouds) {
      cloud.position.x += dt * (0.5 + levels.rain * 1.5);
      if (cloud.position.x > 90) cloud.position.x = -90;
    }
  }

  private updateLightning(time: number, dt: number, allowFlashing: boolean): void {
    this.didThunder = false;
    this.lightning = Math.max(0, this.lightning - dt * 3);
    if (this.levels.rain < 0.6 || time < this.nextLightningAt) return;
    this.didThunder = this.nextLightningAt > 0;
    if (this.didThunder && allowFlashing) this.lightning = 1;
    this.nextLightningAt = time + 6 + Math.random() * 9;
  }

  /** The dome follows the camera so its edge can never be reached. */
  followCamera(camera: THREE.Camera): void {
    this.skyDome.position.copy(camera.position);
  }

  setShadows(isEnabled: boolean): void {
    this.sun.castShadow = isEnabled;
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh && object.material instanceof THREE.Material) object.material.needsUpdate = true;
    });
  }
}

const WHITE = new THREE.Color(0xffffff);

function buildCloud(material: THREE.Material, random: () => number): THREE.Group {
  const cloud = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(2 + random() * 2, 1), material);
    puff.position.set(i * 2.8 - 4, random() * 1.2, random() * 2);
    puff.scale.y = 0.55;
    cloud.add(puff);
  }
  return cloud;
}

function buildSkyMaterial(colors: Record<ColorKey, THREE.Color>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: colors.skyTop }, uMiddle: { value: colors.skyMiddle }, uHorizon: { value: colors.horizon }, uSun: { value: colors.sun },
      uTime: { value: 0 }, uNight: { value: 0 }, uAurora: { value: 0 }, uFlash: { value: 0 },
    },
    vertexShader: `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uTop, uMiddle, uHorizon, uSun;
      uniform float uTime, uNight, uAurora, uFlash;
      varying vec3 vDirection;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      void main() {
        vec3 dir = normalize(vDirection);
        float h = dir.y;
        vec3 color = mix(uHorizon, uMiddle, smoothstep(0.0, 0.18, h));
        color = mix(color, uTop, smoothstep(0.15, 0.6, h));
        float disc = dot(dir, normalize(vec3(-0.35, 0.16, -1.0)));
        color += uSun * smoothstep(0.9984, 0.9988, disc) * vec3(0.9, 0.7, 0.45);
        color += uSun * pow(max(disc, 0.0), 40.0) * 0.18;
        float star = step(0.9975, hash(floor(dir * 130.0)));
        color += star * uNight * smoothstep(0.02, 0.25, h) * 0.8;
        float curtain = sin(dir.x * 9.0 + uTime * 0.25 + sin(dir.x * 23.0 + uTime * 0.4) * 0.5);
        float band = smoothstep(0.05, 0.2, h) * smoothstep(0.55, 0.2, h);
        color += vec3(0.15, 0.85, 0.55) * max(curtain, 0.0) * band * uAurora * 0.55;
        color += vec3(0.5, 0.2, 0.8) * max(-curtain, 0.0) * band * uAurora * 0.4;
        color += uFlash * 0.35;
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}
