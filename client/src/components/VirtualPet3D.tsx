import { useRef } from "react";
import * as THREE from "three";
import { motion } from "framer-motion";
import { Heart } from "lucide-react";
import { useThreeScene } from "@/hooks/use-three-scene";

interface VirtualPet3DProps {
  name: string;
  happiness: number;
  onPetClick: () => void;
}

function createPet() {
  const pet = new THREE.Group();

  const bodyMaterial = new THREE.MeshPhongMaterial({ transparent: true, opacity: 0.95, shininess: 60 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 32), bodyMaterial);
  body.castShadow = true;
  pet.add(body);

  const eyeMaterial = new THREE.MeshPhongMaterial({ color: 0x1e1b4b, shininess: 120 });
  [-0.35, 0.35].forEach((x) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 16), eyeMaterial);
    eye.position.set(x, 0.2, 0.9);
    pet.add(eye);
  });

  const wingMaterial = new THREE.MeshPhongMaterial({
    color: new THREE.Color().setHSL(0.9, 0.6, 0.8),
    transparent: true,
    opacity: 0.6,
    side: THREE.DoubleSide,
  });
  const [leftWing, rightWing] = [-1, 1].map((side) => {
    const wing = new THREE.Mesh(new THREE.CircleGeometry(0.6, 24), wingMaterial);
    wing.scale.set(1.3, 0.8, 1);
    wing.position.set(side * 1.3, 0.25, -0.1);
    pet.add(wing);
    return wing;
  });

  const sparkleGeometry = new THREE.BufferGeometry();
  const positions = Float32Array.from({ length: 150 }, () => (Math.random() - 0.5) * 6);
  sparkleGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const sparkles = new THREE.Points(sparkleGeometry, new THREE.PointsMaterial({
    color: 0xffffff, size: 0.06, transparent: true, opacity: 0.8,
  }));

  return { pet, bodyMaterial, leftWing, rightWing, sparkles };
}

export function VirtualPet3D({ name, happiness, onPetClick }: VirtualPet3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const happinessRef = useRef(happiness);
  happinessRef.current = happiness;

  const supported = useThreeScene(containerRef, ({ scene, camera, renderer }) => {
    camera.position.set(0, 0.8, 7);
    camera.lookAt(0, -0.4, 0);
    renderer.shadowMap.enabled = true;

    scene.add(new THREE.AmbientLight(0xffffff, 1.2));
    const light = new THREE.DirectionalLight(0xffffff, 2);
    light.position.set(3, 8, 5);
    light.castShadow = true;
    scene.add(light);

    const platform = new THREE.Mesh(
      new THREE.CylinderGeometry(2, 2, 0.2, 48),
      new THREE.MeshPhongMaterial({ color: new THREE.Color().setHSL(0.72, 0.4, 0.45), transparent: true, opacity: 0.8 }),
    );
    platform.position.y = -2;
    platform.receiveShadow = true;

    const { pet, bodyMaterial, leftWing, rightWing, sparkles } = createPet();
    scene.add(platform, pet, sparkles);

    return (timeMs) => {
      const time = timeMs * 0.001;
      pet.position.y = Math.sin(time) * 0.3;
      pet.rotation.y = Math.sin(time * 0.6) * 0.5;
      const flap = Math.sin(time * 8) * 0.2;
      leftWing.rotation.z = -0.3 - flap;
      rightWing.rotation.z = 0.3 + flap;
      sparkles.rotation.y = time * 0.3;
      // From a calm blue when sad to a warm pink when happy.
      const mood = happinessRef.current / 100;
      bodyMaterial.color.setHSL(0.62 + mood * 0.28, 0.7, 0.6 + mood * 0.1);
    };
  });

  return (
    <motion.button
      type="button"
      onClick={onPetClick}
      aria-label={`Play with ${name}`}
      className="block w-full rounded-xl cursor-pointer"
      whileHover={{ scale: 1.02 }}
      data-testid="virtual-pet-3d"
    >
      <div
        ref={containerRef}
        className="w-full h-80 rounded-xl overflow-hidden bg-gradient-to-br from-primary/20 to-accent/20"
      >
        {!supported && (
          <span className="h-full flex flex-col items-center justify-center text-muted-foreground">
            <Heart className="w-16 h-16 mb-4 text-accent" />
            Your browser can't show {name} in 3D
          </span>
        )}
      </div>
    </motion.button>
  );
}
