// Runs Blender scripts from blender/ in order: `node tools/blender.js bake stage4`.
// Set BLENDER to Blender's path if it is not on PATH.
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";

const root = join(dirname(import.meta.filename), "..");
const blender = process.env.BLENDER ?? "blender";

for (const name of process.argv.slice(2)) {
  const script = join(root, "blender", `${name}.py`);
  const { status, error } = spawnSync(blender, ["--background", "--factory-startup", "--python", script], {
    stdio: "inherit",
  });
  if (error) console.error(`Could not run ${blender}: set BLENDER to Blender's path. ${error.message}`);
  // Stops at the first failure, so that a later script does not build on it.
  if (status !== 0) process.exit(status ?? 1);
}
