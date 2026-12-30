import type { Page } from "@playwright/test";

/**
 * Lets the room open on a machine without a graphics card, with nothing in the
 * site that is only for tests. Call before the page is opened.
 */
export function standInGraphics(page: Page) {
  return page.addInitScript(() => {
    // The site asks the browser what is drawing, in src/quality.ts.
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, options?: object) {
      return getContext.call(this, type, options && { ...options, failIfMajorPerformanceCaveat: false });
    } as typeof getContext;
    const RENDERER = 0x1f01;
    const getParameter = WebGL2RenderingContext.prototype.getParameter;
    WebGL2RenderingContext.prototype.getParameter = function (this: WebGL2RenderingContext, name: number) {
      return name === RENDERER ? "Test graphics" : getParameter.call(this, name);
    };
    // Software draws a few frames a second, at which the site gives up on the
    // room. The times its frames are given say 60 a second instead.
    const next = window.requestAnimationFrame.bind(window);
    let time = 0;
    window.requestAnimationFrame = (frame) => next((now) => frame((time = time ? time + 1000 / 60 : now)));
  });
}
