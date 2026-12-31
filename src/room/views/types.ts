import type * as THREE from "three";
import type { MonitorApp } from "../../apps/types";
import type { Place, Side } from "../../router";
import type { createDesk } from "../../scene/desk";
import type { createRack } from "../../scene/rack";
import type { createCamera, Shot } from "../camera";
import type { Controls } from "../controls";

/** A place the camera can go, chosen from the menu, by clicking it or by its address. */
export interface RoomView {
  name: Side | Place;
  /** On its menu button, and what a screen reader is told. */
  label: string;
  /** Fills the text panel, for views of a section. */
  section?: HTMLElement;
  /** Shown while here, and read to screen readers in place of a section. */
  hint?: HTMLElement;
  /** Whether it sounds like standing at the window. */
  atWindow?: boolean;
  /** What is clicked to come here: this object or anything in it. */
  target: THREE.Object3D;
  /**
   * Where the camera goes. `free` is the part of the page's height that nothing
   * covers, from `top` to `bottom`, both as fractions.
   */
  shot(lens: THREE.PerspectiveCamera, free: { top: number; bottom: number }): Shot;
  controls: Controls;
}

/** What views are built from. */
export interface ViewContext {
  scene: THREE.Scene;
  sections: Record<Side, HTMLElement>;
  apps: Record<"left" | "right", MonitorApp>;
  desk: ReturnType<typeof createDesk>;
  rack: ReturnType<typeof createRack>;
  rig: ReturnType<typeof createCamera>;
  panel: HTMLElement;
  /** Shows what belongs with the current view, then moves the camera to fit. */
  arrange(): void;
  /** Moves the camera to where the current view now wants it. */
  aim(): void;
  /** The visitor chose a tab: writes its address and fits the camera. */
  chooseTab(side: Side, tab: number): void;
}
