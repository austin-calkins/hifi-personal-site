import { monitorView } from "./monitor";
import { rackView } from "./rack";
import type { RoomView, ViewContext } from "./types";
import { windowView } from "./window";

/** Every view, in the order of the menu. */
export const createViews = (context: ViewContext): RoomView[] => [
  windowView(context),
  monitorView("left", context),
  monitorView("right", context),
  rackView(context),
];
