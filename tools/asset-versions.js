import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * A Vite plugin that gives the site a hash of each model and light map, which it
 * adds to their addresses. nginx then lets browsers cache them for good.
 */
export function assetVersions() {
  return {
    name: "asset-versions",
    apply: "build",
    async config(config) {
      const root = config.root ?? process.cwd();
      // The build compresses the models, so a change to how it does that counts too.
      const made = await Promise.all(
        ["tools/compress-models.js", "package-lock.json"].map((file) => readFile(join(root, file))),
      );
      const versions = {};
      for (const folder of ["models", "lightmaps"]) {
        for (const name of await readdir(join(root, "public", folder))) {
          const hash = createHash("sha256").update(await readFile(join(root, "public", folder, name)));
          if (folder === "models") for (const part of made) hash.update(part);
          versions[`${folder}/${name}`] = hash.digest("hex").slice(0, 10);
        }
      }
      return { define: { __ASSET_VERSIONS__: JSON.stringify(versions) } };
    },
  };
}
