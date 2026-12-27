import * as THREE from "three";
import { paletteFor, seededRandom } from "@shared/pets";
import { fuse } from "@/graphics/fuse";
import { fixedSteps, Spring } from "@/graphics/physics";
import type { Quality } from "@/graphics/quality";
import type { SkyMaps } from "@/graphics/sky";
import { bodyMaterial, furMaterial, pawMaterial, petalMaterial, type FurUniforms, type PetUniforms } from "./materials";
import { bodyGeometry, petalGeometry, starGeometry } from "./shapes";
import { eyeTexture, glowTexture, ringTexture, sleepTexture, sparkleTexture } from "./textures";
import { createToys } from "./toys";
import { createWorld, GROUND, ISLAND_RADIUS, ISLAND_TOP } from "./world";

export type PetAction = "feed" | "play" | "sleep" | "exercise";
/** What can be done with an egg. */
export type EggAction = "warm" | "hatch";

export interface PetState {
  happiness: number;
  energy: number;
  /** A new object starts the animation again. */
  action: { type: PetAction } | { type: EggAction } | null;
  /** Where the pet looks, from -1 to 1. */
  look: { x: number; y: number };
}

export interface PetLooks {
  /** Decides the colours and markings, so they never change for a pet. */
  id: string;
  stage: number;
  shared: boolean;
}

const DURATION: Record<PetAction, number> = { feed: 3.2, play: 2.8, sleep: 6.5, exercise: 3.4 };
const FUR_LAYERS = 24;
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
const between = (t: number, from: number, to: number) => clamp((t - from) / (to - from), 0, 1);

const isEggAction = (action: PetState["action"]): action is { type: EggAction } =>
  action?.type === "warm" || action?.type === "hatch";

