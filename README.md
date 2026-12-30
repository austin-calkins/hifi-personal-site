# The Cabin

A personal portfolio site presented as a 3D room: a Montana log cabin in winter, a dual-monitor gaming PC, and mountains through the window. Built with Vite, TypeScript and Three.js, with no UI framework.

The room started as primitive placeholder shapes, which are being replaced one at a time with Blender models.

## Getting started

### In a dev container

This needs only Docker, VS Code and the [Dev Containers](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-containers) extension. Open the folder in VS Code and run **Dev Containers: Reopen in Container** from the Command Palette. Dependencies are installed when the container is first created. Then, in a VS Code terminal:

```sh
npm run dev
```

After `package-lock.json` changes, such as after pulling, run `npm ci` in the container.

### On your own machine

Requires Node.js `^20.19.0` or `>=22.12.0`.

```sh
npm install
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run typecheck` | Type check the site and the tests |
| `npm run build` | Type check, then build to `dist/` |
| `npm run preview` | Serve the built site |

There is no linter yet.

## Tests

| Command | What it does |
| --- | --- |
| `npm test` | Unit tests, in a few seconds. Needs Node.js `^22.12.0` or newer. |
| `npm run test:e2e` | Builds the site and tests it in Chromium |

Before the first browser test, run `npx playwright install chromium`. The dev container does this itself.

The browser tests draw without a graphics card, as test machines do. [`tests/e2e/stand-in.ts`](tests/e2e/stand-in.ts) lets the room open anyway. The click tests in [`tests/e2e/room.spec.ts`](tests/e2e/room.spec.ts) use screen positions, so moving the camera or the desk means updating them.

To test the Docker image, including what nginx does, start it and give its address:

```sh
docker run --rm -d -p 8080:8080 hifi-personal-site
BASE_URL=http://localhost:8080 npm run test:e2e
```

In PowerShell, set the address with `$env:BASE_URL = "http://localhost:8080"` first.

The tests do not judge how the room looks or sounds, so check that by eye, along with a real phone and a screen reader.

## Using the site

- Once the room has loaded, click **Enter the room**.
- Click a monitor, or its button, to zoom in and read that section.
- Click the window, or its button, to step up to the glass. Drag or use the arrow keys to look around.
- Press <kbd>Esc</kbd> or click **Room** to zoom back out.
- Click **Sound off** to hear the fire and the wind, and **Sound on** to stop them. The site is silent until then.
- Click **Plain page** to read everything as an ordinary page, and **View the room** to return.

## Addresses

Every view has its own address, which can be shared, reloaded and walked through with Back and Forward.

| Path | Shows |
| --- | --- |
| `/` | The whole room |
| `/about` | The terminal |
| `/projects`, `/projects/work`, `/projects/personal` | The projects monitor and its tabs |
| `/homelab` | The server rack |
| `/window` | The view out of the window |
| `/projects/work/jb-hunt`, `/homelab/networking` | One entry. |

Add `?plain` to land on the plain page without loading the room.

Without JavaScript or WebGL, the site is shown as a plain HTML page with the same content. It also comes first in a browser that draws without a graphics card. On slow hardware the room is drawn at a lower resolution, and if that is not enough the site switches to the plain page. **View the room** still opens it. If your system asks for reduced motion, the snow and fire flicker stop and the camera jumps instead of gliding.

## Editing content

All content lives in [`index.html`](index.html). The `<header>` holds the name, job title, contact links and a picture of the room. Each `<section data-screen="left">`, `"right"` or `"rack"` is used twice:

- as part of the plain page
- as the source for a monitor or the server rack: its contents are drawn on the screen and copied into the panel shown when you zoom in

A monitor section's `data-app` attribute picks how its screen looks:

- `terminal`: the `<h2>` is the window title, each `<p>` is printed as text, and the header's contact links are listed with their addresses
- `tabs`: each `[data-tab]` child is a tab named by its `<h3>`, drawn as a timeline

Wrap each entry, starting at its heading, in an `<article>`, and give it an `id` that is unique on the page. The `id` ends the entry's address, so keep it when rewording the heading. A section's address comes from its `id` and a tab's from its `<h3>`, so a new one needs no code.

 On the plain page, `class="timeline"` or `class="cards"` on the container picks how the entries look.

`public/room.webp` is a 1600 × 900 screenshot of the home view without the menu, taken with reduced motion turned on. Take a new one when the room's look changes.

## Adding Blender models

1. Export the model from Blender as glTF Binary (`.glb`).
2. Save it as `public/models/<name>.glb`, creating the folder if needed.
3. Add `<name>` to the `MODELS` array in [`src/scene/models.ts`](src/scene/models.ts).

The name must match one of the placeholder groups, and the model replaces that placeholder:

`desk`, `monitor_left`, `monitor_right`, `pc_tower`, `keyboard`, `mouse`, `mug`, `cabin`, `terrain`

- **Scale:** 1 unit is 1 metre.
- **Position:** the model is loaded in the placeholder's coordinate space, so place it in Blender where it should sit, not at the origin. For monitors, the origin is the point on the desk where that monitor stands.
- **Axes:** Three.js is Y-up. Blender's glTF exporter converts from Z-up by default, so a point at `(x, y, z)` in the scene is `(x, -z, y)` in Blender.
- **Screens:** the monitor screens are not part of the replaceable models, because clicking and camera focus depend on them. Model only the casing and stand.
- **Outdoors:** `terrain` is the land outside the window. The sky, moon, stars, snow and frost stay in the code. An unlit material in the model is shown with its exact colors, with no tone mapping or fog.

