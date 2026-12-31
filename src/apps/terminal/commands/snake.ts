import { chrome, HEIGHT, MONO, SANS, WIDTH } from "../../../scene/canvas";
import { BOARD, createSnake } from "../games/snake";
import { BACKGROUND, PROMPT, TEXT } from "../lines";
import type { Command, Direction, Program } from "../types";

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

function createProgram(): Program {
  const game = createSnake();
  const again = () => game.state === "over" && (game.restart(), true);

  return {
    restart: game.restart,
    update: game.update,
    swipe: game.turn,
    tap: again,
    key(key) {
      const direction = KEYS[key.toLowerCase()];
      if (!direction) return ["Enter", " ", "r"].includes(key) && again();
      game.turn(direction);
      return true;
    },
    draw(ctx) {
      chrome(ctx, "snake", BACKGROUND);
      const x = (WIDTH - BOARD.width) / 2;
      const y = HEIGHT - BOARD.height - 14;
      ctx.fillStyle = TEXT;
      ctx.font = `600 30px ${MONO}`;
      ctx.fillText(`Score ${game.score}`, x, y - 14);
      ctx.textAlign = "right";
      ctx.fillText(`Best ${game.best}`, x + BOARD.width, y - 14);
      ctx.textAlign = "left";
      game.draw(ctx, x, y);
      if (game.state === "playing") return;
      const over = game.state === "over";
      const middle = y + BOARD.height / 2;
      ctx.textAlign = "center";
      ctx.fillStyle = BACKGROUND;
      ctx.fillRect(x + 100, middle + 50, BOARD.width - 200, over ? 190 : 120);
      ctx.fillStyle = PROMPT;
      ctx.font = `700 52px ${SANS}`;
      ctx.fillText(over ? "Game over" : "Ready", WIDTH / 2, middle + 115);
      ctx.fillStyle = TEXT;
      ctx.font = `30px ${SANS}`;
      ctx.fillText(over ? "Enter or tap to play again" : "Arrows, WASD or swipe to start", WIDTH / 2, middle + 155);
      if (over) ctx.fillText("Esc or Quit to leave", WIDTH / 2, middle + 200);
      ctx.textAlign = "left";
    },
  };
}

let program: Program | undefined; // kept after quitting, for the best score

export const snake: Command = {
  name: "snake",
  usage: "snake",
  description: "play a game",
  run(_, context) {
    context.start((program ??= createProgram()));
    return [];
  },
};
