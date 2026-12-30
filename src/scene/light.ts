import * as THREE from "three";

// The room's light, baked by blender/bake.py. GROUPS and RANGE match that script.
const GROUPS: Record<string, string[]> = {
  room: ["cabin"],
  things: ["desk", "monitor_left", "monitor_right", "pc_tower", "keyboard", "mouse", "mug", "server_rack"],
};
/** The brightest light a map can hold. */
const RANGE = 4;
/** A map holds light as Blender bakes it, which is π times less than Three.js takes. */
const SCALE = RANGE * Math.PI;

/**
 * Loads the light maps: one of the moon and lamp for each group of models, and
 * one of the fire, which is kept apart so that it can flicker.
 */
export async function loadLight() {
  const loader = new THREE.TextureLoader();
  const load = async (name: string) => {
    const map = await loader.loadAsync(`${import.meta.env.BASE_URL}lightmaps/${name}.webp`);
    map.colorSpace = THREE.SRGBColorSpace;
    map.flipY = false; // the way round that glTF's UVs expect
    map.channel = 1; // the model's second set of UVs
    // Smaller copies would mix neighbouring islands together.
    map.generateMipmaps = false;
    map.minFilter = THREE.LinearFilter;
    return map;
  };
  const maps = await Promise.all(Object.keys(GROUPS).map(async (group) => ({
    group,
    steady: await load(`${group}_steady`),
    fire: await load(`${group}_fire`),
  })));

  const fireLevel = { value: SCALE };

  function light(material: THREE.MeshStandardMaterial, steady: THREE.Texture, fire: THREE.Texture) {
    material.lightMap = steady;
    material.lightMapIntensity = SCALE;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.fireMap = { value: fire };
      shader.uniforms.fireLevel = fireLevel;
      shader.fragmentShader = "uniform sampler2D fireMap;\nuniform float fireLevel;\n" +
        shader.fragmentShader.replace(
          "#include <lights_fragment_maps>",
          "#include <lights_fragment_maps>\nirradiance += texture2D(fireMap, vLightMapUv).rgb * fireLevel;",
        );
    };
    material.needsUpdate = true;
  }

  return {
    /** Lights the loaded models. The live lights must go at the same time. */
    apply(scene: THREE.Scene) {
      for (const { group, steady, fire } of maps)
        for (const name of GROUPS[group])
          scene.getObjectByName(name)!.traverse((o) => {
            // The fire's logs and the screens have materials of their own.
            if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial && o.geometry.hasAttribute("uv1"))
              light(o.material, steady, fire);
          });
    },
    /** Brightens or dims the fire's light. 1 is its usual brightness. */
    flicker(amount: number) {
      fireLevel.value = SCALE * amount;
    },
  };
}
