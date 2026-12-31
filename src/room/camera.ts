import * as THREE from "three";
import layout from "../scene/layout.json";

// Where the visitor stands to look out, and how far they can turn from there (radians).
const LOOKOUT = new THREE.Vector3(0, 1.68, layout.wallZ + 0.4);
export const TURN = { side: 0.8, up: 0.5, down: -0.2 };

/** Where the camera stands and what it looks at. */
export interface Shot {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

/** The whole room. */
export function homeShot(aspect: number): Shot {
  const position = new THREE.Vector3(0, 1.55, 1.2);
  // Step back on tall screens so both monitors stay in view.
  position.z += Math.max(0, 1.5 - aspect) * 1.6;
  return { position, target: new THREE.Vector3(0, 1.22, -2) };
}

/** Out of the window, turned by `yaw` and `pitch`. */
export function lookoutShot(yaw: number, pitch: number): Shot {
  return {
    position: LOOKOUT.clone(),
    // Far enough away that easing toward it turns the view smoothly.
    target: new THREE.Vector3().setFromSphericalCoords(3, Math.PI / 2 - pitch, Math.PI + yaw).add(LOOKOUT),
  };
}

/**
 * Face on to a screen or the rack, fitted into the part of the page between
 * `top` and `bottom` that nothing covers, both as fractions of its height.
 */
export function fitShot(
  subject: THREE.Object3D,
  size: { width: number; height: number },
  lens: { fov: number; aspect: number },
  free: { top: number; bottom: number },
): Shot {
  const target = subject.getWorldPosition(new THREE.Vector3());
  const normal = subject.getWorldDirection(new THREE.Vector3());
  const tan = Math.tan(THREE.MathUtils.degToRad(lens.fov / 2));
  const share = Math.max(0.15, free.bottom - free.top);
  const distance = 1.08 * Math.max(size.height / 2 / (tan * share), size.width / 2 / (tan * lens.aspect));
  const position = target.clone().addScaledVector(normal, distance);
  // Look below its middle, so it lands in the middle of that space.
  const shift = (1 - (free.top + free.bottom)) * distance * tan;
  target.y -= shift;
  position.y -= shift;
  return { position, target };
}

/** The camera, which eases toward wherever it was last sent. */
export function createCamera() {
  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 200);
  const goal = homeShot(1.5);
  const target = goal.target.clone();
  camera.position.copy(goal.position);
  /** Which way the visitor is looking out of the window. */
  const look = { yaw: 0, pitch: 0 };

  return {
    camera,
    look,
    turn(yaw: number, pitch: number) {
      look.yaw = THREE.MathUtils.clamp(look.yaw + yaw, -TURN.side, TURN.side);
      look.pitch = THREE.MathUtils.clamp(look.pitch + pitch, TURN.down, TURN.up);
    },
    send(shot: Shot) {
      goal.position.copy(shot.position);
      goal.target.copy(shot.target);
    },
    /** Goes straight there. */
    snap() {
      camera.position.copy(goal.position);
    },
    /** Moves `ease` of the way there, from 0 to 1. */
    update(ease: number) {
      camera.position.lerp(goal.position, ease);
      target.lerp(goal.target, ease);
      camera.lookAt(target);
    },
  };
}
