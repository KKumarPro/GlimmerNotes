import * as THREE from "three";
import { NOISE_GLSL } from "./noise";

export interface SkyLook {
  deep: string;
  cloud: string;
  glow: string;
  star: string;
  /** Where the bright star of this sky is. */
  sun: THREE.Vector3;
  planet?: THREE.Vector3;
  seed: number;
}

export interface SkyMaps {
  /** The whole sky around the scene. */
  tSky: { value: THREE.Texture };
  /** A sharper picture of the part behind the scene, towards -z. */
  tPlate: { value: THREE.Texture };
}

const PLATE = { x: 1, y: 0.75 };

/** skyAt() gives the light that comes from a direction. */
export const SKY_GLSL = /* glsl */ `
  uniform samplerCube tSky;
  uniform sampler2D tPlate;
  vec3 skyAt(vec3 dir) {
    vec2 at = dir.xy / max(-dir.z, 0.0001) / vec2(${PLATE.x.toFixed(2)}, ${PLATE.y.toFixed(2)});
    float inside = dir.z < 0.0 ? 1.0 - smoothstep(0.88, 0.98, max(abs(at.x), abs(at.y))) : 0.0;
    return mix(textureCube(tSky, dir).rgb, texture2D(tPlate, at * 0.5 + 0.5).rgb, inside);
  }
`;

/**
 * Paints a nebula into a high dynamic range sky (an HDRI made by code): its star
 * is dozens of times brighter than white, so it can light the scene and glow.
 */
export function createSky(renderer: THREE.WebGLRenderer, look: SkyLook, detail: number) {
  const color = (hex: string) => ({ value: new THREE.Color(hex) });
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uDeep: color(look.deep), uCloud: color(look.cloud), uGlow: color(look.glow), uStar: color(look.star),
      uSun: { value: look.sun.clone().normalize() },
      uPlanet: { value: look.planet?.clone().normalize() ?? new THREE.Vector3() },
      uSeed: { value: look.seed * 40 },
    },
    vertexShader: "varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: /* glsl */ `
      ${NOISE_GLSL}
      varying vec3 vDir;
      uniform vec3 uDeep, uCloud, uGlow, uStar, uSun, uPlanet;
      uniform float uSeed;
      void main() {
        vec3 dir = normalize(vDir);
        vec3 p = dir * 1.7 + uSeed;
        // Noise that bends noise gives the drawn-out wisps of real nebulas.
        vec3 bend = vec3(fbm(p + 3.1), fbm(p + 7.7), fbm(p + 12.3));
        float cloud = fbm(p * 1.5 + bend * 2.4);
        float wisps = 1.0 - abs(2.0 * fbm(p * 2.6 + bend * 3.2) - 1.0);
        float dust = smoothstep(0.42, 0.72, fbm(p * 3.4 - bend * 1.5));
        float toSun = max(dot(dir, uSun), 0.0);

        vec3 light = uDeep * (0.35 + 0.5 * smoothstep(-0.7, 0.6, dir.y));
        light += uCloud * smoothstep(0.38, 0.82, cloud) * (0.35 + 0.9 * pow(toSun, 3.0));
        light += uGlow * pow(max(wisps, 0.0), 7.0) * smoothstep(0.35, 0.65, cloud) * (0.25 + 1.3 * pow(toSun, 6.0));
        light *= (1.0 - 0.55 * dust) * 0.5;

        // Faint stars in every direction. The scenes add nearer, sharper ones.
        vec3 cell = floor(dir * 90.0);
        float star = step(0.9965, hash3(cell + uSeed)) * smoothstep(0.5, 0.0, length(fract(dir * 90.0) - 0.5));
        light += star * (1.5 + 5.0 * hash3(cell + 9.0)) * mix(vec3(1.0), uGlow, hash3(cell + 4.0) * 0.6);

        float haze = 0.75 + 0.5 * fbm(dir * 9.0 + uSeed);
        light += uStar * (pow(toSun, 30.0) * 0.1 + pow(toSun, 420.0) * 0.55) * haze;
        light += uStar * smoothstep(0.99978, 0.99990, dot(dir, uSun)) * 50.0;

        if (dot(uPlanet, uPlanet) > 0.5) {
          vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), uPlanet));
          vec3 up = cross(uPlanet, side);
          vec2 q = vec2(dot(dir, side), dot(dir, up)) / 0.115;
          float r = length(q);
          if (dot(dir, uPlanet) > 0.0) {
            vec3 normal = normalize(side * q.x + up * q.y - uPlanet * sqrt(max(1.0 - r * r, 0.0)));
            float bands = fbm(vec3(normal.x * 1.5, normal.y * 7.0 + fbm(normal * 4.0) * 1.6, normal.z * 1.5) + uSeed);
            // The star is behind the planet, so only a crescent is lit.
            float lit = smoothstep(-0.25, 0.7, dot(normal, normalize(uSun - uPlanet * 0.92)));
            vec3 ground = mix(uCloud, uGlow, smoothstep(0.35, 0.7, bands)) * (0.03 + 0.8 * lit);
            ground += uStar * pow(r, 7.0) * (0.12 + 0.8 * lit);
            light = mix(light, ground, smoothstep(1.0, 0.985, r));
            light += uGlow * exp(-(r - 1.0) * 9.0) * step(1.0, r) * 0.3 * smoothstep(-1.2, 1.2, dot(normalize(side * q.x + up * q.y), uSun - uPlanet) * 4.0);
            vec2 ring = mat2(0.94, 0.34, -0.34, 0.94) * q * vec2(1.0, 5.2);
            float d = length(ring);
            float band = smoothstep(1.35, 1.45, d) * smoothstep(2.15, 2.0, d) * (0.45 + 0.55 * noise3(vec3(d * 26.0, 0.0, uSeed)));
            float front = max(step(1.0, r), step(ring.y, 0.0));
            light = mix(light, mix(uGlow, uStar, 0.35) * 0.55, band * front * 0.6);
          }
        }
        gl_FragColor = vec4(light, 1.0);
      }
    `,
  });
  const box = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), material);
  const target = new THREE.WebGLCubeRenderTarget(detail / 2, { type: THREE.HalfFloatType });
  const scene = new THREE.Scene();
  scene.add(box);
  new THREE.CubeCamera(0.1, 20, target).update(renderer, scene);

  const plate = new THREE.WebGLRenderTarget(detail * 2, detail * 2 * PLATE.y, { type: THREE.HalfFloatType, depthBuffer: false });
  renderer.setRenderTarget(plate);
  renderer.render(scene, new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * Math.atan(PLATE.y)), PLATE.x / PLATE.y, 0.1, 20));
  renderer.setRenderTarget(null);
  box.geometry.dispose();
  material.dispose();

  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromCubemap(target.texture);
  pmrem.dispose();
  const maps: SkyMaps = { tSky: { value: target.texture }, tPlate: { value: plate.texture } };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthTest: false, depthWrite: false, uniforms: { ...maps },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        // Turns with the camera but never gets nearer.
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position * 10.0, 1.0);
        gl_Position.z = 0.0;
      }`,
    fragmentShader: `${SKY_GLSL} varying vec3 vDir; void main() { gl_FragColor = vec4(skyAt(normalize(vDir)), 1.0); }`,
  }));
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  return {
    maps,
    /** Add this to the scene to see the sky. */
    dome,
    environment: environment.texture,
    dispose: () => { target.dispose(); plate.dispose(); environment.dispose(); },
  };
}
