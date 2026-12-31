import type { CreateApp } from "../types";
import { createTabControls } from "./controls";
import { createTabs } from "./screen";

export const createTabsApp: CreateApp = (section) => {
  const screen = createTabs(section);
  return {
    screen,
    createControls: ({ panel, chooseTab }) => createTabControls(screen, panel, chooseTab),
  };
};
