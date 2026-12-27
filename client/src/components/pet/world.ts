import * as THREE from "three";
import type { Palette } from "@shared/pets";
import { fuse } from "@/graphics/fuse";
import { createMotes } from "@/graphics/motes";
import { tilingFbm, tilingNoise } from "@/graphics/noise";
import type { Quality } from "@/graphics/quality";
import type { SkyLook, SkyMaps } from "@/graphics/sky";
import { surfaceMaps } from "@/graphics/surface";
import { createWater } from "@/graphics/water";
import { islandGeometry } from "./shapes";
import { glowTexture, mossTexture } from "./textures";

export const ISLAND_TOP = -1.75;
/** Where the moss is, on average. It is a little higher in the middle. */
export const GROUND = ISLAND_TOP + 0.06;
export const ISLAND_RADIUS = 1.6;
export const WATER = ISLAND_TOP - 0.2;

const SUN = new THREE.Vector3(0.27, 0.13, -1);

export const petSky = (palette: Palette, seed: number): SkyLook => ({
  deep: "#0a0628", cloud: palette.middle, glow: palette.accent, star: "#ffe2c4",
  sun: SUN, planet: new THREE.Vector3(-0.3, 0.1, -1), seed,
});

const GRASS = 900;

function createGrass(palette: Palette, time: THREE.IUniform, random: () => number) {
  const blade = new THREE.PlaneGeometry(0.03, 1, 1, 4);
  blade.translate(0, 0.5, 0);
  const position = blade.getAttribute("position");
  for (let i = 0; i < position.count; i++) position.setX(i, position.getX(i) * (1 - position.getY(i) ** 2 * 0.95));
  // Lit like the ground below, so the blades don't flicker as they turn.
  blade.getAttribute("normal").array.fill(0);
  for (let i = 0; i < position.count; i++) blade.getAttribute("normal").setY(i, 1);

  const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTime: time, uTip: { value: new THREE.Color(palette.accent) } });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime; varying float vUp;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vUp = position.y;
        float wind = sin(uTime * 1.6 + instanceMatrix[3].x * 2.4 + instanceMatrix[3].z * 1.7) + 0.5 * sin(uTime * 3.7 + instanceMatrix[3].x * 7.0);
        transformed.x += wind * 0.09 * vUp * vUp;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uTip; varying float vUp;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        diffuseColor.rgb *= mix(0.35, 1.7, vUp);`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        totalEmissiveRadiance += uTip * pow(vUp, 5.0) * 0.45;`);
  };
  const grass = new THREE.InstancedMesh(blade, material, GRASS);
  const at = new THREE.Object3D();
  const color = new THREE.Color();
  for (let i = 0; i < GRASS; i++) {
    const angle = random() * Math.PI * 2;
    // Longer and denser towards the edge, so the pet's ground stays free.
    const r = ISLAND_RADIUS * (0.98 - random() ** 1.7 * 0.75);
    at.position.set(Math.cos(angle) * r, 0.1 * Math.sqrt(Math.max(0, 1 - (r / ISLAND_RADIUS) ** 2)) - 0.03, Math.sin(angle) * r);
    at.rotation.set((random() - 0.5) * 0.5, random() * Math.PI, (random() - 0.5) * 0.6);
    at.scale.set(1, (0.09 + random() * 0.2) * (0.35 + 0.75 * (r / ISLAND_RADIUS) ** 2), 1);
    at.updateMatrix();
    grass.setMatrixAt(i, at.matrix);
    grass.setColorAt(i, color.set("#7c68e8").lerp(new THREE.Color(random() < 0.5 ? palette.middle : "#3c6fd0"), random() * 0.6));
  }
  grass.receiveShadow = true;
  return grass;
}

