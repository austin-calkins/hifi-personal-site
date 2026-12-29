import * as THREE from "three";
import { box, mat } from "./materials";

// The size it is built at, here and in Blender.
const BUILT = { width: 0.5, height: 0.9, depth: 0.42 };
// On the floor under the lantern, turned a little to face into the room. Scaled to
// fit below the scarf, and far enough back to be whole in the home view.
const PLACE = { x: -1.7, z: -1.6, turn: 0.3, scale: 0.85 };
/** The size of its front in the room, for fitting the camera to it. */
export const RACK = { width: BUILT.width * PLACE.scale, height: BUILT.height * PLACE.scale };

/** What is mounted in the rack, from the floor up. These match blender/stage9.py. */
const UNITS = [
  { name: "ups", y: 0.08, height: 0.13 },
  { name: "shelf", y: 0.22, height: 0.26 }, // NetApp DS4246
  { name: "server", y: 0.5, height: 0.13 }, // Dell R720
  { name: "cables", y: 0.65, height: 0.06 },
  { name: "switch", y: 0.72, height: 0.06 },
] as const;

const GREEN = "#4dff88";
const AMBER = "#ffb02e";
const BLUE = "#3fd0ff";

/**
 * The server rack and its status lights. The body is a group named "server_rack",
 * so a model can replace it; the lights stay in the code so that they can blink.
 */
export function createRack() {
  const group = new THREE.Group();
  group.position.set(PLACE.x, 0, PLACE.z);
  group.rotation.y = PLACE.turn;
  group.scale.setScalar(PLACE.scale);

  const body = new THREE.Group();
  body.name = "server_rack";
  const frame = mat("#474c58", 0.45);
  const plate = mat("#70788a", 0.5);
  const { width, height, depth } = BUILT;
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      body.add(box(0.025, height, 0.025, frame, x * (width / 2 - 0.0125), height / 2, z * (depth / 2 - 0.0125)));
  for (const y of [0.05, height - 0.0125]) body.add(box(width, 0.025, depth, frame, 0, y, 0));
  for (const unit of UNITS)
    body.add(box(0.44, unit.height - 0.008, depth - 0.02, plate, 0, unit.y + unit.height / 2, 0));

  // Where the camera looks when the rack is chosen: the middle of its front.
  const front = new THREE.Object3D();
  front.position.set(0, height / 2, depth / 2);
  group.add(body, front);

  const dot = new THREE.PlaneGeometry(0.008, 0.008);
  const lights: { mesh: THREE.Mesh; period: number; offset: number; on: number }[] = [];
  /** A light on the front. `period` 0 stays lit; `on` is the lit share of each period. */
  function light(color: string, x: number, y: number, period = 0, on = 0.5) {
    const mesh = new THREE.Mesh(dot, new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    mesh.position.set(x, y, depth / 2 - 0.002);
    group.add(mesh);
    if (period) lights.push({ mesh, period, offset: Math.random() * period, on });
  }
  for (const unit of UNITS) {
    const middle = unit.y + unit.height / 2;
    if (unit.name === "switch") {
      // A pair above each column of ports, for the two rows, flickering with traffic.
      for (let port = 0; port < 24; port++)
        light(port % 7 === 3 ? AMBER : GREEN, -0.174 + Math.floor(port / 2) * 0.026 + (port % 2) * 0.008,
          middle + 0.02, 0.3 + ((port * 7) % 12) * 0.09, 0.7);
    } else if (unit.name === "shelf") {
      // One at the end of each of the 24 drive caddies.
      for (let bay = 0; bay < 24; bay++)
        light(GREEN, -0.106 + (bay % 4) * 0.092, middle - 0.095 + Math.floor(bay / 4) * 0.038,
          0.5 + ((bay * 5) % 12) * 0.17, 0.85);
      light(BLUE, 0.195, middle);
    } else if (unit.name === "server") {
      for (let bay = 0; bay < 8; bay++)
        light(GREEN, -0.155 + (bay % 4) * 0.075, middle - 0.044 + Math.floor(bay / 4) * 0.054,
          0.6 + ((bay * 3) % 8) * 0.2, 0.8);
      light(BLUE, 0.19, middle);
    } else if (unit.name === "ups") {
      light(GREEN, 0.172, middle);
    }
  }

  let time = 0;
  return {
    group,
    front,
    update(dt: number) {
      time += dt;
      for (const l of lights) l.mesh.visible = (time + l.offset) % l.period < l.period * l.on;
    },
  };
}
