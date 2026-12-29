import { BAR, canvasScreen, chrome, HEIGHT, SANS, textOf, WIDTH, wrap, type Screen } from "./canvas";

export interface Tabbed extends Screen {
  readonly tab: number;
  select(tab: number): void;
  /** Moves down (positive) or up through a tab that is longer than the screen. */
  scroll(pixels: number): void;
  /** Handles a click at a point on the screen, given as texture coordinates. */
  click(u: number, v: number): void;
}

type Block = { text: string; kind: "text" | "bullet" | "meta" | "stack" };
type Entry = { name: string; blocks: Block[] };

const TABS = 72; // height of the row of tabs
const TOP = BAR + TABS;
const TAB_WIDTH = 220;
const ACCENTS = ["#f0b36a", "#7fc8ff", "#9fd08a"];
const COLORS = { text: "#e6edf3", bullet: "#e6edf3", meta: "#8b98a8", stack: "#7fc8ff" };

/** Each <h4> in a tab starts an entry, holding the paragraphs and lists that follow it. */
function entries(tab: Element): Entry[] {
  const out: Entry[] = [];
  for (const child of tab.children) {
    if (child.tagName === "H4") out.push({ name: textOf(child), blocks: [] });
    else if (child.tagName === "UL" || child.tagName === "OL")
      for (const li of child.children) out.at(-1)?.blocks.push({ text: textOf(li), kind: "bullet" });
    else {
      const kind = child.className === "meta" || child.className === "stack" ? child.className : "text";
      out.at(-1)?.blocks.push({ text: textOf(child), kind });
    }
  }
  return out;
}

/** Draws one entry's text, or only measures it, and returns the height used. */
function write(
  ctx: CanvasRenderingContext2D, entry: Entry, accent: string,
  size: number, x: number, y: number, width: number, paint: boolean,
) {
  let bottom = y;
  const text = (value: string, font: string, color: string, height: number, indent = 0, bullet = false) => {
    ctx.font = font;
    ctx.fillStyle = color;
    wrap(ctx, value, width - indent).forEach((line, i) => {
      bottom += height;
      if (!paint) return;
      if (bullet && i === 0) ctx.fillText("•", x, bottom);
      ctx.fillText(line, x + indent, bottom);
    });
  };
  text(entry.name, `700 ${size * 1.35}px ${SANS}`, accent, size * 1.65);
  for (const block of entry.blocks) {
    bottom += size * 0.4;
    const bullet = block.kind === "bullet";
    text(block.text, `${size}px ${SANS}`, COLORS[block.kind], size * 1.3, bullet ? size : 0, bullet);
  }
  return bottom - y;
}

/** Entries side by side, with the text sized to fit them all. */
function cards(ctx: CanvasRenderingContext2D, list: Entry[]) {
  const columns = Math.max(1, Math.min(list.length, 3));
  const rows = Math.max(1, Math.ceil(list.length / columns));
  const gap = 28;
  const padding = 28;
  const width = (WIDTH - gap * (columns + 1)) / columns;
  const height = (HEIGHT - TOP - gap * (rows + 1)) / rows;
  const inner = width - padding * 2;
  let size = 34;
  while (size > 18 && list.some((e) => write(ctx, e, "", size, 0, 0, inner, false) > height - 44)) size -= 2;
  list.forEach((entry, i) => {
    const x = gap + (i % columns) * (width + gap);
    const y = TOP + gap + Math.floor(i / columns) * (height + gap);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, 14);
    ctx.fillStyle = "#1b2a40";
    ctx.fill();
    ctx.clip();
    ctx.fillStyle = ACCENTS[i % 3];
    ctx.fillRect(x, y, width, 8);
    write(ctx, entry, ACCENTS[i % 3], size, x + padding, y + 24, inner, true);
    ctx.restore();
  });
}

/** Entries down a line, scrolled by `offset`. Returns how far it can scroll. */
function timeline(ctx: CanvasRenderingContext2D, list: Entry[], offset: number) {
  const size = 30;
  const x = 110;
  const width = WIDTH - x - 60;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, TOP, WIDTH, HEIGHT - TOP);
  ctx.clip();
  let y = TOP + 10 - offset;
  list.forEach((entry, i) => {
    const height = write(ctx, entry, ACCENTS[i % 3], size, x, y, width, true);
    ctx.fillStyle = "#33486a";
    if (i < list.length - 1) ctx.fillRect(58, y + size * 1.2, 4, height + 30);
    ctx.fillStyle = ACCENTS[i % 3];
    ctx.beginPath();
    ctx.arc(60, y + size * 1.2, 11, 0, Math.PI * 2);
    ctx.fill();
    y += height + 36;
  });
  ctx.restore();
  const total = y + offset - TOP;
  const view = HEIGHT - TOP;
  const limit = Math.max(0, total - view);
  if (limit) {
    const bar = (view * view) / total;
    ctx.fillStyle = "#6b7f9e";
    ctx.fillRect(WIDTH - 18, TOP + (offset / limit) * (view - bar - 8) + 4, 8, bar);
  }
  return limit;
}

/** A tab for each [data-tab] in the section, named by its <h3> and laid out as the attribute says. */
export function createTabs(section: HTMLElement): Tabbed {
  const title = textOf(section.querySelector("h2")!);
  const tabs = [...section.querySelectorAll<HTMLElement>("[data-tab]")].map((element) => ({
    label: textOf(element.querySelector("h3")!),
    layout: element.dataset.tab,
    list: entries(element),
    offset: 0,
  }));
  let tab = 0;
  let limit = 0;

  const screen = canvasScreen((ctx) => {
    chrome(ctx, title, "#101c2c");
    tabs.forEach(({ label }, i) => {
      const x = 28 + i * (TAB_WIDTH + 12);
      ctx.fillStyle = i === tab ? "#f0b36a" : "#1b2a40";
      ctx.beginPath();
      ctx.roundRect(x, BAR + 14, TAB_WIDTH, TABS - 18, 10);
      ctx.fill();
      ctx.fillStyle = i === tab ? "#1c1612" : "#e6edf3";
      ctx.font = `700 30px ${SANS}`;
      ctx.textAlign = "center";
      ctx.fillText(label, x + TAB_WIDTH / 2, BAR + 14 + (TABS - 18) / 2 + 11);
      ctx.textAlign = "left";
    });
    const current = tabs[tab];
    limit = 0;
    if (current.layout === "timeline") limit = timeline(ctx, current.list, current.offset);
    else cards(ctx, current.list);
  });
  screen.redraw();

  return {
    texture: screen.texture,
    update() {},
    finish() {},
    get tab() {
      return tab;
    },
    select(next) {
      tab = Math.max(0, Math.min(tabs.length - 1, next));
      screen.redraw();
    },
    scroll(pixels) {
      const offset = Math.max(0, Math.min(limit, tabs[tab].offset + pixels));
      if (offset === tabs[tab].offset) return;
      tabs[tab].offset = offset;
      screen.redraw();
    },
    click(u, v) {
      const x = u * WIDTH - 28;
      const y = (1 - v) * HEIGHT;
      const hit = Math.floor(x / (TAB_WIDTH + 12));
      if (y > BAR && y < TOP && x >= 0 && hit < tabs.length) this.select(hit);
    },
  };
}
