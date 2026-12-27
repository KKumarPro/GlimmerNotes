import * as THREE from "three";

export interface SurfaceMaps {
  normalMap: THREE.DataTexture;
  /** Shading of the hollows in red and roughness in green, which is where Three.js reads them. */
  aoMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
}

interface Options {
  size?: number;
  /** How deep the bumps look. */
  depth: number;
  /** Roughness of the lowest and the highest parts. */
  roughness: [number, number];
  repeat?: [number, number];
}

/** Turns a height (0 to 1) into the maps that make a flat surface look carved. */
export function surfaceMaps(height: (u: number, v: number) => number, options: Options): SurfaceMaps {
  const { size = 256, depth, roughness: [low, high], repeat = [1, 1] } = options;
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) heights[y * size + x] = height(x / size, y / size);
  const at = (x: number, y: number) => heights[((y + size) % size) * size + ((x + size) % size)];

  const normals = new Uint8Array(size * size * 4);
  const shading = new Uint8Array(size * size * 4);
  const reach = Math.max(2, Math.round(size / 48));
  const around = Array.from({ length: 8 }, (_, k) => {
    const angle = (k / 8) * Math.PI * 2;
    const distance = k % 2 ? reach : reach * 2;
    return [Math.round(Math.cos(angle) * distance), Math.round(Math.sin(angle) * distance)];
  });
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const dx = (at(x - 1, y) - at(x + 1, y)) * depth;
      const dy = (at(x, y - 1) - at(x, y + 1)) * depth;
      const length = Math.hypot(dx, dy, 1);
      normals[i] = (dx / length * 0.5 + 0.5) * 255;
      normals[i + 1] = (dy / length * 0.5 + 0.5) * 255;
      normals[i + 2] = (1 / length * 0.5 + 0.5) * 255;
      normals[i + 3] = 255;

      // Light reaches a point less when what is around it is higher.
      let above = 0;
      for (const [ax, ay] of around) above += Math.max(0, at(x + ax, y + ay) - at(x, y));
      shading[i] = 255 * Math.max(0.15, 1 - above * 0.7);
      shading[i + 1] = 255 * Math.min(1, Math.max(0.02, low + (high - low) * at(x, y)));
      shading[i + 3] = 255;
    }
  }

  const texture = (data: Uint8Array) => {
    const map = new THREE.DataTexture(data, size, size);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(...repeat);
    map.magFilter = THREE.LinearFilter;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.anisotropy = 4;
    map.needsUpdate = true;
    return map;
  };
  const packed = texture(shading);
  return { normalMap: texture(normals), aoMap: packed, roughnessMap: packed };
}
