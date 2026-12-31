import { line } from "../lines";
import type { Command } from "../types";

export const help: Command = {
  name: "help",
  usage: "help",
  description: "show this list",
  run: (_, { commands }) => commands.map((c) => line(`${c.usage.padEnd(12)} ${c.description}`)),
};
