import type { Direction } from "./scene/snake";
import type { Terminal } from "./scene/terminal";

const KEYS: Record<string, Direction> = {
  arrowup: "up", arrowdown: "down", arrowleft: "left", arrowright: "right",
  w: "up", s: "down", a: "left", d: "right",
};
const SWIPE = 24; // pixels of finger travel that make a turn

/**
 * Sends keys, taps and swipes to the terminal on the focused monitor.
 * Typing goes through a hidden text field, which is what opens a phone's on-screen keyboard.
 */
export function createTerminalInput(
  terminal: Terminal,
  canvas: HTMLCanvasElement,
  options: { active(): boolean; onChange(): void },
) {
  const touch = matchMedia("(pointer: coarse)").matches;

  const form = document.createElement("form");
  form.id = "terminal";
  const field = document.createElement("input");
  field.setAttribute("aria-label", "Terminal command. Type help for a list.");
  field.autocomplete = "off";
  field.autocapitalize = "off";
  field.spellcheck = false;
  field.setAttribute("autocorrect", "off");
  field.enterKeyHint = "go";
  field.tabIndex = -1;
  form.append(field);
  // What each command printed, for screen readers, which cannot see the canvas.
  const log = document.createElement("div");
  log.setAttribute("role", "log");
  log.className = "unseen";
  // Before the text panel, so that Tab from the prompt goes on into it.
  document.querySelector("#panel")!.before(form, log);

  const history: string[] = [];
  let recalled = 0;

  const type = () => (field.tabIndex = 0, field.focus({ preventScroll: true }));
  const show = () => terminal.setInput(field.value, field.selectionStart ?? field.value.length);

  function stop() {
    if (!terminal.game) return false;
    terminal.quit();
    if (!touch) type();
    options.onChange();
    return true;
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const command = field.value;
    field.value = "";
    if (command.trim()) history.push(command);
    recalled = history.length;
    log.textContent = terminal.run(command);
    if (terminal.game) {
      // Closes the on-screen keyboard, to make room for the game.
      field.blur();
      options.onChange();
    }
  });
  field.addEventListener("input", show);
  field.addEventListener("keyup", show);
  field.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    recalled = Math.max(0, Math.min(history.length, recalled + (e.key === "ArrowUp" ? -1 : 1)));
    field.value = history[recalled] ?? "";
  });
  field.addEventListener("focus", options.onChange);
  field.addEventListener("blur", options.onChange);

  let swipe: { id: number; x: number; y: number } | null = null;
  let moved = 0;
  canvas.addEventListener("pointerdown", (e) => {
    moved = 0;
    if (!options.active() || !e.isPrimary || e.button !== 0) return;
    swipe = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (swipe?.id !== e.pointerId) return;
    const dx = e.clientX - swipe.x;
    const dy = e.clientY - swipe.y;
    if (terminal.game) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE) return;
      terminal.game.turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up");
    } else {
      // Dragging down brings earlier output into view. The screen is drawn about 1280 pixels wide.
      terminal.scroll(dy * (1280 / innerWidth));
    }
    moved += Math.abs(dx) + Math.abs(dy);
    swipe = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener("lostpointercapture", () => (swipe = null));
  canvas.addEventListener("wheel", (e) => {
    if (options.active()) terminal.scroll(-e.deltaY);
  }, { passive: true });
  // A click on the room would otherwise take focus from the text field and close the keyboard.
  canvas.addEventListener("mousedown", (e) => {
    if (options.active()) e.preventDefault();
  });

  return {
    touch,
    stop,
    /** Whether the on-screen keyboard is likely to be covering the page. */
    keyboardUp: () =>
      document.activeElement === field && !!visualViewport && visualViewport.height < innerHeight * 0.8,
    openKeyboard: type,
    restart() {
      terminal.game?.restart();
    },
    /** Call when the monitor gains focus. Phones wait for a tap, so the keyboard is not forced open. */
    enter() {
      field.tabIndex = 0;
      if (!touch) type();
    },
    leave() {
      terminal.quit();
      field.tabIndex = -1;
      field.blur();
    },
    /** A click on the terminal's own screen, or anywhere while playing. Returns whether it was used. */
    click(onScreen: boolean) {
      if (terminal.game) {
        if (moved < 5 && terminal.game.state === "over") terminal.game.restart();
        return true;
      }
      if (moved >= 5) return true;
      if (onScreen) type();
      return onScreen;
    },
    key(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const onButton = e.target instanceof HTMLButtonElement;
      const game = terminal.game;
      if (!game) {
        // Typing anywhere goes to the prompt, for example after scrolling the text panel.
        if (e.target !== field && e.key.length === 1 && !(onButton && e.key === " ")) type();
        return;
      }
      const direction = KEYS[e.key.toLowerCase()];
      if (direction) game.turn(direction);
      else if (e.key.toLowerCase() === "q") stop();
      else if (!onButton && game.state === "over" && ["Enter", " ", "r"].includes(e.key)) game.restart();
      else return;
      e.preventDefault();
    },
  };
}
