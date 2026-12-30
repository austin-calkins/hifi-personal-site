# Simplification and improvement opportunities

A review of the code on the `refactor` branch, 30 December 2026. The sections below describe the code **as it was before** the changes.

## Status

All 12 items were carried out the same day. Type check, lint, 61 unit tests and the browser tests pass, including all of them against the Docker image.

| Measure | Before | After |
| --- | --- | --- |
| Draw calls, room view | 449 | 93 |
| Draw calls, rack view | 311 | 60 |
| Script downloaded for the plain page | 701 kB | 7 kB |

Draw calls were counted in Chromium drawing in software. Screenshots of the room look the same before and after. Frame rate and load time on a real phone were not measured.

Where the work differs from what is written below:

- **Item 3:** the `.blend` files other than stage 5's are still committed. Whether to ignore them depends on whether you edit them by hand.
- **Item 4:** option A. A model or light map that fails to load now leaves the plain page, and "View the room" tries again.
- **Item 9:** also added content hashes to model and light map addresses (from item 12).

**Starting point:** type check, all 52 unit tests and the build pass. The browser tests were not run for this review. The code is in good shape: files are small apart from `main.ts`, comments explain why, and the content really does live only in `index.html`. Most of what follows is leftovers from building the site in stages.

Line counts below are estimates.

## Summary

