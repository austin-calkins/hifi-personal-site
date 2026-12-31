import type { CreateApp } from "../types";
import { createTerminalControls } from "./controls";
import { createTerminal } from "./terminal";

export const createTerminalApp: CreateApp = (section, sections) => {
  const screen = createTerminal(section, sections);
  return {
    screen,
    createControls: ({ panel, arrange }) => ({
      ...createTerminalControls(screen, arrange),
      // The panel borrows the contact links from the page's header.
      fill: () => panel.append(document.querySelector("#content .contact")!.cloneNode(true)),
    }),
  };
};
