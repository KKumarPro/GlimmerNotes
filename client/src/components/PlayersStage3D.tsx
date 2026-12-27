import { useRef } from "react";
import * as THREE from "three";
import type { GameView } from "@shared/games";
import { paletteFor } from "@shared/pets";
import { createEngine } from "@/graphics/engine";
import { createMotes } from "@/graphics/motes";
import { fixedSteps, GRAVITY } from "@/graphics/physics";
import type { Quality } from "@/graphics/quality";
import type { SkyLook, SkyMaps } from "@/graphics/sky";
import { createWater } from "@/graphics/water";
import { useThreeScene } from "@/hooks/use-three-scene";
import { createExplorer, type Pose } from "./players/explorer";

export const PLAYERS_SKY: SkyLook = {
  deep: "#070720", cloud: "#5a35c8", glow: "#ff7ac8", star: "#ffe0bd",
  sun: new THREE.Vector3(0.03, 0.13, -1), planet: new THREE.Vector3(-0.42, 0.17, -1), seed: 0.37,
};

const CONFETTI = 160;

export interface PlayersState { mine: Pose; theirs: Pose }

/** Two explorers on a shallow lake between the stars, one for each player. */
export function createPlayers(scene: THREE.Scene, sky: SkyMaps, myId: string, theirId: string, calm: boolean) {
  const [mine, theirs] = [paletteFor(myId), paletteFor(theirId)];
  // Friends with the same colours still have to look different.
  const colors = [mine.middle, mine.name === theirs.name ? theirs.accent : theirs.middle];
  const players = colors.map((color, i) => {
    const player = createExplorer(color, i ? "#ffb765" : "#b9a2ff");
    const place = new THREE.Group();
    place.position.x = i ? 0.95 : -0.95;
    place.rotation.y = i ? -0.62 : 0.62;
    place.add(player.object);
    scene.add(place);
    return { ...player, place };
  });

  const water = createWater({
    height: 0.015, radius: 60, tint: "#0a0a2c", sun: PLAYERS_SKY.sun, sunColor: PLAYERS_SKY.star, sky, waves: 0.45,
  });
  water.object.renderOrder = -1;
  scene.add(water.object);
  const motes = createMotes({
    count: 420, box: new THREE.Vector3(9, 3.4, 6), center: new THREE.Vector3(0, 1.6, -0.6),
    colors: ["#ffd6b0", colors[0], colors[1]], size: 0.022, rise: 0.05,
  });
  water.hideInMirror(motes.object);
  scene.add(motes.object);

  scene.add(new THREE.HemisphereLight("#cdd0ff", "#3b2f80", 0.9));
  const sun = new THREE.DirectionalLight("#ffd9b0", 5.5);
  sun.position.set(0.8, 4.2, -5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 2, far: 11 });
  sun.shadow.radius = 4;
  sun.shadow.normalBias = 0.012;
  const front = new THREE.DirectionalLight("#f4eeff", 2.4);
  front.position.set(-2.5, 3, 5);
  scene.add(sun, front);

  // Paper that falls slowly, turns in the air and lands on the water.
  const confetti = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.035, 0.022),
    new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.35, metalness: 0.4 }), CONFETTI);
  confetti.frustumCulled = false;
  confetti.visible = false;
  const pieces = Array.from({ length: CONFETTI }, (_, i) => {
    confetti.setColorAt(i, new THREE.Color([colors[0], colors[1], "#ffd76b", "#ffffff"][i % 4]));
    return { at: new THREE.Vector3(), velocity: new THREE.Vector3(), turn: new THREE.Euler(), spin: new THREE.Vector3() };
  });
  scene.add(confetti);
  const celebrate = (x: number) => {
    confetti.visible = true;
    for (const { at, velocity, turn, spin } of pieces) {
      const angle = Math.random() * Math.PI * 2;
      const out = Math.random() * 1.6;
      at.set(x, 1.5, 0.1);
      velocity.set(Math.cos(angle) * out, 3.2 + Math.random() * 3, Math.sin(angle) * out);
      turn.set(Math.random() * 6, Math.random() * 6, 0);
      spin.set(Math.random() * 14 - 7, Math.random() * 14 - 7, Math.random() * 6 - 3);
    }
  };
  const run = fixedSteps();
  const dummy = new THREE.Object3D();
  const motion = calm ? 0.2 : 1;
  let time = 0;
  let celebrated = false;
  let nextRipple = 1;

  return {
    configure(quality: Quality) {
      water.configure(quality.mirror);
      motes.configure(quality.particles);
    },

    /** Moves everything, and returns how fast it goes, from 0 to 1. */
    update(delta: number, state: PlayersState) {
      const dt = Math.min(delta, 0.05);
      time += dt;
      const poses = [state.mine, state.theirs];
      players.forEach((player, i) => player.pose(poses[i], time, dt, motion));
      const winner = poses.indexOf("won");
      if (winner >= 0 && !celebrated && !calm) celebrate(players[winner].place.position.x);
      celebrated = winner >= 0;

      if (time > nextRipple) {
        nextRipple = time + (winner >= 0 ? 0.9 : 2.6) / 2;
        const { position } = players[winner >= 0 ? winner : Math.random() < 0.5 ? 0 : 1].place;
        if (!calm) water.ripple(position.x, position.z);
      }
      if (confetti.visible) {
        run(dt, (step) => {
          for (const { at, velocity, turn, spin } of pieces) {
            if (at.y <= 0.02) continue;
            velocity.y -= GRAVITY * step;
            // Air slows paper down until it falls at an even speed.
            velocity.multiplyScalar(1 - step * (velocity.y > 0 ? 1.6 : 10));
            at.addScaledVector(velocity, step);
            at.x += Math.sin(turn.x) * step * 0.25;
            turn.set(turn.x + spin.x * step, turn.y + spin.y * step, turn.z + spin.z * step);
            if (at.y <= 0.02) { at.y = 0.02; turn.set(-Math.PI / 2, 0, turn.z); }
          }
        });
        pieces.forEach(({ at, turn }, i) => {
          dummy.position.copy(at);
          dummy.rotation.copy(turn);
          dummy.updateMatrix();
          confetti.setMatrixAt(i, dummy.matrix);
        });
        confetti.instanceMatrix.needsUpdate = true;
      }
      water.update(dt);
      motes.update(dt);
      return winner >= 0 ? 0.35 * motion : 0;
    },
  };
}

