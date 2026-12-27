import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Turns the many small meshes of a model into one mesh per material and joint,
 * which is far quicker to draw. Only the groups in `joints` can move afterwards.
 */
export function fuse(joints: THREE.Object3D[]) {
  const moving = new Set(joints);
  for (const joint of joints) {
    joint.updateWorldMatrix(true, true);
    const toJoint = joint.matrixWorld.clone().invert();
    const parts = new Map<THREE.Material, THREE.Mesh[]>();
    const collect = (object: THREE.Object3D) => {
      for (const child of object.children) {
        if (moving.has(child)) continue;
        if (child instanceof THREE.Mesh) parts.set(child.material, [...(parts.get(child.material) ?? []), child]);
        collect(child);
      }
    };
    collect(joint);

    for (const child of [...joint.children]) if (!moving.has(child)) joint.remove(child);
    for (const [material, meshes] of parts) {
      const geometries = meshes.map((mesh) => {
        const geometry: THREE.BufferGeometry = mesh.geometry.clone().applyMatrix4(toJoint.clone().multiply(mesh.matrixWorld));
        const { count } = geometry.getAttribute("position");
        if (!geometry.index) geometry.setIndex(Array.from({ length: count }, (_, i) => i));
        if (!geometry.hasAttribute("uv")) geometry.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
        return geometry;
      });
      const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
      mesh.castShadow = meshes.some((part) => part.castShadow);
      mesh.receiveShadow = true;
      joint.add(mesh);
      [...geometries, ...meshes.map((part) => part.geometry)].forEach((geometry) => geometry.dispose());
    }
  }
}
