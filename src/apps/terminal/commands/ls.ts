import { line } from "../lines";
import type { Command } from "../types";

export const ls: Command = {
  name: "ls",
  usage: "ls",
  description: "list files",
  run(args, { files, links }) {
    const path = args.find((a) => !a.startsWith("-"))?.replace(/\/$/, "");
    if (path === "links") return links;
    if (path) return [line(`ls: ${path}: No such directory`)];
    return [line([...files.keys(), "links/"].join("  "))];
  },
};