export const PLAYERS_GRADE = {
  shadows: new THREE.Color("#0a0a2a").multiplyScalar(0.3), highlights: new THREE.Color("#fff0df"), saturation: 1.08, contrast: 0.25,
};

export function posesFor(game: GameView): PlayersState {
  if (game.result === "together") return { mine: "won", theirs: "won" };
  if (game.result === "draw") return { mine: "draw", theirs: "draw" };
  if (game.result) return game.result === "won" ? { mine: "won", theirs: "lost" } : { mine: "lost", theirs: "won" };
  return game.myTurn ? { mine: "turn", theirs: "wait" } : { mine: "wait", theirs: "turn" };
}

/** Give it a `key` that changes with the opponent: the players are only read once. */
export function PlayersStage3D({ game, myId }: { game: GameView; myId: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const state = useRef(posesFor(game));
  state.current = posesFor(game);

  const supported = useThreeScene(containerRef, ({ scene, camera, renderer }) => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const engine = createEngine({ scene, camera, renderer }, { sky: PLAYERS_SKY, skyLight: 1.5, grade: PLAYERS_GRADE, calm },
      (sky) => createPlayers(scene, sky, myId, game.opponent.id, calm));
    let last: number | null = null;
    let time = 0;

    return {
      resize(width, height) {
        // Both players stay in view, also on a narrow phone.
        const view = Math.max(2.55, 3.3 / camera.aspect);
        camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(view / 2 / 6));
        camera.updateProjectionMatrix();
        engine.resize(width, height);
      },
      frame(timeMs) {
        const delta = last === null ? 0 : (timeMs - last) / 1000;
        last = timeMs;
        time += Math.min(delta, 0.05);
        const speed = engine.content.update(delta, state.current);
        const drift = calm ? 0 : Math.sin(time * 0.17) * 0.55;
        camera.position.set(drift, 1.35, 6);
        camera.lookAt(0, 0.98, 0);
        engine.render(delta, speed);
      },
      dispose: engine.dispose,
    };
  });

  if (!supported) return null;
  return <div ref={containerRef} aria-hidden className="w-full h-64 sm:h-80" data-testid="players-stage-3d" />;
}
