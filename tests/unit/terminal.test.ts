// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTerminal } from "../../src/apps/terminal/terminal";
import { fakeContext, loadContent } from "./site";

let run: (command: string) => string;

beforeEach(() => {
  loadContent();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => fakeContext()) as never);
  const sections = [...document.querySelectorAll<HTMLElement>("[data-screen]")];
  const terminal = createTerminal(sections.find((s) => s.dataset.app === "terminal")!, sections);
  run = (command) => terminal.run(command);
});

describe("terminal", () => {
  it("lists its commands", () => {
    expect(run("help")).toContain("cat <file>");
  });

  it("lists a file for each section and tab", () => {
    expect(run("ls")).toBe("about.txt  work.txt  personal.txt  homelab.txt  links/");
    expect(run("ls links/")).toContain("github.com/austin-calkins");
  });

  it("reads a file", () => {
    expect(run("cat about.txt")).toContain("I'm Austin Calkins");
    expect(run("cat ./work.txt")).toContain("J.B. Hunt");
    expect(run("cat homelab.txt")).toContain("- Plex for media");
  });

  it("explains what it cannot do", () => {
    expect(run("cat")).toBe("usage: cat <file>");
    expect(run("cat nope.txt")).toBe("cat: nope.txt: No such file");
    expect(run("cat links")).toBe("cat: links: Is a directory");
    expect(run("ls nope")).toBe("ls: nope: No such directory");
    expect(run("vim")).toBe("vim: command not found. Try help.");
  });
});
