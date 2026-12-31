// Puts the real page's content into the test's document.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export const root = resolve(import.meta.dirname, "../..");
export const indexHtml = () => readFileSync(resolve(root, "index.html"), "utf8");

/** Parses a page without its stylesheets and scripts, which the test environment would try to load. */
export const parse = (html: string) =>
  new DOMParser().parseFromString(
    html.replace(/<link[^>]*stylesheet[^>]*>|<script\b[\s\S]*?<\/script>/g, ""),
    "text/html",
  );

export function loadContent() {
  const page = parse(indexHtml());
  document.body.innerHTML = page.querySelector("#content")!.outerHTML;
}

/** Stands in for the 2D canvas, which the test environment does not have. */
export function fakeContext(record: (name: string, args: unknown[]) => void = () => {}) {
  return new Proxy({} as Record<string | symbol, unknown>, {
    get(target, name) {
      if (name === "measureText") return (text: string) => ({ width: text.length * 10 });
      return name in target ? target[name] : (...args: unknown[]) => record(String(name), args);
    },
    set(target, name, value) {
      target[name] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}
