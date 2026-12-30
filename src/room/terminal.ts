import { screenPixels } from "../scene/canvas";
import type { Direction } from "../scene/snake";
import type { Terminal } from "../scene/terminal";
import type { Controls } from "./controls";

const KEYS: Record<string, Direction> = {
  arrowup: "up",
  arrowdown: "down",
  arrowleft: "left",
  arrowright: "right",
  w: "up",
  s: "down",
  a: "left",
  d: "right",
};
const SWIPE = 24; // pixels of finger travel that make a turn

/**
 * The controls of a terminal monitor: keys, taps and swipes. Typing goes through
 * a hidden text field, which is what opens a phone's on-screen keyboard.
 */
export function createTerminalControls(terminal: Terminal, onChange: () => void): Controls {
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

  const type = () => ((field.tabIndex = 0), field.focus({ preventScroll: true }));
  const show = () => terminal.setInput(field.value, field.selectionStart ?? field.value.length);

  function stop() {
    if (!terminal.game) return false;
    terminal.quit();
    if (!touch) type();
    onChange();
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
      onChange();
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
  field.addEventListener("focus", onChange);
  field.addEventListener("blur", onChange);

  /** Whether the on-screen keyboard is likely to be covering the page. */
  const keyboardUp = () =>
    document.activeElement === field && !!visualViewport && visualViewport.height < innerHeight * 0.8;

  document.querySelector("#restart")!.addEventListener("click", () => terminal.game?.restart());
  document.querySelector("#quit")!.addEventListener("click", stop);

  // Finger travel since the drag began or the snake last turned.
  const travel = { x: 0, y: 0 };
  let swiped = false;

  return {
    holdsFocus: true,
    // Phones wait for a tap, so the keyboard is not forced open.
    enter() {
      field.tabIndex = 0;
      if (!touch) type();
    },
    leave() {
      terminal.quit();
      field.tabIndex = -1;
      field.blur();
    },
    claimFocus() {
      if (touch) return false;
      type();
      return true;
    },
    key(e) {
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
    escape: stop,
    dragStart() {
      travel.x = travel.y = 0;
      swiped = false;
    },
    drag(dx, dy) {
      if (!terminal.game) {
        // Dragging down brings earlier output into view.
        terminal.scroll(screenPixels(dy));
        return;
      }
      travel.x += dx;
      travel.y += dy;
      if (Math.max(Math.abs(travel.x), Math.abs(travel.y)) < SWIPE) return;
      terminal.game.turn(
        Math.abs(travel.x) > Math.abs(travel.y) ? (travel.x > 0 ? "right" : "left") : travel.y > 0 ? "down" : "up",
      );
      swiped = true;
      travel.x = travel.y = 0;
    },
    wheel: (deltaY) => terminal.scroll(-deltaY),
    // A click on the terminal's own screen, or anywhere while playing.
    click({ uv, dragged }) {
      if (terminal.game) {
        if (!swiped && terminal.game.state === "over") terminal.game.restart();
        return true;
      }
      if (dragged) return true;
      if (uv) type();
      return !!uv;
    },
    surroundings() {
      const playing = !!terminal.game;
      const up = keyboardUp();
      return {
        hidePanel: playing || up,
        game: playing,
        keyboard: touch && !playing,
        covered: up ? visualViewport!.offsetTop + visualViewport!.height : undefined,
      };
    },
    openKeyboard: type,
  };
}
