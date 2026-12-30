import * as THREE from "three";
import { createTerminalInput } from "./input";
import { createCabin, WALL_Z, WINDOW } from "./scene/cabin";
import { createDesk, SCREEN } from "./scene/desk";
import { createFire } from "./scene/fire";
import { isSoftwareRendered, watchFrameRate } from "./quality";
import { createRouter, type Route, type Side, type View } from "./router";
import { LIGHT_MAPS, loadLight } from "./scene/light";
import { loadModels, MODELS } from "./scene/models";
import { createOutdoors } from "./scene/outdoors";
import type { Tabbed } from "./scene/projects";
import { createRack, RACK } from "./scene/rack";
import { createScreen, isTabbed, isTerminal } from "./scene/screens";
import type { Terminal } from "./scene/terminal";
import { createSound } from "./sound";

const FIRE = 2.5; // brightness of the fire light
// Where the visitor stands to look out, and how far they can turn from there (radians).
const LOOKOUT = new THREE.Vector3(0, 1.68, WALL_Z + 0.4);
const TURN = { side: 0.8, up: 0.5, down: -0.2 };

const canvas = document.querySelector<HTMLCanvasElement>("#scene")!;
const hud = document.querySelector<HTMLElement>("#hud")!;
const panel = document.querySelector<HTMLElement>("#panel")!;
const hint = document.querySelector<HTMLElement>("#hint")!;
const enter = document.querySelector<HTMLButtonElement>("#enter")!;
const gameBar = document.querySelector<HTMLElement>("#game")!;
const progress = document.querySelector<HTMLProgressElement>("#progress")!;
const loadingText = document.querySelector<HTMLElement>("#loading-text")!;
const startButton = document.querySelector<HTMLButtonElement>("#start")!;
const notice = document.querySelector<HTMLElement>("#notice")!;
const announcer = document.querySelector<HTMLElement>("#announce")!;
const content = document.querySelector<HTMLElement>("#content")!;
const root = document.documentElement;
const sections = {
  left: document.querySelector<HTMLElement>('[data-screen="left"]')!,
  right: document.querySelector<HTMLElement>('[data-screen="right"]')!,
  rack: document.querySelector<HTMLElement>('[data-screen="rack"]')!,
};
const contact = document.querySelector<HTMLElement>("#content .contact")!;
const titleOf = (side: Side) => sections[side].querySelector("h2")!.textContent!;

const router = createRouter();
const inRoom = () => document.body.classList.contains("has-3d");
// Set once there is a room to show routes in.
let showInRoom: (route: Route) => void = () => {};

/** Scrolls the plain page to a route's part of it. */
const scrollPlain = (route: Route) => router.element(route)?.scrollIntoView({ behavior: "instant" });

/** Moves the keyboard to a part of the plain page, as following a link to it would. */
function focusPlain(element = router.element(router.route) ?? content) {
  if (element !== content) element.tabIndex = -1;
  element.focus({ preventScroll: true });
}

router.listen((route) => {
  if (inRoom()) {
    router.dropPlain();
    showInRoom(route);
  } else {
    if (router.element(route)) scrollPlain(route);
    else scrollTo({ top: 0, behavior: "instant" });
    focusPlain();
  }
});

// The links stay as #about in the page, for visitors without JavaScript.
for (const link of content.querySelectorAll<HTMLAnchorElement>("nav a")) {
  const route = router.parse(link.hash.slice(1));
  if (!route) continue;
  link.href = router.pathOf(route);
  link.addEventListener("click", (e) => {
    // Left to the browser, to open in a new tab or window.
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    router.navigate(route);
    const element = router.element(route)!;
    element.scrollIntoView();
    focusPlain(element);
  });
}

