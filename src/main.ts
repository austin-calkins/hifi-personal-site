// The plain page, and the way into the room. The room's code, with Three.js, is
// only fetched when the room is wanted: this file must not import any of it.
import { graphics } from "./quality";
import type { Room } from "./room/room";
import { createRouter, type Route } from "./router";

const content = document.querySelector<HTMLElement>("#content")!;
const enter = document.querySelector<HTMLButtonElement>("#enter")!;
const notice = document.querySelector<HTMLElement>("#notice")!;
const root = document.documentElement;

const router = createRouter();
const drawing = graphics();
let room: Room | undefined;

const inRoom = () => document.body.classList.contains("has-3d");

/** Scrolls the plain page to a route's part of it. */
const scrollPlain = (route: Route = router.route) => router.element(route)?.scrollIntoView({ behavior: "instant" });

/** Moves the keyboard to a part of the plain page, as following a link to it would. */
function focusPlain(element = router.element(router.route) ?? content) {
  if (element !== content) element.tabIndex = -1;
  element.focus({ preventScroll: true });
}

function tell(message: string) {
  notice.textContent = message;
  notice.hidden = false;
  setTimeout(() => (notice.hidden = true), 12_000);
}

/** The plain page, with a way into the room if it can be drawn. */
function showPlain() {
  root.classList.remove("loading");
  enter.hidden = drawing === "none";
  scrollPlain();
}

/** Fetches the room if need be, then shows it. */
async function openRoom(chosen: boolean) {
  try {
    if (!room) {
      root.classList.add("loading");
      const { createRoom } = await import("./room/room");
      // Skipped while the code was on its way.
      if (!root.classList.contains("loading")) return;
      room ??= createRoom({ router, weak: drawing === "software", tell, scrollPlain: () => scrollPlain(), focusPlain });
    }
    room.open(chosen);
  } catch (error) {
    console.warn("3D scene unavailable, showing the plain page", error);
    document.body.classList.remove("has-3d");
    showPlain();
    enter.hidden = true;
  }
}

router.listen((route) => {
  if (inRoom()) {
    router.dropPlain();
    room!.show(route);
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

enter.addEventListener("click", () => openRoom(true));
document.querySelector("#skip")!.addEventListener("click", () => {
  if (room) room.close();
  else showPlain();
  focusPlain();
});

// Without a graphics card the room would crawl, so the plain page comes first.
// The visitor may also have skipped to it before this script arrived.
if (drawing === "hardware" && root.classList.contains("loading")) openRoom(false);
else showPlain();
if (drawing === "software") tell("This browser is drawing without a graphics card, so here is the plain page.");
if (drawing === "none") console.warn("3D scene unavailable, showing the plain page");
