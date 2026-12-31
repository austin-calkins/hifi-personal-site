import * as THREE from "three";
import type { createFire } from "../fire";
import { dressTerrain } from "../outdoors";

/** What a model may need to be set up once loaded. */
export interface Dressing {
  anisotropy: number;
  fire: ReturnType<typeof createFire>;
}

/**
 * A Blender model. Its name is that of its file, public/models/<name>.glb, and of
 * the group it fills. Where nothing else makes that group, an empty one is made
 * at the middle of the room, for a model exported where it stands.
 */
export interface Model {
  name: string;
  /** Stands on the desk, so it also hides what is behind it from clicks. */
  onDesk?: boolean;
  /** False for a model painted in Blender, which gets no light map. */
  baked?: boolean;
  /** Changes what was loaded, before it goes into the room. */
  dress?(model: THREE.Object3D, dressing: Dressing): void;
}

/** The fire is animated in code. It goes in with the fireplace, in place of the model's solid flames. */
function lightFire(cabin: THREE.Object3D, { fire }: Dressing) {
  cabin.getObjectByName("flames")?.removeFromParent();
  const logs = cabin.getObjectByName("fire_logs");
  if (logs instanceof THREE.Mesh) logs.material = fire.logMaterial;
  cabin.add(fire.group);
}

export const MODELS: readonly Model[] = [
  { name: "mug", onDesk: true },
  { name: "keyboard", onDesk: true },
  { name: "mouse", onDesk: true },
  { name: "pc_tower", onDesk: true },
  { name: "desk", onDesk: true },
  // Their groups are beside the screens, in desk.ts.
  { name: "monitor_left" },
  { name: "monitor_right" },
  { name: "cabin", dress: lightFire },
  // The view outside is painted and instanced, so it has materials of its own.
  { name: "terrain", baked: false, dress: (model, { anisotropy }) => dressTerrain(model, anisotropy) },
  // Its group is made in rack.ts.
  { name: "server_rack" },
];
