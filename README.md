# The Cabin

A personal portfolio site presented as a 3D room: a Montana log cabin in winter, a dual-monitor gaming PC, and mountains through the window. Built with Vite, TypeScript and Three.js, with no UI framework.

The room is currently built from primitive placeholder shapes, to be replaced one at a time with Blender models.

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
| `npm run typecheck` | Type check only |
| `npm run build` | Type check, then build to `dist/` |
| `npm run preview` | Serve the built site |

There are no tests or linter yet.

## Using the site

- Click a monitor, or its button, to zoom in and read that section.
- Press <kbd>Esc</kbd> or click **Room** to zoom back out.
- Click **Plain page** to read everything as an ordinary page, and **View the room** to return.

Without JavaScript or WebGL, the site is shown as a plain HTML page with the same content. If your system asks for reduced motion, the snow and fire flicker stop and the camera jumps instead of gliding.

## Editing content

All content lives in [`index.html`](index.html). Each `<section data-screen="left">` or `<section data-screen="right">` is used twice:

- as part of the plain page
- as the source for a monitor: its `<h2>` is drawn on the screen and the section's contents are copied into the panel shown when you zoom in

The scene has one section per monitor.

## Adding Blender models

1. Export the model from Blender as glTF Binary (`.glb`).
2. Save it as `public/models/<name>.glb`, creating the folder if needed.
3. Add `<name>` to the `MODELS` array in [`src/scene/models.ts`](src/scene/models.ts).

The name must match one of the placeholder groups, and the model replaces that placeholder:

`desk`, `monitor_left`, `monitor_right`, `pc_tower`, `keyboard`, `mouse`, `mug`, `cabin`, `outdoors`

- **Scale:** 1 unit is 1 metre.
- **Position:** the model is loaded in the placeholder's coordinate space, so place it in Blender where it should sit, not at the origin. For monitors, the origin is the point on the desk where that monitor stands.
- **Axes:** Three.js is Y-up. Blender's glTF exporter converts from Z-up by default, so a point at `(x, y, z)` in the scene is `(x, -z, y)` in Blender.
- **Screens:** the monitor screens are not part of the replaceable models, because clicking and camera focus depend on them. Model only the casing and stand.
- **Outdoors:** replacing `outdoors` also removes the falling snow.

## Project layout

```text
index.html          Site content and page shell
src/
  main.ts           Renderer, lights, camera and input
  style.css         Plain page and overlay styles
  scene/
    cabin.ts        Room and window wall
    desk.ts         Desk, monitors and PC
    outdoors.ts     Ground, mountains, trees and snow
    materials.ts    Shared material and box helpers
    models.ts       Blender model loading
```

## Deploying

The site is packaged as a Docker image: nginx serving the built files on port 8080, as a non-root user.

```sh
docker build -t hifi-personal-site .
docker run --rm -p 8080:8080 hifi-personal-site
```

Then open <http://localhost:8080>. To publish it, tag the image for your registry and push it:

```sh
docker tag hifi-personal-site <registry>/hifi-personal-site:0.1.0
docker push <registry>/hifi-personal-site:0.1.0
```

TLS and the public hostname are left to the reverse proxy or ingress in front of the container.

## Credits

The idea was inspired by [felixrieseberg.com](https://felixrieseberg.com). Its models, textures, art and music are not used here.
