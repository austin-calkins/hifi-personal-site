import * as THREE from "three";
import type { View } from "../router";
import type { Controls } from "./controls";

const CLICK = 5; // pixels of travel beyond which a press was a drag

/** Turns the mouse, fingers and wheel on the room into what the focused view does with them. */
export function createPointer(options: {
  canvas: HTMLCanvasElement;
  camera: THREE.Camera;
  /** What can be pointed at. */
  targets: THREE.Object3D[];
  viewOf(object: THREE.Object3D): View;
  focused(): View;
  controls(): Controls | undefined;
  go(view: View): void;
}) {
  const { canvas, camera, targets, viewOf, focused, controls, go } = options;
  const raycaster = new THREE.Raycaster();
  /** What is under the pointer. The desk and what is on it hide the window. */
  const hitAt = (e: MouseEvent) => {
    const pointer = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(targets)[0];
    return { view: hit ? viewOf(hit.object) : null, uv: hit?.uv };
  };

  const restingCursor = () => (canvas.style.cursor = controls()?.cursor ?? "default");

  let drag: { id: number; x: number; y: number } | null = null;
  let travelled = 0;
  canvas.addEventListener("pointerdown", (e) => {
    travelled = 0;
    const current = controls();
    if (!current?.drag || !e.isPrimary || e.button !== 0) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
    if (current.cursor) canvas.style.cursor = "grabbing";
    current.dragStart?.();
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!controls()?.cursor) canvas.style.cursor = hitAt(e).view ? "pointer" : "default";
    if (drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    travelled += Math.abs(dx) + Math.abs(dy);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    controls()?.drag?.(dx, dy);
  });
  canvas.addEventListener("lostpointercapture", () => {
    drag = null;
    if (controls()?.cursor) restingCursor();
  });
  canvas.addEventListener("wheel", (e) => controls()?.wheel?.(e.deltaY), { passive: true });
  // A click on the room would otherwise take focus from a text field and close the keyboard.
  canvas.addEventListener("mousedown", (e) => {
    if (controls()?.holdsFocus) e.preventDefault();
  });
  canvas.addEventListener("click", (e) => {
    const { view, uv } = hitAt(e);
    const dragged = travelled >= CLICK;
    if (controls()?.click?.({ uv: view === focused() ? uv : undefined, dragged })) return;
    if (!dragged) go(view);
  });

  return { restingCursor };
}
