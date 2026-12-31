import * as THREE from "three";
import { PLACES } from "../../router";
import layout from "../../scene/layout.json";
import { lookoutShot } from "../camera";
import type { RoomView, ViewContext } from "./types";

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [0.1, 0],
  ArrowRight: [-0.1, 0],
  ArrowUp: [0, 0.07],
  ArrowDown: [0, -0.07],
};

/** Out of the window, looking around. */
export function windowView({ rig, aim }: ViewContext): RoomView {
  // An unseen pane over the window opening, only for clicking.
  const { window: opening, wallZ } = layout;
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(opening.width, opening.top - opening.sill));
  glass.position.set(0, (opening.sill + opening.top) / 2, wallZ);
  glass.updateMatrixWorld();

  function turn(yaw: number, pitch: number) {
    rig.turn(yaw, pitch);
    aim();
  }

  return {
    name: "window",
    label: PLACES.window.title,
    hint: document.querySelector<HTMLElement>("#hint")!,
    atWindow: true,
    target: glass,
    shot: () => lookoutShot(rig.look.yaw, rig.look.pitch),
    controls: {
      cursor: "grab",
      enter: () => (rig.look.yaw = rig.look.pitch = 0),
      key: (e) => {
        if (e.key in ARROWS) turn(...ARROWS[e.key]);
      },
      // Dragging pulls the scenery along with the pointer.
      drag(dx, dy) {
        const radians = THREE.MathUtils.degToRad(rig.camera.fov) / innerHeight;
        turn(dx * radians, dy * radians);
      },
      // Clicks do nothing here; Escape and the menu leave.
      click: () => true,
    },
  };
}
