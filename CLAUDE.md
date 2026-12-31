# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

A personal portfolio site presented as a 3D room: a Montana log cabin in winter, a dual-monitor gaming PC, and mountains through the window. Vite, TypeScript and Three.js, with no UI framework. The owner knows JavaScript/TypeScript and is learning Blender.

## Commands

- `npm run dev` – development server
- `npm run typecheck` – type check the site and the tests
- `npm test` – unit tests (Vitest, `tests/unit/`)
- `npm run test:e2e` – browser tests (Playwright, `tests/e2e/`); set `BASE_URL` to test a running Docker image
- `npm run build` – type check, then build to `dist/`, compressing the models there
- `npm run preview` – serve the built site
- `npm run lint` / `npm run format` – Biome
- `npm run bake` – bake the light in Blender; `npm run models` regenerates every model first

CI runs the linter and tests before publishing the image. The browser tests draw without a graphics card; `tests/e2e/stand-in.ts` opens the room anyway, so keep test-only switches out of the site. The click tests depend on screen positions.

## Architecture

- **Content lives in `index.html`.** Each `<section data-screen="left|right|rack">` is both the plain page (shown without JavaScript or WebGL) and the source for a monitor: an app in `src/apps/` (chosen by `data-app`) draws it on the screen and its children are copied into the overlay panel. In a section with `data-app="tabs"`, each `[data-tab]` child is a tab (a timeline, named by its `<h3>`, one entry per `<h4>`), drawn by `src/apps/tabs/`. Each entry is wrapped in an `<article>`, which the plain page styles as a timeline item or card (`class="timeline"` or `"cards"` on the container); read children with `blocksOf` in `src/scene/canvas.ts`. The contact links are in the page's `<header>`; the terminal and the About panel take them from there. The `rack` section has no screen: it fills the text panel when the server rack is chosen. Edit content there, not in TypeScript.
- **Every view has an address** (`src/router.ts`, which must stay free of Three.js so the plain page works without WebGL). Names come from `index.html`: a section's `id`, a tab's `<h3>` and an `<article>`'s `id`. In `src/room/room.ts`, change views with `navigate` or `go`, which write the address; `focus` and `show` do not. `tools/route-pages.js` writes a page for each address at build time, and nginx answers 404 for the rest, so a new kind of route needs adding there too. Views that are not of a section are listed in `PLACES` in the router.
- **`src/main.ts`** is the plain page. It imports the room only when the room is wanted, so it must not import Three.js or anything that does.
- **`src/room/room.ts`** owns the renderer and the current view. Navigation sends the camera (`camera.ts`) to a view's shot, which the animation loop eases towards. Each view is a `RoomView` in `src/room/views/`, which gives its menu button, click target, shot and controls; it answers keys, clicks, drags and the wheel through the `Controls` interface (`controls.ts`). `pointer.ts` routes the mouse and touch to them. The `has-3d` class on `<body>` switches between the plain page and the scene.
- **`src/apps/`** holds what runs on the monitors, one folder for each app, with its screen and controls. In the terminal (`data-app="terminal"`) every section is a file it can `cat`, its commands are each a file, and it takes keys through a hidden text field, which is what opens a phone's keyboard.
- **`src/scene/`** holds what is in the room. Units are metres, Y is up, and the window wall is at `z = -2`. Sizes and places that Blender needs too are in `src/scene/layout.json`.
- **Models fill empty groups by name.** Each model listed in `src/scene/models/list.ts` loads `public/models/<name>.glb` into the group of that name, in its coordinate space. Monitor screens are deliberately outside those groups because clicking and camera focus depend on them. If a model or light map fails to load, the site shows the plain page.
- The plain page's styles in `src/style.css` are scoped to `#content`, so they do not reach the text panel. They use no external fonts or assets. `public/room.webp` is a screenshot of the home view; take a new one when the room's look changes.
- **Lighting is baked**, and the site has no lights of its own. `blender/bake.py` gives every static model a second UV map, joins its meshes that share a material (keeping those found by name), and writes light maps to `public/lightmaps/`; `src/scene/light.ts` applies them, with the fire in its own map so that it can flicker. Run `npm run bake` after changing a model, or a stage script that rebuilds one, or a light.
- The server rack's blinking status lights are code (`src/scene/rack.ts`) and stay outside its `server_rack` group.
- The fire (flames, embers, sparks, glowing logs) is code in `src/scene/fire.ts`, added to the `cabin` model when it loads.
- `src/apps/`, `src/apps/terminal/`, `src/room/views/` and `src/scene/models/` each have a `CLAUDE.md` on adding to them.
- `tools/compress-models.js` compresses the built models. It must not prune or merge: objects are found by name, and the second UV map looks unused. `public/models/` stays uncompressed. `tools/asset-versions.js` adds a content hash to model and light map addresses, which nginx caches for good.
- The models and light maps load the first time the room is shown, behind the loading screen in `index.html`. `src/quality.ts` lowers the resolution on slow hardware, and `src/sound.ts` synthesizes the sound.
- Animation (snow, fire flicker, rack lights, camera easing) respects `prefers-reduced-motion`.

## Constraints

The idea was inspired by felixrieseberg.com. Do not copy its models, textures, art or music.

## Plan

`docs/plan.md` holds the staged plan being worked on. Update its checkboxes as work lands. The earlier build plan, with the Blender coordinates for each replaceable model, is `docs/archive/initial-site-plan.md`.
