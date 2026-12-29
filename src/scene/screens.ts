import * as THREE from "three";
import { SCREEN } from "./desk";

const WIDTH = 1280;
const HEIGHT = Math.round((WIDTH * SCREEN.height) / SCREEN.width);
const MARGIN = 40;
const BAR = 56;
const MONO = "ui-monospace, 'Cascadia Code', Menlo, Consolas, monospace";
const SANS = "system-ui, sans-serif";

export interface Screen {
  texture: THREE.CanvasTexture;
  /** Advances any animation, redrawing only when the picture changes. */
  update(dt: number): void;
  /** Shows the finished picture, for visitors who prefer reduced motion. */
  finish(): void;
}

const textOf = (element: Element) => element.textContent!.replace(/\s+/g, " ").trim();

/** Splits text into lines that fit, using the context's current font. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  // A word wider than a whole line, such as a long address, is cut into pieces.
  const words = text.split(" ").flatMap((word) => {
    const pieces: string[] = [];
    let piece = "";
    for (const char of word) {
      if (piece && ctx.measureText(piece + char).width > width) {
        pieces.push(piece);
        piece = "";
      }
      piece += char;
    }
    return [...pieces, piece];
  });
  for (const word of words) {
    const longer = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(longer).width > width) {
      lines.push(line);
      line = word;
    } else line = longer;
  }
  if (line) lines.push(line);
  return lines;
}

/** The background and title bar shared by both screens. */
function chrome(ctx: CanvasRenderingContext2D, title: string, background: string) {
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = "#2a2019";
  ctx.fillRect(0, 0, WIDTH, BAR);
  ["#c9584a", "#d9a441", "#6f9f5b"].forEach((color, i) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(30 + i * 30, BAR / 2, 9, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.fillStyle = "#f1e8da";
  ctx.font = `600 28px ${SANS}`;
  ctx.textAlign = "center";
  ctx.fillText(title, WIDTH / 2, BAR / 2 + 10);
  ctx.textAlign = "left";
}

function canvasScreen(draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d")!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  // Keeps text sharp when the screen is seen at an angle.
  texture.anisotropy = 8;
  const redraw = () => {
    draw(ctx);
    texture.needsUpdate = true;
  };
  return { texture, redraw };
}

type Line = { text: string; color: string; typed: boolean };

/** A terminal that types out each command and prints the section's text. */
function terminal(section: HTMLElement): Screen {
  const title = textOf(section.querySelector("h2")!);
  const paragraphs = [...section.querySelectorAll("p")].filter((p) => !p.querySelector("a"));
  const links = [...section.querySelectorAll("a")];
  const file = `${title.toLowerCase().replace(/\s+/g, "-")}.txt`;

  function layout(ctx: CanvasRenderingContext2D, size: number): Line[] {
    ctx.font = `${size}px ${MONO}`;
    const lines: Line[] = [];
    const add = (text: string, color: string, typed = false) => {
      for (const part of wrap(ctx, text, WIDTH - MARGIN * 2)) lines.push({ text: part, color, typed });
    };
    add(`$ cat ${file}`, "#f0b36a", true);
    for (const p of paragraphs) add(textOf(p), "#e6edf3");
    if (links.length) {
      add("", "");
      lines.push({ text: "$ ls links/", color: "#f0b36a", typed: true });
      for (const a of links) add(`${textOf(a)}  ${a.host.replace(/^www\./, "")}${a.pathname}`, "#7fc8ff");
    }
    lines.push({ text: "$ ", color: "#f0b36a", typed: false });
    return lines;
  }

  let lines: Line[] = [];
  let size = 36;
  let shown = 0;
  let time = 0;
  let cursor = true;

  const length = (line: Line) => (line.typed ? line.text.length : 1);
  const total = () => lines.reduce((sum, line) => sum + length(line), 0);

  const screen = canvasScreen((ctx) => {
    chrome(ctx, title, "#0c1520");
    ctx.font = `${size}px ${MONO}`;
    let left = Math.floor(shown);
    let x = MARGIN;
    let y = BAR + size * 1.6;
    for (const line of lines) {
      const visible = line.typed ? line.text.slice(0, left) : left > 0 ? line.text : "";
      ctx.fillStyle = line.color;
      ctx.fillText(visible, MARGIN, y);
      x = MARGIN + ctx.measureText(visible).width;
      left -= length(line);
      if (left < 0) break;
      if (line !== lines[lines.length - 1]) y += size * 1.45;
    }
    if (cursor) {
      ctx.fillStyle = "#e6edf3";
      ctx.fillRect(x + 2, y - size * 0.8, size * 0.55, size);
    }
  });

  // The largest text that fits without running off the bottom.
  const measure = document.createElement("canvas").getContext("2d")!;
  for (; size > 20; size -= 2) {
    lines = layout(measure, size);
    if (BAR + size * 1.6 + (lines.length - 1) * size * 1.45 < HEIGHT - 20) break;
  }
  lines = layout(measure, size);
  screen.redraw();

  return {
    texture: screen.texture,
    update(dt) {
      time += dt;
      const before = Math.floor(shown);
      shown = Math.min(total(), shown + dt * 14);
      // Output appears at once; only commands are typed out.
      let start = 0;
      for (const line of lines) {
        if (!line.typed && shown > start && shown < start + 1) shown = start + 1;
        start += length(line);
      }
      const blink = Math.floor(time * 2) % 2 === 0;
      if (before === Math.floor(shown) && blink === cursor) return;
      cursor = blink;
      screen.redraw();
    },
    finish() {
      shown = total();
      cursor = true;
      screen.redraw();
    },
  };
}

type Project = { name: string; blocks: { text: string; bullet: boolean }[] };

/** A card for each <h3> in the section, holding the text and list that follow it. */
function gallery(section: HTMLElement): Screen {
  const title = textOf(section.querySelector("h2")!);
  const projects: Project[] = [];
  for (const child of section.children) {
    if (child.tagName === "H3") projects.push({ name: textOf(child), blocks: [] });
    else if (child.tagName === "UL" || child.tagName === "OL")
      for (const li of child.children) projects.at(-1)?.blocks.push({ text: textOf(li), bullet: true });
    else projects.at(-1)?.blocks.push({ text: textOf(child), bullet: false });
  }

  const columns = Math.max(1, Math.min(projects.length, 3));
  const rows = Math.max(1, Math.ceil(projects.length / columns));
  const gap = 28;
  const cardWidth = (WIDTH - gap * (columns + 1)) / columns;
  const cardHeight = (HEIGHT - BAR - gap * (rows + 1)) / rows;
  const accents = ["#f0b36a", "#7fc8ff", "#9fd08a"];
  const padding = 28;

  /** Draws one card's text, or only measures it, and returns the height used. */
  function card(ctx: CanvasRenderingContext2D, project: Project, size: number, x: number, y: number, paint: boolean) {
    let bottom = y + 24;
    const write = (text: string, font: string, color: string, height: number, indent = 0, bullet = false) => {
      ctx.font = font;
      ctx.fillStyle = color;
      wrap(ctx, text, cardWidth - padding * 2 - indent).forEach((line, i) => {
        bottom += height;
        if (!paint) return;
        if (bullet && i === 0) ctx.fillText("•", x + padding, bottom);
        ctx.fillText(line, x + padding + indent, bottom);
      });
    };
    write(project.name, `700 ${size * 1.35}px ${SANS}`, accents[projects.indexOf(project) % 3], size * 1.65);
    for (const block of project.blocks) {
      bottom += size * 0.5;
      write(block.text, `${size}px ${SANS}`, "#e6edf3", size * 1.3, block.bullet ? size : 0, block.bullet);
    }
    return bottom - y;
  }

  const screen = canvasScreen((ctx) => {
    chrome(ctx, title, "#101c2c");
    let size = 34;
    while (size > 18 && projects.some((p) => card(ctx, p, size, 0, 0, false) > cardHeight - 20)) size -= 2;
    projects.forEach((project, i) => {
      const x = gap + (i % columns) * (cardWidth + gap);
      const y = BAR + gap + Math.floor(i / columns) * (cardHeight + gap);
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, cardWidth, cardHeight, 14);
      ctx.fillStyle = "#1b2a40";
      ctx.fill();
      ctx.clip();
      ctx.fillStyle = accents[i % 3];
      ctx.fillRect(x, y, cardWidth, 8);
      card(ctx, project, size, x, y, true);
      ctx.restore();
    });
  });
  screen.redraw();

  return { texture: screen.texture, update() {}, finish() {} };
}

/** Builds the screen for a section, chosen by its data-app attribute. */
export function createScreen(section: HTMLElement): Screen {
  return section.dataset.app === "gallery" ? gallery(section) : terminal(section);
}
