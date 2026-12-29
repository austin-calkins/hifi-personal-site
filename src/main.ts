import * as THREE from "three";
import { createCabin, WALL_Z, WINDOW } from "./scene/cabin";
import { createDesk, SCREEN } from "./scene/desk";
import { loadModels } from "./scene/models";
import { createOutdoors } from "./scene/outdoors";
import { createScreen } from "./scene/screens";

type Side = "left" | "right";
type View = Side | "window";

const FIRE = 2.5; // brightness of the fire light
// Where the visitor stands to look out, and how far they can turn from there (radians).
const LOOKOUT = new THREE.Vector3(0, 1.68, WALL_Z + 0.4);
const TURN = { side: 0.8, up: 0.5, down: -0.2 };

const canvas = document.querySelector<HTMLCanvasElement>("#scene")!;
const hud = document.querySelector<HTMLElement>("#hud")!;
const panel = document.querySelector<HTMLElement>("#panel")!;
const hint = document.querySelector<HTMLElement>("#hint")!;
const enter = document.querySelector<HTMLButtonElement>("#enter")!;
const sections = {
  left: document.querySelector<HTMLElement>('[data-screen="left"]')!,
  right: document.querySelector<HTMLElement>('[data-screen="right"]')!,
};
const titleOf = (side: Side) => sections[side].querySelector("h2")!.textContent!;

