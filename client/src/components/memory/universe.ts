import * as THREE from "three";
import { seededRandom } from "@shared/pets";
import type { Memory } from "@shared/schema";
import { glowTexture } from "@/components/pet/textures";
import { createMotes } from "@/graphics/motes";
import { NOISE_GLSL, tilingFbm, tilingNoise } from "@/graphics/noise";
import type { Quality } from "@/graphics/quality";
import type { SkyLook, SkyMaps } from "@/graphics/sky";
import { surfaceMaps } from "@/graphics/surface";
import { createWater } from "@/graphics/water";

export const MEMORY_SKY: SkyLook = {
  deep: "#080526", cloud: "#4a35d0", glow: "#d46bff", star: "#ffe3c0",
  sun: new THREE.Vector3(0.38, 0.16, -1), planet: new THREE.Vector3(-0.55, 0.2, -1), seed: 0.62,
};

export const MEMORY_GRADE = {
  shadows: new THREE.Color("#0a0628").multiplyScalar(0.35), highlights: new THREE.Color("#fff2e6"), saturation: 1.12, contrast: 0.22,
};

const WATER = -25;

let relief: ReturnType<typeof surfaceMaps> | undefined;

/** A small world for one memory. The same memory always gets the same world. */
function createWorld(memory: Memory, time: THREE.IUniform): THREE.Group {
  const random = seededRandom(memory.id);
  const hue = random();
  const noise = tilingNoise("worlds");
  relief ??= surfaceMaps((u, v) => tilingFbm(noise, u, v, 6, 5), { size: 128, depth: 4, roughness: [0.85, 0.35], repeat: [2, 1] });
  const land = new THREE.Color().setHSL(hue, 0.75, 0.62);
  const material = new THREE.MeshStandardMaterial({
    color: land, normalMap: relief.normalMap, normalScale: new THREE.Vector2(0.45, 0.45), roughnessMap: relief.roughnessMap, emissive: land, emissiveIntensity: 1,
  });
  const seed = random() * 50;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uTime: time, uSeed: { value: seed },
      uSea: { value: new THREE.Color().setHSL((hue + 0.12 + random() * 0.2) % 1, 0.7, 0.3) },
    });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vBall;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvBall = normalize(position);");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${NOISE_GLSL}\nvarying vec3 vBall; uniform vec3 uSea; uniform float uTime, uSeed;`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        float height = fbm(vBall * 2.3 + uSeed);
        float coast = smoothstep(0.42, 0.52, height);
        float cloudy = smoothstep(0.5, 0.75, fbm(vBall * vec3(2.0, 4.5, 2.0) + uSeed + vec3(uTime * 0.03, 0.0, uTime * 0.02)));
        diffuseColor.rgb = mix(mix(uSea, diffuseColor.rgb * (0.6 + height), coast), vec3(1.0), cloudy * 0.75);`)
      // City lights on land, and an atmosphere at the edge.
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        float edge = pow(1.0 - saturate(dot(normalize(vViewPosition), normalize(vNormal))), 2.2);
        float lights = coast * (1.0 - cloudy) * smoothstep(0.62, 0.8, noise3(vBall * 9.0 + uSeed));
        totalEmissiveRadiance = emissive * (0.16 + edge * 0.75 + lights * 0.9);`);
  };
  material.customProgramCacheKey = () => "memory-world";

  const world = new THREE.Group();
  const size = 1.7 + random() * 0.8;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(size, 40, 28), material);
  ball.userData.memory = memory;
  world.add(ball);
  // Photos are the worlds with a ring.
  if (memory.type === "photo") {
    const ring = new THREE.Mesh(new THREE.RingGeometry(size * 1.35, size * 2, 72, 1), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uColor: { value: land.clone().lerp(new THREE.Color("white"), 0.35) }, uSize: { value: size } },
      vertexShader: "varying vec2 vAt; void main() { vAt = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `${NOISE_GLSL} varying vec2 vAt; uniform vec3 uColor; uniform float uSize;
        void main() {
          float r = length(vAt) / uSize;
          float band = noise3(vec3(r * 22.0, 1.0, 2.0));
          gl_FragColor = vec4(uColor * (0.5 + band), smoothstep(1.35, 1.45, r) * smoothstep(2.0, 1.85, r) * (0.25 + 0.65 * band));
        }`,
    }));
    ring.rotation.set(-1.15 + random() * 0.4, random() * 0.6 - 0.3, 0);
    ring.raycast = () => {};
    world.add(ring);
  }
  const at = memory.starPosition ?? { x: (random() - 0.5) * 80, y: (random() - 0.5) * 80, z: (random() - 0.5) * 80 };
  // Heights are flattened to fit the wide, short picture, and to stay above the water.
  world.position.copy(toUniverse(at));
  world.userData = { baseY: world.position.y, speed: 0.06 + random() * 0.14, phase: random() * 6 };
  return world;
}

const EMPTY_STARS = 70;
const FLASH_SECONDS = 0.55;

/** Where a memory's star stands, and the other way round. */
const toUniverse = (at: { x: number; y: number; z: number }) => new THREE.Vector3(at.x * 0.85, at.y * 0.42 + 1, at.z * 0.55);
const toMemory = (at: THREE.Vector3) => ({ x: at.x / 0.85, y: (at.y - 1) / 0.42, z: at.z / 0.55 });

/** Memories as small worlds above a still lake, joined in the order they were made. */
export function createUniverse(scene: THREE.Scene, sky: SkyMaps, calm: boolean) {
  const time = { value: 0 };
  /** Turns slowly, so every memory comes to the front. */
  const orbit = new THREE.Group();
  const worlds = new THREE.Group();
  orbit.add(worlds);
  scene.add(orbit);
  const links = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({
    color: "#a99bff", transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  links.frustumCulled = false;
  orbit.add(links);

  // Stars that are still dark. A memory makes one of them shine.
  const waiting = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.62, 1),
    new THREE.MeshBasicMaterial({ color: "#8f83d8", transparent: true, opacity: 0.55 }), EMPTY_STARS);
  waiting.frustumCulled = false;
  const places = Array.from({ length: EMPTY_STARS }, () => ({
    at: toUniverse({ x: (Math.random() - 0.5) * 96, y: (Math.random() - 0.5) * 84, z: (Math.random() - 0.5) * 84 }),
    phase: Math.random() * 6.28, speed: 0.6 + Math.random() * 1.6,
  }));
  orbit.add(waiting);
  const dummy = new THREE.Object3D();
  const placeStars = (hovered: number | null) => {
    places.forEach(({ at, phase, speed }, i) => {
      dummy.position.copy(at);
      dummy.scale.setScalar(i === hovered ? 2.4 : 0.6 + 0.4 * Math.sin(time.value * speed + phase));
      dummy.updateMatrix();
      waiting.setMatrixAt(i, dummy.matrix);
    });
    waiting.instanceMatrix.needsUpdate = true;
  };
  placeStars(null);

  const flash = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(), color: "#fff3e0", transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
  }));
  flash.visible = false;
  flash.raycast = () => {};
  scene.add(flash);
  let flashed = 0;

  const water = createWater({
    height: WATER, radius: 700, tint: "#080728", sun: MEMORY_SKY.sun, sunColor: MEMORY_SKY.star, sky, waves: 1.2, scale: 13,
  });
  water.object.renderOrder = -1;
  scene.add(water.object);
  const motes = createMotes({
    count: 900, box: new THREE.Vector3(170, 60, 110), center: new THREE.Vector3(0, 6, -5),
    colors: ["#ffffff", "#c9b4ff", "#ffc4ec"], size: 0.5, rise: 0.8,
  });
  water.hideInMirror(motes.object);
  scene.add(motes.object);

  scene.add(new THREE.HemisphereLight("#cfc8ff", "#3a2c86", 0.7));
  const sun = new THREE.DirectionalLight("#ffe6cc", 2.6);
  sun.position.set(40, 30, 15);
  scene.add(sun);

  return {
    worlds,

    /** What a ray hits first: a memory, a star that is still free, or nothing. */
    find(ray: THREE.Raycaster): { memory: Memory } | { free: number } | null {
      const [hit] = ray.intersectObjects([...worlds.children, waiting]);
      if (!hit) return null;
      return hit.object === waiting ? { free: hit.instanceId! } : { memory: hit.object.userData.memory };
    },

    placeOf: (free: number) => toMemory(places[free].at),

    /** Lights up a memory, and calls `then` while it shines. */
    flash(id: string, then: () => void) {
      const world = worlds.children.find((child) => child.children[0].userData.memory.id === id);
      if (calm || !world) return then();
      world.getWorldPosition(flash.position);
      flashed = time.value;
      flash.visible = true;
      setTimeout(then, FLASH_SECONDS * 700);
    },

    show(memories: Memory[]) {
      memories.forEach((memory) => worlds.add(createWorld(memory, time)));
      const inOrder = worlds.children.flatMap((world, i) => {
        const next = worlds.children[i + 1];
        return next ? [world.position, next.position] : [];
      });
      links.geometry.dispose();
      links.geometry = new THREE.BufferGeometry().setFromPoints(inOrder);
    },

    configure(quality: Quality) {
      water.configure(quality.mirror);
      motes.configure(quality.particles);
    },

    update(delta: number, hovered: string | null, free: number | null) {
      const dt = Math.min(delta, 0.05);
      time.value += dt;
      if (!calm && !hovered && free === null) orbit.rotation.y += dt * 0.05;
      for (const world of worlds.children) {
        const { baseY, speed, phase } = world.userData;
        const isHovered = world.children[0].userData.memory.id === hovered;
        world.scale.lerp(new THREE.Vector3().setScalar(isHovered ? 1.35 : 1), 1 - Math.exp(-dt * 8));
        if (calm) continue;
        world.position.y = baseY + Math.sin(time.value * 0.8 + phase) * 0.6;
        world.children[0].rotation.y += dt * speed;
      }
      if (!calm || free !== null) placeStars(free);
      if (flash.visible) {
        const p = (time.value - flashed) / FLASH_SECONDS;
        flash.visible = p < 1;
        flash.material.opacity = Math.sin(Math.min(1, p) * Math.PI);
        flash.scale.setScalar(8 + p * 60);
      }
      water.update(dt);
      motes.update(dt);
    },
  };
}
