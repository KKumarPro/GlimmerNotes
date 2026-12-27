import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { fuse } from "@/graphics/fuse";
import { tilingFbm, tilingNoise } from "@/graphics/noise";
import { surfaceMaps } from "@/graphics/surface";

export type Pose = "wait" | "turn" | "won" | "lost" | "draw";

/** Angles of the joints, in radians. Arms: raised to the side, swung forwards, bent elbow. */
interface Joints {
  headX: number; headY: number; bodyX: number; bodyY: number;
  leftSide: number; leftFront: number; leftElbow: number;
  rightSide: number; rightFront: number; rightElbow: number;
}

const STAND: Joints = {
  headX: 0.04, headY: 0, bodyX: 0, bodyY: 0,
  leftSide: 0.2, leftFront: 0.08, leftElbow: 0.28, rightSide: 0.2, rightFront: 0.08, rightElbow: 0.28,
};
const POSES: Record<Pose, Joints> = {
  wait: STAND,
  // A hand at the chin, thinking about the next move.
  turn: { ...STAND, headX: 0.16, headY: 0.12, rightSide: -0.42, rightFront: 0.72, rightElbow: 2.25, leftFront: 0.5, leftElbow: 1.45, leftSide: -0.3 },
  won: { ...STAND, headX: -0.28, bodyX: -0.08, leftSide: 2.6, rightSide: 2.6, leftElbow: 0.35, rightElbow: 0.35, leftFront: 0, rightFront: 0 },
  lost: { ...STAND, headX: 0.62, bodyX: 0.2, leftSide: 0.08, rightSide: 0.08, leftFront: 0.24, rightFront: 0.24, leftElbow: 0.12, rightElbow: 0.12 },
  draw: { ...STAND, headY: 0.15, rightSide: 2.1, rightElbow: 0.75, rightFront: 0.25 },
};

/** Woven cloth that is pulled into folds. Made once for all suits. */
let cloth: ReturnType<typeof surfaceMaps> | undefined;
let scratches: ReturnType<typeof surfaceMaps> | undefined;
function suitMaps() {
  const noise = tilingNoise("suit");
  cloth ??= surfaceMaps((u, v) => {
    const folds = tilingFbm(noise, u + noise(u, v, 4) * 0.12, v * 2, 4, 3);
    const weave = Math.sin(u * Math.PI * 128) * Math.sin(v * Math.PI * 128) * 0.5 + 0.5;
    return folds * 0.85 + weave * 0.045;
  }, { depth: 9, roughness: [0.95, 0.7], repeat: [2, 2] });
  scratches ??= surfaceMaps((u, v) => tilingFbm(noise, u, v * 0.5, 32, 3) * 0.3 + noise(u, v, 128) * 0.1, {
    depth: 0.7, roughness: [0.12, 0.6],
  });
  return { cloth, scratches };
}

