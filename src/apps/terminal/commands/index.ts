import type { Command } from "../types";
import { cat } from "./cat";
import { clear } from "./clear";
import { help } from "./help";
import { ls } from "./ls";
import { snake } from "./snake";

/** Every command, in the order `help` lists them. */
export const commands: readonly Command[] = [help, ls, cat, clear, snake];
