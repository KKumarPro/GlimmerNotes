import * as THREE from "three";
import type { Palette } from "@shared/pets";
import { tilingFbm, tilingNoise } from "@/graphics/noise";
import { surfaceMaps } from "@/graphics/surface";

/** Values that change every frame and are shared by all of the pet's materials. */
export interface PetUniforms {
  [name: string]: THREE.IUniform;
  uTime: { value: number };
  /** 0 is asleep, 1 is wide awake. */
  uGlow: { value: number };
  /** 0 is cheerful, 1 is sad and pale. */
  uSad: { value: number };
}

/**
 * Subsurface scattering: light enters soft skin, spreads and comes out again.
 * So shadows on skin have soft, warm edges, and thin parts glow against the light.
 * The first directional light is the one behind the pet.
 */
const SCATTER = (thinness: string, tint: string) => `
  #if NUM_DIR_LIGHTS > 0
    {
      vec3 toEye = normalize(vViewPosition);
      vec3 toSun = directionalLights[0].direction;
      float facing = dot(normal, toSun);
      float spread = saturate((facing + 0.55) / 1.55) - saturate(facing);
      float through = pow(saturate(dot(toEye, -normalize(toSun + normal * 0.45))), 2.5) * ${thinness};
      reflectedLight.directDiffuse += directionalLights[0].color * ${tint} * diffuseColor.rgb * (spread * 0.16 + through * 0.75);
    }
  #endif
`;

/** Adds code to one of Three.js's own materials, which keeps its lighting. */
function extend(
  material: THREE.Material, key: string, uniforms: Record<string, THREE.IUniform>,
  code: { declare: string; vertexDeclare?: string; vertex: string; color?: string; light?: string; scatter?: string; emissive?: string },
) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${code.vertexDeclare ?? ""}\n${code.declare}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${code.vertex}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${code.declare}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${code.color ?? ""}`)
      .replace("#include <lights_physical_fragment>", `#include <lights_physical_fragment>\n${code.light ?? ""}`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${code.emissive ?? ""}`)
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${code.scatter ?? ""}`);
  };
  // Without its own key, Three.js would reuse the program of another material.
  material.customProgramCacheKey = () => key;
}

const color = (hex: string) => ({ value: new THREE.Color(hex) });

const EDGE_LIGHT = `
  float edge = pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 2.6);
`;

/** The colours of the skin, for the body and for the fur that grows on it. */
const SKIN = `
  varying vec3 vPet;
  uniform float uSad;
  uniform vec3 uTop, uMiddle, uBottom;
  vec3 skinColor(vec3 p) {
    float flow = sin(p.x * 3.0 + p.y * 2.0) * 0.08 + sin(p.z * 4.0 - p.y * 3.0) * 0.06;
    float h = p.y + flow;
    vec3 skin = mix(uBottom, uMiddle, smoothstep(-1.0, -0.05, h));
    skin = mix(skin, uTop, smoothstep(0.1, 1.1, h));
    vec2 cheek = vec2(abs(p.x) - 0.7, (p.y - 0.24) * 1.35);
    skin = mix(skin, vec3(1.0, 0.28, 0.5), p.z > 0.0 ? exp(-16.0 * dot(cheek, cheek)) * 0.6 * (1.0 - uSad) : 0.0);
    return mix(skin, vec3(dot(skin, vec3(0.3, 0.5, 0.2))) * vec3(0.72, 0.8, 1.05), uSad * 0.55);
  }
