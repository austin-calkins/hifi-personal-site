# Automated testing: staged plan

Goal: a change that breaks the site is caught before it is published, without anyone clicking through it by hand.

Earlier plans are in [`archive/`](archive/). The Blender coordinates for each model are in [`archive/initial-site-plan.md`](archive/initial-site-plan.md).

## Layers

| Layer | Tool | Covers | Runs |
| --- | --- | --- | --- |
| Unit | Vitest | Logic that needs no browser | `npm test`, in seconds |
| Browser | Playwright | The built site in a real browser: plain page, then the room | `npm run test:e2e` |
| Image | Playwright against Docker | What only nginx does | CI, and by hand |

## Decisions

| Question | Choice | Why |
| --- | --- | --- |
| Test runner | Vitest | Uses the Vite setup already here |
| Browser driver | Playwright | Starts the server itself, and also drives Firefox, WebKit and phone sizes |
| Which build do browser tests use? | `npm run build` then `npm run preview` | Models are compressed and route pages written only at build time |
| How do tests see the room? | Through the page: address, title, menu state, panel, focus | The canvas cannot be queried, and these are what a visitor relies on |
| Compare screenshots? | Not at first | Snow, fire and different graphics hardware make them fail for no reason |
| Should a failing test block publishing? | Yes | Today a push to `main` publishes `latest` unchecked |

## Stage 1: Unit tests

- [x] Add Vitest and `happy-dom`, with `npm test`. Tests go in `tests/unit/`, type checked by their own `tsconfig`.
- [x] `src/router.ts`, using the real `index.html`: every path round trips; unknown paths and old `#` links are corrected; a new view adds a history entry and a tab change does not; `?plain` is kept and dropped.
- [x] `tools/route-pages.js`: run the plugin on a temporary folder and check the titles, descriptions, escaping, and the tags with and without `SITE_URL`.
- [x] The two agree: every page the build writes is a path the router accepts, with the same title. They read `index.html` in different ways, so they can drift apart.
- [x] `src/apps/terminal/games/snake.ts`: turning, no reversing, eating, hitting a wall, the best score surviving a restart.
- [x] `src/quality.ts`: feed `watchFrameRate` made-up frame times and check when it lowers the resolution and when it gives up.
- [x] `src/apps/terminal/terminal.ts`: `help`, `ls`, `cat` and an unknown command, with a stand-in for the canvas.
- [x] Assets: each name in `MODELS` has a `.glb`, each light map exists, and compression keeps object names and the second UV map.

**Done when:** `npm test` passes, and breaking a route name or a snake rule makes it fail.

## Stage 2: The plain page in a browser

- [x] Add Playwright, with `npm run test:e2e` building and serving the site. Tests go in `tests/e2e/`.
- [x] Fail any test that logs a console error or requests a missing file.
- [x] Each route shows its title and scrolls to its part; reload keeps it.
- [x] Nav links, Back, Forward and old `#` links.
- [x] `?plain` requests no models or light maps.
- [x] With JavaScript off, and with WebGL unavailable, the content and links are all there.
- [x] A phone-sized run.

**Done when:** the routing checks in the archived routing plan that don't need the room run by themselves.

## Stage 3: The room in a browser

Test machines usually have no graphics card, and the site then shows the plain page first (`isSoftwareRendered` in `src/quality.ts`).

- [x] Try this first: in the test, report an ordinary graphics card before the site's scripts run, with no test code in the site. Result: software drawing managed about 7 frames a second at any window size, and the frame rate check gave up. The test now also reports frame times 1/60 s apart (`tests/e2e/stand-in.ts`), so the site needs no switch.
- [x] Loading screen → "Enter the room".
- [x] Each deep link opens its view, with the right panel, tab and focus.
- [x] Menu buttons, tabs, Escape, and Back and Forward.
- [x] The terminal: type `help` and `cat`, and read the reply from its log. Start `snake`, then leave with Escape and with Back.
- [x] "Plain page" and "View the room" keep the place.
- [x] One test without the stand-in: software drawing gets the plain page and the notice.
- [x] One test where a model fails to load: the room still opens, with the live lights.

Clicking things in the 3D scene depends on screen positions, so keep it to one test per object (each monitor, a monitor tab, the rack, the window) at a fixed size, with reduced motion.

**Done when:** the suite passes ten times running on a machine without a graphics card.

## Stage 4: The Docker image

- [x] Run the route tests against the container, by giving Playwright its address.
- [x] Check status codes: each route and its trailing slash give 200; made-up paths and missing files give 404.
- [x] Check cache headers: `immutable` for `/assets/`, `no-cache` for pages.

**Done when:** a mistake in `nginx.conf` or the `Dockerfile` fails a test.

## Stage 5: Run it in CI

- [x] Add `.github/workflows/test.yml`: type check, unit tests, browser tests and image tests. `docker.yml` calls it, so it runs on its pull requests, pushes and tags.
- [x] Make publishing in `docker.yml` wait for those tests, and for the image tests.
- [x] Keep Playwright's report and traces when a run fails.
- [x] Have the dev container install Playwright's browser.
- [x] Update `README.md` and `CLAUDE.md`, which says there are no tests.
- [ ] In the GitHub settings, require the tests before merging (by hand).

**Done when:** a pull request that breaks a route cannot be merged or published.

## Later, if wanted

- Firefox and WebKit runs.
- Automated accessibility checks with `@axe-core/playwright`.
- A few screenshot comparisons, made and checked in one fixed container.

## Still checked by hand

How the room looks, the sound, a real phone's keyboard, a screen reader, and a link preview in a real chat app.
