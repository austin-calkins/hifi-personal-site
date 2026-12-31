// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTerminalControls } from "../../src/apps/terminal/controls";
import type { Terminal } from "../../src/apps/terminal/terminal";

const run = vi.fn((command: string) => `ran ${command}`);
let field: HTMLInputElement;

beforeEach(() => {
  run.mockClear();
  document.body.innerHTML = `<div id="panel"></div><button id="restart"></button><button id="quit"></button>`;
  const terminal = { program: null, run, setInput() {}, quit() {}, scroll() {} } as unknown as Terminal;
  createTerminalControls(terminal, () => {});
  field = document.querySelector("#terminal input")!;
});

const enter = (command: string) => {
  field.value = command;
  field.form!.dispatchEvent(new Event("submit", { cancelable: true }));
};
const press = (key: string) => field.dispatchEvent(new KeyboardEvent("keydown", { key, cancelable: true }));

describe("terminal controls", () => {
  it("runs what is entered, and logs the reply for screen readers", () => {
    enter("help");
    expect(run).toHaveBeenCalledWith("help");
    expect(field.value).toBe("");
    expect(document.querySelector('[role="log"]')!.textContent).toBe("ran help");
  });

  it("recalls earlier commands with up and down, skipping blank ones", () => {
    for (const command of ["ls", "  ", "help"]) enter(command);
    const shown = ["ArrowUp", "ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown"].map((key) => (press(key), field.value));
    expect(shown).toEqual(["help", "ls", "ls", "help", ""]);
  });
});