| # | Item | Kind | Value | Effort | Risk |
| --- | --- | --- | --- | --- | --- |
| 1 | [Fix keyboard shortcuts being captured](#1-modified-arrow-keys-change-the-view) | Bug | Medium | Small | Low |
| 2 | [Fix out-of-date docs](#2-the-readme-has-drifted) | Docs | Medium | Small | None |
| 3 | [Remove dead code and files](#3-leftovers-that-can-go) | Simplify | Medium | Small | Low |
| 4 | [Decide whether to keep placeholders](#4-placeholders-and-the-live-lights) | Simplify | High | Medium | Medium |
| 5 | [Split `main.ts`](#5-split-maints) | Simplify | High | Medium | Medium |
| 6 | [One interface for screens](#6-give-every-screen-the-same-interface) | Simplify | High | Medium | Medium |
| 7 | [One source for shared numbers](#7-values-copied-between-files) | Simplify | Medium | Medium | Low |
| 8 | [Parse HTML properly at build time](#8-route-pagesjs-reads-html-with-regular-expressions) | Robustness | Medium | Small | Low |
| 9 | [Load Three.js only when needed](#9-the-plain-page-downloads-threejs) | Performance | Medium | Medium | Medium |
| 10 | [Fewer draw calls](#10-draw-calls) | Performance | Medium | Medium | Medium |
| 11 | [Add a linter and formatter](#11-tooling) | Tooling | Medium | Small | Low |
| 12 | [Small site polish](#12-small-site-and-server-gaps) | Polish | Low | Small | Low |

## Bugs and inaccuracies

### 1. Modified arrow keys change the view

The `keydown` handler in [`src/main.ts`](../src/main.ts) does not check for Alt, Ctrl or Meta before handling arrows for the window view and the tabs. The terminal does check ([`src/input.ts`](../src/input.ts), `key()`), and so do the nav links.

On the Personal tab, Alt+Left (browser Back) would switch to the Work tab and rewrite the current history entry before the browser goes back. Found by reading the code; not reproduced.

**Fix:** return early when a modifier is held, and add a browser test.

### 2. The README has drifted

- It says the view outside comes from `blender/stage5.py`. It comes from `stage6.py`; running stage 5 puts the old low-polygon view back. Stage 9 (the server rack) is not mentioned.
- It says the site flickers the model's object named `flames`. [`src/scene/models.ts`](../src/scene/models.ts) removes that object and adds the fire from code.
- The list of replaceable models leaves out `server_rack`.
- The project layout lists `route-pages.js` under `tests/` (it is in `tools/`) and leaves out `input.ts`, `canvas.ts`, `terminal.ts`, `snake.ts`, `projects.ts`, `fire.ts` and `rack.ts`.

A shorter layout that lists folders, not files, would drift less.

## Simplification

### 3. Leftovers that can go

- **`blender/stage5.py` and `stage5.blend`:** superseded by stage 6. Git history keeps them.
- **`scene.fog`** in `main.ts`: it starts 20 m away. The room is closer than that, and the terrain model, stars and snow turn fog off. Only the placeholder mountains use it.
- **`export` on `createSoundscape`** ([`src/sound.ts`](../src/sound.ts)): nothing else imports it.
- **The `[hidden]` rules** in [`src/style.css`](../src/style.css): several selectors and three separate rules undo `display` settings. One `[hidden] { display: none !important; }` replaces them.
- **Overlay colours:** `--card`, `--wood` and `--amber` are defined on `#content` only, so the overlay repeats the hex values. Move them to `:root`.
- **Shader noise:** `hash` and `noise` are written out three times (the fire, the sky and the frost). A small `glsl.ts` would hold them; `fbm` differs between its two users.
- **`.blend` files:** about 27 MB of generated binaries are committed, mostly `stage6.blend`. If you are not editing them by hand, ignore them and let the scripts make them. This does not shrink existing history.

### 4. Placeholders and the live lights

Every model in `MODELS` now exists, so the primitive room is only seen if a download fails. It costs:

- [`src/scene/cabin.ts`](../src/scene/cabin.ts), apart from `WINDOW` and `WALL_Z`
- the box meshes in `desk.ts` and `rack.ts`, and `materials.ts` with them
- `placeholderTerrain()` in `outdoors.ts`
- the `live` lights in `main.ts`, which duplicate the ones in `bake.py`
- all of the real-time shadow setup: once the baked light applies, no lights are left in the scene, so `shadowMap`, `castShadow`, `receiveShadow` and the loader's `noShadow` handling only serve the fallback

**Option A (recommended):** replace placeholders with empty named groups, and show the plain page with a notice if a model or light map fails. Roughly 150 lines go, and one of the two copies of the lighting with them.

**Option B:** keep them, as useful scaffolding while you are still learning to model.

Under option A, keep `noShadow` in the Blender scripts, because `bake.py` reads it. The test "a model that fails to load does not stop the room" would change to expect the plain page, and `CLAUDE.md` would need updating.

### 5. Split `main.ts`

It is 550 lines, and about 450 of them are inside one `start()` function whose parts share variables. Natural pieces:

| New module | What moves |
| --- | --- |
| `camera.ts` | `home`, `goal`, `look`, `turn`, `aim`, easing |
| `panel.ts` | `fillPanel`, `showTab`, `reveal` |
| `pointer.ts` | ray casting, clicking, dragging, wheel |
| `loading.ts` | `load`, `run`, progress and the start button |

What stays is wiring and the view state. `aim()` can take the space left free on screen as an argument instead of reading `hud`, `panel` and `gameBar` itself, which also makes it unit testable.

### 6. Give every screen the same interface

`main.ts` finds which side is the terminal and which has tabs, casts to `Terminal` or `Tabbed`, and then branches on `focused === terminalSide` or `tabbedSide` in the key, click, drag, wheel, focus and arrange code. Pointer handling is split too: `main.ts` and `input.ts` each attach their own `pointerdown`, `pointermove` and `lostpointercapture` to the canvas, and each tracks drag distance with the same threshold of 5.

If each screen offered the same optional methods, `main.ts` would call whichever one is focused:

```ts
interface ScreenView extends Screen {
  focus?(): void;
  blur?(): void;
  key?(e: KeyboardEvent): void;
  drag?(dx: number, dy: number): void;
  wheel?(dy: number): void;
  click?(u: number, v: number): void;
}
```

This also removes a hidden limit: a second `tabs` or `terminal` section would be drawn but would not respond. While there, export the drag scale from `canvas.ts`; `1280 / innerWidth` is written out twice.

Do this together with item 5, since both touch the same lines.

### 7. Values copied between files

| Value | Copies |
| --- | --- |
| Monitor and rack positions | `desk.ts`, `rack.ts`, `bake.py` |
| Light colours, strengths, positions | `main.ts`, `bake.py` |
| Light map groups and range | `light.ts`, `bake.py` |
| Haze colour | `main.ts`, `outdoors.ts`, `stage5.py`, `stage6.py` |
| Rack units | `rack.ts`, `stage9.py` |
| `slugOf` | `router.ts`, `route-pages.js` |

A `layout.json` that both TypeScript and Python read would remove the first three rows, which are the ones that fail silently: the light would be baked for the wrong place. Items 3 and 4 remove some copies on their own.

### 8. `route-pages.js` reads HTML with regular expressions

It only works while `<article>` has `id` as its sole attribute, `<h4>` and `<p>` have none, and `data-screen` sections are not nested. Adding a `class` to a paragraph would quietly change a description.

`happy-dom` is already installed, so the plugin can query a real document, with the same selectors as `router.ts`. The test that compares the two stays useful.

## Performance

### 9. The plain page downloads Three.js

The build is one script of 701 kB (183 kB gzipped). Visitors who see only the plain page (`?plain`, no WebGL, no graphics card) still download and run all of it, and those without a graphics card also build the renderer and screens.

Keep the router and plain page behaviour in a small entry script, and `import()` the room when it is first wanted. A failed import needs the same fallback to the plain page that a thrown error gets now.

### 10. Draw calls

| Source | Draw calls per frame |
| --- | --- |
| `cabin.glb` | up to 280 (33 materials) |
| `server_rack.glb` | up to 79 (11 materials) |
| Rack status lights | up to 59, one mesh and material each |
| Everything else | about 50 |

The figures are counted from the model files, not measured in a browser, and objects off screen are skipped.

- Join static objects that share a material after baking, in `bake.py`. Keep the ones the site finds by name (`flames`, `fire_logs`) separate. The light map UVs survive a join.
- Draw the rack lights as one `InstancedMesh`, blinking them by setting colours.

Measure first on a slow phone. If it already holds its frame rate, this is not worth doing.

## Tooling and site

### 11. Tooling

- Add Biome, or ESLint and Prettier, and run it in `test.yml`. Some lines are near 200 characters.
- Add `engines` to `package.json`, or an `.nvmrc`. The Node version is stated in the README, the Dockerfile, the dev container and the workflow.
- Add one script that runs the Blender stages and then the bake, so the bake cannot be forgotten locally. The unit tests already catch a missing second UV map.
- Possible unit tests: `wrap()` in `canvas.ts`, and command history in `input.ts`.

### 12. Small site and server gaps

- There is no favicon, so browsers ask for `/favicon.ico` and get a 404.
- Unknown paths show nginx's bare 404 page. A small page with a link home would be friendlier.
- The `types` block in [`nginx.conf`](../nginx.conf) replaces nginx's defaults. Before adding a `robots.txt` or `sitemap.xml`, include `mime.types` and add only the `glb` type.
- Models and light maps are revalidated on every visit. Content hashes in their names would let them be cached like `/assets/`.

## Suggested order

1. Items 1 to 3: small, safe, and they tidy the ground.
2. Decide item 4, since it changes how much there is to refactor.
3. Items 5 and 6 together, then run the browser tests.
4. Items 7, 8 and 11 whenever convenient.
5. Items 9 and 10 only if load time or frame rate matters to you.

## Worth leaving alone

- `router.ts` having no Three.js in it, and content staying in `index.html`.
- The procedural fire and sound: compact, self-contained, and nothing to license.
- `tools/test.js`: it looks odd, but it works around a real Windows problem.
