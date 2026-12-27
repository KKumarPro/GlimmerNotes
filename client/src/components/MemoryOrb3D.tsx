import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import type { Memory } from "@shared/schema";
import { createEngine } from "@/graphics/engine";
import { clearGroup, useThreeScene } from "@/hooks/use-three-scene";
import { createUniverse, MEMORY_GRADE, MEMORY_SKY } from "./memory/universe";

interface MemoryOrb3DProps {
  memories: Memory[];
  onStarClick: (memory: Memory) => void;
  /** Someone chose a star that has no memory yet. */
  onFreeStarClick: (place: { x: number; y: number; z: number }) => void;
}

const FREE_LABEL = "This star is waiting for a memory";

export function MemoryOrb3D({ memories, onStarClick, onFreeStarClick }: MemoryOrb3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const universeRef = useRef<ReturnType<typeof createUniverse>>();
  const cameraRef = useRef<THREE.PerspectiveCamera>();
  const pointer = useRef({ x: 0, y: 0 });
  const hoveredId = useRef<string | null>(null);
  const hoveredFree = useRef<number | null>(null);
  const [label, setLabel] = useState<{ title: string; x: number; y: number } | null>(null);

  const supported = useThreeScene(containerRef, ({ scene, camera, renderer }) => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const engine = createEngine({ scene, camera, renderer }, { sky: MEMORY_SKY, skyLight: 1.2, grade: MEMORY_GRADE, calm },
      (sky) => createUniverse(scene, sky, calm));
    cameraRef.current = camera;
    universeRef.current = engine.content;
    let last: number | null = null;
    const eye = { x: 0, y: 0 };

    return {
      resize(width, height) {
        const view = Math.max(50, 62 / camera.aspect);
        camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(view / 2 / 78));
        camera.updateProjectionMatrix();
        engine.resize(width, height);
      },
      frame(timeMs) {
        const delta = last === null ? 0 : (timeMs - last) / 1000;
        last = timeMs;
        engine.content.update(delta, hoveredId.current, hoveredFree.current);
        const follow = calm ? 0 : 1 - Math.exp(-delta * 2);
        eye.x += (pointer.current.x * 7 - eye.x) * follow;
        eye.y += (pointer.current.y * 4 - eye.y) * follow;
        camera.position.set(eye.x, 3 + eye.y, 78);
        camera.lookAt(0, -1.5, 0);
        engine.render(delta, 0);
      },
      dispose: engine.dispose,
    };
  });

  useEffect(() => {
    const universe = universeRef.current;
    if (!universe) return;
    universe.show(memories);
    return () => clearGroup(universe.worlds);
  }, [memories]);

  const starAt = (event: React.MouseEvent) => {
    if (!cameraRef.current || !universeRef.current) return null;
    const rect = event.currentTarget.getBoundingClientRect();
    pointer.current = {
      x: ((event.clientX - rect.left) / rect.width) * 2 - 1,
      y: -((event.clientY - rect.top) / rect.height) * 2 + 1,
    };
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(pointer.current.x, pointer.current.y), cameraRef.current);
    return universeRef.current.find(raycaster);
  };

  return (
    <div className="relative">
      <div
        ref={containerRef}
        className="w-full h-96 sm:h-[30rem] viewport overflow-hidden bg-[#0a0628]"
        onClick={(event) => {
          const star = starAt(event);
          if (!star) return;
          if ("free" in star) onFreeStarClick(universeRef.current!.placeOf(star.free));
          else universeRef.current!.flash(star.memory.id, () => onStarClick(star.memory));
        }}
        onMouseMove={(event) => {
          const star = starAt(event);
          const memory = star && "memory" in star ? star.memory : null;
          const rect = event.currentTarget.getBoundingClientRect();
          event.currentTarget.style.cursor = star ? "pointer" : "default";
          hoveredId.current = memory?.id ?? null;
          hoveredFree.current = star && "free" in star ? star.free : null;
          setLabel(star ? { title: memory?.title ?? FREE_LABEL, x: event.clientX - rect.left, y: event.clientY - rect.top } : null);
        }}
        onMouseLeave={() => {
          hoveredId.current = null;
          hoveredFree.current = null;
          setLabel(null);
        }}
        data-testid="memory-orb-3d"
      >
        {!supported && (
          <p className="h-full flex items-center justify-center text-center text-muted-foreground p-6">
            Your browser can't show the 3D universe, but all your memories are listed below.
          </p>
        )}
      </div>
      {label && (
        <span
          className="absolute z-10 max-w-72 truncate glassmorphism rounded-full px-3 py-1 text-sm text-foreground pointer-events-none -translate-x-1/2 -translate-y-[180%]"
          style={{ left: label.x, top: label.y }}
        >
          {label.title}
        </span>
      )}
    </div>
  );
}
