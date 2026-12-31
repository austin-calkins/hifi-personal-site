import { defineConfig } from "vite";
import { assetVersions } from "./tools/asset-versions.js";
import { compressModels } from "./tools/compress-models.js";
import { routePages } from "./tools/route-pages.js";

export default defineConfig({
  plugins: [assetVersions(), compressModels(), routePages()],
  // The room's chunk is mostly Three.js, and only those who see the room fetch it.
  build: { chunkSizeWarningLimit: 750 },
});
