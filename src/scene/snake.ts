const COLUMNS = 30;
const ROWS = 15;
export const CELL = 40;
export const BOARD = { width: COLUMNS * CELL, height: ROWS * CELL };

export type Direction = "up" | "down" | "left" | "right";

const STEPS: Record<Direction, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const OPPOSITE: Record<Direction, Direction> = { up: "down", down: "up", left: "right", right: "left" };

type Cell = { x: number; y: number };
const same = (a: Cell, b: Cell) => a.x === b.x && a.y === b.y;

/** The game itself. The snake waits for a direction before it starts to move. */
export function createSnake() {
  let body: Cell[] = []; // head first
  let food: Cell = { x: 0, y: 0 };
  let heading: Direction = "right";
  let turns: Direction[] = [];
  let state: "ready" | "playing" | "over" = "ready";
  let score = 0;
  let best = 0;
  let time = 0;
  let dirty = true;

  function placeFood() {
    const free: Cell[] = [];
    for (let y = 0; y < ROWS; y++)
      for (let x = 0; x < COLUMNS; x++) if (!body.some((cell) => same(cell, { x, y }))) free.push({ x, y });
    if (free.length) food = free[Math.floor(Math.random() * free.length)];
    else state = "over";
  }

  function restart() {
    const y = Math.floor(ROWS / 2);
    body = [8, 7, 6].map((x) => ({ x, y }));
    heading = "right";
    turns = [];
    state = "ready";
    score = 0;
    time = 0;
    dirty = true;
    placeFood();
  }

  function step() {
    heading = turns.shift() ?? heading;
    const [dx, dy] = STEPS[heading];
    const head = { x: body[0].x + dx, y: body[0].y + dy };
    const eats = same(head, food);
    // The tail moves out of the way, unless the snake is growing.
    const solid = eats ? body : body.slice(0, -1);
    if (head.x < 0 || head.y < 0 || head.x >= COLUMNS || head.y >= ROWS || solid.some((cell) => same(cell, head))) {
      state = "over";
    } else {
      body.unshift(head);
      if (eats) {
        best = Math.max(best, ++score);
        placeFood();
      } else body.pop();
    }
    dirty = true;
  }

  restart();

  return {
    restart,
    get state() {
      return state;
    },
    get score() {
      return score;
    },
    get best() {
      return best;
    },
    turn(direction: Direction) {
      if (state === "over") return;
      const last = turns.at(-1) ?? heading;
      if (state === "ready") {
        if (direction === OPPOSITE[heading]) return;
        state = "playing";
        dirty = true;
      }
      // Two turns can be waiting, so a quick corner is not lost between steps.
      if (turns.length < 2 && direction !== last && direction !== OPPOSITE[last]) turns.push(direction);
    },
    /** Moves the snake on, and reports whether the picture changed. */
    update(dt: number) {
      if (state === "playing") {
        const interval = Math.max(0.07, 0.14 - score * 0.003);
        time += dt;
        if (time >= interval) {
          time -= interval;
          step();
        }
      }
      const changed = dirty;
      dirty = false;
      return changed;
    },
    /** Draws the board with its top left corner at (x, y). */
    draw(ctx: CanvasRenderingContext2D, x: number, y: number) {
      ctx.fillStyle = "#132030";
      ctx.fillRect(x, y, BOARD.width, BOARD.height);
      ctx.strokeStyle = "#6b533c";
      ctx.lineWidth = 4;
      ctx.strokeRect(x - 2, y - 2, BOARD.width + 4, BOARD.height + 4);
      const fill = (cell: Cell, color: string) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(x + cell.x * CELL + 2, y + cell.y * CELL + 2, CELL - 4, CELL - 4, 8);
        ctx.fill();
      };
      fill(food, "#e2604f");
      body.forEach((cell, i) => fill(cell, i ? "#6f9f5b" : "#b6e39a"));
    },
  };
}

export type Snake = ReturnType<typeof createSnake>;
