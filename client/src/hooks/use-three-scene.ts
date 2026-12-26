import { useEffect, useRef, useState, type RefObject } from "react";
import * as THREE from "three";

export interface Stage {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
}

function disposeObject(object: THREE.Object3D) {
  object.traverse((child) => {
    const { geometry, material } = child as THREE.Mesh;
    geometry?.dispose();
    (Array.isArray(material) ? material : [material]).forEach((m) => m?.dispose());
  });
}

export function clearGroup(group: THREE.Group) {
  disposeObject(group);
  group.clear();
}

/**
 * Runs a Three.js scene inside `containerRef` and frees it on unmount.
 * `setup` runs once and returns the function that draws each frame's changes.
 */
export function useThreeScene(
  containerRef: RefObject<HTMLDivElement>,
  setup: (stage: Stage) => (timeMs: number) => void,
) {
  const [supported, setSupported] = useState(true);
  const setupRef = useRef(setup);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    } catch {
      setSupported(false);
      return;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    const resize = () => {
      const { clientWidth, clientHeight } = container;
      if (!clientWidth || !clientHeight) return;
      camera.aspect = clientWidth / clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(clientWidth, clientHeight);
    };
    const drawFrame = setupRef.current({ scene, camera, renderer });
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    renderer.setAnimationLoop((time) => {
      drawFrame(time);
      renderer.render(scene, camera);
    });

    return () => {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      disposeObject(scene);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [containerRef]);

  return supported;
}