// Without WebGL the renderer throws, and the plain HTML page stays on screen.
function start() {
  // Without a graphics card the room would crawl, so the plain page comes first.
  const weak = isSoftwareRendered();
  const ratio = weak ? 1 : Math.min(devicePixelRatio, 2);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !weak });
  renderer.setPixelRatio(ratio);
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog("#5b6f99", 20, 90);

  const outdoors = createOutdoors();
  const all = Object.values(sections);
  const screens = { left: createScreen(sections.left, all), right: createScreen(sections.right, all) };
  const terminalSide = (["left", "right"] as const).find((side) => isTerminal(screens[side]));
  const tabbedSide = (["left", "right"] as const).find((side) => isTabbed(screens[side]));
  const tabbed = tabbedSide && (screens[tabbedSide] as Tabbed);
  const desk = createDesk({ left: screens.left.texture, right: screens.right.texture });
  const rack = createRack();
  scene.add(createCabin(), outdoors.group, desk.group, rack.group);
  const hearth = createFire();

  // These light the room until the models and their baked light have loaded,
  // and stay if either fails to. blender/bake.py has lights to match them.
  const live = new THREE.Group();
  scene.add(live);
  live.add(new THREE.HemisphereLight("#a9bde6", "#2a1c12", 0.9));
  const moon = new THREE.DirectionalLight("#bfd0ff", 1.2);
  moon.position.set(-8, 12, -10);
  live.add(moon);
  const lamp = new THREE.PointLight("#ffb46b", 4, 8);
  lamp.position.set(-1.4, 2.02, -0.9);
  lamp.castShadow = true;
  lamp.shadow.bias = -0.002;
  const fire = new THREE.PointLight("#ff7a2f", FIRE, 9);
  // In front of the fireplace. The lamp above is inside the cabin model's lantern.
  fire.position.set(1.85, 0.35, -1.25);
  live.add(lamp, fire);

  let baked: Awaited<ReturnType<typeof loadLight>> | undefined;

  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 200);
  const home = { position: new THREE.Vector3(0, 1.55, 1.2), target: new THREE.Vector3(0, 1.22, -2) };
  const goal = { position: home.position.clone(), target: home.target.clone() };
  const target = home.target.clone();
  camera.position.copy(home.position);
  let focused: View = null;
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
    const [subject, size] = focused === "rack" ? [rack.front, RACK] : [desk.screens[focused], SCREEN];
    subject.getWorldPosition(goal.target);
    const normal = subject.getWorldDirection(new THREE.Vector3());
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    // Fit the screen or rack into the space between the menu and whatever is along the bottom:
    // the text panel, the game's buttons or a phone's keyboard.
    const top = hud.getBoundingClientRect().bottom + 12;
    const covers = [panel, gameBar].filter((e) => !e.hidden).map((e) => e.getBoundingClientRect().top);
    if (input?.keyboardUp()) covers.push(visualViewport!.offsetTop + visualViewport!.height);
    const bottom = Math.min(innerHeight, ...covers) - 12;
    const free = Math.max(0.15, (bottom - top) / innerHeight);
    const distance = 1.08 * Math.max(
      size.height / 2 / (tan * free),
      size.width / 2 / (tan * camera.aspect),
    );
    goal.position.copy(goal.target).addScaledVector(normal, distance);
    // Look below its middle, so it lands in the middle of that space.
    const shift = (1 - (top + bottom) / innerHeight) * distance * tan;
    goal.target.y -= shift;
    goal.position.y -= shift;
  }

  /** Shows what belongs with the current view, then moves the camera to fit. */
  function arrange() {
    const onTerminal = !!input && focused === terminalSide;
    const playing = onTerminal && !!terminal!.game;
    const side = focused === "window" ? null : focused;
    panel.hidden = !side || playing || (onTerminal && input!.keyboardUp());
    gameBar.hidden = !playing;
    keyboardButton.hidden = !(onTerminal && input!.touch) || playing;
    aim();
  }

  /** Copies a section into the text panel, with buttons for its tabs if it has them. */
  function fillPanel(side: Side) {
    panel.replaceChildren(...[...sections[side].children].map((c) => c.cloneNode(true)));
    // The About panel borrows the contact links from the page's header.
    if (sections[side].dataset.app === "terminal") panel.append(contact.cloneNode(true));
    panel.scrollTop = 0;
    for (const article of panel.querySelectorAll<HTMLElement>("article[id]")) {
      // The plain page keeps the id; this is a copy of it.
      article.dataset.entry = article.id;
      article.removeAttribute("id");
      article.prepend(copyButton(side, article));
    }
    const tabs = [...panel.querySelectorAll<HTMLElement>("[data-tab]")];
    if (!tabs.length) return;
    const bar = document.createElement("div");
    bar.className = "tabs";
    tabs.forEach((tab, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = tab.querySelector("h3")!.textContent;
      b.addEventListener("click", () => selectTab(i));
      bar.append(b);
    });
    tabs[0].before(bar);
    showTab();
  }

  /** Makes the text panel show the same tab as the screen. */
  function showTab() {
    panel.querySelectorAll<HTMLElement>("[data-tab]").forEach((tab, i) => (tab.hidden = i !== tabbed!.tab));
    panel.querySelectorAll(".tabs button").forEach((b, i) => b.setAttribute("aria-pressed", `${i === tabbed!.tab}`));
  }

  function selectTab(tab: number) {
    const before = tabbed!.tab;
    tabbed!.select(tab);
    if (tabbed!.tab === before) return;
    router.navigate({ view: tabbedSide!, tab: tabbed!.tab, entry: null });
    showTab();
    panel.scrollTop = 0;
    // The panel's height can change with the tab, and the camera fits around it.
    aim();
  }

  /** A button that copies the address of one entry. */
  function copyButton(side: Side, article: HTMLElement) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "copy-link";
    b.textContent = "Copy link";
    b.setAttribute("aria-label", `Copy link to ${article.querySelector("h3, h4")!.textContent}`);
    b.addEventListener("click", async () => {
      const route = { view: side, tab: side === tabbedSide ? tabbed!.tab : null, entry: article.dataset.entry! };
      try {
        await navigator.clipboard.writeText(new URL(router.pathOf(route), location.origin).href);
        b.textContent = "Copied";
        announcer.textContent = "Link copied.";
      } catch {
        // Browsers only allow copying on a secure connection.
        router.navigate(route);
        b.textContent = "See address bar";
        announcer.textContent = "The link is in the address bar.";
      }
      setTimeout(() => (b.textContent = "Copy link"), 2000);
    });
    return b;
  }

  /** Scrolls the text panel, and the screen if it has a timeline, to one entry. */
  function reveal(entry: string) {
    const article = panel.querySelector<HTMLElement>(`[data-entry="${entry}"]`)!;
    panel.scrollTop = article.offsetTop - 8;
    if (focused === tabbedSide) tabbed!.reveal([...article.parentElement!.querySelectorAll("article")].indexOf(article));
  }

  /** Shows a route without writing it to the address bar. */
  function show(route: Route) {
    if (tabbed && route.view === tabbedSide) tabbed.select(route.tab ?? 0);
    focus(route.view);
    if (route.entry) reveal(route.entry);
  }
  showInRoom = show;

  function navigate(route: Route) {
    router.navigate(route);
    show(route);
  }

  /** Goes to a view, leaving the monitor on the tab it was showing. */
  function go(view: View) {
    if (view === router.route.view) return navigate(router.route);
    navigate({ view, tab: view === tabbedSide && tabbed!.tab ? tabbed!.tab : null, entry: null });
  }

  /** Moves the camera to a view and fills the panel. */
  function focus(view: View) {
    const previous = focused;
    // Whether the keyboard is in something that is about to go away.
    const stranded = !!document.activeElement?.closest("#panel, #terminal, #game");
    if (view !== terminalSide) input?.leave();
    focused = view;
    look.yaw = look.pitch = 0;
    const side = view === "window" ? null : view;
    hint.hidden = view !== "window";
    canvas.style.cursor = view === "window" ? "grab" : "default";
    if (side) {
      fillPanel(side);
      panel.setAttribute("aria-label", titleOf(side));
    }
    sound.setAtWindow(view === "window");
    viewButtons.forEach((b, v) => b.setAttribute("aria-current", `${v === view}`));
    if (input && view === terminalSide) input.enter();
    arrange();
    // The canvas says nothing to a screen reader, so say where the camera went.
    if (view !== previous) {
      announcer.textContent = side ? `${titleOf(side)}. The details are in the ${titleOf(side)} region.`
        : view ? hint.textContent : "The whole room.";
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
  const keyboardButton = button("Keyboard", () => input?.openKeyboard());
  keyboardButton.hidden = true;
  // The loading screen stays up until the visitor chooses to go in. Asking for
  // the room from the plain page is that choice too.
  let entered = false;
  /** Puts the keyboard where the current view wants it: a desktop's terminal takes typing at once. */
  function arrive() {
    if (input && focused === terminalSide && !input.touch) input.enter();
    else viewButtons.get(focused)!.focus();
  }
  startButton.addEventListener("click", () => {
    entered = true;
    run();
    arrive();
  });
  enter.addEventListener("click", () => {
    entered = true;
    show3d(true);
    arrive();
  });
  document.querySelector("#skip")!.addEventListener("click", () => {
    show3d(false);
    focusPlain();
  });
  document.querySelector("#room h1")!.textContent = content.querySelector("h1")!.textContent;
  const arrows: Record<string, [number, number]> = {
    ArrowLeft: [0.1, 0], ArrowRight: [-0.1, 0], ArrowUp: [0, 0.07], ArrowDown: [0, -0.07],
  };
  addEventListener("keydown", (e) => {
    if (!inRoom() || root.classList.contains("loading")) return;
    // Escape quits a game first, and then leaves the monitor.
    if (e.key === "Escape") {
      if (!input?.stop()) go(null);
    } else if (focused === "window" && e.key in arrows) turn(...arrows[e.key]);
    else if (focused === terminalSide) input?.key(e);
    else if (tabbed && focused === tabbedSide) {
      if (e.key === "ArrowLeft") selectTab(tabbed.tab - 1);
      else if (e.key === "ArrowRight") selectTab(tabbed.tab + 1);
      // With the panel focused, up and down scroll the panel as usual.
      else if (!panel.contains(e.target as Node) && (e.key === "ArrowUp" || e.key === "ArrowDown"))
        tabbed.scroll(e.key === "ArrowUp" ? -80 : 80);
    }
  });

  // An unseen pane over the window opening, only for clicking.
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(WINDOW.width, WINDOW.top - WINDOW.sill));
  glass.position.set(0, (WINDOW.sill + WINDOW.top) / 2, WALL_Z);
  glass.updateMatrixWorld();

  const raycaster = new THREE.Raycaster();
  /** What is under the pointer. The desk and what is on it hide the window. */
  const hitAt = (e: MouseEvent) => {
    const pointer = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    return raycaster.intersectObjects([desk.group, rack.group, glass])[0];
  };
  const viewAt = (e: MouseEvent): View => {
    const hit = hitAt(e)?.object;
    if (hit === desk.screens.left) return "left";
    if (hit === desk.screens.right) return "right";
    if (hit && rack.group.getObjectById(hit.id)) return "rack";
    return hit === glass ? "window" : null;
  };

  // Dragging in the window view pulls the scenery along with the pointer,
  // and on the tabbed screen it scrolls.
  let drag: { x: number; y: number } | null = null;
  let dragged = 0;
  canvas.addEventListener("pointerdown", (e) => {
    dragged = 0;
    if ((focused !== "window" && focused !== tabbedSide) || !e.isPrimary || e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
    if (focused === "window") canvas.style.cursor = "grabbing";
  });
  canvas.addEventListener("pointermove", (e) => {
    if (focused !== "window") canvas.style.cursor = viewAt(e) ? "pointer" : "default";
    if (!drag || !e.isPrimary) return;
    const radians = THREE.MathUtils.degToRad(camera.fov) / innerHeight;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    dragged += Math.abs(dx) + Math.abs(dy);
    drag = { x: e.clientX, y: e.clientY };
    if (focused === "window") turn(dx * radians, dy * radians);
    // The screen is drawn about 1280 pixels wide.
    else tabbed?.scroll(-dy * (1280 / innerWidth));
  });
  canvas.addEventListener("wheel", (e) => {
    if (focused === tabbedSide) tabbed?.scroll(e.deltaY);
  }, { passive: true });
  canvas.addEventListener("lostpointercapture", () => {
    drag = null;
    if (focused === "window") canvas.style.cursor = "grab";
  });
  const terminal = terminalSide && (screens[terminalSide] as Terminal);
  const input = terminal && createTerminalInput(terminal, canvas, {
    active: () => focused === terminalSide,
    onChange: () => arrange(),
  });
  document.querySelector("#restart")!.addEventListener("click", () => input?.restart());
  document.querySelector("#quit")!.addEventListener("click", () => input?.stop());
  visualViewport?.addEventListener("resize", () => arrange());

  canvas.addEventListener("click", (e) => {
    // In the window view, clicks do nothing; Escape and the menu leave it.
    if (focused === "window") return;
    const view = viewAt(e);
    if (input && focused === terminalSide && input.click(view === terminalSide)) return;
    if (dragged >= 5) return;
    if (tabbed && focused === tabbedSide && view === tabbedSide) {
      const { x, y } = hitAt(e).uv!;
      const tab = tabbed.tabAt(x, y);
      if (tab !== null) selectTab(tab);
      return;
    }
    go(view);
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
  function frame(now: number) {
    timer.update(now);
    const dt = Math.min(timer.getDelta(), 0.05);
    const ease = reducedMotion ? 1 : 1 - Math.exp(-5 * dt);
    camera.position.lerp(goal.position, ease);
    target.lerp(goal.target, ease);
    camera.lookAt(target);
    if (!reducedMotion) {
      outdoors.update(dt);
      const flicker = hearth.update(dt) * 0.6;
      fire.intensity = FIRE + flicker;
      baked?.flicker(1 + flicker / FIRE);
      rack.update(dt);
    }
    // Still updated with reduced motion, for a game the visitor chose to start.
    screens.left.update(dt);
    screens.right.update(dt);
    renderer.render(scene, camera);
    watch?.(now);
  }

  // A visitor who asks for the room despite its speed is left to it.
  let watch = weak ? undefined : watchFrameRate({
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
  const tell = (message: string) => {
    notice.textContent = message;
    notice.hidden = false;
    setTimeout(() => (notice.hidden = true), 12_000);
  };

  // The models and light are fetched the first time the room is shown.
  let ready = false;
  let loading = false;
  async function load() {
    loading = true;
    let done = 0;
    const step = () => (progress.value = ++done / (MODELS.length + LIGHT_MAPS));
    const [complete, light] = await Promise.all([
      loadModels(scene, renderer.capabilities.getMaxAnisotropy(), hearth, step),
      loadLight(step).catch((error) => void console.warn("Could not load the baked light", error)),
    ]);
    if (complete && light) {
      light.apply(scene);
      scene.remove(live);
      baked = light;
    }
    // Builds the shaders now, so that the room does not stutter as it appears.
    await renderer.compileAsync(scene, camera).catch(console.warn);
    ready = true;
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
    const on = document.body.classList.contains("has-3d");
    const open = on && ready && entered;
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
      notice.hidden = true;
      router.dropPlain();
      // The room must not stay scrolled to where the page was.
      scrollTo({ top: 0, behavior: "instant" });
      show(router.route);
    } else focus(null);
    sound.setInRoom(on);
    run();
    if (!on) scrollPlain(router.route);
  }

  // The visitor may have skipped to the plain page before this script arrived.
  const skipped = !root.classList.contains("loading");
  show3d(!weak && !skipped);
  if (weak) tell("This browser is drawing without a graphics card, so here is the plain page.");
}

try {
  start();
} catch (error) {
  console.warn("3D scene unavailable, showing the plain page", error);
  document.body.classList.remove("has-3d");
  root.classList.remove("loading");
  scrollPlain(router.route);
}
