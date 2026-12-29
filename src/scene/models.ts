import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

/**
 * Names of finished Blender models. Adding "mug" here loads public/models/mug.glb
 * in place of the placeholder group called "mug".
 */
const MODELS: string[] = ["mug", "keyboard", "mouse", "pc_tower", "desk", "monitor_left", "monitor_right"];

export function loadModels(scene: THREE.Scene): void {
  const loader = new GLTFLoader();
  for (const name of MODELS) {
    loader.load(
      `${import.meta.env.BASE_URL}models/${name}.glb`,
      (gltf) => {
        const placeholder = scene.getObjectByName(name);
        if (!placeholder) return console.warn(`No placeholder called "${name}"`);
        gltf.scene.traverse((o) => { o.castShadow = o.receiveShadow = true; });
        // The model is exported in the placeholder's own coordinates.
        placeholder.clear();
        placeholder.add(gltf.scene);
      },
      undefined,
      (error) => console.warn(`Could not load model "${name}"`, error),
    );
  }
}
