// The plain page. Software drawing gets it without asking, so no room is needed.
import { expect, expectAddress, ROUTES, test, title } from "./fixtures";

const nav = "#content nav";
const scrolled = () => scrollY;

test.describe("addresses", () => {
  for (const [path, name, part] of ROUTES) {
    test(`${path} shows its part, and still does after a reload`, async ({ page }) => {
      for (const visit of [() => page.goto(path), () => page.reload()]) {
        await visit();
        await expect(page).toHaveTitle(title(name));
        await expect(page.locator(part)).toBeInViewport();
        expect(await page.evaluate(scrolled)).toBeGreaterThan(0);
        await expectAddress(page, path);
      }
    });
  }

  for (const path of ["/", "/window"]) {
    test(`${path} starts at the top`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator("#content h1")).toBeInViewport();
      expect(await page.evaluate(scrolled)).toBe(0);
    });
  }

  test("an unknown path is corrected to /", async ({ page }) => {
    test.skip(!!process.env.BASE_URL, "nginx answers 404 instead: see server.spec.ts");
    await page.goto("/nope");
    await expectAddress(page, "/");
  });

  for (const name of ["about", "projects", "homelab"]) {
    test(`the old link /#${name} still works`, async ({ page }) => {
      await page.goto(`/#${name}`);
      await expectAddress(page, `/${name}`);
      await expect(page.locator(`#${name}`)).toBeInViewport();
    });
  }
});

test("the links change the address, and Back and Forward follow", async ({ page }) => {
  await page.goto("/");
  for (const name of ["About", "Projects", "Homelab"]) {
    const id = `#${name.toLowerCase()}`;
    await page.locator(nav).getByRole("link", { name }).click();
    await expectAddress(page, `/${name.toLowerCase()}`);
    await expect(page).toHaveTitle(title(name));
    await expect(page.locator(id)).toBeFocused();
    await expect(page.locator(id)).toBeInViewport();
  }
  await page.goBack();
  await expectAddress(page, "/projects");
  await expect(page.locator("#projects")).toBeFocused();
  await page.goBack();
  await page.goBack();
  await expectAddress(page, "/");
  await expect.poll(() => page.evaluate(scrolled)).toBe(0);
  await page.goForward();
  await expectAddress(page, "/about");
  await expect(page.locator("#about")).toBeInViewport();
});

test("?plain never shows the loading screen or fetches the room", async ({ page }) => {
  const fetched: string[] = [];
  // The room's code, with Three.js, is in a chunk of its own.
  page.on("request", (r) => /\/(models|lightmaps)\/|\/room-[^/]*\.js/.test(r.url()) && fetched.push(r.url()));
  await page.addInitScript(() => {
    new MutationObserver(() => {
      if (document.documentElement.classList.contains("loading")) document.documentElement.dataset.wasLoading = "";
    }).observe(document, { attributes: true, subtree: true, childList: true });
  });
  for (const path of ["/?plain", "/homelab?plain"]) {
    await page.goto(path);
    await expect(page.locator("#content")).toBeVisible();
    await expect(page.locator("html")).not.toHaveAttribute("data-was-loading");
  }
  await page.locator(nav).getByRole("link", { name: "About" }).click();
  await expectAddress(page, "/about?plain");
  expect(fetched).toEqual([]);
});

test.describe("with JavaScript off", () => {
  test.use({ javaScriptEnabled: false });

  test("all of the content and links are there", async ({ page }) => {
    await page.goto("/homelab");
    for (const name of ["Austin Calkins", "About", "Projects", "Homelab"])
      await expect(page.getByRole("heading", { name, exact: true }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "GitHub" })).toBeVisible();
    await expect(page.locator(nav).getByRole("link", { name: "About" })).toHaveAttribute("href", "#about");
    await expect(page.locator("#loading")).toBeHidden();
  });
});

test("without WebGL, the page and its addresses work", async ({ page, allow }) => {
  allow(/WebGL/);
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, options?: unknown) {
      return type.startsWith("webgl") ? null : get.call(this, type, options);
    } as typeof get;
  });
  await page.goto("/projects/personal");
  await expect(page.locator("#this-site")).toBeInViewport();
  await page.locator(nav).getByRole("link", { name: "Homelab" }).click();
  await expectAddress(page, "/homelab");
  await page.goBack();
  await expectAddress(page, "/projects/personal");
  await expect(page.locator("#this-site")).toBeInViewport();
});

// The one test of the room's own page load without the stand-in graphics.
test("without a graphics card, the plain page comes first and says why", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#content")).toBeVisible();
  await expect(page.locator("#notice")).toContainText("without a graphics card");
  await expect(page.getByRole("button", { name: "View the room" })).toBeVisible();
});
