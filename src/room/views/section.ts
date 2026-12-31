import type * as THREE from "three";
import type { Side } from "../../router";
import { fitShot } from "../camera";
import type { Controls } from "../controls";
import type { RoomView } from "./types";

/** A view of one of the page's sections: face on to something, with the text panel below. */
export function sectionView(options: {
  name: Side;
  section: HTMLElement;
  /** What is clicked. */
  target: THREE.Object3D;
  /** What the camera faces, at the middle of its front, and how big that front is. */
  face: THREE.Object3D;
  size: { width: number; height: number };
  controls?: Controls;
}): RoomView {
  const { name, section, target, face, size, controls = {} } = options;
  return {
    name,
    section,
    label: section.querySelector("h2")!.textContent!,
    target,
    controls,
    shot: (lens, free) => fitShot(face, size, lens, free),
  };
}
