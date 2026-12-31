import type { Controls } from "../../room/controls";
import { screenPixels } from "../../scene/canvas";
import type { Tabbed } from "./screen";

/**
 * The controls of a tabbed monitor, keeping the text panel on the same tab as
 * the screen. `onSelect` is called when the visitor chooses a tab.
 */
export function createTabControls(screen: Tabbed, panel: HTMLElement, onSelect: (tab: number) => void): Controls {
  /** Makes the text panel show the same tab as the screen. */
  function showTab() {
    panel.querySelectorAll<HTMLElement>("[data-tab]").forEach((tab, i) => (tab.hidden = i !== screen.tab));
    panel.querySelectorAll(".tabs button").forEach((b, i) => b.setAttribute("aria-pressed", `${i === screen.tab}`));
  }

  function choose(tab: number) {
    const before = screen.tab;
    screen.select(tab);
    if (screen.tab === before) return;
    showTab();
    panel.scrollTop = 0;
    onSelect(screen.tab);
  }

  return {
    tab: () => screen.tab,
    select: (tab) => screen.select(tab),
    reveal: (entry) => screen.reveal(entry),
    fill() {
      const tabs = [...panel.querySelectorAll<HTMLElement>("[data-tab]")];
      if (!tabs.length) return;
      const bar = document.createElement("div");
      bar.className = "tabs";
      tabs.forEach((tab, i) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = tab.querySelector("h3")!.textContent;
        b.addEventListener("click", () => choose(i));
        bar.append(b);
      });
      tabs[0].before(bar);
      showTab();
    },
    key(e) {
      if (e.key === "ArrowLeft") choose(screen.tab - 1);
      else if (e.key === "ArrowRight") choose(screen.tab + 1);
      // With the panel focused, up and down scroll the panel as usual.
      else if (!panel.contains(e.target as Node) && (e.key === "ArrowUp" || e.key === "ArrowDown"))
        screen.scroll(e.key === "ArrowUp" ? -80 : 80);
    },
    drag: (_, dy) => screen.scroll(-screenPixels(dy)),
    wheel: (deltaY) => screen.scroll(deltaY),
    click({ uv, dragged }) {
      if (dragged || !uv) return false;
      const tab = screen.tabAt(uv.x, uv.y);
      if (tab !== null) choose(tab);
      return true;
    },
  };
}
