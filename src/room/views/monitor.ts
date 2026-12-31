import layout from "../../scene/layout.json";
import { sectionView } from "./section";
import type { ViewContext } from "./types";

/** A monitor, running its section's app. */
export function monitorView(side: "left" | "right", context: ViewContext) {
  const { sections, apps, desk, panel, arrange, chooseTab } = context;
  return sectionView({
    name: side,
    section: sections[side],
    target: desk.screens[side],
    face: desk.screens[side],
    size: layout.screen,
    controls: apps[side].createControls({ panel, arrange, chooseTab: (tab) => chooseTab(side, tab) }),
  });
}
