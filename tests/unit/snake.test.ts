import { afterEach, describe, expect, it, vi } from "vitest";
import { CELL, createSnake, type Snake } from "../../src/apps/terminal/games/snake";
import { fakeContext } from "./site";

afterEach(() => vi.restoreAllMocks());

const COLUMNS = 30;
const step = (game: Snake, times = 1) => {
  for (let i = 0; i < times; i++) game.update(0.14);
};

/** What is on the board, read back from what gets drawn: the food, then the snake, head first. */
function look(game: Snake) {
  const cells: [number, number][] = [];
  game.draw(
    fakeContext((name, args) => {
      if (name === "roundRect") cells.push([((args[0] as number) - 2) / CELL, ((args[1] as number) - 2) / CELL]);
    }),
    0,
    0,
  );
  const [food, ...body] = cells;
  return { food, head: body[0], length: body.length };
}

/** Makes the next food appear at a cell of the middle row, to the right of the starting snake. */
function foodAt(column: number) {
  const index = 7 * COLUMNS + column - 3; // the three cells of the snake are not free
  return vi.spyOn(Math, "random").mockReturnValueOnce((index + 0.5) / (COLUMNS * 15 - 3));
}

describe("snake", () => {
  it("waits for a direction before it moves", () => {
    const game = createSnake();
    step(game, 3);
    expect(game.state).toBe("ready");
    expect(look(game).head).toEqual([8, 7]);
  });

  it("cannot reverse", () => {
    const game = createSnake();
    game.turn("left");
    expect(game.state).toBe("ready");
    game.turn("right");
    game.turn("left");
    step(game);
    expect(look(game).head).toEqual([9, 7]);
  });

  it("remembers two quick turns", () => {
    const game = createSnake();
    game.turn("up");
    game.turn("left");
    step(game);
    expect(look(game).head).toEqual([8, 6]);
    step(game);
    expect(look(game).head).toEqual([7, 6]);
  });

  it("grows and scores when it eats, and keeps the best score", () => {
    foodAt(9);
    const game = createSnake();
    expect(look(game).food).toEqual([9, 7]);
    game.turn("right");
    step(game);
    expect(game.score).toBe(1);
    expect(look(game).length).toBe(4);
    game.restart();
    expect(game.score).toBe(0);
    expect(game.best).toBe(1);
    expect(look(game).length).toBe(3);
  });

  it("ends at a wall, and ignores turns after that", () => {
    vi.spyOn(Math, "random").mockReturnValue(0); // food in the far corner
    const game = createSnake();
    game.turn("right");
    step(game, COLUMNS - 1 - 8);
    expect(game.state).toBe("playing");
    step(game);
    expect(game.state).toBe("over");
    game.turn("up");
    step(game);
    expect(look(game).head).toEqual([COLUMNS - 1, 7]);
  });
});
