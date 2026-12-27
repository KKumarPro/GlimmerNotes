import * as THREE from "three";
import { paletteFor, seededRandom } from "@shared/pets";
import { NOISE_GLSL, tilingFbm, tilingNoise } from "@/graphics/noise";
import type { Quality } from "@/graphics/quality";
import type { SkyMaps } from "@/graphics/sky";
import { surfaceMaps } from "@/graphics/surface";
import type { PetState } from "./nuvari";
import { glowTexture, sparkleTexture } from "./textures";
import { createWorld, GROUND } from "./world";

export interface EggLooks {
  id: string;
  /** How far it is, from 0 (just laid) to 1 (ready to hatch). */
  progress: number;
}

/** How long the shell takes to break open. */
export const HATCH_SECONDS = 2.6;
const WARM_SECONDS = 2.4;
const SHARDS = 60;
const { clamp, smoothstep } = THREE.MathUtils;

/** The egg of a Nuvari on its island. The small galaxy inside shines through the shell. */
export function createEgg(scene: THREE.Scene, sky: SkyMaps, looks: EggLooks, calm: boolean) {
  const palette = paletteFor(looks.id);
  const random = seededRandom(`${looks.id}-egg`);
  const world = createWorld(scene, palette, sky, random, looks.id);
  const motion = calm ? 0.2 : 1;

  const profile = new THREE.SplineCurve([
    [0, -1], [0.34, -0.95], [0.62, -0.76], [0.78, -0.45], [0.8, -0.1], [0.72, 0.3], [0.56, 0.68], [0.33, 0.98], [0.13, 1.12], [0, 1.15],
  ].map(([r, y]) => new THREE.Vector2(r, y))).getPoints(80);
  profile.forEach((point) => { point.x = Math.max(point.x, 0); });
  const noise = tilingNoise("shell");
  const uniforms = {
    uTime: { value: 0 }, uGlow: { value: 0 }, uCracks: { value: 0 }, uSeed: { value: random() * 30 },
    uTop: { value: new THREE.Color(palette.top) }, uMiddle: { value: new THREE.Color(palette.middle) },
    uBottom: { value: new THREE.Color(palette.bottom) }, uTip: { value: new THREE.Color(palette.glow) },
    uAccent: { value: new THREE.Color(palette.accent) },
  };
  const material = new THREE.MeshPhysicalMaterial({
    ...surfaceMaps((u, v) => tilingFbm(noise, u, v, 24, 3), { size: 128, depth: 1.1, roughness: [0.5, 0.25], repeat: [3, 2] }),
    clearcoat: 0.6, clearcoatRoughness: 0.25, sheen: 0.4, sheenColor: new THREE.Color(palette.glow),
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vEgg;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvEgg = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        ${NOISE_GLSL}
        varying vec3 vEgg;
        uniform float uTime, uGlow, uCracks, uSeed;
        uniform vec3 uTop, uMiddle, uBottom, uTip, uAccent;
        // The distance to the border between two cells. Shells break along those.
        float cracks(vec3 p) {
          vec3 cell = floor(p);
          vec3 f = fract(p);
          float nearest = 8.0;
          float second = 8.0;
          for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
            vec3 o = vec3(x, y, z);
            vec3 at = o + vec3(hash3(cell + o), hash3(cell + o + 7.3), hash3(cell + o + 13.1)) - f;
            float d = dot(at, at);
            if (d < nearest) { second = nearest; nearest = d; } else second = min(second, d);
          }
          return sqrt(second) - sqrt(nearest);
        }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        float height = vEgg.y + 0.18 * sin(vEgg.x * 4.0 + uSeed) + 0.12 * fbm(vEgg * 2.0 + uSeed);
        vec3 shell = mix(mix(uBottom, uMiddle, smoothstep(-0.9, 0.0, height)), uTop, smoothstep(0.1, 1.0, height));
        float spots = smoothstep(0.6, 0.66, noise3(vEgg * 5.5 + uSeed)) + 0.6 * smoothstep(0.7, 0.75, noise3(vEgg * 13.0 + uSeed));
        diffuseColor.rgb = mix(shell, uTip, min(spots, 1.0) * 0.75);`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        // A heart beats inside: light, stronger in the middle, like a lamp behind paper.
        float facing = saturate(dot(normalize(vViewPosition), normalize(vNormal)));
        vec3 inside = mix(uAccent, uTip, fbm(vEgg * 2.5 + vec3(0.0, uTime * 0.25, uSeed)));
        totalEmissiveRadiance += inside * pow(facing, 2.2) * smoothstep(1.0, -0.4, abs(vEgg.y + 0.1)) * uGlow;
        totalEmissiveRadiance += uAccent * pow(1.0 - facing, 3.0) * 0.35;
        // Cracks spread from the top, and light falls out of them.
        float reach = smoothstep(1.25 - uCracks * 2.6, 1.55 - uCracks * 2.6, vEgg.y + 0.25 * noise3(vEgg * 3.0));
        float line = smoothstep(0.075, 0.015, cracks(vEgg * 2.6 + uSeed)) * reach * step(0.01, uCracks);
        diffuseColor.rgb *= 1.0 - 0.6 * line;
        totalEmissiveRadiance += uTip * line * (1.6 + 1.2 * uGlow);`);
  };
  const egg = new THREE.Mesh(new THREE.LatheGeometry(profile, 72), material);
  egg.castShadow = egg.receiveShadow = true;
  /** It rocks on its round bottom, not around its middle. */
  const rocker = new THREE.Group();
  egg.position.y = 0.98;
  rocker.add(egg);
  scene.add(rocker);

  const glowMap = glowTexture();
  const sprite = (hex: string, map: THREE.Texture) => {
    const made = new THREE.Sprite(new THREE.SpriteMaterial({
      map, color: hex, opacity: 0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    scene.add(made);
    return made;
  };
  const flash = sprite(palette.glow, glowMap);
  flash.position.set(0, GROUND + 1, 0.9);
  const sparkleMap = sparkleTexture();
  const sparks = Array.from({ length: 14 }, (_, i) => {
    const spark = sprite(i % 2 ? palette.glow : palette.accent, sparkleMap);
    return { spark, angle: random() * 6.28, height: random(), speed: 0.7 + random() * 0.8 };
  });

  const shards = new THREE.InstancedMesh(new THREE.CircleGeometry(0.13, 5), new THREE.MeshPhysicalMaterial({
    side: THREE.DoubleSide, roughness: 0.4, clearcoat: 0.6, emissive: palette.glow, emissiveIntensity: 0.15,
  }), SHARDS);
  shards.frustumCulled = false;
  shards.visible = false;
  const pieces = Array.from({ length: SHARDS }, (_, i) => {
    const angle = random() * Math.PI * 2;
    const up = random() * 2 - 0.9;
    const out = 0.8 * Math.sqrt(Math.max(0.05, 1 - (up / 1.1) ** 2));
    shards.setColorAt(i, new THREE.Color(up > 0.2 ? palette.top : palette.middle));
    return {
      at: new THREE.Vector3(Math.cos(angle) * out, GROUND + 1 + up, Math.sin(angle) * out),
      velocity: new THREE.Vector3(Math.cos(angle) * (1 + random() * 2), 1.5 + random() * 3, Math.sin(angle) * (1 + random() * 2)),
      turn: new THREE.Euler(random() * 6, random() * 6, 0), size: 0.6 + random(),
    };
  });
  scene.add(shards);
  const dummy = new THREE.Object3D();

  let time = 0;
  let current: PetState["action"] = null;
  let started = 0;

  return {
    configure: (quality: Quality) => world.configure(quality),

    update(delta: number, state: PetState) {
      const dt = Math.min(delta, 0.05);
      time += dt;
      uniforms.uTime.value = time;
      if (state.action !== current) {
        current = state.action;
        started = time;
      }
      const since = time - started;
      const hatching = current?.type === "hatch" ? clamp(since / HATCH_SECONDS, 0, 1) : 0;
      const warming = current?.type === "warm" && since < WARM_SECONDS ? Math.sin((since / WARM_SECONDS) * Math.PI) : 0;
      const { progress } = looks;
      const broken = hatching > 0.62;

      // Two heartbeats and a pause. It gets livelier the closer the day comes.
      const beat = (time * (0.75 + progress * 0.45)) % 1;
      const pulse = Math.exp(-(((beat - 0.12) / 0.06) ** 2)) + 0.7 * Math.exp(-(((beat - 0.34) / 0.07) ** 2));
      uniforms.uGlow.value = 0.18 + progress * 0.3 + pulse * (0.12 + progress * 0.3) + warming * 0.9 + hatching * 2.5;
      const early = progress >= 1 ? 0.42 : smoothstep(progress, 0.75, 1) * 0.3;
      uniforms.uCracks.value = Math.max(early, smoothstep(hatching, 0, 0.55));

      // Now and then something moves inside.
      const nudge = Math.max(0, Math.sin(time * 0.9) - 0.72) * 3.5;
      const rock = (0.015 + nudge * (0.03 + progress * 0.09) + warming * 0.05 + hatching * 0.12) * motion;
      rocker.rotation.set(Math.sin(time * 7.3) * rock * 0.5, 0, Math.sin(time * (9 + hatching * 22)) * rock);
      rocker.position.set(0, GROUND + 0.02, 0);
      rocker.visible = !broken;
      const breath = 1 + pulse * 0.008 * motion;
      rocker.scale.set(breath, 1 / breath, breath);

      flash.material.opacity = broken ? Math.max(0, 1 - (hatching - 0.62) / 0.36) : smoothstep(hatching, 0.35, 0.62) * 0.9 + warming * 0.25;
      flash.scale.setScalar(3 + hatching * 7);
      sparks.forEach(({ spark, angle, height, speed }) => {
        const rise = (height + time * speed * 0.35) % 1;
        const r = 1.15 + Math.sin(rise * 5 + angle) * 0.12;
        spark.position.set(Math.cos(angle + time * 0.3) * r, GROUND + 0.2 + rise * 2.2, Math.sin(angle + time * 0.3) * r);
        spark.material.opacity = Math.sin(rise * Math.PI) * (warming * 0.9 + progress * 0.35);
        spark.scale.setScalar(0.16 + warming * 0.12);
      });

      if (broken) {
        shards.visible = true;
        pieces.forEach((piece, i) => {
          piece.velocity.y -= 9 * dt;
          piece.at.addScaledVector(piece.velocity, dt);
          if (piece.at.y < GROUND && Math.hypot(piece.at.x, piece.at.z) < 1.5) {
            piece.at.y = GROUND;
            piece.velocity.multiplyScalar(0.3).setY(Math.abs(piece.velocity.y) * 0.35);
          }
          piece.turn.x += dt * piece.velocity.length() * 2;
          dummy.position.copy(piece.at);
          dummy.rotation.copy(piece.turn);
          dummy.scale.setScalar(piece.size);
          dummy.updateMatrix();
          shards.setMatrixAt(i, dummy.matrix);
        });
        shards.instanceMatrix.needsUpdate = true;
      }
      world.update(dt, rocker.position.clone().setY(GROUND + 1));
      return hatching * 0.5 * motion;
    },
  };
}