/** Builds a Nuvari on its island. */
export function createNuvari(scene: THREE.Scene, sky: SkyMaps, looks: PetLooks, calm: boolean) {
  const { stage, shared } = looks;
  const palette = paletteFor(looks.id);
  const random = seededRandom(`${looks.id}-marks`);
  const uniforms: PetUniforms = { uTime: { value: 0 }, uGlow: { value: 1 }, uSad: { value: 0 } };
  const world = createWorld(scene, palette, sky, random, looks.id);
  const glowMap = glowTexture();
  const sparkleMap = sparkleTexture();

  const glowSprite = (hex: string, size: number, opacity: number, map = glowMap) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map, color: hex, opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    sprite.scale.setScalar(size);
    return sprite;
  };

  // ---- Body ----

  /** Moves and turns with the animations. */
  const pet = new THREE.Group();
  const size = [0.86, 0.93, 0.95][stage];
  scene.add(pet);

  const body = new THREE.Mesh(bodyGeometry(), bodyMaterial(palette, uniforms));
  pet.add(body);

  /** Puts something on the surface of the body, facing outwards. */
  const ray = new THREE.Raycaster();
  const onFace = <T extends THREE.Object3D>(object: T, x: number, y: number, lift = 0): T => {
    ray.set(new THREE.Vector3(x, y, 4), new THREE.Vector3(0, 0, -1));
    const [hit] = ray.intersectObject(body, false);
    const normal = hit?.face?.normal ?? new THREE.Vector3(0, 0, 1);
    object.position.set(x, y, hit?.point.z ?? 1).addScaledVector(normal, lift);
    object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    pet.add(object);
    return object;
  };

  const fur: FurUniforms = { uPull: { value: new THREE.Vector3(0, -0.4, 0) } };
  const coats: THREE.InstancedMesh[] = [];
  /** Grows fur on a mesh. The body has longer hair than the paws. */
  const addFur = (mesh: THREE.Mesh, kind: "body" | "paw") => {
    const [density, length] = kind === "body" ? [27, 0.115] : [150, 0.02];
    const geometry = kind === "body" ? bodyGeometry(0.5) : new THREE.SphereGeometry(0.2, 16, 12);
    geometry.setAttribute("aShell", new THREE.InstancedBufferAttribute(new Float32Array(FUR_LAYERS), 1));
    const coat = new THREE.InstancedMesh(geometry, furMaterial(palette, uniforms, fur, kind, density, length), FUR_LAYERS);
    for (let i = 0; i < FUR_LAYERS; i++) coat.setMatrixAt(i, new THREE.Matrix4());
    coat.receiveShadow = true;
    coat.frustumCulled = false;
    mesh.add(coat);
    coats.push(coat);
    world.water.hideInMirror(coat);
  };
  body.castShadow = true;
  addFur(body, "body");

  // ---- Face ----

  const eyeMap = eyeTexture(palette.accent, palette.glow, random);
  const eyeMaterial = new THREE.MeshPhysicalMaterial({
    map: eyeMap, emissive: 0xffffff, emissiveMap: eyeMap, emissiveIntensity: 0.55, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05,
  });
  const eyeGeometry = new THREE.SphereGeometry(0.27, 40, 32);
  const eyePosition = eyeGeometry.getAttribute("position");
  const eyeUv = eyeGeometry.getAttribute("uv");
  // The picture is seen from the front instead of being wrapped around.
  for (let i = 0; i < eyeUv.count; i++) {
    eyeUv.setXY(i, eyePosition.getX(i) / 0.54 + 0.5, eyePosition.getY(i) / 0.54 + 0.5);
  }
  const lineMaterial = new THREE.MeshStandardMaterial({ color: "#2a1650", roughness: 0.5 });
  const lidGeometry = new THREE.TorusGeometry(0.19, 0.032, 12, 32, Math.PI);
  const eyes = [-1, 1].map((side) => {
    const open = onFace(new THREE.Group(), side * 0.44, 0.52, -0.045);
    open.add(new THREE.Mesh(eyeGeometry, eyeMaterial));
    const lid = onFace(new THREE.Group(), side * 0.44, 0.5, 0.01);
    lid.add(new THREE.Mesh(lidGeometry, lineMaterial));
    return { open, lid };
  });

  const smile = onFace(new THREE.Group(), 0, 0.2, 0.005);
  const smileLine = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.022, 12, 28, Math.PI), lineMaterial);
  smileLine.rotation.z = Math.PI;
  smile.add(smileLine);
  const mouth = onFace(new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 24, 16),
    new THREE.MeshStandardMaterial({ color: "#6d1f55", emissive: "#ff5fa2", emissiveIntensity: 0.25, roughness: 0.4 }),
  ), 0, 0.17, -0.02);

  // Star freckles on the forehead, different for every pet.
  const freckleMaterial = new THREE.MeshBasicMaterial({ color: palette.glow });
  const freckles = Array.from({ length: 5 }, (_, i) => {
    const freckle = new THREE.Mesh(new THREE.SphereGeometry(0.022 + random() * 0.018, 10, 8), freckleMaterial);
    return onFace(freckle, -0.28 + i * 0.14 + (random() - 0.5) * 0.07, 0.98 + random() * 0.17, 0.085);
  });
  const constellation = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(freckles.map((f) => f.position)),
    new THREE.LineBasicMaterial({ color: palette.glow, transparent: true, opacity: 0.8 }),
  );
  pet.add(constellation);

  // ---- Ears, tail, wings and paws ----

  const bends: { kind: "ear" | "tail" | "wing"; spring: Spring }[] = [];
  const addPetal = (
    kind: "ear" | "tail" | "wing", side: number, points: [number, number, number][],
    width: (t: number) => number, at: [number, number, number], opacity = 1, thickness = 0.3,
  ) => {
    // Long, soft parts swing on after the body has stopped.
    const spring = new Spring(kind === "wing" ? 160 : 70, kind === "wing" ? 14 : 6.5);
    const mesh = new THREE.Mesh(
      petalGeometry(points.map(([x, y, z]) => [x * (kind === "tail" ? 1 : side), y, z]), width, thickness),
      petalMaterial(palette, uniforms, { uBend: { value: spring.value }, uPhase: { value: side * 1.5 + bends.length } }, opacity),
    );
    mesh.position.set(...at);
    // The bend happens on the graphics card, so the size Three.js knows is wrong.
    mesh.frustumCulled = false;
    mesh.castShadow = opacity === 1;
    pet.add(mesh);
    bends.push({ kind, spring });
    return mesh;
  };

  const earLength = [0.62, 1, 1.12][stage];
  const petalWidth = (max: number) => (t: number) => max * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88) ** 1.25) ** 0.85;
  for (const side of [-1, 1]) {
    addPetal("ear", side, [
      [0, -0.12, 0], [0.16, 0.34, 0.02], [0.44, 0.78, -0.02], [0.86, 1.02, -0.08], [1.26, 0.94, -0.14],
    ].map(([x, y, z]) => [x * earLength, y * earLength, z] as [number, number, number]), petalWidth([0.24, 0.31, 0.33][stage]), [side * 0.56, 1.08, -0.12], 1, 0.22);

    if (stage > 0) {
      // A second, smaller pair behind the first.
      addPetal("ear", side, [
        [0, 0, 0], [0.34, 0.2, -0.04], [0.68, 0.24, -0.1], [0.98, 0.12, -0.16],
      ], petalWidth(0.15), [side * 0.9, 0.84, -0.28]);
    }
    if (stage > 1) {
      addPetal("wing", side, [
        [0, 0, 0], [0.5, 0.42, -0.15], [1.05, 0.72, -0.25], [1.62, 0.7, -0.3],
      ], petalWidth(0.44), [side * 0.5, -0.12, -0.62], 0.5, 0.06);
      addPetal("wing", side, [
        [0, 0, 0], [0.5, 0.02, -0.12], [0.95, -0.14, -0.2], [1.3, -0.42, -0.24],
      ], petalWidth(0.3), [side * 0.5, -0.32, -0.62], 0.5, 0.06);
    }
  }

  const tailLength = [0.72, 0.92, 1][stage];
  addPetal("tail", 1, ([
    [0, 0, 0], [0.5, -0.12, -0.12], [1.05, 0.02, -0.1], [1.4, 0.46, -0.04], [1.34, 0.92, 0], [1.04, 1.04, 0.02],
  ] as [number, number, number][]).map(([x, y, z]) => [x * tailLength, y * tailLength, z]),
  (t) => (0.1 + 0.17 * Math.sin(Math.PI * t ** 1.5)) * Math.min(1, (1 - t) * 6), [0.35, -0.78, -0.5], 1, 0.7);

  const paws = pawMaterial(palette.bottom, palette, uniforms);
  const pawGeometry = new THREE.SphereGeometry(0.2, 28, 20);
  const arms = [-1, 1].map((side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.7, -0.2, 0.32);
    const arm = new THREE.Mesh(pawGeometry, paws);
    arm.scale.set(0.78, 1.25, 0.8);
    arm.position.set(side * 0.06, -0.18, 0.05);
    arm.castShadow = true;
    addFur(arm, "paw");
    shoulder.add(arm);
    pet.add(shoulder);
    return { shoulder, side };
  });
  const feet = [-1, 1].map((side) => {
    const foot = new THREE.Mesh(pawGeometry, paws);
    foot.scale.set(1.1, 0.72, 1.35);
    foot.position.set(side * 0.36, -1.06, 0.26);
    foot.castShadow = true;
    addFur(foot, "paw");
    pet.add(foot);
    return foot;
  });

  // ---- Seed star, ring, crown and companions ----

  const seed = new THREE.Group();
  const seedMaterial = new THREE.MeshStandardMaterial({ color: palette.glow, emissive: palette.glow, emissiveIntensity: 0.75, roughness: 0.35 });
  seed.add(new THREE.Mesh(starGeometry(0.17), seedMaterial));
  const seedGlow = glowSprite(palette.glow, 1.15, 0.35);
  seed.add(seedGlow);
  pet.add(seed);

  const ring = new THREE.Group();
  if (stage > 0) {
    const [inner, outer] = [1.42, stage > 1 ? 1.98 : 1.8];
    const geometry = new THREE.RingGeometry(inner, outer, 128, 1);
    const position = geometry.getAttribute("position");
    const uv = geometry.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (Math.hypot(position.getX(i), position.getY(i)) - inner) / (outer - inner), 0.5);
    }
    const band = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
      map: ringTexture(), color: palette.accent, transparent: true, opacity: 0.38, side: THREE.DoubleSide,
      depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    band.rotation.x = Math.PI / 2;
    const dust = new Float32Array(420 * 3);
    for (let i = 0; i < 420; i++) {
      const angle = Math.random() * Math.PI * 2;
      const r = inner + Math.random() * (outer - inner);
      dust.set([Math.cos(angle) * r, (Math.random() - 0.5) * 0.07, Math.sin(angle) * r], i * 3);
    }
    const dustGeometry = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(dust, 3));
    ring.add(band, new THREE.Points(dustGeometry, new THREE.PointsMaterial({
      map: glowMap, color: palette.glow, size: 0.085, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    })));
  }
  const ringTilt = new THREE.Group();
  ringTilt.position.y = -0.42;
  ringTilt.rotation.set(0.2, 0, -0.2);
  ringTilt.add(ring);
  pet.add(ringTilt);

  // Crystals fanned out behind the seed star.
  const crown = new THREE.Group();
  if (stage > 1) {
    const crystal = new THREE.OctahedronGeometry(0.075);
    const crystalMaterial = new THREE.MeshPhysicalMaterial({
      color: palette.accent, emissive: palette.accent, emissiveIntensity: 0.45, roughness: 0.1, iridescence: 1, flatShading: true,
    });
    for (let i = 0; i < 5; i++) {
      const gem = new THREE.Mesh(crystal, crystalMaterial);
      const angle = (i - 2) * 0.62;
      gem.position.set(Math.sin(angle) * 0.42, Math.cos(angle) * 0.42, -0.08);
      gem.rotation.z = -angle;
      gem.scale.set(0.75, 2.2 - Math.abs(i - 2) * 0.35, 0.75);
      crown.add(gem);
    }
    fuse([crown]);
  }
  seed.add(crown);

  // Two stars that circle each other: the two friends who share this pet.
  const companions = shared ? [palette.glow, palette.accent].map((hex) => {
    const star = glowSprite(hex, 0.6, 0.95);
    star.add(glowSprite("#ffffff", 0.55, 1, sparkleMap));
    scene.add(star);
    return star;
  }) : [];

  // ---- Effects ----

  const sleepMap = sleepTexture();
  const treat = new THREE.Group();
  treat.add(
    new THREE.Mesh(starGeometry(0.13), new THREE.MeshStandardMaterial({ color: "#ffe28a", emissive: "#ffc94d", emissiveIntensity: 0.8 })),
    glowSprite("#ffd76b", 0.8, 0.7),
  );
  treat.visible = false;
  scene.add(treat);

  const particles = Array.from({ length: 48 }, () => {
    const sprite = glowSprite("#ffffff", 0.2, 0, sparkleMap);
    sprite.visible = false;
    scene.add(sprite);
    return { sprite, velocity: new THREE.Vector3(), age: 0, life: 0, size: 0.2, gravity: 0 };
  });
  let nextParticle = 0;
  const emit = (at: THREE.Vector3, options: { hex: string; size: number; life: number; velocity: THREE.Vector3; gravity?: number; map?: THREE.Texture }) => {
    const p = particles[nextParticle++ % particles.length];
    p.sprite.material.map = options.map ?? sparkleMap;
    p.sprite.material.color.set(options.hex);
    p.sprite.position.copy(at);
    p.velocity.copy(options.velocity);
    Object.assign(p, { age: 0, life: options.life, size: options.size, gravity: options.gravity ?? 0 });
    p.sprite.visible = true;
  };
  const burst = (at: THREE.Vector3, count: number, speed: number) => {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const v = speed * (0.5 + Math.random() * 0.7);
      emit(at, {
        hex: [palette.glow, palette.accent, "#ffffff"][i % 3], size: 0.16 + Math.random() * 0.2, life: 0.8 + Math.random() * 0.6, gravity: 1.6,
        velocity: new THREE.Vector3(Math.cos(angle) * v, Math.abs(Math.sin(angle)) * v + 0.5, Math.sin(angle) * v * 0.4),
      });
    }
  };

  // ---- Movement ----

  let time = 0;
  let current: { type: PetAction } | null = null;
  let started = 0;
  let step = 0;
  let nextBlink = 2;
  const toys = calm ? null : createToys(scene, palette, looks.id, (at) => {
    world.water.ripple(at.x, at.z);
    burst(at, 8, 1.1);
  });
  const run = fixedSteps();
  const furSpring = new Spring(120, 9);
  const [velocity, lastVelocity, lastPosition] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const [push, target] = [new THREE.Vector3(), new THREE.Vector3()];
  let moved = false;
  const eased = { eye: 1, happyEye: 0, mouth: 0, smile: 1, droop: 0, arms: 0, sad: 0, glow: 1, lookX: 0, lookY: 0, sit: 0 };
  const worldPoint = new THREE.Vector3();
  /** How far the movements go. People who ask for less motion get gentle ones. */
  const motion = calm ? 0.25 : 1;

  const configure = (quality: Quality) => {
    world.configure(quality);
    for (const coat of coats) {
      const layers = coat === coats[0] ? quality.fur : Math.ceil(quality.fur / 2);
      coat.visible = layers > 0;
      coat.count = Math.max(layers, 1);
      const shells = coat.geometry.getAttribute("aShell");
      for (let i = 0; i < layers; i++) shells.setX(i, (i + 1) / layers);
      shells.needsUpdate = true;
    }
  };

  /** Moves everything, and returns how fast the pet goes, from 0 to 1. */
  const update = (delta: number, state: PetState) => {
    const dt = Math.min(delta, 0.05);
    time += dt;
    uniforms.uTime.value = time;

    const action = isEggAction(state.action) ? null : state.action;
    if (action !== current) {
      current = action;
      started = time;
      step = 0;
      if (current?.type === "play") toys?.rain(4);
    }
    const type = current && time - started < DURATION[current.type] ? current.type : null;
    const p = type ? (time - started) / DURATION[type] : 0;
    // Fades every action in and out, so it never jumps.
    const strength = type ? smoothstep(p, 0, 0.1) * (1 - smoothstep(p, 0.88, 1)) : 0;
    /** Runs `act` each time the action passes one of `times` equal steps. */
    const every = (times: number, act: () => void) => {
      if (Math.floor(p * times) >= step && p > 0) { step += 1; act(); }
    };

    const tired = state.energy < 20;
    const sad = clamp((45 - state.happiness) / 35, 0, 1);
    const joyful = state.happiness >= 80;
    const goal = {
      eye: tired ? 0.72 : 1 - sad * 0.22, happyEye: 0, mouth: 0, smile: Math.min(tired ? 0.3 : 1, lerp(1, -0.75, sad)), droop: Math.max(sad * 0.75, tired ? 0.6 : 0),
      arms: 0, sad, glow: tired ? 0.45 : 1 - sad * 0.45, lookX: state.look.x, lookY: state.look.y, sit: 0,
    };

    let [x, y, z, turn, lean, squash] = [0, Math.sin(time * 1.5) * 0.09 * (0.4 + 0.6 * motion), 0, 0, Math.sin(time * 0.9) * 0.03, Math.sin(time * 3) * 0.012];
    if (joyful && !type) y += Math.max(0, Math.sin(time * 2.4)) * 0.05 * motion;
    treat.visible = false;

    if (type === "play") {
      const hop = Math.abs(Math.sin(p * Math.PI * 4));
      y += hop * 0.55 * strength * motion;
      squash += (hop - 0.45) * 0.14 * strength * motion;
      turn = calm ? 0 : easeInOut(between(p, 0.22, 0.78)) * Math.PI * 2;
      Object.assign(goal, { happyEye: 1, smile: 1.25, arms: 1, droop: -0.35, glow: 1.3, sad: 0 });
      every(8, () => burst(pet.position.clone().setY(GROUND + 0.3), 5, 1.5));
    } else if (type === "exercise") {
      const angle = easeInOut(p) * Math.PI * 4;
      x = Math.sin(angle) * 1.05 * strength * motion;
      z = (Math.cos(angle) - 1) * 0.75 * strength * motion;
      y += (0.2 + Math.abs(Math.sin(angle * 2)) * 0.18) * strength * motion;
      turn = Math.cos(angle) * 0.85 * strength * motion;
      lean = -Math.cos(angle) * 0.26 * strength * motion;
      Object.assign(goal, { smile: 1.1, arms: 0.7, droop: 0.25, glow: 1.35, sad: 0, lookX: Math.cos(angle), lookY: 0 });
      every(36, () => emit(pet.getWorldPosition(worldPoint).add(new THREE.Vector3((Math.random() - 0.5) * 0.5, -0.5 + Math.random() * 0.5, -0.4)), {
        hex: step % 2 ? palette.accent : palette.glow, size: 0.34, life: 1, velocity: new THREE.Vector3(0, 0.15, 0),
      }));
    } else if (type === "feed") {
      const flight = easeInOut(between(p, 0, 0.36));
      if (p < 0.37) {
        mouth.getWorldPosition(worldPoint);
        treat.visible = true;
        treat.position.set(lerp(2, worldPoint.x, flight), lerp(1.5, worldPoint.y, flight) + Math.sin(flight * Math.PI) * 0.5, worldPoint.z + 0.12);
        treat.rotation.set(0, flight * 3, time * 3);
        treat.scale.setScalar(1 - between(p, 0.31, 0.37) * 0.85);
        Object.assign(goal, { mouth: smoothstep(p, 0.14, 0.3) * 1.2, lookX: lerp(0.9, 0, flight), lookY: lerp(0.8, -0.2, flight) });
      } else {
        const chew = p < 0.72 ? 0.5 + 0.5 * Math.sin(p * 62) : 0;
        squash -= chew * 0.03;
        Object.assign(goal, { mouth: chew * 0.5, happyEye: p > 0.46 ? 1 : 0, smile: 1.2, arms: p > 0.72 ? 0.8 : 0.3, glow: 1.3, droop: -0.2, sad: 0 });
        if (step === 0) { step = 1; mouth.getWorldPosition(worldPoint); burst(worldPoint, 9, 0.9); }
      }
    } else if (type === "sleep") {
      squash += Math.sin(time * 1.6) * 0.035;
      lean = Math.sin(time * 0.8) * 0.06;
      Object.assign(goal, { eye: 0, smile: 0.8, droop: 0.85, glow: 0.15, sit: 1, lookX: 0, lookY: 0, sad: 0 });
      every(9, () => { if (p > 0.12) emit(pet.getWorldPosition(worldPoint).add(new THREE.Vector3(0.75, 1.1, 0.5)), {
        hex: palette.glow, size: 0.42, life: 2, velocity: new THREE.Vector3(0.22, 0.5, 0), map: sleepMap,
      }); });
    }

    const follow = 1 - Math.exp(-dt * 7);
    for (const key of Object.keys(eased) as (keyof typeof eased)[]) {
      // Lids and lips are quicker than ears.
      const speed = key === "mouth" || key === "happyEye" || key === "eye" ? 1 - Math.exp(-dt * 18) : follow;
      eased[key] = lerp(eased[key], goal[key], speed);
    }

    // It sits down on the island to sleep.
    y = lerp(y, ISLAND_TOP + 0.13 + 1.2 * size, eased.sit);
    pet.position.set(x, y, z);
    if (moved && dt > 0) velocity.copy(pet.position).sub(lastPosition).divideScalar(dt);
    moved = true;
    lastPosition.copy(pet.position);
    // A body that speeds up leaves its loose parts behind.
    push.copy(lastVelocity).sub(velocity).divideScalar(Math.max(dt, 0.004)).clampLength(0, 45);
    lastVelocity.copy(velocity);
    pet.rotation.set(-eased.lookY * 0.1, turn + eased.lookX * 0.22, lean);
    // Grows into place when it first appears, or after a new stage.
    const appear = calm ? 1 : 1 - Math.exp(-time * 4) * Math.cos(time * 9);
    pet.scale.set(size * appear * (1 - squash * 0.6), size * appear * (1 + squash), size * appear * (1 - squash * 0.6));

    // A tired pet keeps nodding off.
    const blinkTime = tired && !type ? 0.9 : 0.16;
    if (time > nextBlink + blinkTime) nextBlink = time + 2 + Math.random() * 3.5;
    const blink = time > nextBlink ? clamp(Math.abs((time - nextBlink) / blinkTime * 2 - 1) * (tired ? 2 : 1) - (tired ? 1 : 0), 0, 1) : 1;
    const openness = eased.eye * (1 - eased.happyEye) * blink;
    for (const { open, lid } of eyes) {
      open.visible = openness > 0.16;
      open.scale.set(0.94, 1.16 * Math.max(openness, 0.05), 0.42);
      lid.visible = !open.visible;
      lid.scale.set(1, eased.happyEye > 0.5 ? 0.85 : -0.5, 1);
    }
    eyeMap.offset.set(-eased.lookX * 0.045, -eased.lookY * 0.04);

    mouth.visible = eased.mouth > 0.12;
    mouth.scale.set(0.95, Math.max(eased.mouth, 0.01), 0.35);
    smile.visible = !mouth.visible;
    smile.scale.set(1, Math.abs(eased.smile) < 0.15 ? 0.15 * Math.sign(eased.smile || 1) : eased.smile, 1);

    const loose = push.multiplyScalar(motion * 0.55);
    run(dt, (seconds) => {
      for (const { kind, spring } of bends) {
        if (kind === "tail") {
          target.set(Math.sin(time * (joyful ? 5 : 1.8)) * 0.14 * motion, Math.sin(time * 1.8) * 0.1, 0);
        } else {
          const flap = kind === "wing" ? Math.sin(time * (type === "exercise" ? 9 : 2.4)) * 0.26 * motion : 0;
          target.set(0, -eased.droop * (kind === "ear" ? 0.75 : 0.35) - flap, 0);
        }
        spring.step(seconds, target, loose);
        spring.value.clampLength(0, 0.95);
      }
      furSpring.step(seconds, target.set(Math.sin(time * 1.1) * 0.12, -0.4, 0), loose);
    });
    fur.uPull.value.copy(furSpring.value).clampLength(0, 1.6);
    toys?.update(dt, pet, velocity);
    world.update(dt, pet.position);
    for (const { shoulder, side } of arms) {
      shoulder.rotation.z = side * (0.25 + eased.arms * (1.9 + Math.sin(time * 11 + side) * 0.18 * motion));
    }
    feet.forEach((foot, i) => { foot.rotation.x = Math.sin(time * 1.5 + i * 2) * 0.16 * (1 - eased.sit) - eased.sit * 0.3; });

    uniforms.uGlow.value = eased.glow;
    uniforms.uSad.value = eased.sad;
    seed.position.set(Math.sin(time * 0.9) * 0.05 - x * 0.12, 1.95 + Math.sin(time * 1.9) * 0.05 - eased.droop * 0.12, 0.1);
    seed.rotation.y = calm ? 0 : Math.sin(time * 0.8) * 0.6;
    seedMaterial.emissiveIntensity = 0.2 + eased.glow * 0.6;
    seedGlow.material.opacity = 0.12 + eased.glow * (0.4 + Math.sin(time * 2.6) * 0.08);
    ring.rotation.y = time * 0.25 * motion;
    crown.scale.setScalar(1 + Math.sin(time * 1.9) * 0.05);
    companions.forEach((star, i) => {
      const angle = time * 0.8 * (0.4 + 0.6 * motion) + i * Math.PI;
      // Tilted, so they pass below the feet and behind the head, never over the face.
      star.position.set(Math.cos(angle) * 2.05, 0.15 - Math.sin(angle) * 1.4, Math.sin(angle) * 1.5);
    });

    for (const particle of particles) {
      if (!particle.sprite.visible) continue;
      particle.age += dt;
      const life = particle.age / particle.life;
      if (life >= 1) { particle.sprite.visible = false; continue; }
      particle.velocity.y -= particle.gravity * dt;
      particle.sprite.position.addScaledVector(particle.velocity, dt);
      const at = particle.sprite.position;
      if (particle.gravity && at.y < GROUND + 0.05 && particle.velocity.y < 0 && Math.hypot(at.x, at.z) < ISLAND_RADIUS) {
        particle.velocity.y *= -0.5;
      }
      particle.sprite.scale.setScalar(particle.size * (0.5 + 0.7 * Math.sin(Math.PI * Math.min(1, life + 0.2))));
      particle.sprite.material.opacity = Math.min(1, life * 8) * (1 - life);
    }

    return clamp(velocity.length() / 6 + Math.abs(turn && !calm && type === "play" && p > 0.22 && p < 0.78 ? 0.6 : 0), 0, 1) * motion;
  };

  return { configure, update };
}