// Without WebGL the renderer throws, and the plain HTML page stays on screen.
function start() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog("#5b6f99", 20, 90);

  const outdoors = createOutdoors();
  const screens = { left: createScreen(sections.left), right: createScreen(sections.right) };
  const desk = createDesk({ left: screens.left.texture, right: screens.right.texture });
  scene.add(createCabin(), outdoors.group, desk.group);
  loadModels(scene, renderer.capabilities.getMaxAnisotropy());

  scene.add(new THREE.HemisphereLight("#a9bde6", "#2a1c12", 0.9));
  const moon = new THREE.DirectionalLight("#bfd0ff", 1.2);
  moon.position.set(-8, 12, -10);
  scene.add(moon);
  const lamp = new THREE.PointLight("#ffb46b", 4, 8);
  lamp.position.set(-1.4, 2.02, -0.9);
  lamp.castShadow = true;
  lamp.shadow.bias = -0.002;
  const fire = new THREE.PointLight("#ff7a2f", FIRE, 9);
  // In front of the fireplace. The lamp above is inside the cabin model's lantern.
  fire.position.set(1.85, 0.35, -1.25);
  scene.add(lamp, fire);

  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 200);
  const home = { position: new THREE.Vector3(0, 1.55, 1.2), target: new THREE.Vector3(0, 1.22, -2) };
  const goal = { position: home.position.clone(), target: home.target.clone() };
  const target = home.target.clone();
  camera.position.copy(home.position);
  let focused: View | null = null;
  // Which way the visitor is looking out of the window.
  const look = { yaw: 0, pitch: 0 };

  function turn(yaw: number, pitch: number) {
    look.yaw = THREE.MathUtils.clamp(look.yaw + yaw, -TURN.side, TURN.side);
    look.pitch = THREE.MathUtils.clamp(look.pitch + pitch, TURN.down, TURN.up);
    aim();
  }

  function aim() {
    if (focused === "window") {
      goal.position.copy(LOOKOUT);
      // Far enough away that easing toward it turns the view smoothly.
      goal.target.setFromSphericalCoords(3, Math.PI / 2 - look.pitch, Math.PI + look.yaw).add(LOOKOUT);
      return;
    }
    if (!focused) {
      goal.position.copy(home.position);
      // Step back on tall screens so both monitors stay in view.
      goal.position.z += Math.max(0, 1.5 - camera.aspect) * 1.6;
      goal.target.copy(home.target);
      return;
    }
    const screen = desk.screens[focused];
    screen.getWorldPosition(goal.target);
    const normal = screen.getWorldDirection(new THREE.Vector3());
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    // Fit the screen into the space between the menu and the text panel.
    const top = hud.getBoundingClientRect().bottom + 12;
    const bottom = panel.getBoundingClientRect().top - 12;
    const free = Math.max(0.25, (bottom - top) / innerHeight);
    const distance = 1.08 * Math.max(
      SCREEN.height / 2 / (tan * free),
      SCREEN.width / 2 / (tan * camera.aspect),
    );
    goal.position.copy(goal.target).addScaledVector(normal, distance);
    // Look below the screen's middle, so it lands in the middle of that space.
    const shift = (1 - (top + bottom) / innerHeight) * distance * tan;
    goal.target.y -= shift;
    goal.position.y -= shift;
  }

  function focus(view: View | null) {
    focused = view;
    look.yaw = look.pitch = 0;
    const side = view === "window" ? null : view;
    hint.hidden = view !== "window";
    canvas.style.cursor = view === "window" ? "grab" : "default";
    panel.hidden = !side;
    if (side) panel.replaceChildren(...[...sections[side].children].map((c) => c.cloneNode(true)));
    aim();
  }

  const button = (label: string, onClick: () => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.addEventListener("click", onClick);
    hud.append(b);
  };
  button("Room", () => focus(null));
  button("Window", () => focus("window"));
  button(titleOf("left"), () => focus("left"));
  button(titleOf("right"), () => focus("right"));
  button("Plain page", () => show3d(false));
  enter.addEventListener("click", () => show3d(true));
  const arrows: Record<string, [number, number]> = {
    ArrowLeft: [0.1, 0], ArrowRight: [-0.1, 0], ArrowUp: [0, 0.07], ArrowDown: [0, -0.07],
  };
  addEventListener("keydown", (e) => {
    if (e.key === "Escape") focus(null);
    else if (focused === "window" && e.key in arrows) turn(...arrows[e.key]);
  });

  // An unseen pane over the window opening, only for clicking.
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(WINDOW.width, WINDOW.top - WINDOW.sill));
  glass.position.set(0, (WINDOW.sill + WINDOW.top) / 2, WALL_Z);
  glass.updateMatrixWorld();

  const raycaster = new THREE.Raycaster();
  /** What a click here would look at. The desk and what is on it hide the window. */
  const viewAt = (e: MouseEvent): View | null => {
    const pointer = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects([desk.group, glass])[0]?.object;
    if (hit === desk.screens.left) return "left";
    if (hit === desk.screens.right) return "right";
    return hit === glass ? "window" : null;
  };

  // Dragging in the window view pulls the scenery along with the pointer.
  let drag: { x: number; y: number } | null = null;
  let dragged = 0;
  canvas.addEventListener("pointerdown", (e) => {
    dragged = 0;
    if (focused !== "window" || !e.isPrimary || e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
    canvas.style.cursor = "grabbing";
  });
  canvas.addEventListener("pointermove", (e) => {
    if (focused !== "window") {
      canvas.style.cursor = viewAt(e) ? "pointer" : "default";
      return;
    }
    if (!drag || !e.isPrimary) return;
    const radians = THREE.MathUtils.degToRad(camera.fov) / innerHeight;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    dragged += Math.abs(dx) + Math.abs(dy);
    drag = { x: e.clientX, y: e.clientY };
    turn(dx * radians, dy * radians);
  });
  canvas.addEventListener("lostpointercapture", () => {
    drag = null;
    if (focused === "window") canvas.style.cursor = "grab";
  });
  canvas.addEventListener("click", (e) => {
    // In the window view, clicks do nothing; Escape and the menu leave it.
    if (focused !== "window" && dragged < 5) focus(viewAt(e));
  });

  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    aim();
  }
  addEventListener("resize", resize);
  resize();
  camera.position.copy(goal.position);

  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reducedMotion) Object.values(screens).forEach((screen) => screen.finish());
  const timer = new THREE.Timer();
  let flames: THREE.Object3D | undefined;
  function frame(now: number) {
    timer.update(now);
    const dt = Math.min(timer.getDelta(), 0.05);
    const ease = reducedMotion ? 1 : 1 - Math.exp(-5 * dt);
    camera.position.lerp(goal.position, ease);
    target.lerp(goal.target, ease);
    camera.lookAt(target);
    if (!reducedMotion) {
      outdoors.update(dt);
      screens.left.update(dt);
      screens.right.update(dt);
      const t = timer.getElapsed();
      const flicker = Math.sin(t * 9) * 0.6 + Math.sin(t * 23) * 0.4;
      fire.intensity = FIRE + flicker * 0.5;
      // Part of the cabin model, so it is missing until that has loaded.
      flames ??= scene.getObjectByName("flames");
      flames?.scale.set(1, 1 + flicker * 0.15, 1);
    }
    renderer.render(scene, camera);
  }

  // Switches between the room and the plain page. The room does not render while hidden.
  function show3d(on: boolean) {
    document.body.classList.toggle("has-3d", on);
    hud.hidden = !on;
    enter.hidden = on;
    focus(null);
    renderer.setAnimationLoop(on ? frame : null);
  }
  show3d(true);
}

try {
  start();
} catch (error) {
  console.warn("3D scene unavailable, showing the plain page", error);
  document.body.classList.remove("has-3d");
}
