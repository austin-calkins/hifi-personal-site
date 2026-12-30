import { readdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Logger, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { meshopt, textureCompress } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";

/**
 * A Vite plugin that shrinks the built copies of the models: meshopt for their
 * geometry and WebP for their textures. public/models/ stays as Blender wrote it,
 * which is what blender/bake.py reads, so nothing is compressed twice.
 *
 * Nothing is merged or pruned. The site finds objects by name, and the second UV
 * map, which holds the baked light, looks unused to anything reading the file.
 */
export function compressModels() {
  let folder = "";
  return {
    name: "compress-models",
    apply: "build",
    configResolved(config) {
      folder = resolve(config.root, config.build.outDir, "models");
    },
    async closeBundle() {
      await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
      const io = new NodeIO()
        .registerExtensions(ALL_EXTENSIONS)
        .registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });
      let before = 0;
      let after = 0;
      for (const name of await readdir(folder)) {
        if (!name.endsWith(".glb")) continue;
        const file = join(folder, name);
        before += (await stat(file)).size;
        const document = await io.read(file);
        // Quiet about the textures' own UVs, which tile and so stay as they are.
        document.setLogger(new Logger(Logger.Verbosity.ERROR));
        await document.transform(
          // Only the JPEG and PNG textures; those already in WebP would lose more for little.
          textureCompress({ encoder: sharp, targetFormat: "webp", formats: /jpeg|png/, quality: 85 }),
          // More bits than usual for UVs, so that the light maps stay lined up.
          meshopt({ encoder: MeshoptEncoder, level: "medium", quantizeTexcoord: 14 }),
        );
        await io.write(file, document);
        after += (await stat(file)).size;
      }
      const mb = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;
      this.info(`Models: ${mb(before)} → ${mb(after)}`);
    },
  };
}