/** A person in a space suit, about 1.9 units tall, standing at y = 0 and facing +z. */
export function createExplorer(accent: string, visorTint: string) {
  const maps = suitMaps();
  const fabric = new THREE.MeshPhysicalMaterial({
    color: "#d9d7de", ...maps.cloth, normalScale: new THREE.Vector2(0.9, 0.9), sheen: 0.4, sheenRoughness: 0.7, sheenColor: new THREE.Color("#ffffff"),
  });
  const panel = new THREE.MeshPhysicalMaterial({ color: accent, ...maps.cloth, normalScale: new THREE.Vector2(0.6, 0.6) });
  const shell = new THREE.MeshPhysicalMaterial({
    color: "#eceaf2", normalMap: maps.scratches.normalMap, roughnessMap: maps.scratches.roughnessMap, clearcoat: 1, clearcoatRoughness: 0.12,
  });
  const metal = new THREE.MeshStandardMaterial({ color: "#a9adbd", metalness: 1, roughnessMap: maps.scratches.roughnessMap, normalMap: maps.scratches.normalMap });
  const rubber = new THREE.MeshStandardMaterial({ color: "#1c1c26", roughness: 0.75 });
  const visorMaterial = new THREE.MeshPhysicalMaterial({
    color: visorTint, metalness: 1, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02, iridescence: 0.5, iridescenceIOR: 1.6,
  });
  const lamp = new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 1 });

  const part = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const joint = (parent: THREE.Object3D, x: number, y: number, z = 0) => {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    parent.add(group);
    return group;
  };
  /** A sleeve or trouser leg: thicker in some places, like stuffed cloth. */
  const sleeve = (radii: number[], length: number) => new THREE.LatheGeometry(
    new THREE.SplineCurve(radii.map((r, i) => new THREE.Vector2(r, -length * i / (radii.length - 1)))).getPoints(28).reverse(), 28);
  const cuff = (parent: THREE.Object3D, radius: number, y: number, material: THREE.Material = metal, thick = 0.014) => {
    const ring = part(parent, new THREE.TorusGeometry(radius, thick, 12, 36), material, 0, y);
    ring.rotation.x = Math.PI / 2;
    return ring;
  };

  const root = new THREE.Group();
  const hips = joint(root, 0, 0.92);

  // ---- Legs ----

  for (const side of [-1, 1]) {
    const leg = joint(hips, side * 0.115, 0.02);
    leg.rotation.set(0, side * 0.16, side * 0.045);
    part(leg, sleeve([0.13, 0.135, 0.122, 0.108], 0.43), fabric);
    part(leg, new THREE.SphereGeometry(0.106, 24, 18), fabric, 0, -0.43);
    const pad = part(leg, new THREE.SphereGeometry(0.075, 24, 16), panel, 0, -0.43, 0.062);
    pad.scale.set(0.95, 1.2, 0.6);
    part(leg, sleeve([0.106, 0.118, 0.106, 0.094], 0.35), fabric, 0, -0.44);
    cuff(leg, 0.094, -0.79);
    part(leg, sleeve([0.138, 0.141, 0.14], 0.07), panel, 0, -0.12);
    const boot = part(leg, new THREE.CapsuleGeometry(0.083, 0.13, 8, 24), shell, 0, -0.86, 0.045);
    boot.rotation.x = Math.PI / 2;
    boot.scale.set(1, 1, 0.92);
    const sole = part(leg, new RoundedBoxGeometry(0.18, 0.05, 0.32, 4, 0.02), rubber, 0, -0.925, 0.045);
    sole.rotation.x = 0;
  }

  // ---- Body ----

  const body = joint(hips, 0, 0);
  const torso = part(body, new THREE.LatheGeometry(new THREE.SplineCurve(([
    [0, -0.09], [0.17, -0.07], [0.222, 0.02], [0.206, 0.13], [0.212, 0.26], [0.238, 0.41], [0.225, 0.52], [0.155, 0.6], [0.1, 0.63],
  ] as const).map(([r, y]) => new THREE.Vector2(r, y))).getPoints(44), 48), fabric);
  torso.scale.z = 0.78;
  const belt = cuff(body, 0.213, 0.1, rubber, 0.02);
  belt.scale.y = 0.78;
  // Panels in the player's own colour.
  for (const side of [-1, 1]) {
    const stripe = part(body, new RoundedBoxGeometry(0.05, 0.36, 0.02, 4, 0.009), panel, side * 0.145, 0.33, 0.142);
    stripe.rotation.set(-0.06, side * 0.42, 0);
  }
  const pack = part(body, new RoundedBoxGeometry(0.2, 0.17, 0.08, 5, 0.022), shell, 0, 0.34, 0.2);
  pack.rotation.x = -0.05;
  part(body, new RoundedBoxGeometry(0.09, 0.05, 0.012, 3, 0.005), visorMaterial, -0.035, 0.375, 0.242);
  for (let i = 0; i < 3; i++) part(body, new THREE.SphereGeometry(0.009, 12, 10), lamp, 0.035 + i * 0.024, 0.39, 0.24);
  const dial = part(body, new THREE.CylinderGeometry(0.02, 0.022, 0.024, 24), metal, 0.055, 0.32, 0.246);
  dial.rotation.x = Math.PI / 2;
  part(body, new RoundedBoxGeometry(0.36, 0.52, 0.17, 6, 0.05), shell, 0, 0.36, -0.235);
  for (const side of [-1, 1]) {
    const hose = new THREE.CatmullRomCurve3([
      [side * 0.075, 0.29, 0.235], [side * 0.15, 0.24, 0.25], [side * 0.24, 0.36, 0.13], [side * 0.2, 0.55, -0.02], [side * 0.13, 0.55, -0.16],
    ].map((p) => new THREE.Vector3(...(p as [number, number, number]))));
    part(body, new THREE.TubeGeometry(hose, 48, 0.013, 12), rubber);
  }
  const collar = cuff(body, 0.135, 0.62, metal, 0.024);
  collar.scale.y = 0.95;

  // ---- Helmet ----

  const head = joint(body, 0, 0.63);
  const RADIUS = 0.2;
  const helmet = part(head, new THREE.SphereGeometry(RADIUS, 56, 40), shell, 0, 0.16);
  helmet.scale.set(0.97, 1.06, 1.05);
  /** A point on the front of the helmet, by its angles from the middle of the visor. */
  const front = (across: number, up: number, r: number) => new THREE.Vector3(
    Math.sin(across) * Math.cos(up) * r, Math.sin(up) * r, Math.cos(across) * Math.cos(up) * r);
  const outline = (angle: number) => {
    // Between a circle and a rounded rectangle.
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const power = (value: number) => Math.sign(value) * Math.abs(value) ** 0.72;
    return [power(c) * 1.02, power(s) * 0.62 - 0.02] as const;
  };
  const visorPoints: number[] = [];
  const visorIndex: number[] = [];
  const [RINGS, SPOKES] = [14, 64];
  for (let i = 0; i <= RINGS; i++) {
    for (let j = 0; j < SPOKES; j++) {
      const [across, up] = outline((j / SPOKES) * Math.PI * 2);
      const t = i / RINGS;
      visorPoints.push(...front(across * t, up * t, RADIUS * (1.05 - 0.035 * t ** 4)).toArray());
      if (i === RINGS) continue;
      const [a, b] = [i * SPOKES + j, i * SPOKES + ((j + 1) % SPOKES)];
      visorIndex.push(a, a + SPOKES, b, b, a + SPOKES, b + SPOKES);
    }
  }
  const visorGeometry = new THREE.BufferGeometry();
  visorGeometry.setAttribute("position", new THREE.Float32BufferAttribute(visorPoints, 3));
  visorGeometry.setIndex(visorIndex);
  // The glass is part of a ball, so its normals point away from the middle.
  visorGeometry.setAttribute("normal", new THREE.Float32BufferAttribute(visorPoints.map((v) => v / RADIUS), 3));
  visorGeometry.normalizeNormals();
  const visor = part(helmet, visorGeometry, visorMaterial);
  visor.castShadow = false;
  const rim = new THREE.CatmullRomCurve3(Array.from({ length: 48 }, (_, i) => {
    const [across, up] = outline((i / 48) * Math.PI * 2);
    return front(across, up, RADIUS * 1.015);
  }), true);
  part(helmet, new THREE.TubeGeometry(rim, 128, 0.011, 12, true), rubber);
  const crest = part(helmet, new THREE.TorusGeometry(RADIUS * 1.0, 0.012, 12, 48, Math.PI * 0.62), panel);
  crest.rotation.set(0, Math.PI / 2, 0);
  crest.scale.set(1, 1, 3);
  for (const side of [-1, 1]) {
    const ear = part(helmet, new THREE.CylinderGeometry(0.05, 0.06, 0.035, 32), metal, side * 0.198, -0.01, -0.02);
    ear.rotation.z = Math.PI / 2;
    const light = part(helmet, new THREE.CylinderGeometry(0.028, 0.028, 0.038, 24), lamp, side * 0.204, -0.01, -0.02);
    light.rotation.z = Math.PI / 2;
  }

  // ---- Arms ----

  const arms = [-1, 1].map((side) => {
    const shoulder = joint(body, side * 0.225, 0.5);
    part(shoulder, new THREE.SphereGeometry(0.096, 28, 20), fabric);
    part(shoulder, sleeve([0.09, 0.098, 0.099, 0.092], 0.09), panel, 0, -0.07);
    part(shoulder, sleeve([0.088, 0.09, 0.082, 0.074], 0.27), fabric);
    const elbow = joint(shoulder, 0, -0.27);
    part(elbow, new THREE.SphereGeometry(0.075, 24, 18), fabric);
    part(elbow, sleeve([0.074, 0.08, 0.072, 0.06], 0.22), fabric);
    cuff(elbow, 0.06, -0.225);
    const hand = joint(elbow, 0, -0.29);
    const palm = part(hand, new THREE.SphereGeometry(0.052, 24, 18), rubber);
    palm.scale.set(0.62, 1.1, 0.95);
    for (let i = 0; i < 4; i++) {
      const finger = part(hand, new THREE.CapsuleGeometry(0.0135, 0.05, 6, 12), rubber, 0, -0.07 + Math.abs(i - 1.4) * 0.006, 0.034 - i * 0.023);
      finger.rotation.z = side * -0.22;
    }
    const thumb = part(hand, new THREE.CapsuleGeometry(0.0145, 0.036, 6, 12), rubber, side * -0.012, -0.012, 0.055);
    thumb.rotation.x = -0.75;
    return { shoulder, elbow, side };
  });

  fuse([hips, body, head, ...arms.flatMap(({ shoulder, elbow }) => [shoulder, elbow])]);

  const now = { ...STAND };
  const phase = Math.random() * 6;
  let glow = 1;

  return {
    object: root,
    pose(pose: Pose, time: number, delta: number, motion: number) {
      const goal = POSES[pose];
      // Moving takes time, and a sad head sinks slowly.
      const speed = 1 - Math.exp(-delta * (pose === "lost" ? 2.2 : 5));
      for (const key of Object.keys(now) as (keyof Joints)[]) now[key] += (goal[key] - now[key]) * speed;
      const breath = Math.sin(time * 1.5 + phase) * motion;
      const sway = Math.sin(time * 0.6 + phase) * motion;
      const cheer = pose === "won" ? Math.sin(time * 7) * motion : 0;
      const wave = pose === "draw" ? Math.sin(time * 6) * 0.3 * motion : 0;
      const hop = pose === "won" ? Math.abs(Math.sin(time * 3.5)) * motion : 0;

      root.position.y = hop * hop * 0.16;
      hips.rotation.z = sway * 0.012;
      body.scale.set(1 + breath * 0.008, 1 + breath * 0.004, 1 + breath * 0.018);
      body.rotation.set(now.bodyX + breath * 0.008, now.bodyY + sway * 0.035, 0);
      head.rotation.set(now.headX + sway * 0.02, now.headY + Math.sin(time * 0.37 + phase) * 0.09 * motion, 0);
      const [left, right] = arms;
      left.shoulder.rotation.set(-now.leftFront + breath * 0.012, 0, -(now.leftSide + cheer * 0.09));
      left.elbow.rotation.x = -now.leftElbow - breath * 0.02;
      right.shoulder.rotation.set(-now.rightFront + breath * 0.012, 0, now.rightSide - cheer * 0.09);
      right.elbow.rotation.set(-now.rightElbow, 0, wave);

      glow += ((pose === "lost" ? 0.15 : pose === "wait" ? 0.8 : 3.2) - glow) * speed;
      lamp.emissiveIntensity = glow * (0.85 + 0.15 * Math.sin(time * 3));
    },
  };
}