The mug, keyboard, mouse and PC tower are generated by a script. To change them, edit [`blender/stage2.py`](blender/stage2.py) and rebuild:

```sh
blender --background --factory-startup --python blender/stage2.py
```

The desk and monitor casings come from [`blender/stage3.py`](blender/stage3.py), the cabin from [`blender/stage4.py`](blender/stage4.py), and the view outside from [`blender/stage5.py`](blender/stage5.py), all run the same way.

The lamp and fire are placed in [`blender/bake.py`](blender/bake.py) to match the cabin's fireplace and lantern, so move them together. [`src/main.ts`](src/main.ts) has live copies, used until the baked light has loaded. The site flickers the model's object named `flames`, and an object with a `noShadow` custom property casts no shadow.

### Baking the light

The room's light is computed ahead of time in Blender, for soft shadows and bounced light. After changing a model or a light, run:

```sh
blender --background --factory-startup --python blender/bake.py
```

It gives each model in `public/models/` a second UV map, writes the light maps to `public/lightmaps/`, and saves `blender/bake.blend` (not committed) so you can look at the lit scene. It takes under a minute on a recent graphics card. Add `-- 32` to the command for a quick, noisy bake while trying out a light.

A stage script writes its models without the second UV map, so bake again after running one. Also take a new `public/room.webp` if the look changes.

Each script overwrites its `.glb` files and its `.blend` file, so once you edit a `.blend` by hand, export from Blender and stop running that script. Blender is not part of the dev container.

### Compression

`npm run build` compresses the copies of the models in `dist/` with [meshopt](https://github.com/zeux/meshoptimizer) and turns their textures into WebP. See [`tools/compress-models.js`](tools/compress-models.js). The files in `public/models/` are left as Blender wrote them, so export and bake as usual. `npm run dev` serves them uncompressed, so check a new model with `npm run build` and `npm run preview` too.

## Project layout

```text
index.html          Site content and page shell
src/
  main.ts           Renderer, lights, camera and input
  router.ts         The address of each view
  quality.ts        Lowers the resolution on slow hardware
  sound.ts          The fire and wind, made as they play
  style.css         Plain page and overlay styles
  scene/
    cabin.ts        Room and window wall
    desk.ts         Desk, monitors and PC
    screens.ts      What the monitors show
    outdoors.ts     Sky, snow, frost and placeholder mountains
    materials.ts    Shared material and box helpers
    models.ts       Blender model loading
    light.ts        Baked light maps and the fire's flicker
tools/
  compress-models.js  Shrinks the models during the build
  test.js             Starts the unit tests
tests/
  unit/               Vitest
  e2e/                Playwright
  route-pages.js      Writes a page for each address during the build
```

## Branches

| Branch | What it holds |
| --- | --- |
| `main` | The site as deployed. Merging into it publishes `latest`. |
| `develop` | Work in progress and experiments. Pushing to it publishes `develop`, not `latest`. |
| Feature branches | One change each, started from `develop` and merged back by pull request. |

- **Releasing:** open a pull request from `develop` into `main` and merge it with a merge commit, not a squash, so the two branches keep a shared history. To give the release a version number, tag `main` afterwards, such as `v1.1.0`. Only tag commits on `main`, because any version tag also moves `latest`.
- **Urgent fixes:** branch from `main`, merge into `main`, then merge `main` into `develop`.
- **Dropping an experiment:** keep risky ones on their own feature branch until they are wanted, so that `develop` can still be released.

## Deploying

The site is packaged as a Docker image: nginx serving the built files on port 8080, as a non-root user.

```sh
docker build --build-arg SITE_URL=https://example.com -t hifi-personal-site .
docker run --rm -p 8080:8080 hifi-personal-site
```

Then open <http://localhost:8080>.

The build writes a page for each address with its own title and description, for link previews, and nginx answers any other path with 404. `SITE_URL` is the site's public address, without which previews have no picture. It can be left out.

### Publishing to Docker Hub

[`.github/workflows/docker.yml`](.github/workflows/docker.yml) builds the image on GitHub Actions and pushes it to `<username>/hifi-personal-site`. It first runs [`test.yml`](.github/workflows/test.yml), and publishes nothing if a test fails:

| Event | Image tags |
| --- | --- |
| Push to `main` | `latest`, `main`, `sha-<commit>` |
| Push to `develop` | `develop`, `sha-<commit>` |
| Tag such as `v1.2.3` | `1.2.3`, `1.2`, `latest`, `sha-<commit>` |
| Pull request to `main` or `develop` | Built to check it, not pushed |

It needs these settings in the GitHub repository, under **Settings → Secrets and variables → Actions**:

- a variable `DOCKERHUB_USERNAME`: your Docker Hub username
- a secret `DOCKERHUB_TOKEN`: a Docker Hub access token with read and write access
- optionally, a variable `SITE_URL`: the site's public address, such as `https://example.com`, for link previews

TLS and the public hostname are left to the reverse proxy or ingress in front of the container.

## Credits

The idea was inspired by [felixrieseberg.com](https://felixrieseberg.com). Its models, textures, art and music are not used here.
