import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import type { createFire } from "./fire";
import { dressTerrain } from "./outdoors";

/**
 * Names of finished Blender models. Adding "mug" here loads public/models/mug.glb
 * in place of the placeholder group called "mug".
 */
export const MODELS: string[] = ["mug", "keyboard", "mouse", "pc_tower", "desk", "monitor_left", "monitor_right", "cabin", "terrain", "server_rack"];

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
  const loaded = await Promise.all(MODELS.map(async (name) => {
    try {
      const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}models/${name}.glb`);
      const placeholder = scene.getObjectByName(name);
      if (!placeholder) {
        console.warn(`No placeholder called "${name}"`);
        return false;
      }
      gltf.scene.traverse((o) => {
        o.receiveShadow = true;
        // Unlit materials have their colors painted in Blender, to be shown as they are.
        if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshBasicMaterial) {
          o.material.toneMapped = false;
          o.material.fog = false;
        }
        // A custom property set in Blender, for things that glow. Objects with
        // several materials load as a group, so look at the parent too.
        o.castShadow = !(o.userData.noShadow || o.parent?.userData.noShadow);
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
      // The model is exported in the placeholder's own coordinates.
      placeholder.clear();
      placeholder.add(gltf.scene);
      return true;
    } catch (error) {
      console.warn(`Could not load model "${name}"`, error);
      return false;
    } finally {
      onSettled();
    }
  }));
  return loaded.every(Boolean);
}
