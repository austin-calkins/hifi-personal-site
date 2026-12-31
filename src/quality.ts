// Keeps the room smooth on weak hardware: watches the frame rate, draws fewer
// pixels when it is low, and gives up on the room if that is not enough.

const SMOOTH = 26; // frames a second; a phone saving power holds 30
const USABLE = 12;
const SAMPLE = 3000; // milliseconds measured at a time
const SETTLE = 2000; // skipped first, while things start up
const STEP = 0.5; // taken off the pixel ratio each time
const LOWEST = 0.75; // below this the screens are hard to read

/**
 * What the browser would draw the room with. "software" is without a graphics
 * card, far too slowly, and "none" is not at all.
 */
export function graphics(): "hardware" | "software" | "none" {
  const context = (options?: WebGLContextAttributes) => document.createElement("canvas").getContext("webgl2", options);
  const release = (gl: WebGL2RenderingContext) => gl.getExtension("WEBGL_lose_context")?.loseContext();
  const gl = context({ failIfMajorPerformanceCaveat: true });
  if (!gl) {
    const slow = context();
    if (!slow) return "none";
    release(slow);
    return "software";
  }
  // Not every browser refuses as asked, so go by the renderer's name too.
  let name = String(gl.getParameter(gl.RENDERER));
  // Some browsers only say which engine they are unless asked this way.
  const info = name === "WebKit WebGL" && gl.getExtension("WEBGL_debug_renderer_info");
  if (info) name = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
  release(gl);
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name) ? "software" : "hardware";
}

export function watchFrameRate(options: {
  ratio: number;
  setRatio(ratio: number): void;
  /** Too slow even at the lowest resolution. */
  giveUp(): void;
}) {
  let ratio = options.ratio;
  let last = 0;
  let from = 0;
  let frames = 0;
  let done = false;

  /** Call for every frame drawn, with its time in milliseconds. */
  return function sample(now: number) {
    if (done) return;
    // A long gap is a hidden tab or the plain page, not slow drawing.
    if (!last || now - last > 2000) {
      from = now + SETTLE;
      frames = -1;
    }
    last = now;
    if (now < from) return;
    // The first frame counted only marks the start.
    if (++frames === 0) from = now;
    if (now - from < SAMPLE) return;
    const rate = (frames * 1000) / (now - from);
    from = now;
    frames = 0;
    if (rate >= SMOOTH) return;
    const lower = Math.max(Math.min(LOWEST, options.ratio), ratio - STEP);
    if (lower < ratio) {
      options.setRatio((ratio = lower));
      last = 0; // settle again at the new size
    } else if (rate < USABLE) {
      done = true;
      options.giveUp();
    }
  };
}
