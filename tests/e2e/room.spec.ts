// The room itself, checked through what the page says about it: the address,
// the title, the menu, the text panel and where the keyboard is.
import type { Page } from "@playwright/test";
import { expect, expectAddress, test, title } from "./fixtures";
import { standInGraphics } from "./stand-in";

const menu = (page: Page, name: string) => page.locator("#hud").getByRole("button", { name, exact: true });
const panel = (page: Page) => page.locator("#panel");
const panelTitle = (page: Page) => panel(page).locator("h2");
const tab = (page: Page, name: string) => panel(page).locator(".tabs").getByRole("button", { name });
const prompt = (page: Page) => page.getByLabel(/Terminal command/);
const entries = (page: Page) => page.evaluate(() => history.length);

async function expectView(page: Page, view: string, path: string) {
  await expect(menu(page, view)).toHaveAttribute("aria-current", "true");
  await expectAddress(page, path);
  if (view === "Room" || view === "Window") await expect(panel(page)).toBeHidden();
  else await expect(panelTitle(page)).toHaveText(view);
}

async function enter(page: Page) {
  // Loading takes a while the first time, without a graphics card.
  await page.locator("#start").click({ timeout: 60_000 });
  await expect(page.locator("html")).not.toHaveClass(/loading/);
}

async function open(page: Page, path: string) {
  await page.goto(path);
  await enter(page);
}

/** Waits for the camera to be where the view wants it, which it is once drawn. */
const drawn = (page: Page) =>
  page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

async function command(page: Page, text: string) {
  await expect(prompt(page)).toBeFocused();
  await page.keyboard.type(text);
  await page.keyboard.press("Enter");
}

test.beforeEach(async ({ page }) => standInGraphics(page));

test("the loading screen leads into the room", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#start")).toBeFocused({ timeout: 60_000 });
  await expect(page.locator("#loading-text")).toHaveText("The fire is lit.");
  await enter(page);
  await expectView(page, "Room", "/");
  await expect(menu(page, "Room")).toBeFocused();
});

test("the loading screen can be skipped for the plain page", async ({ page }) => {
  await page.goto("/homelab");
  await page.getByRole("button", { name: "Read the plain page" }).click();
  await expect(page.locator("#homelab")).toBeInViewport();
  await expect(page.locator("#homelab")).toBeFocused();
});

test.describe("a deep link opens its view", () => {
  const links = [
    ["/projects", "Projects", "Projects", "Work"],
    ["/projects/work", "Projects", "Projects: Work", "Work"],
    ["/projects/personal", "Projects", "Projects: Personal", "Personal"],
    ["/homelab", "Homelab", "Homelab", null],
    ["/window", "Window", "Window", null],
  ] as const;
  for (const [path, view, name, openTab] of links) {
    test(path, async ({ page }) => {
      await open(page, path);
      await expectView(page, view, path);
      await expect(page).toHaveTitle(title(name));
      await expect(menu(page, view)).toBeFocused();
      if (openTab) await expect(tab(page, openTab)).toHaveAttribute("aria-pressed", "true");
    });
  }

  test("/about, ready to type", async ({ page }) => {
    await open(page, "/about");
    await expectView(page, "About", "/about");
    await expect(prompt(page)).toBeFocused();
  });

  for (const [path, view, id] of [
    ["/projects/work/servicetarget", "Projects", "servicetarget"],
    ["/homelab/networking", "Homelab", "networking"],
  ]) {
    test(`${path}, scrolled to the entry`, async ({ page }) => {
      await open(page, path);
      await expectView(page, view, path);
      await expect(panel(page).locator(`[data-entry="${id}"] :is(h3, h4)`)).toBeInViewport();
      expect(await panel(page).evaluate((p) => p.scrollTop)).toBeGreaterThan(0);
    });
  }
});

test("the menu, Back, Forward and Escape", async ({ page }) => {
  await open(page, "/");
  for (const [view, path] of [
    ["About", "/about"],
    ["Projects", "/projects"],
    ["Homelab", "/homelab"],
    ["Window", "/window"],
  ]) {
    await menu(page, view).click();
    await expectView(page, view, path);
  }
  await page.goBack();
  await expectView(page, "Homelab", "/homelab");
  await page.goBack();
  await expectView(page, "Projects", "/projects");
  await page.goForward();
  await expectView(page, "Homelab", "/homelab");
  await expect(page.locator("#announce")).toContainText("Homelab");
  await page.keyboard.press("Escape");
  await expectView(page, "Room", "/");
});

