# Views

The places the camera can go. Each is a `RoomView` (`types.ts`), listed in `index.ts`; `room.ts` makes its menu button, clicks, text panel and announcement from that.

| File         | View                                                 |
| ------------ | ---------------------------------------------------- |
| `window.ts`  | Out of the window                                    |
| `monitor.ts` | Each monitor, with the controls of its app           |
| `rack.ts`    | The server rack                                      |
| `section.ts` | `sectionView`, for any view of a section of the page |

Menu buttons follow the order in `index.ts`, after "Room".

## A view of a new section

Something in the room that opens a part of the page, as the rack does.

1. In `index.html`, add `<section id="books" data-screen="shelf">` with an `<h2>`, and a link to `#books` in the `<nav>`. The `id` is its address and the `<h2>` its label.
2. In `../../router.ts`, add `"shelf"` to `Side`.
3. In `../room.ts`, add it to `sections`. The type check points here if you forget.
4. Create `shelf.ts`:

   ```ts
   export function shelfView({ sections, scene }: ViewContext) {
     const shelf = new THREE.Group();
     shelf.name = "bookshelf"; // filled by public/models/bookshelf.glb
     const front = new THREE.Object3D(); // what the camera faces, along its +Z
     front.position.set(0, 1, 0.2);
     shelf.add(front);
     scene.add(shelf);
     return sectionView({
       name: "shelf",
       section: sections.shelf,
       target: shelf,
       face: front,
       size: { width: 0.8, height: 1.2 },
     });
   }
   ```

5. Add it to `index.ts`. For its model, see `../../scene/models/CLAUDE.md`.

The pages for its addresses are written at build time without further changes.

## A view without a section

Somewhere to look, as the window is.

1. In `../../router.ts`, add it to `PLACES` with a title and description. That gives it an address and a page.
2. Write its file, using `window.ts` as the example. `shot` returns where the camera stands and looks.
3. Add it to `index.ts`.

## Things to know

- `target` is what gets clicked: the object or anything inside it. It must have geometry under it, and the desk hides what is behind it.
- `controls` is what keys, drags, clicks and the wheel do while there (`../controls.ts`). `{}` is fine.
- Change views with `navigate` or `go` in `room.ts`, which write the address.
- `../../router.ts` must not import Three.js, or the plain page would need it.
- Add its address to `tests/unit/router.test.ts`, and a click and deep link to `tests/e2e/room.spec.ts`. The click tests depend on screen positions.
