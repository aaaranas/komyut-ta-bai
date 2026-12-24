import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** Joins a group's meshes into one per material, so a phone draws dozens of parts in a few calls. */
export function mergeByMaterial(group: THREE.Object3D): void {
  group.updateMatrixWorld(true);
  const toLocal = group.matrixWorld.clone().invert();
  const parts = new Map<THREE.Material, { geometries: THREE.BufferGeometry[]; meshes: THREE.Mesh[] }>();
  group.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    const source = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    for (const name of Object.keys(source.attributes)) if (!["position", "normal", "uv"].includes(name)) source.deleteAttribute(name);
    source.clearGroups();
    source.applyMatrix4(toLocal.clone().multiply(mesh.matrixWorld));
    const entry = parts.get(mesh.material) ?? { geometries: [], meshes: [] };
    entry.geometries.push(source);
    entry.meshes.push(mesh);
    parts.set(mesh.material, entry);
  });
  for (const [material, { geometries, meshes }] of parts) {
    const merged = new THREE.Mesh(mergeGeometries(geometries), material);
    merged.castShadow = meshes.some((mesh) => mesh.castShadow);
    merged.receiveShadow = meshes.some((mesh) => mesh.receiveShadow);
    for (const mesh of meshes) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    group.add(merged);
  }
}
