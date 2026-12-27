import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { NOISE_GLSL } from "./noise";
import { SKY_GLSL, type SkyMaps } from "./sky";

interface WaterOptions {
  height: number;
  radius: number;
  tint: string;
  /** Where the bright star is, for its glitter on the waves. */
  sun: THREE.Vector3;
  sunColor: string;
  sky: SkyMaps;
  /** Radius of what stands in the middle and keeps light from the water around it. */
  shore?: number;
  /** How rough the water is. */
  waves?: number;
  /** Size of the scene compared with one that is a few units wide. Bigger scenes get bigger waves. */
  scale?: number;
}

const RIPPLES = 4;

/** Still water that mirrors the scene, with small waves and rings where things fall in. */
export function createWater(options: WaterOptions) {
  const water = new Reflector(new THREE.CircleGeometry(options.radius, 64), {
    textureWidth: 64, textureHeight: 64, clipBias: 0.003, multisample: 0,
    shader: {
      name: "GlimmerWater",
      uniforms: {
        tDiffuse: { value: null }, color: { value: null }, textureMatrix: { value: null },
        uTint: { value: new THREE.Color(options.tint) }, uSunColor: { value: new THREE.Color(options.sunColor) },
        uSun: { value: options.sun.clone().normalize() },
        uMirror: { value: 0 }, uTime: { value: 0 }, uRadius: { value: options.radius },
        uShore: { value: options.shore ?? 0 }, uWaves: { value: options.waves ?? 1 }, uScale: { value: options.scale ?? 1 },
        // Place (x, z) and age of each ring.
        uRipples: { value: Array.from({ length: RIPPLES }, () => new THREE.Vector3(0, 0, 100)) },
      },
      vertexShader: /* glsl */ `
        uniform mat4 textureMatrix;
        varying vec4 vMirror;
        varying vec3 vWorld;
        void main() {
          vMirror = textureMatrix * vec4(position, 1.0);
          vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        ${NOISE_GLSL}
        ${SKY_GLSL}
        uniform sampler2D tDiffuse;
        uniform vec3 uTint, uSunColor, uSun;
        uniform float uMirror, uTime, uRadius, uShore, uWaves, uScale;
        uniform vec3 uRipples[${RIPPLES}];
        varying vec4 vMirror;
        varying vec3 vWorld;
        float waves(vec2 p) {
          return noise3(vec3(p * 1.5, uTime * 0.35)) + 0.45 * noise3(vec3(p * 3.9 + 5.0, uTime * 0.6));
        }
        void main() {
          vec2 p = vWorld.xz / uScale;
          vec3 toEye = (cameraPosition - vWorld) / uScale;
          float away = length(toEye);
          float here = waves(p);
          // Far waves are smaller than a pixel, so they are flattened out.
          vec2 slope = vec2(waves(p + vec2(0.05, 0.0)) - here, waves(p + vec2(0.0, 0.05)) - here) * 2.2 * uWaves / (1.0 + away * away * 0.012);
          for (int i = 0; i < ${RIPPLES}; i++) {
            vec2 from = p - uRipples[i].xy;
            float d = length(from);
            float age = uRipples[i].z;
            float ring = sin(d * 13.0 - age * 11.0) * exp(-age * 1.3 - d * 0.5) * smoothstep(age * 1.6 + 0.15, age * 1.6 - 0.25, d);
            slope += from / max(d, 0.05) * ring * 0.35;
          }
          vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
          vec3 eye = toEye / away;
          vec3 bounce = reflect(-eye, normal);
          bounce.y = abs(bounce.y);
          vec3 mirrored = uMirror > 0.5
            ? texture2D(tDiffuse, vMirror.xy / vMirror.w + slope * 0.11).rgb
            : skyAt(bounce);
          float fresnel = 0.42 + 0.58 * pow(1.0 - max(dot(normal, eye), 0.0), 4.0);
          vec3 light = mix(uTint, min(mirrored, 1.8), fresnel);
          light += uSunColor * pow(max(dot(bounce, uSun), 0.0), 260.0) * 1.6;
          float middle = length(vWorld.xz);
          light *= mix(0.25, 1.0, smoothstep(uShore * 0.9, uShore * 1.35 + 0.01, middle));
          gl_FragColor = vec4(light, 1.0 - smoothstep(uRadius * 0.4, uRadius * 0.98, middle));
        }
      `,
    },
  });
  water.rotation.x = -Math.PI / 2;
  water.position.y = options.height;
  const material = water.material as THREE.ShaderMaterial;
  material.transparent = true;
  material.depthWrite = false;
  Object.assign(material.uniforms, options.sky);

  const reflect = water.onBeforeRender;
  const hidden: THREE.Object3D[] = [];
  let next = 0;
  return {
    object: water,
    /** Too fine to be worth drawing twice. */
    hideInMirror: (...objects: THREE.Object3D[]) => { hidden.push(...objects); },
    ripple(x: number, z: number) {
      material.uniforms.uRipples.value[next++ % RIPPLES].set(x, z, 0);
    },
    configure(size: number) {
      material.uniforms.uMirror.value = size ? 1 : 0;
      if (size) water.getRenderTarget().setSize(size, size);
      water.onBeforeRender = !size ? () => {} : (...args) => {
        const shown = hidden.map((object) => object.visible);
        hidden.forEach((object) => { object.visible = false; });
        reflect.apply(water, args);
        hidden.forEach((object, i) => { object.visible = shown[i]; });
      };
    },
    update(delta: number) {
      material.uniforms.uTime.value += delta;
      for (const ripple of material.uniforms.uRipples.value) ripple.z += delta;
    },
  };
}
