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

There is no linter yet. CI runs the tests before publishing the image. The browser tests draw without a graphics card; `tests/e2e/stand-in.ts` opens the room anyway, so keep test-only switches out of the site. The click tests depend on screen positions.

## Architecture

- **Content lives in `index.html`.** Each `<section data-screen="left|right|rack">` is both the plain page (shown without JavaScript or WebGL) and the source for a monitor: `src/scene/screens.ts` draws it on the screen (style chosen by `data-app`) and its children are copied into the overlay panel. In a section with `data-app="tabs"`, each `[data-tab]` child is a tab (a timeline, named by its `<h3>`, one entry per `<h4>`), drawn by `src/scene/projects.ts`. Each entry is wrapped in an `<article>`, which the plain page styles as a timeline item or card (`class="timeline"` or `"cards"` on the container); read children with `blocksOf` in `src/scene/canvas.ts`. The contact links are in the page's `<header>`; the terminal and the About panel take them from there. The `rack` section has no screen: it fills the text panel when the server rack is chosen. Edit content there, not in TypeScript.
- **Every view has an address** (`src/router.ts`, which must stay free of Three.js so the plain page works without WebGL). Names come from `index.html`: a section's `id`, a tab's `<h3>` and an `<article>`'s `id`. In `src/main.ts`, change views with `navigate` or `go`, which write the address; `focus` and `show` do not. `tools/route-pages.js` writes a page for each address at build time, and nginx answers 404 for the rest, so a new kind of route needs adding there too.
- **`src/main.ts`** owns the renderer, lights, camera and input. Navigation moves a camera goal that the animation loop eases towards. The `has-3d` class on `<body>` switches between the plain page and the scene.
- **The terminal** (`src/scene/terminal.ts`) is the screen for `data-app="terminal"`: every section is a file it can `cat`, and `snake` (`src/scene/snake.ts`) plays a game in it. `src/input.ts` feeds it keys and swipes through a hidden text field, which is what opens a phone's keyboard.
- **`src/scene/`** builds the room from primitive placeholders. Units are metres, Y is up, and the window wall is at `z = -2`.
- **Blender models replace placeholders by name.** Add the name to `MODELS` in `src/scene/models.ts` and put `<name>.glb` in `public/models/`. The model is loaded into the placeholder group's coordinate space. Monitor screens are deliberately outside the replaceable groups because clicking and camera focus depend on them.
- The plain page's styles in `src/style.css` are scoped to `#content`, so they do not reach the text panel. They use no external fonts or assets. `public/room.webp` is a screenshot of the home view; take a new one when the room's look changes.
- **Lighting is baked.** `blender/bake.py` gives every static model a second UV map and writes light maps to `public/lightmaps/`; `src/scene/light.ts` applies them, with the fire in its own map so that it can flicker. Run the bake after changing a model, or a stage script that rebuilds one, or a light. The live lights in `src/main.ts` only cover loading and failure; `bake.py` has its own matching copies.
- The server rack (`src/scene/rack.ts`) is a replaceable `server_rack` group. Its blinking status lights are code and stay outside that group.
- The fire (flames, embers, sparks, glowing logs) is code in `src/scene/fire.ts`, added to the `cabin` model when it loads.
- `tools/compress-models.js` compresses the built models. It must not prune or merge: objects are found by name, and the second UV map looks unused. `public/models/` stays uncompressed.
- The models and light maps load the first time the room is shown, behind the loading screen in `index.html`. `src/quality.ts` lowers the resolution on slow hardware, and `src/sound.ts` synthesizes the sound.
- Animation (snow, fire flicker, rack lights, camera easing) respects `prefers-reduced-motion`.

## Constraints

The idea was inspired by felixrieseberg.com. Do not copy its models, textures, art or music.

## Plan

`docs/plan.md` holds the staged plan being worked on. Update its checkboxes as work lands. The earlier build plan, with the Blender coordinates for each replaceable model, is `docs/archive/initial-site-plan.md`.
