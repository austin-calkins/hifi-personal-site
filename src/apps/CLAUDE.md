# Monitor apps

What runs on a monitor, chosen by a section's `data-app` attribute in `index.html`. Each app is a folder giving both its screen and its controls, so the room needs no changes for a new one.

| Path        | What it is                                                 |
| ----------- | ---------------------------------------------------------- |
| `types.ts`  | `MonitorApp`, `CreateApp` and `AppHost`                    |
| `index.ts`  | Every app by name                                          |
| `terminal/` | The terminal; it has its own `CLAUDE.md` for commands      |
| `tabs/`     | Tabbed timelines: `screen.ts` draws, `controls.ts` answers |

## Adding an app

1. Create `<name>/screen.ts`, returning a `Screen` (`../scene/canvas.ts`):

   ```ts
   export function createPhotos(section: HTMLElement): Screen {
     const screen = canvasScreen((ctx) => {
       chrome(ctx, textOf(section.querySelector("h2")!), "#101c2c");
     });
     screen.redraw();
     return { texture: screen.texture, update() {}, finish() {} };
   }
   ```

2. Create `<name>/app.ts`, joining it to its controls:

   ```ts
   export const createPhotosApp: CreateApp = (section) => {
     const screen = createPhotos(section);
     return { screen, createControls: ({ arrange }) => ({ /* Controls */ }) };
   };
   ```

3. Add it to `APPS` in `index.ts`.
4. Give a section `data-app="<name>"` in `index.html`. There are two monitors, `data-screen="left"` and `"right"`; a third needs a view of its own (`../room/views/CLAUDE.md`).

## Things to know

- Take content from the section, never write it in TypeScript. The section is also the plain page and the text panel, so it must read well as HTML.
- Redraw only when the picture changes, as each redraw uploads the canvas again. `update(dt)` runs every frame.
- `finish` shows the end of any animation, for visitors who prefer reduced motion.
- `Controls` is in `../room/controls.ts`; implement only what the app needs. Everything must work by touch as well as by key.
- `fill` adds to the text panel after the section has been copied into it.
- `AppHost.arrange` is for when `surroundings()` changes. `chooseTab` writes a tab's address; tab names in addresses come from `[data-tab]` and its `<h3>`.
- The Restart and Quit buttons (`#game`) are wired to the terminal. A second app that wants them has to share them.
- A section without a known `data-app` gets the terminal.
