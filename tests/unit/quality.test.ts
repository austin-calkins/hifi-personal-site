import { describe, expect, it, vi } from "vitest";
import { watchFrameRate } from "../../src/quality";

/** Watches made-up frames. `run` draws them at a rate for some seconds. */
function watch(ratio: number) {
  const setRatio = vi.fn<(ratio: number) => void>();
  const giveUp = vi.fn();
  const sample = watchFrameRate({ ratio, setRatio, giveUp });
  let now = 1000;
  const run = (fps: number, seconds: number) => {
    for (let i = 0; i < fps * seconds; i++) sample((now += 1000 / fps));
  };
  const pause = (seconds: number) => (now += seconds * 1000);
  return { setRatio, giveUp, run, pause, ratios: () => setRatio.mock.calls.map(([r]) => r) };
}

describe("frame rate watch", () => {
  it("leaves a smooth room alone", () => {
    const w = watch(2);
    w.run(30, 60);
    expect(w.setRatio).not.toHaveBeenCalled();
    expect(w.giveUp).not.toHaveBeenCalled();
  });

  it("lowers the resolution in steps, and no further than it should", () => {
    const w = watch(2);
    w.run(20, 60);
    expect(w.ratios()).toEqual([1.5, 1, 0.75]);
    expect(w.giveUp).not.toHaveBeenCalled();
  });

  it("gives up once, after the lowest resolution is still unusable", () => {
    const w = watch(1);
    w.run(5, 60);
    expect(w.ratios()).toEqual([0.75]);
    expect(w.giveUp).toHaveBeenCalledTimes(1);
  });

  it("does not judge the first moments", () => {
    const w = watch(2);
    w.run(5, 4);
    expect(w.setRatio).not.toHaveBeenCalled();
  });

  it("does not count a pause, such as a hidden tab, as slowness", () => {
    const w = watch(2);
    for (let i = 0; i < 10; i++) {
      w.run(60, 3);
      w.pause(30);
    }
    expect(w.setRatio).not.toHaveBeenCalled();
  });
});
