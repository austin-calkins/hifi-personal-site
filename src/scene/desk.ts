import * as THREE from "three";
import layout from "./layout.json";
import { MODELS } from "./models/list";

/**
 * The monitor screens, and an empty group for each thing on the desk, which its
 * Blender model fills. The screens stay out of the models, because clicking and
 * camera focus depend on them.
 */
export function createDesk(textures: { left: THREE.Texture; right: THREE.Texture }) {
  const group = new THREE.Group();
  const named = (name: string) => {
    const g = new THREE.Group();
    g.name = name;
    return g;
  };
  group.add(...MODELS.filter((m) => m.onDesk).map((m) => named(m.name)));

  const { screen, monitors } = layout;
  function monitor(side: "left" | "right") {
    const s = side === "left" ? -1 : 1;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(screen.width, screen.height),
      new THREE.MeshBasicMaterial({ map: textures[side], toneMapped: false }),
    );
    mesh.position.set(0, screen.y, screen.z);
    const holder = new THREE.Group();
    holder.add(named(`monitor_${side}`), mesh);
    holder.position.set(s * monitors.x, layout.deskTop, monitors.z);
    holder.rotation.y = -s * monitors.turn;
    group.add(holder);
    return mesh;
  }

  return { group, screens: { left: monitor("left"), right: monitor("right") } };
}
