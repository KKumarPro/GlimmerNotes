import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { Memory } from "@shared/schema";
import { clearGroup, useThreeScene } from "@/hooks/use-three-scene";

interface MemoryOrb3DProps {
  memories: Memory[];
  onStarClick: (memory: Memory) => void;
}

/** A number from 0 to 1 that is always the same for the same text. */
function hash(text: string): number {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return (value >>> 0) / 4294967296;
}

function createStar(memory: Memory): THREE.Mesh {
  const star = new THREE.Mesh(
    new THREE.SphereGeometry(1.4, 16, 16),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL(hash(memory.id), 0.8, 0.7) }),
  );
  const position = memory.starPosition ?? {
    x: (hash(`${memory.id}x`) - 0.5) * 80,
    y: (hash(`${memory.id}y`) - 0.5) * 80,
    z: (hash(`${memory.id}z`) - 0.5) * 80,
  };
  // Heights are flattened to fit the wide, short canvas.
  star.position.set(position.x, position.y * 0.6, position.z);
  star.userData = { memory, baseY: star.position.y };
  return star;
}

function createBackdrop(): THREE.Points {
  const positions = Float32Array.from({ length: 3000 }, () => (Math.random() - 0.5) * 200);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  return new THREE.Points(geometry, new THREE.PointsMaterial({
    color: 0xffffff, size: 0.5, transparent: true, opacity: 0.6,
  }));
}

export function MemoryOrb3D({ memories, onStarClick }: MemoryOrb3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const starsRef = useRef(new THREE.Group());
  const cameraRef = useRef<THREE.PerspectiveCamera>();

  const supported = useThreeScene(containerRef, ({ scene, camera }) => {
    cameraRef.current = camera;
    const backdrop = createBackdrop();
    scene.add(backdrop, starsRef.current);

    return (time) => {
      backdrop.rotation.set(time * 0.00003, time * 0.00003, 0);
      starsRef.current.children.forEach((star, index) => {
        star.position.y = star.userData.baseY + Math.sin(time * 0.001 + index) * 0.8;
      });
      camera.position.set(Math.cos(time * 0.0001) * 60, 0, Math.sin(time * 0.0001) * 60);
      camera.lookAt(0, 0, 0);
    };
  });

  useEffect(() => {
    const stars = starsRef.current;
    memories.forEach((memory) => stars.add(createStar(memory)));
    return () => clearGroup(stars);
  }, [memories]);

  const starAt = (event: React.MouseEvent): Memory | undefined => {
    if (!cameraRef.current) return undefined;
    const rect = event.currentTarget.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(pointer, cameraRef.current);
    return raycaster.intersectObjects(starsRef.current.children)[0]?.object.userData.memory;
  };

  return (
    <div
      ref={containerRef}
      className="w-full h-96 rounded-xl overflow-hidden bg-gradient-to-br from-purple-900/30 to-blue-900/30"
      onClick={(event) => {
        const memory = starAt(event);
        if (memory) onStarClick(memory);
      }}
      onMouseMove={(event) => {
        event.currentTarget.style.cursor = starAt(event) ? "pointer" : "default";
      }}
      data-testid="memory-orb-3d"
    >
      {!supported && (
        <p className="h-full flex items-center justify-center text-center text-muted-foreground p-6">
          Your browser can't show the 3D universe, but all your memories are listed below.
        </p>
      )}
    </div>
  );
}
