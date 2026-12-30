import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createCamera, fitShot, homeShot, TURN } from "../../src/room/camera";

const lens = { fov: 90, aspect: 1 }; // where half the height at distance d is d
const size = { width: 1, height: 1 };

describe("camera", () => {
  it("steps back from the room on tall screens", () => {
    expect(homeShot(0.5).position.z).toBeGreaterThan(homeShot(1.6).position.z);
    expect(homeShot(1.6).position.z).toBe(homeShot(2).position.z);
  });

  it("fits a screen face on into the whole page", () => {
    const shot = fitShot(new THREE.Object3D(), size, lens, { top: 0, bottom: 1 });
    expect(shot.target.toArray()).toEqual([0, 0, 0]);
    expect(shot.position.z).toBeCloseTo(0.54);
  });

  it("moves back and looks lower to clear what covers the bottom", () => {
    const shot = fitShot(new THREE.Object3D(), size, lens, { top: 0, bottom: 0.5 });
    expect(shot.position.z).toBeCloseTo(1.08);
    // The screen's middle is then in the middle of the top half.
    expect(shot.target.y).toBeCloseTo(-0.54);
    expect(shot.position.y).toBeCloseTo(shot.target.y);
  });

  it("only turns so far", () => {
    const { turn, look } = createCamera();
    turn(10, -10);
    expect(look).toEqual({ yaw: TURN.side, pitch: TURN.down });
  });
});
