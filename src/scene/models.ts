import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { createFire } from "./fire";
import { dressTerrain } from "./outdoors";

/**
 * Names of finished Blender models. Adding "mug" here loads public/models/mug.glb
 * in place of the placeholder group called "mug".
 */
const MODELS: string[] = ["mug", "keyboard", "mouse", "pc_tower", "desk", "monitor_left", "monitor_right", "cabin", "terrain", "server_rack"];

export function loadModels(scene: THREE.Scene, anisotropy: number, fire: ReturnType<typeof createFire>): void {
  const loader = new GLTFLoader();
  for (const name of MODELS) {
    loader.load(
      `${import.meta.env.BASE_URL}models/${name}.glb`,
      (gltf) => {
        const placeholder = scene.getObjectByName(name);
        if (!placeholder) return console.warn(`No placeholder called "${name}"`);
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
      },
      undefined,
      (error) => console.warn(`Could not load model "${name}"`, error),
    );
  }
}
