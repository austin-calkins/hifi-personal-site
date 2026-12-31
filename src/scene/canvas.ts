import * as THREE from "three";
import layout from "./layout.json";

export const WIDTH = 1280;
export const HEIGHT = Math.round((WIDTH * layout.screen.height) / layout.screen.width);
export const MARGIN = 40;
export const BAR = 56;
export const MONO = "ui-monospace, 'Cascadia Code', Menlo, Consolas, monospace";
export const SANS = "system-ui, sans-serif";

export interface Screen {
  texture: THREE.CanvasTexture;
  /** Advances any animation, redrawing only when the picture changes. */
  update(dt: number): void;
  /** Shows the finished picture, for visitors who prefer reduced motion. */
  finish(): void;
}

/** A distance on the page, in the pixels of a screen that fills the window's width. */
export const screenPixels = (pagePixels: number) => pagePixels * (WIDTH / innerWidth);

export const textOf = (element: Element) => element.textContent!.replace(/\s+/g, " ").trim();

/** Splits text into lines that fit, using the context's current font. */
export function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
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

/** The headings, paragraphs and lists of a section or tab, including those grouped in an <article>. */
export const blocksOf = (element: Element): Element[] =>
  [...element.children].flatMap((child) => (child.tagName === "ARTICLE" ? [...child.children] : [child]));

/** The background and title bar shared by both screens. */
export function chrome(ctx: CanvasRenderingContext2D, title: string, background: string) {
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

export function canvasScreen(draw: (ctx: CanvasRenderingContext2D) => void) {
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
