import * as THREE from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { assetUrl } from "./assets";
import type { createFire } from "./fire";
import { dressTerrain } from "./outdoors";

/**
 * The Blender models. "mug" loads public/models/mug.glb into the empty group
 * called "mug".
 */
export const MODELS: string[] = [
  "mug",
  "keyboard",
  "mouse",
  "pc_tower",
  "desk",
  "monitor_left",
  "monitor_right",
  "cabin",
  "terrain",
  "server_rack",
];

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
    MODELS.map(async (name) => {
      try {
        const gltf = await loader.loadAsync(assetUrl(`models/${name}.glb`));
        const group = scene.getObjectByName(name);
        if (!group) {
          console.warn(`No group called "${name}"`);
          return false;
        }
        // Unlit materials have their colors painted in Blender, to be shown as they are.
        gltf.scene.traverse((o) => {
          if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshBasicMaterial) o.material.toneMapped = false;
        });
        // The view outside is painted and instanced, so it has materials of its own.
        if (name === "terrain") dressTerrain(gltf.scene, anisotropy);
        // The fire is animated in code. It goes in with the fireplace, in place of
        // the model's solid flames.
        if (name === "cabin") {
          gltf.scene.getObjectByName("flames")?.removeFromParent();
          const logs = gltf.scene.getObjectByName("fire_logs");
          if (logs instanceof THREE.Mesh) logs.material = fire.logMaterial;
          gltf.scene.add(fire.group);
        }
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
