import { defineConfig, devices } from "@playwright/test";

// Set BASE_URL to test a server that is already running, such as the Docker image.
const server = process.env.BASE_URL;
const local = "http://localhost:4183";
const still = { reducedMotion: "reduce" } as const;

export default defineConfig({
  testDir: "tests/e2e",
  forbidOnly: !!process.env.CI,
  // Each room draws as fast as it can without a graphics card, so go easy.
  workers: process.env.CI ? 1 : 2,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  expect: { timeout: 15_000 },
  use: {
    baseURL: server ?? local,
    trace: "retain-on-failure",
    // Draw in software even where there is a graphics card, as test machines do.
    launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
  },
  projects: [
    // Reduced motion turns off the plain page's smooth scrolling, which a test is
    // quick enough to interrupt, leaving the page a little short of its place.
    { name: "page", testMatch: "page.spec.ts", use: { ...devices["Desktop Chrome"], contextOptions: still } },
    { name: "phone", testMatch: "page.spec.ts", use: { ...devices["Pixel 7"], contextOptions: still } },
    {
      name: "room",
      testMatch: "room.spec.ts",
      timeout: 90_000,
      use: { viewport: { width: 960, height: 600 }, contextOptions: still },
    },
    // What only nginx does, so it needs the image.
    ...(server ? [{ name: "server", testMatch: "server.spec.ts" }] : []),
  ],
  webServer: server
    ? undefined
    : {
        // The route pages and compressed models exist only in a build.
        command: "npm run build && npm run preview -- --port 4183 --strictPort",
        url: local,
        reuseExistingServer: false,
        timeout: 180_000,
      },
});
