import type { Line } from "./lines";

export type Direction = "up" | "down" | "left" | "right";

/** Something typed at the prompt. Each is a file in commands/, listed in commands/index.ts. */
export interface Command {
  /** What is typed to run it, in lower case. */
  name: string;
  /** How `help` shows it, such as `cat <file>`. */
  usage: string;
  /** What `help` says it does. */
  description: string;
  /** Runs it, returning what it prints. */
  run(args: string[], context: CommandContext): Line[];
}

/** What a command can read and do. */
export interface CommandContext {
  /** Every command, in the order `help` lists them. */
  commands: readonly Command[];
  /** The page's sections and tabs, by file name. */
  files: ReadonlyMap<string, HTMLElement>;
  /** The contact links, one to a line. */
  links: Line[];
  /** Empties the screen. The command is not echoed. */
  clear(): void;
  /** Hands the screen to a program until the visitor quits it. */
  start(program: Program): void;
}

/**
 * Something that takes over the screen, such as a game. Escape, Q and the Quit
 * button leave it, so it does not handle those.
 */
export interface Program {
  /** Starts from the beginning. */
  restart(): void;
  /** Advances by `dt` seconds, and reports whether the picture changed. */
  update(dt: number): boolean;
  /** Draws the whole screen. */
  draw(ctx: CanvasRenderingContext2D): void;
  /** A key, as KeyboardEvent.key names it. Returns whether it was used. */
  key(key: string): boolean;
  /** A finger or mouse swiped across the screen. */
  swipe(direction: Direction): void;
  /** A tap or click that was not a swipe. */
  tap(): void;
}
