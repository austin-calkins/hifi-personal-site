import { cp, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { afterAll, describe, expect, it } from "vitest";
import { GROUPS, LIGHT_MAPS } from "../../src/scene/light";
import { MODELS } from "../../src/scene/models/list";
import { compressModels } from "../../tools/compress-models.js";
import { root } from "./site";

const models = resolve(root, "public/models");
const folder = await mkdtemp(join(tmpdir(), "compress-"));
afterAll(() => rm(folder, { recursive: true, force: true }));

describe("assets", () => {
  it("has a file for each model", async () => {
    const files = await readdir(models);
    expect(files).toEqual(expect.arrayContaining(MODELS.map((m) => `${m.name}.glb`)));
  });

  // The site has no lights of its own, so a model left out of them would be black.
  it("has each baked model in one light map group", () => {
    const baked = MODELS.filter((m) => m.baked !== false).map((m) => m.name);
    expect(Object.values(GROUPS).flat().sort()).toEqual(baked.sort());
  });

  it("has each light map", async () => {
    const maps = Object.keys(GROUPS).flatMap((g) => [`${g}_steady.webp`, `${g}_fire.webp`]);
    expect(maps).toHaveLength(LIGHT_MAPS);
    expect(await readdir(resolve(root, "public/lightmaps"))).toEqual(expect.arrayContaining(maps));
  });

  // The site finds objects by name, and the baked light uses the second UV map.
  it("keeps names and UV maps when compressing", async () => {
    await cp(models, join(folder, "models"), { recursive: true });
    const plugin = compressModels();
    plugin.configResolved({ root: folder, build: { outDir: "." } });
    await plugin.closeBundle.call({ info() {} });

    await MeshoptDecoder.ready;
    const io = new NodeIO()
      .registerExtensions(ALL_EXTENSIONS)
      .registerDependencies({ "meshopt.decoder": MeshoptDecoder });
    async function describeModel(file: string) {
      const model = (await io.read(file)).getRoot();
      return {
        nodes: model
          .listNodes()
          .map((n) => n.getName())
          .sort(),
        uvs: model
          .listMeshes()
          .flatMap((m) => m.listPrimitives().map((p) => `${m.getName()} ${!!p.getAttribute("TEXCOORD_1")}`))
          .sort(),
      };
    }
    for (const { name, baked = true } of MODELS) {
      const before = await describeModel(join(models, `${name}.glb`));
      expect(await describeModel(join(folder, "models", `${name}.glb`)), name).toEqual(before);
      expect(
        before.uvs.some((uv) => uv.endsWith("true")),
        `${name} has no second UV map`,
      ).toBe(baked);
    }
  }, 60_000);
});
