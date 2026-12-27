import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Heart } from "lucide-react";
import { useThreeScene } from "@/hooks/use-three-scene";
import { createNuvari, type PetLooks, type PetState } from "./pet/nuvari";

interface VirtualPet3DProps extends PetLooks {
  name: string;
  happiness: number;
  energy: number;
  action: PetState["action"];
  onPetClick: () => void;
}

/** What must stay in view around the pet, in the scene's units. */
const VIEW = { width: 5.3, height: 5.7, distance: 9 };

/** Give it a `key` that changes with the looks: those are only read once. */
export function VirtualPet3D({ name, id, stage, shared, happiness, energy, action, onPetClick }: VirtualPet3DProps) {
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
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1;
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.35;
    pmrem.dispose();

    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const update = createNuvari(scene, { id, stage, shared }, calm);
    let last: number | null = null;
    let aspect = 0;

    return (timeMs) => {
      if (camera.aspect !== aspect) {
        aspect = camera.aspect;
        // Wide or tall, the whole pet fits.
        const height = Math.max(VIEW.height, VIEW.width / aspect);
        camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(height / 2 / VIEW.distance));
        camera.position.set(0, 0.7, VIEW.distance);
        camera.lookAt(0, 0.15, 0);
        camera.updateProjectionMatrix();
      }
      update(last === null ? 0 : (timeMs - last) / 1000, state.current);
      last = timeMs;
    };
  });

  return (
    <button
      type="button"
      onClick={onPetClick}
      aria-label={`Play with ${name}`}
      className="block w-full rounded-2xl cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      data-testid="virtual-pet-3d"
    >
      <span
        ref={containerRef}
        className="block w-full h-[22rem] sm:h-[28rem] rounded-2xl overflow-hidden"
        style={{ background: "radial-gradient(ellipse at 50% 40%, #35206f 0%, #1c1145 45%, #0e0926 100%)" }}
      >
        {!supported && (
          <span className="h-full flex flex-col items-center justify-center text-muted-foreground">
            <Heart className="w-16 h-16 mb-4 text-accent" />
            Your browser can't show {name} in 3D
          </span>
        )}
      </span>
    </button>
  );
}
