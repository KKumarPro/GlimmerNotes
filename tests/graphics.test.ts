import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { tilingFbm, tilingNoise } from "../client/src/graphics/noise";
import { fixedSteps, Spring, stepBall, type Ball, type World } from "../client/src/graphics/physics";
import { QualityPicker } from "../client/src/graphics/quality";
import { surfaceMaps } from "../client/src/graphics/surface";

const vector = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ball = (x: number, y: number): Ball => ({ position: vector(x, y), velocity: vector(), spin: vector(), radius: 0.2 });
const world: World = { floor: 0, floorRadius: 2, bounce: 0.6, solids: [] };
const simulate = (body: Ball, seconds: number, place = world) => {
  for (let i = 0; i < seconds * 120; i++) stepBall(body, place, 1 / 120);
};

test("a dropped ball bounces lower each time and comes to rest on the floor", () => {
  const body = ball(0, 2);
  let highest = 0;
  simulate(body, 0.75);
  for (let i = 0; i < 120; i++) { stepBall(body, world, 1 / 120); highest = Math.max(highest, body.position.y); }
  assert.ok(highest > 0.3 && highest < 1.5, `bounced to ${highest}`);
  simulate(body, 6);
  assert.ok(Math.abs(body.position.y - 0.2) < 0.01, `rests at ${body.position.y}`);
});

test("a ball rolls in the direction it moves, and falls past the edge", () => {
  const body = ball(0, 0.2);
  body.velocity.set(3, 0, 0);
  simulate(body, 0.3);
  assert.ok(body.spin.z < -1, `spins ${body.spin.z}`);
  simulate(body, 3);
  assert.ok(body.position.x > 2 && body.position.y < -1);
});

test("a moving pet pushes a ball away and never stays inside it", () => {
  const body = ball(0.9, 0.2);
  const solids = [{ center: vector(0, 0.5), velocity: vector(2, 0, 0), radius: 0.8 }];
  simulate(body, 0.1, { ...world, solids });
  assert.ok(body.velocity.x > 0);
  assert.ok(body.position.distanceTo(solids[0].center) >= 0.99);
});

test("things move the same on slow and fast screens", () => {
  const end = (fps: number) => {
    const spring = new Spring(70, 6.5);
    const run = fixedSteps();
    for (let i = 0; i < fps; i++) run(1 / fps, (dt) => spring.step(dt, vector(1)));
    return spring.value.x;
  };
  assert.ok(Math.abs(end(30) - end(120)) < 0.02);
});

test("automatic graphics step down when drawing is slow, and stay when it is fast", () => {
  const run = (picker: QualityPicker, ms: number) => {
    for (let i = 0; i < 100; i++) picker.next(picker.measuring ? ms : null);
    return picker.level;
  };
  assert.equal(run(new QualityPicker("auto", 3), 60), 0);
  assert.equal(run(new QualityPicker("auto", 3), 5), 3);
  assert.equal(run(new QualityPicker(2, 3), 60), 2);
  // Busy for a moment, then free again.
  const recovering = new QualityPicker("auto", 2);
  assert.equal(run(recovering, 60), 0);
  for (let i = 0; i < 40; i++) run(recovering, 5);
  assert.equal(recovering.level, 2);
});

test("surface textures repeat without a seam, and flat surfaces stay flat", () => {
  const noise = tilingNoise("test");
  for (const v of [0.1, 0.37, 0.9]) assert.ok(Math.abs(tilingFbm(noise, 0, v, 8) - tilingFbm(noise, 1, v, 8)) < 1e-9);
  const { normalMap, aoMap } = surfaceMaps(() => 0.5, { size: 16, depth: 5, roughness: [0, 1] });
  assert.deepEqual([...normalMap.image.data!.slice(0, 4)], [127, 127, 255, 255]);
  assert.equal(aoMap.image.data![0], 255);
});
