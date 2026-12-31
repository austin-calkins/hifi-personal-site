# Models

`list.ts` names every Blender model; `load.ts` fetches them into the room. A model called `mug` is `public/models/mug.glb`, and fills the group called `mug`.

## Adding a model

1. In Blender, export `public/models/<name>.glb`, with the origin where the model's group is. For a prop on the desk, or one with no group of its own, that is the middle of the room, so model it where it stands. Units are metres.
2. Add `{ name: "<name>" }` to `MODELS` in `list.ts`.
3. Add the name to a group under `lightMaps.groups` in `../layout.json`: `things` for props, `room` for the building. The site has no lights, so a model left out is black.
4. Run `npm run bake`. Bake again after any change to the model.

## Options

| Field          | Use it when                                                                               |
| -------------- | ----------------------------------------------------------------------------------------- |
| `onDesk`       | It stands on the desk. It then hides what is behind it from clicks                        |
| `baked: false` | It is painted in Blender and needs no light map. Leave it out of `layout.json`            |
| `dress`        | The loaded model needs changing, such as swapping a material or adding something animated |

## Things to know

- A group of the same name, if something makes one (`desk.ts`, `rack.ts`, `outdoors.ts`, a view), says where the model goes. Otherwise an empty one is made at the middle of the room.
- A model exported somewhere other than where it stands also needs an entry in `PLACES` in `blender/bake.py`, so that it is lit in place.
- Objects the site finds by name must be in `KEEP` in `blender/bake.py`, or baking joins them with the rest.
- Sizes and places that Blender needs too go in `../layout.json`.
- Every model must load, or the visitor gets the plain page.
- To make it clickable, see `../../room/views/CLAUDE.md`.

`npm test` checks that each model has a file, a light map group and a second UV map.
