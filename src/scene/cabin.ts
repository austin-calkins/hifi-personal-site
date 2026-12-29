import * as THREE from "three";
import { box, mat } from "./materials";

export const WINDOW = { width: 2.8, sill: 1.0, top: 2.45 };
export const WALL_Z = -2;
const ROOM = { width: 5, height: 2.9, depth: 5 };
const LOG_RADIUS = 0.11;

/** Placeholder room: log window wall, plank floor, side walls, ceiling beams. Units are metres. */
export function createCabin(): THREE.Group {
  const cabin = new THREE.Group();
  cabin.name = "cabin";
  const logs = [mat("#6e4a2c"), mat("#7a5433"), mat("#634126")];
  const trim = mat("#3b2718");

  // A log runs along x. Rows that cross the window are split into a left and right piece.
  // The row just under the sill stays whole; the window frame covers its top edge.
  const addLog = (length: number, x: number, y: number, row: number) => {
    const log = new THREE.Mesh(
      new THREE.CylinderGeometry(LOG_RADIUS, LOG_RADIUS, length, 12),
      logs[row % logs.length],
    );
    log.rotation.z = Math.PI / 2;
    log.position.set(x, y, WALL_Z);
    log.castShadow = log.receiveShadow = true;
    cabin.add(log);
  };

  const side = (ROOM.width - WINDOW.width) / 2;
  for (let row = 0; row * LOG_RADIUS * 1.9 < ROOM.height; row++) {
    const y = LOG_RADIUS + row * LOG_RADIUS * 1.9;
    const crossesWindow = y > WINDOW.sill && y - LOG_RADIUS < WINDOW.top;
    if (!crossesWindow) addLog(ROOM.width, 0, y, row);
    else for (const s of [-1, 1]) addLog(side, s * (WINDOW.width + side) / 2, y, row);
  }

  // Window frame and mullions
  const h = WINDOW.top - WINDOW.sill;
  const midY = WINDOW.sill + h / 2;
  for (const y of [WINDOW.sill, WINDOW.top])
    cabin.add(box(WINDOW.width + 0.16, 0.12, 0.3, trim, 0, y, WALL_Z));
  for (const x of [-WINDOW.width / 2, -WINDOW.width / 6, WINDOW.width / 6, WINDOW.width / 2])
    cabin.add(box(0.06, h, 0.1, trim, x, midY, WALL_Z));

  const zMid = WALL_Z + ROOM.depth / 2;
  cabin.add(box(ROOM.width, 0.1, ROOM.depth, mat("#4a3322"), 0, -0.05, zMid));
  cabin.add(box(ROOM.width, 0.1, ROOM.depth, mat("#3a281a"), 0, ROOM.height + 0.05, zMid));
  for (const s of [-1, 1])
    cabin.add(box(0.1, ROOM.height, ROOM.depth, logs[2], s * ROOM.width / 2, ROOM.height / 2, zMid));
  for (let z = WALL_Z + 0.5; z < WALL_Z + ROOM.depth; z += 1.2)
    cabin.add(box(ROOM.width, 0.16, 0.18, trim, 0, ROOM.height - 0.08, z));

  return cabin;
}
