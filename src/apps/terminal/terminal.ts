import { BAR, canvasScreen, chrome, HEIGHT, MARGIN, MONO, type Screen, textOf, WIDTH, wrap } from "../../scene/canvas";
import { commands } from "./commands";
import { contactLinks, contents, createFiles, fileName } from "./files";
import { BACKGROUND, DIM, type Line, line, PROMPT } from "./lines";
import type { CommandContext, Program } from "./types";

export interface Terminal extends Screen {
  /** Shows what has been typed at the prompt, with the cursor at `caret`. */
  setInput(text: string, caret: number): void;
  /** Runs a command and returns the text it printed. */
  run(command: string): string;
  /** Scrolls back (positive) or forward through earlier output, in pixels of the screen. */
  scroll(pixels: number): void;
  /** The program that has the screen, while one does. */
  readonly program: Program | null;
  quit(): void;
}

/**
 * A terminal that types out an introduction, then takes commands.
 * Each section of the page is a file in it, so the text comes from index.html.
 */
export function createTerminal(section: HTMLElement, sections: HTMLElement[]): Terminal {
  const title = textOf(section.querySelector("h2")!);
  const links = contactLinks();
  const files = createFiles(sections);
  const file = fileName(title);

  // The introduction: two commands typed out, with their output.
  const intro = (): Line[] => [
    line(`$ cat ${file}`, PROMPT, true),
    ...contents(section),
    ...(links.length ? [line(""), line("$ ls links/", PROMPT, true), ...links] : []),
    line(""),
    line("Type help for commands.", DIM),
  ];

  let size = 36;
  let lines: Line[] = [];
  let shown = 0; // characters of the introduction typed so far
  let time = 0;
  let cursor = true;
  let still = false;
  let input = "";
  let caret = 0;
  let back = 0; // rows scrolled up from the bottom
  let dragged = 0;
  let program: Program | null = null;

  const measure = document.createElement("canvas").getContext("2d")!;
  function wrapped(source: Line[]): Line[] {
    measure.font = `${size}px ${MONO}`;
    return source.flatMap((l) =>
      l.text ? wrap(measure, l.text, WIDTH - MARGIN * 2).map((text) => ({ ...l, text })) : [l],
    );
  }

  const rowHeight = () => size * 1.45;
  const capacity = () => Math.floor((HEIGHT - 20 - BAR - size * 1.6) / rowHeight()) + 1;
  const length = (l: Line) => (l.typed ? l.text.length : 1);
  const total = () => lines.reduce((sum, l) => sum + length(l), 0);
  const typing = () => shown < total();

  function drawTerminal(ctx: CanvasRenderingContext2D) {
    chrome(ctx, title, BACKGROUND);
    ctx.font = `${size}px ${MONO}`;
    const rows: { text: string; color: string }[] = [];
    let cursorAt = { row: 0, column: 0 };
    let left = Math.floor(shown);
    for (const l of lines) {
      const visible = l.typed ? l.text.slice(0, left) : left > 0 ? l.text : "";
      rows.push({ text: visible, color: l.color });
      cursorAt = { row: rows.length - 1, column: visible.length };
      left -= length(l);
      if (left < 0) break;
    }
    if (!typing()) {
      // The prompt, wrapped by character as a terminal does.
      const columns = Math.floor((WIDTH - MARGIN * 2) / ctx.measureText("0").width);
      const text = `$ ${input}`;
      const at = caret + 2;
      const first = rows.length;
      for (let i = 0; i <= Math.max(text.length - 1, at); i += columns)
        rows.push({ text: text.slice(i, i + columns), color: PROMPT });
      cursorAt = { row: first + Math.floor(at / columns), column: at % columns };
    }
    back = Math.min(back, Math.max(0, rows.length - capacity()));
    const end = rows.length - back;
    const start = Math.max(0, end - capacity());
    rows.slice(start, end).forEach((row, i) => {
      const y = BAR + size * 1.6 + i * rowHeight();
      ctx.fillStyle = row.color;
      ctx.fillText(row.text, MARGIN, y);
      if (cursor && start + i === cursorAt.row) {
        const x = MARGIN + ctx.measureText(row.text.slice(0, cursorAt.column)).width;
        ctx.fillStyle = "#e6edf399";
        ctx.fillRect(x + 2, y - size * 0.8, size * 0.55, size);
      }
    });
  }

  const screen = canvasScreen((ctx) => (program ? program.draw(ctx) : drawTerminal(ctx)));

  // The largest text that shows the whole introduction and the prompt at once.
  for (; size > 20; size -= 2) if (wrapped(intro()).length + 1 <= capacity()) break;
  lines = wrapped(intro());
  screen.redraw();

  /** Skips to the end of the introduction. */
  const finishTyping = () => (shown = total());

  /** Runs what was entered and adds it, with its output, to the screen. */
  function execute(entered: string): Line[] {
    const [name = "", ...args] = entered.trim().split(/\s+/);
    const command = commands.find((c) => c.name === name.toLowerCase());
    let cleared = false;
    const context: CommandContext = {
      commands,
      files,
      links,
      clear() {
        lines = [];
        cleared = true;
      },
      start(started) {
        program = started;
        program.restart();
      },
    };
    let output: Line[] = [];
    if (command) output = command.run(args, context);
    else if (name) output = [line(`${name}: command not found. Try help.`)];
    if (!cleared) lines.push(...wrapped([line(`$ ${entered}`, PROMPT), ...output]));
    return output;
  }

  return {
    texture: screen.texture,
    get program() {
      return program;
    },
    update(dt) {
      if (program) {
        if (program.update(dt)) screen.redraw();
        return;
      }
      if (still) return;
      time += dt;
      const blink = Math.floor(time * 2) % 2 === 0;
      const before = Math.floor(shown);
      if (typing()) {
        shown = Math.min(total(), shown + dt * 14);
        // Output appears at once; only commands are typed out.
        let start = 0;
        for (const l of lines) {
          if (!l.typed && shown > start && shown < start + 1) shown = start + 1;
          start += length(l);
        }
      }
      if (before === Math.floor(shown) && blink === cursor) return;
      cursor = blink;
      screen.redraw();
    },
    finish() {
      still = true;
      finishTyping();
      cursor = true;
      screen.redraw();
    },
    setInput(text, at) {
      finishTyping();
      input = text;
      caret = at;
      back = 0;
      screen.redraw();
    },
    run(command) {
      finishTyping();
      input = "";
      caret = 0;
      back = 0;
      const output = execute(command);
      shown = total();
      screen.redraw();
      return output.map((l) => l.text).join("\n");
    },
    scroll(pixels) {
      dragged += pixels;
      const rows = Math.trunc(dragged / rowHeight());
      if (!rows || program) return;
      dragged -= rows * rowHeight();
      back = Math.max(0, back + rows);
      screen.redraw();
    },
    quit() {
      if (!program) return;
      program = null;
      screen.redraw();
    },
  };
}
