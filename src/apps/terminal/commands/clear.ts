import type { Command } from "../types";

export const clear: Command = {
  name: "clear",
  usage: "clear",
  description: "empty the screen",
  run(_, context) {
    context.clear();
    return [];
  },
};