/** The island, the lake around it, the light and the drifting dust. */
export function createWorld(scene: THREE.Scene, palette: Palette, sky: SkyMaps, random: () => number, seed: string) {
  const time = { value: 0 };
  const island = new THREE.Group();
  island.position.y = ISLAND_TOP;

  const noise = tilingNoise(`${seed}-rock`);
  const rockMaps = surfaceMaps((u, v) => {
    const cracks = 1 - Math.abs(2 * tilingFbm(noise, u, v, 5, 4) - 1);
    return tilingFbm(noise, u, v, 8, 5) * 0.7 + (1 - cracks ** 6) * 0.3;
  }, { depth: 9, roughness: [0.95, 0.42], repeat: [4, 1] });
  const rock = new THREE.Mesh(islandGeometry(random), new THREE.MeshStandardMaterial({
    color: "#6a5a9e", ...rockMaps, normalScale: new THREE.Vector2(1.3, 1.3), metalness: 0.1,
  }));
  rock.castShadow = rock.receiveShadow = true;

  const mossMap = mossTexture(palette.accent, palette.glow, random);
  const mossGeometry = new THREE.SphereGeometry(ISLAND_RADIUS + 0.02, 64, 16, 0, Math.PI * 2, 0, Math.PI / 2);
  const position = mossGeometry.getAttribute("position");
  const uv = mossGeometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) / 3.24 + 0.5, position.getZ(i) / 3.24 + 0.5);
  const mossNoise = tilingNoise(`${seed}-moss`);
  const moss = new THREE.Mesh(mossGeometry, new THREE.MeshStandardMaterial({
    map: mossMap, emissive: 0xffffff, emissiveMap: mossMap, emissiveIntensity: 0.12,
    ...surfaceMaps((u, v) => tilingFbm(mossNoise, u, v, 16, 4), { depth: 7, roughness: [1, 0.6], repeat: [2, 2] }),
  }));
  moss.scale.y = 0.075;
  moss.position.y = -0.03;
  moss.receiveShadow = true;

  // The light that the pet itself keeps from the ground right below it.
  const contact = new THREE.Mesh(new THREE.CircleGeometry(1.1, 40), new THREE.MeshBasicMaterial({
    map: glowTexture(), color: "#080318", transparent: true, depthWrite: false,
  }));
  contact.rotation.x = -Math.PI / 2;
  const grass = createGrass(palette, time, random);
  island.add(rock, moss, contact, grass);

  const crystalMaps = surfaceMaps((u, v) => tilingFbm(noise, u, v, 6, 3), { size: 128, depth: 3, roughness: [0.05, 0.35] });
  const crystal = new THREE.CylinderGeometry(0.045, 0.1, 0.42, 6);
  const point = new THREE.ConeGeometry(0.045, 0.12, 6);
  const crystalMaterials = [palette.accent, palette.glow].map((hex) => new THREE.MeshPhysicalMaterial({
    color: hex, emissive: hex, emissiveIntensity: 0.3, flatShading: true, clearcoat: 1, clearcoatRoughness: 0.08,
    iridescence: 0.6, normalMap: crystalMaps.normalMap, roughnessMap: crystalMaps.roughnessMap,
  }));
  const crystals = new THREE.Group();
  for (const [angle, count] of [[2.6, 4], [0.5, 3], [4.0, 2], [5.35, 2]]) {
    for (let i = 0; i < count; i++) {
      const gem = new THREE.Group();
      const [shaft, tip] = [crystal, point].map((geometry) => new THREE.Mesh(geometry, crystalMaterials[i % 2]));
      tip.position.y = 0.27;
      gem.add(shaft, tip);
      gem.children.forEach((part) => { part.castShadow = true; });
      const at = angle + (i - (count - 1) / 2) * 0.15;
      const r = 1.34 + random() * 0.12;
      const length = 0.55 + random() * 1.1;
      gem.position.set(Math.cos(at) * r, 0.02 + length * 0.16, Math.sin(at) * r);
      gem.rotation.set(Math.sin(at) * 0.35, random() * 3, -Math.cos(at) * 0.35 + (random() - 0.5) * 0.4);
      gem.scale.set(0.9 + length * 0.25, length, 0.9 + length * 0.25);
      crystals.add(gem);
    }
  }
  fuse([crystals]);
  island.add(crystals);
  scene.add(island);

  const water = createWater({ height: WATER, radius: 34, tint: "#0b0630", sun: SUN, sunColor: "#ffd9b0", sky, shore: ISLAND_RADIUS });
  water.object.renderOrder = -1;
  water.hideInMirror(grass);
  scene.add(water.object);

  const motes = createMotes({
    count: 700, box: new THREE.Vector3(11, 5.5, 9), center: new THREE.Vector3(0, 0.9, -0.5),
    colors: [palette.glow, palette.accent, "#ffffff"], size: 0.045,
  });
  water.hideInMirror(motes.object);
  scene.add(motes.object);

  // ---- Light ----

  scene.add(new THREE.HemisphereLight("#cfc4ff", "#4a34a0", 1.1));
  // From the bright star behind the pet. It is raised, so its shadows stay on the island.
  const sun = new THREE.DirectionalLight("#ffdfbd", 5);
  sun.position.set(2.8, 5.4, -4.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -2.8, right: 2.8, top: 3.4, bottom: -2.8, near: 1, far: 14 });
  sun.shadow.radius = 5;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  const front = new THREE.DirectionalLight("#fbf2ff", 2.7);
  front.position.set(-2.8, 3.2, 5);
  scene.add(sun, front);

  return {
    water,
    configure(quality: Quality) {
      water.configure(quality.mirror);
      motes.configure(quality.particles);
      grass.count = Math.round(GRASS * (0.3 + 0.7 * quality.particles));
    },
    update(delta: number, pet: THREE.Vector3) {
      time.value += delta;
      water.update(delta);
      motes.update(delta);
      const height = pet.y - (GROUND + 1.1);
      contact.position.set(pet.x, 0.12, pet.z);
      contact.scale.setScalar(THREE.MathUtils.clamp(1.05 - height * 0.25, 0.5, 1.1));
      contact.material.opacity = THREE.MathUtils.clamp(0.75 - height * 0.4, 0.1, 0.75);
    },
  };
}