test("changing tab keeps one history entry", async ({ page }) => {
  await open(page, "/");
  await menu(page, "Projects").click();
  const before = await entries(page);
  await tab(page, "Personal").click();
  await expectAddress(page, "/projects/personal");
  await page.keyboard.press("ArrowLeft");
  await expectAddress(page, "/projects/work");
  await page.keyboard.press("ArrowRight");
  await expectAddress(page, "/projects/personal");
  expect(await entries(page)).toBe(before);
  await page.goBack();
  await expectView(page, "Room", "/");
  await page.goForward();
  await expect(tab(page, "Personal")).toHaveAttribute("aria-pressed", "true");
});

test("a shortcut with a modifier is left to the browser", async ({ page }) => {
  await open(page, "/projects/personal");
  for (const shortcut of ["Alt+ArrowLeft", "Control+ArrowLeft", "Meta+ArrowLeft"]) await page.keyboard.press(shortcut);
  await expectAddress(page, "/projects/personal");
  await expect(tab(page, "Personal")).toHaveAttribute("aria-pressed", "true");
});

test("the terminal answers commands", async ({ page }) => {
  await open(page, "/about");
  await command(page, "help");
  await expect(page.getByRole("log")).toContainText("cat <file>");
  await command(page, "cat homelab.txt");
  await expect(page.getByRole("log")).toContainText("Plex for media");
});

test("Escape quits a game, then leaves the monitor", async ({ page }) => {
  await open(page, "/about");
  await command(page, "snake");
  await expect(page.locator("#game")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#game")).toBeHidden();
  await expectView(page, "About", "/about");
  await expect(prompt(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expectView(page, "Room", "/");
});

test("Back quits a game, and keeps the keyboard somewhere visible", async ({ page }) => {
  await open(page, "/");
  await menu(page, "About").click();
  await command(page, "snake");
  await page.locator("#restart").focus();
  await page.goBack();
  await expectView(page, "Room", "/");
  await expect(page.locator("#game")).toBeHidden();
  await expect(menu(page, "About")).toBeFocused();
  await page.goForward();
  await expectView(page, "About", "/about");
  await expect(page.locator("#game")).toBeHidden();
});

test("the plain page and the room keep your place", async ({ page }) => {
  await open(page, "/homelab");
  await menu(page, "Plain page").click();
  await expect(page.locator("#homelab")).toBeInViewport();
  await expectAddress(page, "/homelab");
  await page.getByRole("button", { name: "View the room" }).click();
  await expectView(page, "Homelab", "/homelab");
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test("View the room drops ?plain", async ({ page }) => {
  await page.goto("/projects/personal?plain");
  await page.getByRole("button", { name: "View the room" }).click();
  await expect(page.locator("html")).not.toHaveClass(/loading/, { timeout: 60_000 });
  await expectView(page, "Projects", "/projects/personal");
});

// Where things are on screen at this window size with reduced motion. A change
// to the camera or the room may move them.
test.describe("clicking in the room", () => {
  for (const [name, x, y, view, path] of [
    ["the left monitor", 400, 345, "About", "/about"],
    ["the right monitor", 558, 345, "Projects", "/projects"],
    ["the server rack", 90, 500, "Homelab", "/homelab"],
    ["the window", 290, 200, "Window", "/window"],
  ] as const) {
    test(name, async ({ page }) => {
      await open(page, "/");
      await drawn(page);
      await page.mouse.click(x, y);
      await expectView(page, view, path);
    });
  }

  test("a tab on the monitor", async ({ page }) => {
    await open(page, "/projects");
    await drawn(page);
    await page.mouse.click(387, 109);
    await expectAddress(page, "/projects/personal");
    await expect(tab(page, "Personal")).toHaveAttribute("aria-pressed", "true");
  });
});

// A room with holes in it, or no light, is worse than the plain page.
for (const [what, file] of [
  ["model", "models/mug.glb"],
  ["light map", "lightmaps/room_fire.webp"],
]) {
  test(`a ${what} that fails to load leaves the plain page, and can be tried again`, async ({ page, allow }) => {
    allow(new RegExp(file.replace(".", "\\.")));
    await page.route(`**/${file}*`, (route) => route.abort());
    await page.goto("/homelab");
    await expect(page.locator("#notice")).toContainText("could not be loaded", { timeout: 60_000 });
    await expect(page.locator("html")).not.toHaveClass(/loading/);
    await expect(page.locator("#homelab")).toBeInViewport();
    await expect(page.locator("#homelab")).toBeFocused();

    await page.unroute(`**/${file}*`);
    await page.getByRole("button", { name: "View the room" }).click();
    await expect(page.locator("html")).not.toHaveClass(/loading/, { timeout: 60_000 });
    await expectView(page, "Homelab", "/homelab");
  });
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });

  test("a link to /about does not open the keyboard", async ({ page }) => {
    await open(page, "/about");
    await expectView(page, "About", "/about");
    await expect(menu(page, "About")).toBeFocused();
    await expect(menu(page, "Keyboard")).toBeVisible();
  });
});
