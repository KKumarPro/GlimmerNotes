import { useEffect, useRef, useState, type RefObject } from "react";
import * as THREE from "three";

export interface Stage {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
}

export interface SceneLoop {
  /** Moves the scene and draws it. */
  frame: (timeMs: number) => void;
  resize?: (width: number, height: number) => void;
  dispose?: () => void;
}

function disposeObject(object: THREE.Object3D) {
  object.traverse((child) => {
    const { geometry, material } = child as THREE.Mesh;
    geometry?.dispose();
    (Array.isArray(material) ? material : [material]).forEach((m) => {
      if (!m) return;
      Object.values(m).forEach((value) => { if (value instanceof THREE.Texture) value.dispose(); });
      m.dispose();
    });
    // Lights, mirrors and instanced meshes hold memory of their own.
    if ("dispose" in child && typeof child.dispose === "function") child.dispose();
  });
}

export function clearGroup(group: THREE.Group) {
  disposeObject(group);
  group.clear();
}

/**
 * Runs a Three.js scene inside `containerRef` and frees it on unmount.
 * `setup` runs once and returns what to do on every frame.
 */
export function useThreeScene(
  containerRef: RefObject<HTMLElement>,
  setup: (stage: Stage) => SceneLoop,
) {
  const [supported, setSupported] = useState(true);
  const setupRef = useRef(setup);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, powerPreference: "high-performance" });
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
      loop.resize?.(clientWidth, clientHeight);
    };
    const loop = setupRef.current({ scene, camera, renderer });
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    renderer.setAnimationLoop(loop.frame);

    return () => {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      loop.dispose?.();
      disposeObject(scene);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [containerRef]);

  return supported;
}
