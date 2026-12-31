import type * as THREE from "three";
import type { createFire } from "../scene/fire";
import { LIGHT_MAPS, loadLight } from "../scene/light";
import { MODELS } from "../scene/models/list";
import { loadModels } from "../scene/models/load";

/**
 * Fetches the models and their baked light, filling the loading screen's bar, and
 * gets the room ready to draw. Returns the light, or null if anything is missing.
 */
export async function loadRoom(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  fire: ReturnType<typeof createFire>,
) {
  const progress = document.querySelector<HTMLProgressElement>("#progress")!;
  let done = 0;
  progress.value = 0;
  const step = () => (progress.value = ++done / (MODELS.length + LIGHT_MAPS));
  const [complete, light] = await Promise.all([
    loadModels(scene, renderer.capabilities.getMaxAnisotropy(), fire, step),
    loadLight(step).catch((error) => void console.warn("Could not load the baked light", error)),
  ]);
  if (!complete || !light) return null;
  light.apply(scene);
  // Builds the shaders now, so that the room does not stutter as it appears.
  await renderer.compileAsync(scene, camera).catch(console.warn);
  return light;
}
