import * as THREE from "three";

export const GRAVITY = 9.8;
const STEP = 1 / 120;

/** Runs `step` 120 times a second, so things move the same on fast and slow screens. */
export function fixedSteps() {
  let left = 0;
  return (delta: number, step: (dt: number) => void) => {
    left = Math.min(left + delta, 0.1);
    while (left >= STEP) {
      step(STEP);
      left -= STEP;
    }
  };
}

/** A weight on a spring: it is pulled to `target`, overshoots and settles. */
export class Spring {
  readonly value = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  private readonly force = new THREE.Vector3();

  constructor(private readonly stiffness: number, private readonly damping: number) {}

  /** `push` is an extra acceleration, such as the opposite of how the body speeds up. */
  step(dt: number, target: THREE.Vector3, push?: THREE.Vector3) {
    this.force.copy(target).sub(this.value).multiplyScalar(this.stiffness).addScaledVector(this.velocity, -this.damping);
    if (push) this.force.add(push);
    this.velocity.addScaledVector(this.force, dt);
    this.value.addScaledVector(this.velocity, dt);
  }
}

export interface Ball {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  /** Direction of the turning axis, times radians a second. */
  spin: THREE.Vector3;
  radius: number;
}

export interface World {
  /** A round floor: its height and radius. Beyond the edge, things fall. */
  floor: number;
  floorRadius: number;
  /** How much speed a bounce keeps, from 0 to 1. */
  bounce: number;
  solids: { center: THREE.Vector3; velocity: THREE.Vector3; radius: number }[];
}

const normal = new THREE.Vector3();
const slide = new THREE.Vector3();

function hit(ball: Ball, moving: THREE.Vector3 | null, bounce: number) {
  if (moving) ball.velocity.sub(moving);
  const into = ball.velocity.dot(normal);
  if (into < 0) {
    // Slow touches don't bounce, or a ball would tremble forever.
    ball.velocity.addScaledVector(normal, -into * (1 + (into < -0.4 ? bounce : 0)));
  }
  if (moving) ball.velocity.add(moving);
}

/** Moves a ball by gravity and lets it bounce, roll and fall off the edge. */
export function stepBall(ball: Ball, world: World, dt: number) {
  ball.velocity.y -= GRAVITY * dt;
  ball.position.addScaledVector(ball.velocity, dt);

  for (const solid of world.solids) {
    normal.copy(ball.position).sub(solid.center);
    const gap = normal.length() - ball.radius - solid.radius;
    if (gap >= 0) continue;
    normal.normalize();
    ball.position.addScaledVector(normal, -gap);
    hit(ball, solid.velocity, world.bounce);
  }

  const overFloor = Math.hypot(ball.position.x, ball.position.z) < world.floorRadius;
  const depth = world.floor + ball.radius - ball.position.y;
  if (overFloor && depth > 0 && depth < ball.radius * 2) {
    ball.position.y += depth;
    normal.set(0, 1, 0);
    hit(ball, null, world.bounce);
    // Friction turns sliding into rolling, and rolling slowly stops.
    slide.set(ball.spin.z, 0, -ball.spin.x).multiplyScalar(ball.radius).add(ball.velocity).setY(0);
    const grip = Math.min(1, dt * 12);
    ball.velocity.addScaledVector(slide, -grip * 0.29);
    ball.spin.x += (slide.z / ball.radius) * grip * 0.71;
    ball.spin.z -= (slide.x / ball.radius) * grip * 0.71;
    ball.velocity.x *= 1 - dt * 0.35;
    ball.velocity.z *= 1 - dt * 0.35;
  }
}
