import { createTabsApp } from "./tabs/app";
import { createTerminalApp } from "./terminal/app";
import type { CreateApp, MonitorApp } from "./types";

/** Every app, by the name a section gives in its data-app attribute. */
const APPS: Record<string, CreateApp> = {
  terminal: createTerminalApp,
  tabs: createTabsApp,
};

/** Builds the app for a section. One that names none gets the terminal. */
export const createApp = (section: HTMLElement, sections: HTMLElement[]): MonitorApp =>
  (APPS[section.dataset.app ?? ""] ?? createTerminalApp)(section, sections);