`;

const skinColors = (palette: Palette) => ({
  uTop: color(palette.top), uMiddle: color(palette.middle), uBottom: color(palette.bottom),
});

/** Soft skin with rosy cheeks, and a window in the belly with a galaxy turning inside. */
export function bodyMaterial(palette: Palette, uniforms: PetUniforms) {
  const material = new THREE.MeshPhysicalMaterial({
    roughness: 0.55, sheen: 0.35, sheenRoughness: 0.5, sheenColor: new THREE.Color(palette.glow),
  });
  extend(material, "nuvari-body", {
    ...uniforms, ...skinColors(palette),
    uAccent: color(palette.accent), uTip: color(palette.glow),
  }, {
    declare: `
      ${SKIN}
      uniform float uTime, uGlow;
      uniform vec3 uAccent, uTip;
      float petHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float bellyMask(vec3 p) {
        vec2 q = (p.xy - vec2(0.0, -0.5)) / vec2(0.5, 0.47);
        return p.z > 0.0 ? 1.0 - smoothstep(0.86, 1.0, length(q)) : 0.0;
      }
    `,
    vertex: "vPet = position;",
    color: `
      float belly = bellyMask(vPet);
      // Ambient occlusion: less light reaches the neck and the sides behind the arms.
      float hidden = 0.3 * exp(-22.0 * (vPet.y + 0.24) * (vPet.y + 0.24)) + 0.35 * smoothstep(-0.7, -1.12, vPet.y);
      diffuseColor.rgb = mix(skinColor(vPet) * (1.0 - hidden), vec3(0.012, 0.006, 0.05), belly);
    `,
    // Otherwise the skin's sheen covers the galaxy like fog.
    light: "material.sheenColor *= 1.0 - belly; material.specularColor *= 1.0 - 0.8 * belly;",
    scatter: SCATTER("0.25", "vec3(1.0, 0.55, 0.6) * (1.0 - belly)"),
    emissive: `
      ${EDGE_LIGHT}
      totalEmissiveRadiance += uAccent * edge * (0.1 + 0.18 * uGlow);
      vec2 q = (vPet.xy - vec2(0.0, -0.5)) / 0.48;
      // Seen at an angle, so the disc looks like it lies inside the belly.
      vec2 disc = mat2(0.906, 0.423, -0.423, 0.906) * q * vec2(1.0, 1.5);
      float r = length(disc);
      float angle = atan(disc.y, disc.x);
      float arms = pow(0.5 + 0.5 * cos(2.0 * angle - 9.0 * sqrt(r) + uTime * 0.6), 3.0);
      float dust = 0.8 + 0.2 * sin(angle * 7.0 + r * 21.0);
      vec3 galaxy = mix(uTip, uAccent, smoothstep(0.1, 0.6, r)) * arms * dust * smoothstep(0.02, 0.2, r) * exp(-1.7 * r) * 2.8;
      galaxy += mix(uBottom, uMiddle, r) * 0.22 * exp(-1.4 * r);
      galaxy += uTip * exp(-60.0 * r * r) * (1.7 + 0.25 * sin(uTime * 2.0));
      vec2 turned = mat2(cos(uTime * 0.08), -sin(uTime * 0.08), sin(uTime * 0.08), cos(uTime * 0.08)) * q * 7.0;
      vec2 cell = floor(turned);
      float seed = petHash(cell);
      vec2 offset = fract(turned) - 0.5 - (vec2(petHash(cell + 7.0), petHash(cell + 13.0)) - 0.5) * 0.6;
      galaxy += step(0.55, seed) * smoothstep(0.13, 0.0, length(offset)) * (0.6 + 0.4 * sin(uTime * 3.0 + seed * 40.0));
      float window = bellyMask(vPet);
      totalEmissiveRadiance += galaxy * window * (0.35 + 0.75 * uGlow) * (1.0 - 0.5 * uSad);
      // A thin bright rim around the window.
      totalEmissiveRadiance += uTip * window * (1.0 - window) * 1.6 * (0.3 + uGlow);
    `,
  });
  return material;
}

export interface FurUniforms {
  [name: string]: THREE.IUniform;
  /** How far the tips are pulled by gravity, wind and movement. */
  uPull: { value: THREE.Vector3 };
}

/**
 * Fur made of many thin shells, each a little further out. In every shell only
 * the dots where a hair passes through are drawn. `grow` gives the length at p.
 */
export function furMaterial(palette: Palette, uniforms: PetUniforms, fur: FurUniforms, kind: "body" | "paw", density: number, length: number) {
  const material = new THREE.MeshLambertMaterial({ alphaToCoverage: true });
  extend(material, `nuvari-fur-${kind}`, {
    ...uniforms, ...fur, ...skinColors(palette), uDensity: { value: density }, uLength: { value: length },
  }, {
    vertexDeclare: `
      attribute float aShell;
      uniform vec3 uPull;
      uniform float uLength;
      // Short around the eyes and the mouth, and none on the window in the belly.
      float grow(vec3 p) {
        if (p.z < 0.0) return 1.0;
        float eyes = smoothstep(0.27, 0.5, length(vec2(abs(p.x) - 0.44, (p.y - 0.52) * 0.88)));
        float mouth = smoothstep(0.08, 0.32, length(vec2(p.x * 0.75, p.y - 0.19)));
        float belly = smoothstep(0.98, 1.22, length((p.xy - vec2(0.0, -0.5)) / vec2(0.5, 0.47)));
        return min(min(eyes, mouth), belly);
      }
    `,
    declare: `
      ${SKIN}
      varying float vShell, vGrow;
      uniform float uDensity, uGlow;
      vec3 furHash(vec3 p) {
        p = fract(p * vec3(0.1031, 0.1030, 0.0973));
        p += dot(p, p.yxz + 33.33);
        return fract((p.xxy + p.yxx) * p.zyx);
      }
    `,
    vertex: `
      vPet = position;
      vShell = aShell;
      vGrow = ${kind === "body" ? "grow(position)" : "1.0"};
      vec3 comb = normalize(normal + uPull * aShell);
      transformed += comb * uLength * vGrow * aShell;
    `,
    color: `
      // Turned, so the rows of hair don't line up with the body.
      vec3 strands = mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6) * vPet * uDensity;
      vec3 id = floor(strands);
      vec3 rnd = furHash(id);
      float tall = 0.45 + 0.55 * rnd.x;
      float thick = 0.62 * (1.0 - vShell / tall);
      float d = length(fract(strands) - 0.5 - (rnd - 0.5) * 0.8);
      float soft = fwidth(d) + 0.02;
      diffuseColor.a = vGrow < 0.04 ? 0.0 : smoothstep(thick + soft * 0.5, thick - soft * 0.5, d);
      if (diffuseColor.a < 0.08) discard;
      // Roots lie in the shade of the hairs above them.
      diffuseColor.rgb = ${kind === "body" ? "skinColor(vPet)" : "mix(uBottom, vec3(dot(uBottom, vec3(0.3, 0.5, 0.2))) * vec3(0.72, 0.8, 1.05), uSad * 0.55)"};
      diffuseColor.rgb *= mix(0.42, 1.15, vShell) * (0.86 + 0.28 * rnd.y);
    `,
    scatter: SCATTER("(0.25 + 0.75 * vShell)", "vec3(1.0, 0.8, 0.85)"),
  });
  return material;
}

/** Several materials use the same maps, so those are only made once. */
function once<T>(make: () => T) {
  let made: T | undefined;
  return () => (made ??= make());
}

/** Fine pores, so that paws don't look like plastic. */
const pores = once(() => {
  const noise = tilingNoise("pores");
  return surfaceMaps((u, v) => tilingFbm(noise, u, v, 24, 3), { size: 128, depth: 1.6, roughness: [0.75, 0.4], repeat: [2, 2] });
});

/** Long fibres, like those in a petal. */
const fibres = once(() => {
  const noise = tilingNoise("fibres");
  return surfaceMaps((u, v) => {
    const rib = Math.abs(Math.sin((u + Math.abs(v - 0.5) * 0.1) * Math.PI * 14));
    return rib * 0.35 + noise(u, v * 0.25, 64) * 0.4 + tilingFbm(noise, u, v, 8, 3) * 0.25;
  }, { depth: 1.8, roughness: [0.7, 0.35] });
});

/** Plain skin for paws. */
export function pawMaterial(hex: string, palette: Palette, uniforms: PetUniforms) {
  const material = new THREE.MeshPhysicalMaterial({
    color: hex, ...pores(), sheen: 0.35, sheenRoughness: 0.5, sheenColor: new THREE.Color(palette.glow),
  });
  extend(material, "nuvari-paw", { ...uniforms, uAccent: color(palette.accent) }, {
    declare: "uniform float uGlow, uSad; uniform vec3 uAccent;",
    vertex: "",
    color: "diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2))) * vec3(0.72, 0.8, 1.05), uSad * 0.55);",
    scatter: SCATTER("0.3", "vec3(1.0, 0.55, 0.6)"),
    emissive: `${EDGE_LIGHT} totalEmissiveRadiance += uAccent * edge * (0.12 + 0.2 * uGlow);`,
  });
  return material;
}

export interface Bend {
  /** Where the tip is, compared with its place at rest. */
  uBend: { value: THREE.Vector3 };
  uPhase: { value: number };
}

/** For shapes made with petalGeometry: they bend towards the tip, where they also glow. */
export function petalMaterial(palette: Palette, uniforms: PetUniforms, bend: Bend, opacity = 1) {
  const material = new THREE.MeshPhysicalMaterial({
    ...fibres(), normalScale: new THREE.Vector2(0.7, 0.7), sheen: 0.3, sheenRoughness: 0.5, sheenColor: new THREE.Color(palette.glow),
    transparent: opacity < 1, opacity, depthWrite: opacity === 1, side: opacity < 1 ? THREE.DoubleSide : THREE.FrontSide,
  });
  extend(material, `nuvari-petal-${opacity < 1}`, {
    ...uniforms, ...bend,
    uRoot: color(palette.top), uAccent: color(palette.accent), uTip: color(palette.glow), uMiddle: color(palette.middle),
  }, {
    vertexDeclare: "attribute float aT; attribute float aS; uniform vec3 uBend; uniform float uPhase;",
    declare: "varying float vT; varying float vS; uniform float uTime, uGlow, uSad; uniform vec3 uRoot, uAccent, uTip, uMiddle;",
    vertex: `
      vT = aT; vS = aS;
      float bendAmount = aT * aT;
      transformed += uBend * bendAmount;
      transformed.y += sin(uTime * 1.7 + aT * 2.6 + uPhase) * 0.06 * bendAmount;
      transformed.z += cos(uTime * 1.3 + aT * 2.2 + uPhase) * 0.08 * bendAmount;
    `,
    color: `
      vec3 petal = mix(uRoot, uMiddle, smoothstep(0.1, 0.65, vT));
      petal = mix(petal, uTip, smoothstep(0.6, 1.0, vT));
      petal = mix(petal, vec3(dot(petal, vec3(0.3, 0.5, 0.2))) * vec3(0.72, 0.8, 1.05), uSad * 0.55);
      // The root is in the shade of the body.
      diffuseColor.rgb = petal * mix(0.5, 1.0, smoothstep(0.0, 0.25, vT));
    `,
    // Thin as a petal, so the star shines right through.
    scatter: SCATTER("(0.55 + 0.75 * vT) * (1.0 - 0.45 * exp(-vS * vS * 26.0))", "vec3(1.0, 0.72, 0.8)"),
    emissive: `
      ${EDGE_LIGHT}
      float vein = exp(-vS * vS * 26.0) * smoothstep(0.05, 0.3, vT) * (1.0 - smoothstep(0.85, 1.0, vT));
      float pulse = 0.7 + 0.3 * sin(uTime * 2.2 - vT * 7.0);
      totalEmissiveRadiance += uAccent * (edge * 0.35 + vein * 0.5 * pulse) * (0.3 + uGlow * 0.7);
      totalEmissiveRadiance += uTip * smoothstep(0.55, 1.0, vT) * 0.5 * pulse * (0.25 + uGlow * 0.75);
    `,
  });
  return material;
}
