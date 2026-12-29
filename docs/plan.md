# Cabin portfolio: staged plan

A Montana log cabin in winter, a dual-monitor gaming PC, and mountains through the window.

Each stage ends with a site that works and could be published. Finish a stage's **Done when** list before starting the next.

## Current state

- [x] Vite, TypeScript and Three.js project
- [x] Placeholder cabin, window, mountains, pines and snow
- [x] Desk, two monitors, tower PC, keyboard, mouse, mug
- [x] Menu navigation with camera movement and a text panel
- [x] Plain HTML fallback
- [x] Model swapping by name (written, not yet tried with a real model)

## Stage 1: Foundations and content

Goal: a real site online while the room is still boxes.

- [ ] `git init` and a first commit
- [ ] Replace the placeholder name, about text and projects in `index.html`
- [ ] Add contact links
- [ ] Check that clicking each monitor works, not only the menu buttons
- [ ] Add a button that switches between the room and the plain page
- [ ] Deploy to Cloudflare Pages, Netlify or GitHub Pages

**Done when:** a public URL shows your own content on a desktop and on a phone.

## Stage 2: First Blender models

Goal: learn the path from Blender to the browser on small objects.

Blender skills: navigation, edit mode, extrude, bevel, simple materials, glTF export.

- [ ] `mug`
- [ ] `keyboard`
- [ ] `mouse`
- [ ] `pc_tower`, including its light strip as an emissive material

**Done when:** all four load from `public/models/` with the right size, position and color.

## Stage 3: Desk and monitors

Goal: the things visitors look at most.

Blender skills: modifiers (bevel, array, mirror), UV unwrapping, image textures.

- [ ] `desk`: rustic plank top and heavy legs, keeping the top at height 0.76 m
- [ ] `monitor_left` and `monitor_right` casings and stands
- [ ] Live screen content in place of the title cards, such as a terminal for About and a project gallery for Projects

**Done when:** screens are readable when zoomed in, and no model covers them.

## Stage 4: The cabin

Goal: a room that reads as rustic Montana.

Blender skills: linked duplicates, procedural materials, texture baking.

- [ ] `cabin`: notched logs, window frame, plank floor, ceiling beams
- [ ] Stone fireplace, which gives the existing fire light a visible source
- [ ] A few personal details: rug, shelf, lantern, antlers, coat hook
- [ ] CC0 assets from Poly Haven where modeling isn't worth it

The `cabin` model replaces the whole group, so it must include the walls, floor, ceiling and window frame together.

**Done when:** no placeholder boxes are visible from any camera position.

## Stage 5: The view outside

Goal: the mountains become the centerpiece.

Choose one approach:

| Approach | Good for | Cost |
|---|---|---|
| Model the terrain in Blender | True depth, consistent style | More modeling; watch the triangle count |
| A photo plus a depth map | Realism with little geometry | Needs a photo you have the rights to; limited camera movement |

- [ ] Layered ridges and a sky with a gradient, moon or stars
- [ ] Better snow: soft round flakes at varied sizes
- [ ] Frost on the window panes
- [ ] Optional: chimney smoke, an elk or a passing owl

**Done when:** the window looks good from the home view and from both monitor views.

## Stage 6: Baked lighting

Goal: soft shadows and warm bounced light. Start only once the models have stopped changing.

- [ ] Give static objects a second UV map for light
- [ ] Bake in Cycles: moonlight, lamp and fire
- [ ] Write the Three.js code that applies the light maps (`lightMap` on the second UV set); the current model loader does not do this
- [ ] Remove the live lights that the bake replaces
- [ ] Optional: tint the light from the screens to match what they show

**Done when:** the browser render is close to the Blender render, and nothing is lit twice.

## Stage 7: Polish and performance

- [ ] Loading screen
- [ ] Sound (fire, wind), off until the visitor turns it on
- [ ] Compress models and textures
- [ ] Lower quality or show the plain page on weak hardware
- [ ] Keyboard and screen reader check
- [ ] Test on a phone, an older laptop, Firefox, Chrome and Safari

**Done when:** the site loads quickly on a phone connection and animates smoothly on your oldest device.

## Model reference

To swap a model in, save it as `public/models/<name>.glb` and add `<name>` to `MODELS` in `src/scene/models.ts`.

Units are metres. With glTF's default "+Y up" export, a Three.js position `(x, y, z)` is `(x, -z, y)` in Blender.

| Name | Where to model it in Blender (X, Y, Z) |
|---|---|
| `mug` | base centered at `-0.6, 1.3, 0.76` |
| `keyboard` | base centered at `-0.04, 1.26, 0.76` |
| `mouse` | base centered at `0.3, 1.26, 0.76` |
| `pc_tower` | base centered at `0.82, 1.5, 0.76`; about 0.2 wide, 0.42 deep, 0.44 tall |
| `desk` | centered on `0, 1.45`; 1.9 wide, 0.75 deep, top at Z `0.76` |
| `monitor_left`, `monitor_right` | stand base at the origin, front facing -Y |
| `cabin` | floor at Z `0`, window wall at Y `2` |

The monitor screens are separate from the casings and stay in the code. Each is 0.62 × 0.35, centered at Z `0.29`, Y `-0.016`. Keep the casing's front at Y `-0.015` or further back.

## Ground rules

- Make your own models, textures and sound, or use assets whose licence allows it. Record credits in `docs/`.
- Content stays in `index.html`, so the plain page never falls behind the room.
