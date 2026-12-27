import * as THREE from "three";
import { seededRandom, type Palette } from "@shared/pets";
import { tilingFbm, tilingNoise } from "@/graphics/noise";
import { fixedSteps, stepBall, type Ball, type World } from "@/graphics/physics";
import { surfaceMaps } from "@/graphics/surface";
import { GROUND, ISLAND_RADIUS, WATER } from "./world";

const RADIUS = 0.17;
const COUNT = 5;

function ballTexture(palette: Palette, dark: string) {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  const noise = tilingNoise(`${palette.name}-ball`);
  const colors = [dark, palette.accent, palette.glow].map((hex) => new THREE.Color(hex).convertLinearToSRGB());
  const mixed = new THREE.Color();
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [u, v] = [x / size, y / size];
      const swirl = tilingFbm(noise, u + tilingFbm(noise, u, v, 3, 3) * 0.6, v, 4, 4);
      mixed.copy(colors[0]).lerp(colors[1], THREE.MathUtils.smoothstep(swirl, 0.4, 0.6)).lerp(colors[2], THREE.MathUtils.smoothstep(swirl, 0.6, 0.75));
      data.set([mixed.r * 255, mixed.g * 255, mixed.b * 255, 255], (y * size + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Little planets that fall, bounce, roll and get pushed around by the pet. */
export function createToys(scene: THREE.Scene, palette: Palette, id: string, splash: (at: THREE.Vector3) => void) {
  const random = seededRandom(`${id}-toys`);
  const geometry = new THREE.SphereGeometry(RADIUS, 32, 24);
  const noise = tilingNoise(`${id}-crater`);
  const { normalMap, roughnessMap } = surfaceMaps((u, v) => tilingFbm(noise, u, v, 6, 4), { size: 128, depth: 4, roughness: [0.7, 0.15] });
  const materials = [palette.middle, palette.bottom].map((hex) => new THREE.MeshPhysicalMaterial({
    map: ballTexture(palette, hex), normalMap, roughnessMap, normalScale: new THREE.Vector2(0.5, 0.5), clearcoat: 1, clearcoatRoughness: 0.12,
  }));
  const balls = Array.from({ length: COUNT }, (_, i) => {
    const mesh = new THREE.Mesh(geometry, materials[i % 2]);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, body: { position: mesh.position, velocity: new THREE.Vector3(), spin: new THREE.Vector3(), radius: RADIUS } as Ball };
  });
  const solids = [0, 1].map(() => ({ center: new THREE.Vector3(), velocity: new THREE.Vector3(), radius: 1 }));
  const world: World = { floor: GROUND, floorRadius: ISLAND_RADIUS, bounce: 0.62, solids };
  const run = fixedSteps();
  const turn = new THREE.Quaternion();
  const axis = new THREE.Vector3();
  const gap = new THREE.Vector3();
  let next = 0;

  const drop = (x: number, y: number, z: number, vx = 0, vz = 0) => {
    const { mesh, body } = balls[next++ % COUNT];
    mesh.visible = true;
    body.position.set(x, y, z);
    body.velocity.set(vx, 0, vz);
    body.spin.set(random() * 4 - 2, 0, random() * 4 - 2);
  };
  // One is always there to play with.
  drop(-1.02, GROUND + RADIUS, 0.62);

  return {
    /** Throws a few towards the pet's head. */
    rain(count: number) {
      for (let i = 0; i < count; i++) {
        const side = i % 2 ? 1 : -1;
        drop(side * (1.15 + Math.random() * 0.5), 2.9 + i * 0.75, 0.5 + Math.random() * 0.5, -side * (0.35 + Math.random() * 0.5), -0.15);
      }
    },

    update(delta: number, pet: THREE.Object3D, petVelocity: THREE.Vector3) {
      const size = pet.scale.y;
      solids[0].center.copy(pet.position).y += 0.6 * size;
      solids[0].radius = 0.95 * size;
      solids[1].center.copy(pet.position).y -= 0.4 * size;
      solids[1].radius = 0.72 * size;
      solids.forEach((solid) => solid.velocity.copy(petVelocity).clampLength(0, 5));

      run(delta, (dt) => {
        for (let i = 0; i < COUNT; i++) {
          const a = balls[i];
          if (!a.mesh.visible) continue;
          stepBall(a.body, world, dt);
          // Balls of the same weight swap the speed at which they meet.
          for (let j = i + 1; j < COUNT; j++) {
            const b = balls[j];
            if (!b.mesh.visible) continue;
            gap.copy(b.body.position).sub(a.body.position);
            const overlap = RADIUS * 2 - gap.length();
            if (overlap <= 0) continue;
            gap.normalize();
            a.body.position.addScaledVector(gap, -overlap / 2);
            b.body.position.addScaledVector(gap, overlap / 2);
            const meet = a.body.velocity.dot(gap) - b.body.velocity.dot(gap);
            if (meet > 0) {
              a.body.velocity.addScaledVector(gap, -meet * 0.9);
              b.body.velocity.addScaledVector(gap, meet * 0.9);
            }
          }
          const speed = a.body.spin.length();
          if (speed > 0.001) a.mesh.quaternion.premultiply(turn.setFromAxisAngle(axis.copy(a.body.spin).divideScalar(speed), speed * dt));
          if (a.body.position.y < WATER) {
            a.mesh.visible = false;
            splash(a.body.position);
          }
        }
      });
      if (balls.every(({ mesh }) => !mesh.visible)) drop(-0.95, 4.5, 0.75);
    },
  };
}
