import type { Controls } from "../room/controls";
import type { Screen } from "../scene/canvas";

/** What an app can ask of the room. */
export interface AppHost {
  /** The text panel, which holds a copy of the app's section while the camera is on it. */
  panel: HTMLElement;
  /** Call when what belongs around the screen has changed, such as `surroundings()`. */
  arrange(): void;
  /** Call when the visitor chooses another tab, to write its address. */
  chooseTab(tab: number): void;
}

/** What runs on a monitor. */
export interface MonitorApp {
  screen: Screen;
  createControls(host: AppHost): Controls;
}

/** Builds an app for a section. `sections` is every section of the page. */
export type CreateApp = (section: HTMLElement, sections: HTMLElement[]) => MonitorApp;
