import * as THREE from "three";
import { watchFrameRate } from "../quality";
import type { Route, Router, Side, View } from "../router";
import { createDesk } from "../scene/desk";
import { createFire } from "../scene/fire";
import layout from "../scene/layout.json";
import type { loadLight } from "../scene/light";
import { createOutdoors } from "../scene/outdoors";
import { createRack, RACK } from "../scene/rack";
import { createScreen } from "../scene/screens";
import { createSound } from "../sound";
import { createTerminalControls } from "../terminal/controls";
import { createCamera, fitShot, homeShot, lookoutShot } from "./camera";
import type { Controls } from "./controls";
import { loadRoom } from "./loading";
import { createPanel } from "./panel";
import { createPointer } from "./pointer";
import { createTabControls } from "./tabs";

export type Room = ReturnType<typeof createRoom>;

/**
 * The 3D room. Throws where the browser cannot draw it. Nothing is shown, and no
 * models are fetched, until `open` is called.
 */
export function createRoom(options: {
  router: Router;
  /** Drawing without a graphics card, so as cheaply as possible. */
  weak: boolean;
  tell(message: string): void;
  scrollPlain(): void;
  focusPlain(): void;
}) {
  const { router, weak, tell, scrollPlain, focusPlain } = options;
  const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
  const canvas = find<HTMLCanvasElement>("#scene");
  const hud = find("#hud");
  const hint = find("#hint");
  const enter = find("#enter");
  const gameBar = find("#game");
  const progress = find("#progress");
  const loadingText = find("#loading-text");
  const startButton = find("#start");
  const announcer = find("#announce");
  const content = find("#content");
  const root = document.documentElement;
  const sections: Record<Side, HTMLElement> = {
    left: find('[data-screen="left"]'),
    right: find('[data-screen="right"]'),
    rack: find('[data-screen="rack"]'),
  };
  const titleOf = (side: Side) => sections[side].querySelector("h2")!.textContent!;
  const panel = createPanel(find("#panel"), find("#content .contact"));
  const inRoom = () => document.body.classList.contains("has-3d");

  const ratio = weak ? 1 : Math.min(devicePixelRatio, 2);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !weak });
  renderer.setPixelRatio(ratio);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  const outdoors = createOutdoors();
  const all = Object.values(sections);
  const screens = { left: createScreen(sections.left, all), right: createScreen(sections.right, all) };
  const desk = createDesk({ left: screens.left.screen.texture, right: screens.right.screen.texture });
  const rack = createRack();
  scene.add(outdoors.group, desk.group, rack.group);
  const cabin = new THREE.Group();
  cabin.name = "cabin";
  scene.add(cabin);
  const hearth = createFire();

  const rig = createCamera();
  const { camera } = rig;
  let focused: View = null;
  const controls: Partial<Record<Exclude<View, null>, Controls>> = {};
  const current = () => (focused ? controls[focused] : undefined);

  function aim() {
    if (focused === "window") rig.send(lookoutShot(rig.look.yaw, rig.look.pitch));
    else if (!focused) rig.send(homeShot(camera.aspect));
    else {
      const [subject, size] = focused === "rack" ? [rack.front, RACK] : [desk.screens[focused], layout.screen];
      // The space left between the menu and whatever is along the bottom:
      // the text panel, the game's buttons or a phone's keyboard.
      const covers = [panel.element, gameBar].filter((e) => !e.hidden).map((e) => e.getBoundingClientRect().top);
      const covered = current()?.surroundings?.().covered;
      if (covered !== undefined) covers.push(covered);
      rig.send(
        fitShot(subject, size, camera, {
          top: (hud.getBoundingClientRect().bottom + 12) / innerHeight,
          bottom: (Math.min(innerHeight, ...covers) - 12) / innerHeight,
        }),
      );
    }
  }

  /** Shows what belongs with the current view, then moves the camera to fit. */
  function arrange() {
    const around = current()?.surroundings?.();
    panel.element.hidden = !focused || focused === "window" || !!around?.hidePanel;
    gameBar.hidden = !around?.game;
    keyboardButton.hidden = !around?.keyboard;
    aim();
  }

  /** Shows a route without writing it to the address bar. */
  function show(route: Route) {
    if (route.view) controls[route.view]?.select?.(route.tab ?? 0);
    focus(route.view);
    if (route.entry) {
      const entry = panel.reveal(route.entry);
      current()?.reveal?.(entry);
    }
  }

  function navigate(route: Route) {
    router.navigate(route);
    show(route);
  }

  /** Goes to a view, leaving a tabbed screen on the tab it was showing. */
  function go(view: View) {
    if (view === router.route.view) return navigate(router.route);
    navigate({ view, tab: (view && controls[view]?.tab?.()) || null, entry: null });
  }

  /** Moves the camera to a view and fills the panel. */
  function focus(view: View) {
    const previous = focused;
    // Whether the keyboard is in something that is about to go away.
    const stranded = !!document.activeElement?.closest("#panel, #terminal, #game");
    if (view !== previous) current()?.leave?.();
    focused = view;
    const side = view === "window" ? null : view;
    hint.hidden = view !== "window";
    pointer.restingCursor();
    if (side) {
      panel.fill(sections[side]);
      current()?.fill?.();
    }
    sound.setAtWindow(view === "window");
    viewButtons.forEach((b, v) => b.setAttribute("aria-current", `${v === view}`));
    current()?.enter?.();
    arrange();
    // The canvas says nothing to a screen reader, so say where the camera went.
    if (view !== previous) {
      announcer.textContent = side
        ? `${titleOf(side)}. The details are in the ${titleOf(side)} region.`
        : view
          ? hint.textContent
          : "The whole room.";
    }
    const active = document.activeElement;
    if (stranded && (!active || active === document.body || active.closest("[hidden]")))
      viewButtons.get(side ? view : previous)!.focus();
  }

  const button = (label: string, onClick: () => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.addEventListener("click", onClick);
    hud.append(b);
    return b;
  };
  const sound = createSound();
  const viewButtons = new Map<View, HTMLButtonElement>(
    ([null, "window", "left", "right", "rack"] as const).map((view) => {
      const label = view === null ? "Room" : view === "window" ? "Window" : titleOf(view);
      return [view, button(label, () => go(view))];
    }),
  );
  const soundButton = button("Sound off", () => {
    sound.toggle();
    soundButton.textContent = sound.on ? "Sound on" : "Sound off";
  });
  soundButton.hidden = !window.AudioContext;
  button("Plain page", () => {
    show3d(false);
    focusPlain();
  });
  const keyboardButton = button("Keyboard", () => current()?.openKeyboard?.());
  keyboardButton.hidden = true;

  // An unseen pane over the window opening, only for clicking.
  const { window: opening, wallZ } = layout;
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(opening.width, opening.top - opening.sill));
  glass.position.set(0, (opening.sill + opening.top) / 2, wallZ);
  glass.updateMatrixWorld();

  const pointer = createPointer({
    canvas,
    camera,
    targets: [desk.group, rack.group, glass],
    viewOf(object) {
      if (object === desk.screens.left) return "left";
      if (object === desk.screens.right) return "right";
      if (rack.group.getObjectById(object.id)) return "rack";
      return object === glass ? "window" : null;
    },
    focused: () => focused,
    controls: current,
    go,
  });

  function turn(yaw: number, pitch: number) {
    rig.turn(yaw, pitch);
    aim();
  }
  const arrows: Record<string, [number, number]> = {
    ArrowLeft: [0.1, 0],
    ArrowRight: [-0.1, 0],
    ArrowUp: [0, 0.07],
    ArrowDown: [0, -0.07],
  };
  controls.window = {
    cursor: "grab",
    enter: () => (rig.look.yaw = rig.look.pitch = 0),
    key: (e) => {
      if (e.key in arrows) turn(...arrows[e.key]);
    },
    // Dragging pulls the scenery along with the pointer.
    drag(dx, dy) {
      const radians = THREE.MathUtils.degToRad(camera.fov) / innerHeight;
      turn(dx * radians, dy * radians);
    },
    // Clicks do nothing here; Escape and the menu leave.
    click: () => true,
  };
  for (const side of ["left", "right"] as const) {
    const { app, screen } = screens[side];
    controls[side] =
      app === "terminal"
        ? createTerminalControls(screen, () => arrange())
        : createTabControls(screen, panel.element, (tab) => {
            router.navigate({ view: side, tab, entry: null });
            // The panel's height can change with the tab, and the camera fits around it.
            aim();
          });
  }

  addEventListener("keydown", (e) => {
    if (!inRoom() || root.classList.contains("loading")) return;
    // Escape quits a game first, and then leaves the monitor.
    if (e.key === "Escape") {
      if (!current()?.escape?.()) go(null);
    } else if (!e.ctrlKey && !e.metaKey && !e.altKey) current()?.key?.(e); // those are the browser's
  });
  visualViewport?.addEventListener("resize", () => arrange());

  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    aim();
  }
  addEventListener("resize", resize);
  resize();
  rig.snap();

  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reducedMotion) Object.values(screens).forEach(({ screen }) => screen.finish());
  let baked: Awaited<ReturnType<typeof loadLight>> | undefined;
  const timer = new THREE.Timer();
  function frame(now: number) {
    timer.update(now);
    const dt = Math.min(timer.getDelta(), 0.05);
    rig.update(reducedMotion ? 1 : 1 - Math.exp(-5 * dt));
    if (!reducedMotion) {
      outdoors.update(dt);
      baked?.flicker(1 + hearth.update(dt) * 0.24);
      rack.update(dt);
    }
    // Still updated with reduced motion, for a game the visitor chose to start.
    screens.left.screen.update(dt);
    screens.right.screen.update(dt);
    renderer.render(scene, camera);
    watch?.(now);
  }

  // A visitor who asks for the room despite its speed is left to it.
  let watch = weak
    ? undefined
    : watchFrameRate({
        ratio,
        setRatio(lower) {
          renderer.setPixelRatio(lower);
          resize();
        },
        giveUp() {
          watch = undefined;
          show3d(false);
          tell("The room was running slowly on this device, so here is the plain page.");
        },
      });

  // The models and light are fetched the first time the room is shown.
  let loading = false;
  // The loading screen stays up until the visitor chooses to go in. Asking for
  // the room from the plain page is that choice too.
  let entered = false;

  /** Puts the keyboard where the current view wants it: a desktop's terminal takes typing at once. */
  function arrive() {
    if (!current()?.claimFocus?.()) viewButtons.get(focused)!.focus();
  }

  async function load() {
    loading = true;
    progress.hidden = false;
    const light = await loadRoom(renderer, scene, camera, hearth).catch((error) => void console.warn(error));
    if (!light) {
      loading = false; // to be tried again if the room is asked for again
      if (!inRoom()) return;
      show3d(false);
      tell("The room could not be loaded, so here is the plain page.");
      focusPlain();
      return;
    }
    baked = light;
    progress.hidden = true;
    loadingText.textContent = "The fire is lit.";
    startButton.hidden = false;
    run();
    if (root.classList.contains("loading")) startButton.focus();
    // Asked for from the plain page, so there was no button to press.
    else if (entered && inRoom()) arrive();
  }

  /** Renders the room once it is wanted, ready and entered, and shows the loading screen until then. */
  function run() {
    const on = inRoom();
    const open = on && !!baked && entered;
    root.classList.toggle("loading", on && !open);
    renderer.setAnimationLoop(open ? frame : null);
    if (on && !loading) load();
  }

  // Switches between the room and the plain page. The room does not render while hidden.
  function show3d(on: boolean) {
    document.body.classList.toggle("has-3d", on);
    hud.hidden = !on;
    enter.hidden = on;
    if (on) {
      find("#notice").hidden = true;
      router.dropPlain();
      // The room must not stay scrolled to where the page was.
      scrollTo({ top: 0, behavior: "instant" });
      show(router.route);
    } else focus(null);
    sound.setInRoom(on);
    run();
    if (!on) scrollPlain();
  }

  startButton.addEventListener("click", () => {
    entered = true;
    run();
    arrive();
  });
  find("#room h1").textContent = content.querySelector("h1")!.textContent;

  return {
    show,
    /** Shows the room. `chosen` is for a visitor who asked for it from the plain page. */
    open(chosen: boolean) {
      if (chosen) entered = true;
      show3d(true);
      if (chosen) arrive();
    },
    /** Goes back to the plain page. */
    close: () => show3d(false),
  };
}
