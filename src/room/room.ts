import * as THREE from "three";
import { createApp } from "../apps";
import { watchFrameRate } from "../quality";
import type { Route, Router, Side, View } from "../router";
import { createDesk } from "../scene/desk";
import { createFire } from "../scene/fire";
import type { loadLight } from "../scene/light";
import { createOutdoors } from "../scene/outdoors";
import { createRack } from "../scene/rack";
import { createSound } from "../sound";
import { createCamera, homeShot } from "./camera";
import { loadRoom } from "./loading";
import { createPanel } from "./panel";
import { createPointer } from "./pointer";
import { createViews } from "./views";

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
  const enter = find("#enter");
  const gameBar = find("#game");
  const progress = find("#progress");
  const loadingText = find("#loading-text");
  const startButton = find("#start");
  const announcer = find("#announce");
  const content = find("#content");
  const root = document.documentElement;
  const sectionOf = (side: Side) => find(`[data-screen="${side}"]`);
  const sections = { left: sectionOf("left"), right: sectionOf("right"), rack: sectionOf("rack") };
  const panel = createPanel(find("#panel"));
  const inRoom = () => document.body.classList.contains("has-3d");

  const ratio = weak ? 1 : Math.min(devicePixelRatio, 2);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !weak });
  renderer.setPixelRatio(ratio);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  const outdoors = createOutdoors();
  const all = Object.values(sections);
  const apps = { left: createApp(sections.left, all), right: createApp(sections.right, all) };
  const desk = createDesk({ left: apps.left.screen.texture, right: apps.right.screen.texture });
  const rack = createRack();
  scene.add(outdoors.group, desk.group, rack.group);
  const hearth = createFire();

  const rig = createCamera();
  const { camera } = rig;
  let focused: View = null;
  const views = createViews({
    scene,
    sections,
    apps,
    desk,
    rack,
    rig,
    panel: panel.element,
    arrange: () => arrange(),
    aim: () => aim(),
    chooseTab(side, tab) {
      router.navigate({ view: side, tab, entry: null });
      // The panel's height can change with the tab, and the camera fits around it.
      aim();
    },
  });
  const viewOf = (name: View) => views.find((v) => v.name === name);
  const current = () => viewOf(focused)?.controls;

  function aim() {
    const view = viewOf(focused);
    if (!view) return rig.send(homeShot(camera.aspect));
    // The space left between the menu and whatever is along the bottom:
    // the text panel, the game's buttons or a phone's keyboard.
    const covers = [panel.element, gameBar].filter((e) => !e.hidden).map((e) => e.getBoundingClientRect().top);
    const covered = view.controls.surroundings?.().covered;
    if (covered !== undefined) covers.push(covered);
    rig.send(
      view.shot(camera, {
        top: (hud.getBoundingClientRect().bottom + 12) / innerHeight,
        bottom: (Math.min(innerHeight, ...covers) - 12) / innerHeight,
      }),
    );
  }

  /** Shows what belongs with the current view, then moves the camera to fit. */
  function arrange() {
    const around = current()?.surroundings?.();
    panel.element.hidden = !viewOf(focused)?.section || !!around?.hidePanel;
    gameBar.hidden = !around?.game;
    keyboardButton.hidden = !around?.keyboard;
    aim();
  }

  /** Shows a route without writing it to the address bar. */
  function show(route: Route) {
    viewOf(route.view)?.controls.select?.(route.tab ?? 0);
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
    navigate({ view, tab: viewOf(view)?.controls.tab?.() || null, entry: null });
  }

  /** Moves the camera to a view and fills the panel. */
  function focus(view: View) {
    const previous = focused;
    // Whether the keyboard is in something that is about to go away.
    const stranded = !!document.activeElement?.closest("#panel, #terminal, #game");
    if (view !== previous) current()?.leave?.();
    focused = view;
    const next = viewOf(view);
    for (const { name, hint } of views) if (hint) hint.hidden = name !== view;
    pointer.restingCursor();
    if (next?.section) {
      panel.fill(next.section);
      next.controls.fill?.();
    }
    sound.setAtWindow(!!next?.atWindow);
    viewButtons.forEach((b, v) => b.setAttribute("aria-current", `${v === view}`));
    next?.controls.enter?.();
    arrange();
    // The canvas says nothing to a screen reader, so say where the camera went.
    if (view !== previous) {
      announcer.textContent = next?.section
        ? `${next.label}. The details are in the ${next.label} region.`
        : next
          ? (next.hint?.textContent ?? next.label)
          : "The whole room.";
    }
    const active = document.activeElement;
    if (stranded && (!active || active === document.body || active.closest("[hidden]")))
      viewButtons.get(next?.section ? view : previous)!.focus();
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
    [{ name: null, label: "Room" }, ...views].map(({ name, label }) => [name, button(label, () => go(name))]),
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

  const pointer = createPointer({
    canvas,
    camera,
    // The desk hides what is behind it, such as the window.
    targets: [desk.group, ...views.map((v) => v.target)],
    viewOf: (object) => views.find((v) => v.target.getObjectById(object.id))?.name ?? null,
    focused: () => focused,
    controls: current,
    go,
  });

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
  if (reducedMotion) Object.values(apps).forEach(({ screen }) => screen.finish());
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
    for (const { screen } of Object.values(apps)) screen.update(dt);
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
