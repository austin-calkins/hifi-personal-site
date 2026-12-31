import * as THREE from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { assetUrl } from "../assets";
import type { createFire } from "../fire";
import { MODELS } from "./list";

/**
 * Resolves to true once every model is in the scene, or false if any is missing.
 * `onSettled` is called as each one loads or fails.
 */
export async function loadModels(
  scene: THREE.Scene,
  anisotropy: number,
  fire: ReturnType<typeof createFire>,
  onSettled: () => void,
): Promise<boolean> {
  // The built site's models are compressed. See tools/compress-models.js.
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const loaded = await Promise.all(
    MODELS.map(async ({ name, dress }) => {
      try {
        const gltf = await loader.loadAsync(assetUrl(`models/${name}.glb`));
        let group = scene.getObjectByName(name);
        if (!group) {
          group = new THREE.Group();
          group.name = name;
          scene.add(group);
        }
        // Unlit materials have their colors painted in Blender, to be shown as they are.
        gltf.scene.traverse((o) => {
          if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshBasicMaterial) o.material.toneMapped = false;
        });
        dress?.(gltf.scene, { anisotropy, fire });
        // The model is exported in the group's own coordinates.
        group.clear();
        group.add(gltf.scene);
        return true;
      } catch (error) {
        console.warn(`Could not load model "${name}"`, error);
        return false;
      } finally {
        onSettled();
      }
    }),
  );
  return loaded.every(Boolean);
}
