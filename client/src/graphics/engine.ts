import * as THREE from "three";
import type { Stage } from "@/hooks/use-three-scene";
import { createEffects, type Grade } from "./effects";
import { graphicsChoice, onGraphicsChoice, QUALITIES, QualityPicker, type Quality } from "./quality";
import { createSky, type SkyLook, type SkyMaps } from "./sky";

interface EngineOptions {
  sky: SkyLook;
  grade: Grade;
  /** How strongly the sky lights the scene. */
  skyLight: number;
  /** For people who ask for less motion. */
  calm: boolean;
}

/**
 * Sky, camera effects and automatic quality for one 3D scene.
 * `build` fills the scene once the sky exists.
 */
export function createEngine<Content extends { configure: (quality: Quality) => void }>(
  { scene, camera, renderer }: Stage, options: EngineOptions, build: (sky: SkyMaps) => Content,
) {
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // Phones have fast screens but less memory, so they start lower.
  const small = Math.min(window.innerWidth, window.innerHeight) < 600 || navigator.maxTouchPoints > 1;
  const sky = createSky(renderer, options.sky, small ? 768 : 1024);
  scene.add(sky.dome);
  scene.environment = sky.environment;
  scene.environmentIntensity = options.skyLight;

  const content = build(sky.maps);
  const effects = createEffects(renderer, options.grade);
  const gl = renderer.getContext();
  const pixel = new Uint8Array(4);
  const sun = new THREE.Vector3();
  const sunOnPicture = new THREE.Vector2();
  let picker = new QualityPicker(graphicsChoice(), small ? 2 : 3);
  let time = 0;

  const apply = () => {
    const quality = QUALITIES[picker.level];
    renderer.shadowMap.enabled = quality.shadows;
    effects.configure({ ...quality, motionBlur: quality.motionBlur && !options.calm });
    content.configure(quality);
    renderer.domElement.dataset.quality = quality.name;
  };
  apply();
  const stopListening = onGraphicsChoice(() => {
    picker = new QualityPicker(graphicsChoice(), small ? 2 : 3);
    apply();
  });

  return {
    content,

    resize(width: number, height: number) {
      const ratio = renderer.getPixelRatio();
      effects.setSize(width * ratio, height * ratio);
    },

    render(delta: number, blur: number) {
      time += delta;
      const started = picker.measuring ? performance.now() : null;
      camera.updateMatrixWorld();
      sun.copy(options.sky.sun).normalize().multiplyScalar(50).add(camera.position).project(camera);
      const inFront = sun.z < 1 && Math.abs(sun.x) < 1.6 && Math.abs(sun.y) < 1.6;
      sunOnPicture.set(sun.x / 2 + 0.5, sun.y / 2 + 0.5);
      effects.render(scene, camera, time, delta, inFront ? sunOnPicture : null, blur);
      // Reading one pixel makes the graphics chip finish, so the time is real.
      if (started !== null) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      if (picker.next(started === null ? null : performance.now() - started)) apply();
    },

    dispose() {
      stopListening();
      effects.dispose();
      sky.dispose();
    },
  };
}
