# The terminal

The screen for `data-app="terminal"`. The interfaces are in `types.ts`.

| File          | What it does                                                |
| ------------- | ----------------------------------------------------------- |
| `terminal.ts` | Draws the screen, and runs what is entered                  |
| `controls.ts` | Keys, taps and swipes, through a hidden text field          |
| `files.ts`    | The page's sections as files                                |
| `lines.ts`    | Output lines and colours                                    |
| `commands/`   | One file for each command; `index.ts` lists them            |
| `games/`      | Game rules, with nothing about the terminal but `Direction` |

Adding a command or a program should not need changes to `terminal.ts` or `controls.ts`.

## Adding a command

1. Create `commands/<name>.ts`, exporting a `Command`:

   ```ts
   import { line } from "../lines";
   import type { Command } from "../types";

   export const echo: Command = {
     name: "echo",
     usage: "echo <text>",
     description: "repeat the text",
     run: (args) => [line(args.join(" "))],
   };
   ```

2. Add it to the array in `commands/index.ts`. Its place there is its place in `help`.
3. Add a test to `tests/unit/terminal.test.ts`.

- `name` is lower case: what is typed is lowered before matching. Arguments arrive as typed, split on spaces.
- `usage` is padded to 12 characters in `help`, so a longer one puts its description out of line.
- Return lines made with `line(text, color)`, taking colours from `lines.ts`. Long lines are wrapped for you, and the text is also read to screen readers. Return `[]` to print nothing.
- An error is a line of output, worded as a shell would: `cat: nope.txt: No such file`.
- `run` is synchronous.
- Use what `CommandContext` gives (`files`, `links`, `commands`, `clear`, `start`). If a command needs more, add it there and fill it in where `terminal.ts` builds the context.
- Content about the owner belongs in `index.html`, not in a command. Read it through `files`.

## Adding a program

A program takes over the screen, as `snake` does. It is a `Program`, started by a command:

```ts
let program: Program | undefined; // kept after quitting, to keep its state

export const clock: Command = {
  name: "clock",
  usage: "clock",
  description: "show the time",
  run(_, context) {
    context.start((program ??= createProgram()));
    return [];
  },
};
```

Then list the command as above. `commands/snake.ts` is the full example.

- `restart` is called on every start and by the Restart button.
- `update(dt)` runs every frame, with `dt` in seconds. Return true only when the picture changed, as each redraw uploads the canvas again. Make it true after `restart` too.
- `draw` paints the whole screen, `WIDTH` by `HEIGHT` from `../../../scene/canvas`. Call `chrome` for the title bar.
- `key` returns whether it used the key. Escape and Q quit and never reach it. Neither do Enter and Space while a button has focus.
- `swipe` and `tap` are how phones play. Starting a program closes the on-screen keyboard, so everything must work by touch.
- Programs keep running when the visitor prefers reduced motion, because they chose to start one. Keep movement to what the program needs.
- The hint drawn on screen should say how to play by key and by touch.

Put rules that can be tested without a canvas in `games/`, with tests like `tests/unit/snake.test.ts`.

## Checking

Run `npm run typecheck`, `npm test`, `npm run lint` and `npm run test:e2e`.
