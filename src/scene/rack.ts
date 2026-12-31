import * as THREE from "three";
import layout from "./layout.json";

const { x, z, turn, scale, width, height, depth, units } = layout.rack;
/** The size of its front in the room, for fitting the camera to it. */
export const RACK = { width: width * scale, height: height * scale };

const GREEN = "#4dff88";
const AMBER = "#ffb02e";
const BLUE = "#3fd0ff";

interface Light {
  color: string;
  position: THREE.Vector3;
  /** Seconds for one blink. 0 stays lit. */
  period: number;
  offset: number;
  /** The lit share of each period. */
  on: number;
}

/** Where the lights are on the front of each unit. They match blender/stage9.py. */
function statusLights(): Light[] {
  const lights: Light[] = [];
  function light(color: string, x: number, y: number, period = 0, on = 0.5) {
    const position = new THREE.Vector3(x, y, depth / 2 - 0.002);
    lights.push({ color, position, period, offset: Math.random() * period, on });
  }
  const middle = (unit: keyof typeof units) => units[unit].y + units[unit].height / 2;

  light(GREEN, 0.172, middle("ups"));
  // One at the end of each of the 24 drive caddies of the disk shelf.
  for (let bay = 0; bay < 24; bay++)
    light(
      GREEN,
      -0.106 + (bay % 4) * 0.092,
      middle("shelf") - 0.095 + Math.floor(bay / 4) * 0.038,
      0.5 + ((bay * 5) % 12) * 0.17,
      0.85,
    );
  light(BLUE, 0.195, middle("shelf"));
  for (let bay = 0; bay < 8; bay++)
    light(
      GREEN,
      -0.155 + (bay % 4) * 0.075,
      middle("server") - 0.044 + Math.floor(bay / 4) * 0.054,
      0.6 + ((bay * 3) % 8) * 0.2,
      0.8,
    );
  light(BLUE, 0.19, middle("server"));
  // A pair above each column of the switch's ports, for the two rows, flickering with traffic.
  for (let port = 0; port < 24; port++)
    light(
      port % 7 === 3 ? AMBER : GREEN,
      -0.174 + Math.floor(port / 2) * 0.026 + (port % 2) * 0.008,
      middle("switch") + 0.02,
      0.3 + ((port * 7) % 12) * 0.09,
      0.7,
    );
  return lights;
}

/**
 * The server rack's status lights, and an empty group named "server_rack" that
 * the model fills. The lights stay in the code so that they can blink.
 */
export function createRack() {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = turn;
  group.scale.setScalar(scale);

  const body = new THREE.Group();
  body.name = "server_rack";

  // Where the camera looks when the rack is chosen: the middle of its front.
  const front = new THREE.Object3D();
  front.position.set(0, height / 2, depth / 2);

  // All the lights are drawn at once. One that is off is shrunk to nothing.
  const lights = statusLights();
  const dots = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.008, 0.008),
    new THREE.MeshBasicMaterial({ toneMapped: false }),
    lights.length,
  );
  const color = new THREE.Color();
  const matrix = new THREE.Matrix4();
  const lit = lights.map(() => true);
  const set = (i: number, on: boolean) => {
    matrix.makeScale(on ? 1 : 0, on ? 1 : 0, 1).setPosition(lights[i].position);
    dots.setMatrixAt(i, matrix);
  };
  lights.forEach((l, i) => {
    set(i, true);
    dots.setColorAt(i, color.set(l.color));
  });
  // Measured while every light is on, so that none is ever left outside it.
  dots.computeBoundingSphere();
  group.add(body, front, dots);

  let time = 0;
  return {
    group,
    front,
    update(dt: number) {
      time += dt;
      lights.forEach((l, i) => {
        const on = !l.period || (time + l.offset) % l.period < l.period * l.on;
        if (on === lit[i]) return;
        set(i, (lit[i] = on));
        dots.instanceMatrix.needsUpdate = true;
      });
    },
  };
}
