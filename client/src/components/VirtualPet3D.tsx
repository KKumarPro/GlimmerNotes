import { useEffect, useRef } from "react";
import * as THREE from "three";
import { Heart } from "lucide-react";
import { paletteFor, seededRandom } from "@shared/pets";
import { createEngine } from "@/graphics/engine";
import { useThreeScene } from "@/hooks/use-three-scene";
import { createEgg } from "./pet/egg";
import { createNuvari, type PetLooks, type PetState } from "./pet/nuvari";
import { petSky } from "./pet/world";

interface VirtualPet3DProps extends PetLooks {
  name: string;
  happiness: number;
  energy: number;
  action: PetState["action"];
  /** How far the egg is, from 0 to 1. Empty once the pet is out. */
  egg: number | null;
  onPetClick: () => void;
}

/** What must stay in view around the pet, in the scene's units. */
const VIEW = { width: 5.3, height: 5.35, distance: 9 };

/** Give it a `key` that changes with the looks: those are only read once. */
export function VirtualPet3D({ name, id, stage, shared, happiness, energy, action, egg, onPetClick }: VirtualPet3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const look = useRef({ x: 0, y: 0 });
  const state = useRef<PetState>({ happiness, energy, action, look: look.current });
  state.current = { happiness, energy, action, look: look.current };

  // It looks at the pointer, wherever that is on the page.
  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const box = containerRef.current?.getBoundingClientRect();
      if (!box) return;
      const limit = (value: number) => Math.max(-1, Math.min(1, value));
      look.current.x = limit((event.clientX - box.left - box.width / 2) / 400);
      look.current.y = limit(-(event.clientY - box.top - box.height / 2) / 400);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  const supported = useThreeScene(containerRef, ({ scene, camera, renderer }) => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const palette = paletteFor(id);
    const engine = createEngine({ scene, camera, renderer }, {
      sky: petSky(palette, seededRandom(`${id}-sky`)()),
      skyLight: 1.6,
      grade: {
        shadows: new THREE.Color("#0b0626").multiplyScalar(0.35), highlights: new THREE.Color("#fff1e2"),
        saturation: 1.12, contrast: 0.22,
      },
      calm,
    }, (sky) => egg === null
      ? createNuvari(scene, sky, { id, stage, shared }, calm)
      : createEgg(scene, sky, { id, progress: egg }, calm));
    let last: number | null = null;
    const eye = { x: 0, y: 0 };

    return {
      resize(width, height) {
        // Wide or tall, the whole pet fits.
        const view = Math.max(VIEW.height, VIEW.width / camera.aspect);
        camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(view / 2 / VIEW.distance));
        camera.updateProjectionMatrix();
        engine.resize(width, height);
      },
      frame(timeMs) {
        const delta = last === null ? 0 : (timeMs - last) / 1000;
        last = timeMs;
        const speed = engine.content.update(delta, state.current);
        // The camera drifts with the pointer, which shows how deep the scene is.
        const follow = calm ? 0 : 1 - Math.exp(-delta * 2.5);
        eye.x += (look.current.x * 0.7 - eye.x) * follow;
        eye.y += (look.current.y * 0.3 - eye.y) * follow;
        camera.position.set(eye.x, 0.85 + eye.y, VIEW.distance);
        camera.lookAt(0, 0.05, 0);
        engine.render(delta, speed);
      },
      dispose: engine.dispose,
    };
  });

  return (
    <button
      type="button"
      onClick={onPetClick}
      aria-label={egg === null ? `Play with ${name}` : "Your egg"}
      className="block w-full rounded-2xl cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      data-testid="virtual-pet-3d"
    >
      <span
        ref={containerRef}
        className="block w-full h-[22rem] sm:h-[30rem] viewport overflow-hidden"
        style={{ background: "radial-gradient(ellipse at 50% 40%, #35206f 0%, #1c1145 45%, #0e0926 100%)" }}
      >
        {!supported && (
          <span className="h-full flex flex-col items-center justify-center text-muted-foreground">
            <Heart className="w-16 h-16 mb-4 text-accent" />
            Your browser can't show {egg === null ? name : "your egg"} in 3D
          </span>
        )}
      </span>
    </button>
  );
}
