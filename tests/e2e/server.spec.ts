// What nginx does: run against the Docker image, with BASE_URL set.
import { expect, test } from "@playwright/test";
import { ROUTES, title } from "./fixtures";

const pages: [string, string][] = [
  ["/", "Austin Calkins"],
  ["/window", title("Window")],
  ...ROUTES.map(([path, name]): [string, string] => [path, title(name)]),
];

test("each address has its own page, with or without a trailing slash", async ({ request }) => {
  for (const [path, name] of pages) {
    for (const url of path === "/" ? [path] : [path, `${path}/`, `${path}?plain`]) {
      const response = await request.get(url, { maxRedirects: 0 });
      expect(response.status(), url).toBe(200);
      expect(response.headers()["cache-control"], url).toBe("no-cache");
      expect(await response.text(), url).toContain(`<title>${name}</title>`);
    }
  }
});

test("made-up paths and missing files are not found", async ({ request }) => {
  for (const path of [
    "/nope",
    "/about/nope",
    "/projects/nope",
    "/homelab/nope",
    "/models",
    "/models/",
    "/missing.png",
    "/models/missing.glb",
    "/assets/missing.js",
    "/404",
    "/404.html",
  ])
    expect((await request.get(path)).status(), path).toBe(404);
  const body = await (await request.get("/nope")).text();
  expect(body).toContain("Back to the cabin");
});

test("models asked for by version are cached for good, with the right types", async ({ request }) => {
  for (const [file, type] of [
    ["/models/cabin.glb", "model/gltf-binary"],
    ["/lightmaps/room_fire.webp", "image/webp"],
  ]) {
    const response = await request.get(`${file}?v=abc123`);
    expect(response.headers()["cache-control"], file).toBe("public, max-age=31536000, immutable");
    expect(response.headers()["content-type"], file).toBe(type);
  }
  expect((await request.get("/favicon.svg")).headers()["content-type"]).toBe("image/svg+xml");
});

test("hashed files are cached for good, and the rest are checked", async ({ request }) => {
  const assets = [...(await (await request.get("/")).text()).matchAll(/"(\/assets\/[^"]+)"/g)].map((m) => m[1]);
  expect(assets.length).toBeGreaterThan(0);
  for (const asset of assets)
    expect((await request.get(asset)).headers()["cache-control"], asset).toBe("public, max-age=31536000, immutable");
  for (const file of ["/room.webp", "/models/cabin.glb", "/lightmaps/room_steady.webp"]) {
    const response = await request.get(file);
    expect(response.status(), file).toBe(200);
    expect(response.headers()["cache-control"], file).toBe("no-cache");
  }
});
