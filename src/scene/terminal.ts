import { slugOf } from "../router";
import {
  BAR,
  blocksOf,
  canvasScreen,
  chrome,
  HEIGHT,
  MARGIN,
  MONO,
  SANS,
  type Screen,
  textOf,
  WIDTH,
  wrap,
} from "./canvas";
import { BOARD, createSnake, type Snake } from "./snake";

export interface Terminal extends Screen {
  /** Shows what has been typed at the prompt, with the cursor at `caret`. */
  setInput(text: string, caret: number): void;
  /** Runs a command and returns the text it printed. */
  run(command: string): string;
  /** Scrolls back (positive) or forward through earlier output, in pixels of the screen. */
  scroll(pixels: number): void;
  /** The game, while it is being played. */
  readonly game: Snake | null;
  quit(): void;
}

type Line = { text: string; color: string; typed: boolean };

const PROMPT = "#f0b36a";
const TEXT = "#e6edf3";
const LINK = "#7fc8ff";
const DIM = "#8b98a8";

/**
 * A terminal that types out an introduction, then takes commands.
 * Each section of the page is a file in it, so the text comes from index.html.
 */
export function createTerminal(section: HTMLElement, sections: HTMLElement[]): Terminal {
  const title = textOf(section.querySelector("h2")!);
  // The contact links are in the page's header.
  const links = [...document.querySelectorAll<HTMLAnchorElement>("#content .contact a")];
  // A section with tabs is one file for each tab, such as work.txt and personal.txt.
  const files = new Map(
    sections.flatMap((s) => {
      const tabs = [...s.querySelectorAll<HTMLElement>("[data-tab]")];
      return (tabs.length ? tabs : [s]).map(
        (e) => [`${slugOf(textOf(e.querySelector(e === s ? "h2" : "h3")!))}.txt`, e] as [string, HTMLElement],
      );
    }),
  );
  const file = `${slugOf(title)}.txt`;

  const line = (text: string, color = TEXT, typed = false): Line => ({ text, color, typed });
  const linkLines = () => links.map((a) => line(`${textOf(a)}  ${a.host.replace(/^www\./, "")}${a.pathname}`, LINK));

  /** The text of a section, as `cat` prints it. */
  function contents(source: HTMLElement): Line[] {
    const out: Line[] = [];
    for (const child of blocksOf(source)) {
      // The file's name already says which section or tab this is.
      if (child.tagName === "H2" || (child.tagName === "H3" && source.hasAttribute("data-tab"))) continue;
      if (child.tagName === "H3" || child.tagName === "H4") {
        if (out.length) out.push(line(""));
        out.push(line(textOf(child), "#9fd08a"));
      } else if (child.tagName === "UL" || child.tagName === "OL") {
        for (const li of child.children) out.push(line(`- ${textOf(li)}`));
      } else out.push(line(textOf(child)));
    }
    return out;
  }

  function execute(command: string): Line[] {
    const [name = "", ...args] = command.trim().split(/\s+/);
    switch (name.toLowerCase()) {
      case "":
        return [];
      case "help":
        return [
          line("help         show this list"),
          line("ls           list files"),
          line("cat <file>   read a file"),
          line("clear        empty the screen"),
          line("snake        play a game"),
        ];
      case "ls": {
        const path = args.find((a) => !a.startsWith("-"))?.replace(/\/$/, "");
        if (path === "links") return linkLines();
        if (path) return [line(`ls: ${path}: No such directory`)];
        return [line([...files.keys(), "links/"].join("  "))];
      }
      case "cat": {
        if (!args.length) return [line("usage: cat <file>")];
        return args.flatMap((arg) => {
          const path = arg.toLowerCase().replace(/^\.\//, "");
          const source = files.get(path);
          if (source) return contents(source);
          if (path.replace(/\/$/, "") === "links") return [line(`cat: ${arg}: Is a directory`)];
          return [line(`cat: ${arg}: No such file`)];
        });
      }
      default:
        return [line(`${name}: command not found. Try help.`)];
    }
  }

  // The introduction: two commands typed out, with their output.
  const intro = (): Line[] => [
    line(`$ cat ${file}`, PROMPT, true),
    ...contents(section),
    ...(links.length ? [line(""), line("$ ls links/", PROMPT, true), ...linkLines()] : []),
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
  let game: Snake | null = null;
  let snake: Snake | null = null; // kept after quitting, for the best score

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
    chrome(ctx, title, "#0c1520");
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

  function drawGame(ctx: CanvasRenderingContext2D, playing: Snake) {
    chrome(ctx, "snake", "#0c1520");
    const x = (WIDTH - BOARD.width) / 2;
    const y = HEIGHT - BOARD.height - 14;
    ctx.fillStyle = TEXT;
    ctx.font = `600 30px ${MONO}`;
    ctx.fillText(`Score ${playing.score}`, x, y - 14);
    ctx.textAlign = "right";
    ctx.fillText(`Best ${playing.best}`, x + BOARD.width, y - 14);
    ctx.textAlign = "left";
    playing.draw(ctx, x, y);
    if (playing.state === "playing") return;
    const over = playing.state === "over";
    const middle = y + BOARD.height / 2;
    ctx.textAlign = "center";
    ctx.fillStyle = "#0c1520";
    ctx.fillRect(x + 100, middle + 50, BOARD.width - 200, over ? 190 : 120);
    ctx.fillStyle = PROMPT;
    ctx.font = `700 52px ${SANS}`;
    ctx.fillText(over ? "Game over" : "Ready", WIDTH / 2, middle + 115);
    ctx.fillStyle = TEXT;
    ctx.font = `30px ${SANS}`;
    ctx.fillText(over ? "Enter or tap to play again" : "Arrows, WASD or swipe to start", WIDTH / 2, middle + 155);
    if (over) ctx.fillText("Esc or Quit to leave", WIDTH / 2, middle + 200);
    ctx.textAlign = "left";
  }

  const screen = canvasScreen((ctx) => (game ? drawGame(ctx, game) : drawTerminal(ctx)));

  // The largest text that shows the whole introduction and the prompt at once.
  for (; size > 20; size -= 2) if (wrapped(intro()).length + 1 <= capacity()) break;
  lines = wrapped(intro());
  screen.redraw();

  /** Skips to the end of the introduction. */
  const finishTyping = () => (shown = total());

  return {
    texture: screen.texture,
    get game() {
      return game;
    },
    update(dt) {
      if (game) {
        if (game.update(dt)) screen.redraw();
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
      const name = command.trim().toLowerCase();
      let output: Line[] = [];
      if (name === "clear") lines = [];
      else {
        output = name === "snake" ? [] : execute(command);
        lines.push(...wrapped([line(`$ ${command}`, PROMPT), ...output]));
        if (name === "snake") {
          game = snake ??= createSnake();
          game.restart();
        }
      }
      shown = total();
      screen.redraw();
      return output.map((l) => l.text).join("\n");
    },
    scroll(pixels) {
      dragged += pixels;
      const rows = Math.trunc(dragged / rowHeight());
      if (!rows || game) return;
      dragged -= rows * rowHeight();
      back = Math.max(0, back + rows);
      screen.redraw();
    },
    quit() {
      if (!game) return;
      game = null;
      screen.redraw();
    },
  };
}
