import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const smooth = THREE.MathUtils.smoothstep;

/** Head and body in one soft shape, facing +z. A lower `detail` has fewer triangles. */
export function bodyGeometry(detail = 1) {
  const profile = new THREE.SplineCurve([
    [0, -1.12], [0.36, -1.09], [0.64, -0.95], [0.79, -0.7], [0.8, -0.45], [0.76, -0.2], [0.83, 0.05],
    [0.97, 0.32], [1.02, 0.6], [0.98, 0.87], [0.85, 1.12], [0.61, 1.33], [0.31, 1.45], [0, 1.48],
  ].map(([r, y]) => new THREE.Vector2(r, y))).getPoints(90 * detail);
  profile.forEach((p) => { p.x = Math.max(p.x, 0); });
  let geometry: THREE.BufferGeometry = new THREE.LatheGeometry(profile, 96 * detail);
  geometry.deleteAttribute("uv");
  geometry.deleteAttribute("normal");
  geometry = mergeVertices(geometry, 1e-4);

  const position = geometry.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    const head = smooth(y, -0.1, 0.6);
    // A wide head with a flatter face and round cheeks.
    position.setX(i, position.getX(i) * (1 + head * 0.12));
    const z = position.getZ(i);
    position.setZ(i, z * (z > 0 ? 1 - head * 0.1 : 1 - head * 0.04));
  }
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * A flat, tapered shape along a curve, for ears, wings and the tail.
 * aT runs from the root (0) to the tip (1) and aS across it (-1 to 1).
 */
export function petalGeometry(
  points: [number, number, number][], width: (t: number) => number, thickness = 0.3,
) {
  const LENGTH = 56;
  const AROUND = 20;
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const front = new THREE.Vector3(0, 0, 1);
  const positions: number[] = [];
  const along: number[] = [];
  const across: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];

  for (let i = 0; i <= LENGTH; i++) {
    const t = i / LENGTH;
    const center = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t);
    const side = new THREE.Vector3().crossVectors(front, tangent).normalize();
    const w = Math.max(width(t), 0.002);
    for (let j = 0; j < AROUND; j++) {
      const angle = (j / AROUND) * Math.PI * 2;
      const point = center.clone()
        .addScaledVector(side, Math.cos(angle) * w)
        .addScaledVector(front, Math.sin(angle) * w * thickness);
      positions.push(point.x, point.y, point.z);
      along.push(t);
      across.push(Math.cos(angle));
      uv.push(0.5 + 0.5 * Math.cos(angle), t);
      if (i === LENGTH) continue;
      const a = i * AROUND + j;
      const b = i * AROUND + ((j + 1) % AROUND);
      index.push(a, b, a + AROUND, b, b + AROUND, a + AROUND);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("aT", new THREE.Float32BufferAttribute(along, 1));
  geometry.setAttribute("aS", new THREE.Float32BufferAttribute(across, 1));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** A plump five-pointed star. */
export function starGeometry(size: number) {
  const corners = Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 ? size * 0.5 : size * 1.25;
    const angle = (i / 10) * Math.PI * 2 + Math.PI / 2;
    return new THREE.Vector2(Math.cos(angle) * r, Math.sin(angle) * r);
  });
  const middle = (i: number) => corners[i % 10].clone().lerp(corners[(i + 1) % 10], 0.5);
  const shape = new THREE.Shape();
  const start = middle(9);
  shape.moveTo(start.x, start.y);
  for (let i = 0; i < 10; i++) {
    const end = middle(i);
    shape.quadraticCurveTo(corners[i].x, corners[i].y, end.x, end.y);
  }
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: size * 0.15, bevelEnabled: true, bevelThickness: size * 0.22, bevelSize: size * 0.18, bevelSegments: 6, curveSegments: 8,
  });
  geometry.center();
  return geometry;
}

/** A small floating rock with a rounded top at y = 0. */
export function islandGeometry(random: () => number) {
  const geometry = new THREE.CylinderGeometry(1.6, 0.9, 1.1, 96, 16);
  const position = geometry.getAttribute("position");
  const bumps = Array.from({ length: 6 }, () => [random() * 6.28, 2 + Math.floor(random() * 5), random()]);
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const depth = (0.55 - y) / 1.1;
    const angle = Math.atan2(z, x);
    const wave = bumps.reduce((sum, [phase, times, size]) => sum + Math.sin(angle * times + phase + depth * 5) * size, 0) * 0.045;
    const scale = 1 + wave * (0.4 + depth * 2);
    position.setXYZ(i, x * scale, y - 0.55 + (depth > 0.9 ? wave * 1.5 : 0), z * scale);
  }
  geometry.computeVertexNormals();
  return geometry;
}
