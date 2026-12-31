// @vitest-environment happy-dom
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRouter } from "../../src/router";
import { routePages } from "../../tools/route-pages.js";
import { indexHtml, loadContent, parse } from "./site";

const folders: string[] = [];
afterEach(async () => {
  vi.unstubAllEnvs();
  await Promise.all(folders.splice(0).map((f) => rm(f, { recursive: true, force: true })));
});

/** Runs the build plugin on a page, and returns what it wrote, by path. */
async function build(html = indexHtml(), siteUrl = "") {
  vi.stubEnv("SITE_URL", siteUrl);
  const folder = await mkdtemp(join(tmpdir(), "route-pages-"));
  folders.push(folder);
  const dist = join(folder, "dist");
  await mkdir(dist);
  await writeFile(join(dist, "index.html"), html);
  const plugin = routePages();
  plugin.configResolved({ root: folder, build: { outDir: "dist" } });
  await plugin.closeBundle.call({ info() {} });
  const pages = new Map<string, Document>();
  for (const file of await readdir(dist, { recursive: true })) {
    if (!file.endsWith(".html")) continue;
    const name = file.slice(0, -".html".length).split(sep).join("/");
    const source = await readFile(join(dist, file), "utf8");
    pages.set(name === "index" ? "/" : `/${name}`, parse(source));
  }
  return pages;
}

const meta = (page: Document, name: string) =>
  page.querySelector(`meta[name="${name}"], meta[property="${name}"]`)?.getAttribute("content");

describe("route pages", () => {
  it("writes a title and description for each address", async () => {
    const pages = await build();
    const homelab = pages.get("/homelab")!;
    expect(homelab.title).toBe("Homelab · Austin Calkins");
    expect(meta(homelab, "description")).toBe("A homelab I maintain for self-hosting and experimentation.");
    expect(meta(homelab, "og:title")).toBe(homelab.title);
    // Not the date or the list of tools.
    expect(meta(pages.get("/projects/work/jb-hunt")!, "description")).toMatch(/^I led a team/);
    expect(meta(pages.get("/projects/work")!, "description")).toContain("McGraw Hill, J.B. Hunt");
  });

  it("leaves out the tags that need a full address when there is none", async () => {
    const page = (await build()).get("/homelab")!;
    expect(page.querySelector('link[rel="canonical"]')).toBeNull();
    expect(meta(page, "og:image")).toBeUndefined();
  });

  it("adds them with SITE_URL", async () => {
    const page = (await build(indexHtml(), "https://example.com/")).get("/homelab")!;
    expect(page.querySelector('link[rel="canonical"]')!.getAttribute("href")).toBe("https://example.com/homelab");
    expect(meta(page, "og:url")).toBe("https://example.com/homelab");
    expect(meta(page, "og:image")).toBe("https://example.com/room.webp");
  });

  it("escapes quotes, and keeps a $ as it is", async () => {
    const html = indexHtml().replace(
      "A homelab I maintain for self-hosting and experimentation.",
      () => `A "home" lab for $& and $1.`,
    );
    const page = (await build(html)).get("/homelab")!;
    expect(meta(page, "description")).toBe(`A "home" lab for $& and $1.`);
  });

  // The plugin and the router each read index.html in their own way.
  it("agrees with the router about every address", async () => {
    const pages = await build();
    loadContent();
    history.replaceState(null, "", "/");
    const router = createRouter();
    for (const [path, page] of pages) {
      const route = router.parse(path);
      expect(route, path).not.toBeNull();
      router.navigate(route!);
      expect(page.title, path).toBe(document.title);
    }
    const expected = ["/", "/window"];
    for (const section of document.querySelectorAll("#content section[data-screen]")) {
      expected.push(`/${section.id}`);
      for (const tab of section.querySelectorAll("[data-tab]"))
        expected.push(`/${section.id}/${tab.querySelector("h3")!.textContent!.trim().toLowerCase()}`);
      for (const article of section.querySelectorAll("article")) {
        const tab = article.closest("[data-tab]")?.querySelector("h3")?.textContent?.trim().toLowerCase();
        expect(article.id, "every entry needs an id").toBeTruthy();
        expected.push(["", section.id, tab, article.id].filter((p) => p !== undefined).join("/"));
      }
    }
    expect([...pages.keys()].sort()).toEqual(expected.sort());
  });
});
