/** A line of the terminal's output. `typed` ones are typed out in the introduction. */
export type Line = { text: string; color: string; typed: boolean };

export const BACKGROUND = "#0c1520";
export const PROMPT = "#f0b36a";
export const TEXT = "#e6edf3";
export const HEADING = "#9fd08a";
export const LINK = "#7fc8ff";
export const DIM = "#8b98a8";

export const line = (text: string, color = TEXT, typed = false): Line => ({ text, color, typed });
