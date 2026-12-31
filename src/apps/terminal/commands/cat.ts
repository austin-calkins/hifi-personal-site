import { contents } from "../files";
import { line } from "../lines";
import type { Command } from "../types";

export const cat: Command = {
  name: "cat",
  usage: "cat <file>",
  description: "read a file",
  run(args, { files }) {
    if (!args.length) return [line("usage: cat <file>")];
    return args.flatMap((arg) => {
      const path = arg.toLowerCase().replace(/^\.\//, "");
      const source = files.get(path);
      if (source) return contents(source);
      if (path.replace(/\/$/, "") === "links") return [line(`cat: ${arg}: Is a directory`)];
      return [line(`cat: ${arg}: No such file`)];
    });
  },
};
