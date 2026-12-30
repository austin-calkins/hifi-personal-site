import { expect, test as base, type Page } from "@playwright/test";

export { expect };

/** Every test fails on a console error, an exception or a file that is not there. */
export const test = base.extend<{
  /** Lets a test cause a problem on purpose. */
  allow: (pattern: RegExp) => void;
}>({
  allow: [
    async ({ context }, use) => {
      const problems: string[] = [];
      const allowed: RegExp[] = [];
      context.on("console", (m) => {
        if (m.type() === "error") problems.push(`console: ${m.text()} ${m.location().url}`);
      });
      context.on("weberror", (e) => problems.push(`exception: ${e.error().message}`));
      context.on("response", (r) => {
        if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`);
      });
      await use((pattern) => allowed.push(pattern));
      expect(problems.filter((p) => !allowed.some((a) => a.test(p)))).toEqual([]);
    },
    { auto: true },
  ],
});

/** Each address that has a part of the page to show, with its title and that part's selector. */
export const ROUTES = [
  ["/about", "About", "#about"],
  ["/projects", "Projects", "#projects"],
  ["/projects/work", "Projects: Work", "#projects [data-tab] >> nth=0"],
  ["/projects/personal", "Projects: Personal", "#projects [data-tab] >> nth=1"],
  ["/homelab", "Homelab", "#homelab"],
  ["/projects/work/jb-hunt", "J.B. Hunt", "#jb-hunt"],
  ["/homelab/networking", "Networking", "#networking"],
] as const;

export const title = (name: string) => `${name} · Austin Calkins`;

/** The address without the server. */
export const address = (page: Page) => {
  const url = new URL(page.url());
  return url.pathname + url.search + url.hash;
};

export const expectAddress = (page: Page, value: string) => expect.poll(() => address(page)).toBe(value);
