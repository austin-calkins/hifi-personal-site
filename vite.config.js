import { defineConfig } from "vite";
import { compressModels } from "./tools/compress-models.js";

export default defineConfig({
  plugins: [compressModels()],
});
