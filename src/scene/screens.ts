import { createTabs, type Tabbed } from "./projects";
import { createTerminal, type Terminal } from "./terminal";

export type ScreenApp = { app: "tabs"; screen: Tabbed } | { app: "terminal"; screen: Terminal };

/** Builds the screen for a section, chosen by its data-app attribute. */
export function createScreen(section: HTMLElement, sections: HTMLElement[]): ScreenApp {
  return section.dataset.app === "tabs"
    ? { app: "tabs", screen: createTabs(section) }
    : { app: "terminal", screen: createTerminal(section, sections) };
}
