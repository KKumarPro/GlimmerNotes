import { seededRandom } from "@shared/pets";

/** Noise for shaders: noise3() is smooth and random, fbm() adds finer and finer detail. */
export const NOISE_GLSL = /* glsl */ `
  float hash3(vec3 p) {
    p = fract(p * 0.3183099 + 0.1) * 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float noise3(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y),
      f.z);
  }
  float fbm(vec3 p) {
    float sum = 0.0;
    float size = 0.5;
    for (int i = 0; i < 5; i++) {
      sum += size * noise3(p);
      p = p * 2.03 + vec3(17.1, 9.2, 4.7);
      size *= 0.5;
    }
    return sum;
  }
`;

export type Noise = (u: number, v: number, cells: number) => number;

/** Noise from 0 to 1 whose edges meet, so a texture made from it can repeat. */
export function tilingNoise(seed: string): Noise {
  const random = seededRandom(seed);
  const table = Float32Array.from({ length: 4096 }, () => random());
  // This runs millions of times, so it makes no arrays or functions on the way.
  return (u, v, cells) => {
    const x = (u - Math.floor(u)) * cells;
    const y = (v - Math.floor(v)) * cells;
    const x0 = Math.floor(x) % cells;
    const y0 = Math.floor(y) % cells;
    const x1 = (x0 + 1) % cells;
    const row0 = y0 * 1259 + cells * 7;
    const row1 = ((y0 + 1) % cells) * 1259 + cells * 7;
    let fx = x - Math.floor(x);
    let fy = y - Math.floor(y);
    fx *= fx * (3 - 2 * fx);
    fy *= fy * (3 - 2 * fy);
    const top = table[(x0 * 73 + row0) & 4095] * (1 - fx) + table[(x1 * 73 + row0) & 4095] * fx;
    const bottom = table[(x0 * 73 + row1) & 4095] * (1 - fx) + table[(x1 * 73 + row1) & 4095] * fx;
    return top * (1 - fy) + bottom * fy;
  };
}

/** Several layers of tiling noise, each finer and weaker than the one before. */
export function tilingFbm(noise: Noise, u: number, v: number, cells: number, layers = 5) {
  let sum = 0;
  let size = 1;
  let total = 0;
  for (let i = 0; i < layers; i++) {
    sum += noise(u, v, cells << i) * size;
    total += size;
    size /= 2;
  }
  return sum / total;
}
