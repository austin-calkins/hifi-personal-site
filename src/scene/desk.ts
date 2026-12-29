import * as THREE from "three";
import { box, mat } from "./materials";

export const SCREEN = { width: 0.62, height: 0.35 };

function screenTexture(title: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 578;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#101c2c";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#f0b36a";
  ctx.font = "600 110px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(title, 512, 320);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function monitor(title: string) {
  // The casing and stand. The screen stays out of it, so a model can replace the casing.
  const group = new THREE.Group();
  const plastic = mat("#17171a", 0.5);
  group.add(box(SCREEN.width + 0.03, SCREEN.height + 0.03, 0.03, plastic, 0, 0.29, 0));
  group.add(box(0.05, 0.14, 0.03, plastic, 0, 0.07, -0.03));
  group.add(box(0.22, 0.015, 0.16, plastic, 0, 0.008, -0.02));
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(SCREEN.width, SCREEN.height),
    new THREE.MeshBasicMaterial({ map: screenTexture(title), toneMapped: false }),
  );
  screen.position.set(0, 0.29, 0.016);
  return { body: group, screen };
}

/** Desk, two monitors and a tower PC. Each item is a named group so a Blender model can replace it. */
export function createDesk(titles: { left: string; right: string }) {
  const group = new THREE.Group();
  const named = (name: string, ...children: THREE.Object3D[]) => {
    const g = new THREE.Group();
    g.name = name;
    g.add(...children);
    group.add(g);
    return g;
  };

  const wood = mat("#8a5a34", 0.6);
  const top = 0.76;
  named(
    "desk",
    box(1.9, 0.05, 0.75, wood, 0, top - 0.025, -1.45),
    ...[-0.9, 0.9].flatMap((x) => [-1.76, -1.14].map((z) => box(0.07, top - 0.05, 0.07, wood, x, (top - 0.05) / 2, z))),
  );

  const left = monitor(titles.left);
  const right = monitor(titles.right);
  for (const [name, m, s] of [["monitor_left", left, -1], ["monitor_right", right, 1]] as const) {
    m.body.name = name;
    const holder = new THREE.Group();
    holder.add(m.body, m.screen);
    holder.position.set(s * 0.34, top, -1.6);
    holder.rotation.y = -s * 0.2;
    group.add(holder);
  }

  const glow = new THREE.MeshStandardMaterial({ color: "#000000", emissive: "#3fd0ff", emissiveIntensity: 2 });
  named(
    "pc_tower",
    box(0.2, 0.44, 0.42, mat("#111114", 0.4), 0.82, top + 0.22, -1.5),
    box(0.012, 0.36, 0.008, glow, 0.73, top + 0.22, -1.286),
  );
  named("keyboard", box(0.42, 0.022, 0.15, mat("#22222a"), -0.04, top + 0.011, -1.26));
  named("mouse", box(0.065, 0.035, 0.11, mat("#22222a"), 0.3, top + 0.018, -1.26));
  named("mug", box(0.08, 0.1, 0.08, mat("#9c3b2e"), -0.6, top + 0.05, -1.3));

  return { group, screens: { left: left.screen, right: right.screen } };
}
