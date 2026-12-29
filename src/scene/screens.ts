import { createTabs, type Tabbed } from "./projects";
import type { Screen } from "./canvas";
import { createTerminal, type Terminal } from "./terminal";

/** Builds the screen for a section, chosen by its data-app attribute. */
export function createScreen(section: HTMLElement, sections: HTMLElement[]): Screen | Terminal | Tabbed {
  return section.dataset.app === "tabs" ? createTabs(section) : createTerminal(section, sections);
}

export const isTerminal = (screen: Screen): screen is Terminal => "run" in screen;
export const isTabbed = (screen: Screen): screen is Tabbed => "select" in screen;
