import * as THREE from "three";
import type { Palette } from "@shared/pets";

/** Values that change every frame and are shared by all of the pet's materials. */
export interface PetUniforms {
  [name: string]: THREE.IUniform;
  uTime: { value: number };
  /** 0 is asleep, 1 is wide awake. */
  uGlow: { value: number };
  /** 0 is cheerful, 1 is sad and pale. */
  uSad: { value: number };
}

/** Adds code to one of Three.js's own materials, which keeps its lighting. */
function extend(
  material: THREE.Material, key: string, uniforms: Record<string, THREE.IUniform>,
  code: { declare: string; vertexDeclare?: string; vertex: string; color?: string; light?: string; emissive: string },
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
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${code.emissive}`);
  };
  // Without its own key, Three.js would reuse the program of another material.
  material.customProgramCacheKey = () => key;
}

const color = (hex: string) => ({ value: new THREE.Color(hex) });

const EDGE_LIGHT = `
  float edge = pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 2.6);
`;

/** Soft skin with rosy cheeks, and a window in the belly with a galaxy turning inside. */
export function bodyMaterial(palette: Palette, uniforms: PetUniforms) {
  const material = new THREE.MeshPhysicalMaterial({
    roughness: 0.55, sheen: 0.35, sheenRoughness: 0.5, sheenColor: new THREE.Color(palette.glow),
  });
  extend(material, "nuvari-body", {
    ...uniforms,
    uTop: color(palette.top), uMiddle: color(palette.middle), uBottom: color(palette.bottom),
    uAccent: color(palette.accent), uTip: color(palette.glow),
  }, {
    declare: `
      varying vec3 vPet;
      uniform float uTime, uGlow, uSad;
      uniform vec3 uTop, uMiddle, uBottom, uAccent, uTip;
      float petHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float bellyMask(vec3 p) {
        vec2 q = (p.xy - vec2(0.0, -0.5)) / vec2(0.5, 0.47);
        return p.z > 0.0 ? 1.0 - smoothstep(0.86, 1.0, length(q)) : 0.0;
      }
    `,
    vertex: "vPet = position;",
    color: `
      float flow = sin(vPet.x * 3.0 + vPet.y * 2.0) * 0.08 + sin(vPet.z * 4.0 - vPet.y * 3.0) * 0.06;
      float h = vPet.y + flow;
      vec3 skin = mix(uBottom, uMiddle, smoothstep(-1.0, -0.05, h));
      skin = mix(skin, uTop, smoothstep(0.1, 1.1, h));
      float cheeks = exp(-16.0 * dot(vec2(abs(vPet.x) - 0.7, (vPet.y - 0.24) * 1.35), vec2(abs(vPet.x) - 0.7, (vPet.y - 0.24) * 1.35)));
      skin = mix(skin, vec3(1.0, 0.28, 0.5), vPet.z > 0.0 ? cheeks * 0.6 * (1.0 - uSad) : 0.0);
      skin = mix(skin, vec3(dot(skin, vec3(0.3, 0.5, 0.2))) * vec3(0.72, 0.8, 1.05), uSad * 0.55);
      float belly = bellyMask(vPet);
      diffuseColor.rgb = mix(skin, vec3(0.012, 0.006, 0.05), belly);
    `,
    // Otherwise the skin's sheen covers the galaxy like fog.
    light: "material.sheenColor *= 1.0 - belly; material.specularColor *= 1.0 - 0.8 * belly;",
    emissive: `
      ${EDGE_LIGHT}
      totalEmissiveRadiance += uAccent * edge * (0.25 + 0.4 * uGlow);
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

/** Plain skin for paws. */
export function pawMaterial(hex: string, palette: Palette, uniforms: PetUniforms) {
  const material = new THREE.MeshPhysicalMaterial({
    color: hex, roughness: 0.55, sheen: 0.35, sheenRoughness: 0.5, sheenColor: new THREE.Color(palette.glow),
  });
  extend(material, "nuvari-paw", { ...uniforms, uAccent: color(palette.accent) }, {
    declare: "uniform float uGlow, uSad; uniform vec3 uAccent;",
    vertex: "",
    color: "diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2))) * vec3(0.72, 0.8, 1.05), uSad * 0.55);",
    emissive: `${EDGE_LIGHT} totalEmissiveRadiance += uAccent * edge * (0.25 + 0.4 * uGlow);`,
  });
  return material;
}

export interface Bend {
  uDroop: { value: number };
  uSway: { value: number };
  uPhase: { value: number };
}

/** For shapes made with petalGeometry: they bend towards the tip, where they also glow. */
export function petalMaterial(palette: Palette, uniforms: PetUniforms, bend: Bend, opacity = 1) {
  const material = new THREE.MeshPhysicalMaterial({
    roughness: 0.5, sheen: 0.3, sheenRoughness: 0.5, sheenColor: new THREE.Color(palette.glow),
    iridescence: 0.3, iridescenceIOR: 1.3,
    transparent: opacity < 1, opacity, depthWrite: opacity === 1, side: opacity < 1 ? THREE.DoubleSide : THREE.FrontSide,
  });
  extend(material, `nuvari-petal-${opacity < 1}`, {
    ...uniforms, ...bend,
    uRoot: color(palette.top), uAccent: color(palette.accent), uTip: color(palette.glow), uMiddle: color(palette.middle),
  }, {
    vertexDeclare: "attribute float aT; attribute float aS; uniform float uDroop, uSway, uPhase;",
    declare: "varying float vT; varying float vS; uniform float uTime, uGlow, uSad; uniform vec3 uRoot, uAccent, uTip, uMiddle;",
    vertex: `
      vT = aT; vS = aS;
      float bendAmount = aT * aT;
      transformed.y -= uDroop * bendAmount;
      transformed.x += uSway * bendAmount;
      transformed.y += sin(uTime * 1.7 + aT * 2.6 + uPhase) * 0.06 * bendAmount;
      transformed.z += cos(uTime * 1.3 + aT * 2.2 + uPhase) * 0.08 * bendAmount;
    `,
    color: `
      vec3 petal = mix(uRoot, uMiddle, smoothstep(0.1, 0.65, vT));
      petal = mix(petal, uTip, smoothstep(0.6, 1.0, vT));
      petal = mix(petal, vec3(dot(petal, vec3(0.3, 0.5, 0.2))) * vec3(0.72, 0.8, 1.05), uSad * 0.55);
      diffuseColor.rgb = petal;
    `,
    emissive: `
      ${EDGE_LIGHT}
      float vein = exp(-vS * vS * 26.0) * smoothstep(0.05, 0.3, vT) * (1.0 - smoothstep(0.85, 1.0, vT));
      float pulse = 0.7 + 0.3 * sin(uTime * 2.2 - vT * 7.0);
      totalEmissiveRadiance += uAccent * (edge * 0.35 + vein * 0.5 * pulse) * (0.3 + uGlow * 0.7);
      totalEmissiveRadiance += uTip * smoothstep(0.55, 1.0, vT) * 0.65 * pulse * (0.25 + uGlow * 0.75);
    `,
  });
  return material;
}
