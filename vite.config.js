import { defineConfig } from "vite";
import { compressModels } from "./tools/compress-models.js";
import { routePages } from "./tools/route-pages.js";

export default defineConfig({
  plugins: [compressModels(), routePages()],
});
