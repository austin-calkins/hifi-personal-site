// Gives every view its own address, such as /projects/work. The names come from
// index.html: a section's id, a tab's <h3> and an entry's id. tools/route-pages.js
// builds a page for each of these addresses.

export type Side = "left" | "right" | "rack";

/** The views that are not of a section of the page, by their address. */
export const PLACES = {
  window: { title: "Window", description: "The view from the cabin window: snowy pines and mountains." },
};
export type Place = keyof typeof PLACES;
const isPlace = (name: string): name is Place => Object.hasOwn(PLACES, name);

export type View = Side | Place | null;

export interface Route {
  view: View;
  /** The tab the address names. Null shows the first. */
  tab: number | null;
  /** The id of one entry, such as a job. */
  entry: string | null;
}

export const slugOf = (title: string) => title.trim().toLowerCase().replace(/\s+/g, "-");

const HOME: Route = { view: null, tab: null, entry: null };

export type Router = ReturnType<typeof createRouter>;

export function createRouter() {
  const site = document.querySelector("#content h1")!.textContent!.trim();
  const sections = [...document.querySelectorAll<HTMLElement>("#content section[data-screen]")].map((element) => ({
    element,
    id: element.id,
    side: element.dataset.screen as Side,
    title: element.querySelector("h2")!.textContent!.trim(),
    tabs: [...element.querySelectorAll<HTMLElement>("[data-tab]")].map((tab) => {
      const title = tab.querySelector("h3")!.textContent!.trim();
      return { element: tab, title, slug: slugOf(title) };
    }),
  }));
  const sectionOf = (view: View) => sections.find((s) => s.side === view);
  const entryIn = (parent: HTMLElement, id: string) =>
    [...parent.querySelectorAll<HTMLElement>("article[id]")].find((a) => a.id === id);

  /** The route a path stands for, or null if there is none. */
  function parse(path: string): Route | null {
    const [first, ...rest] = path.split("/").filter(Boolean);
    if (!first) return HOME;
    if (isPlace(first)) return rest.length ? null : { ...HOME, view: first };
    const section = sections.find((s) => s.id === first);
    if (!section) return null;
    let parent = section.element;
    let tab: number | null = null;
    if (section.tabs.length && rest.length) {
      const slug = rest.shift();
      tab = section.tabs.findIndex((t) => t.slug === slug);
      if (tab < 0) return null;
      parent = section.tabs[tab].element;
    }
    const [entry = null, ...extra] = rest;
    if (extra.length || (entry && !entryIn(parent, entry))) return null;
    return { view: section.side, tab, entry };
  }

  function pathOf({ view, tab, entry }: Route) {
    if (!view) return "/";
    if (isPlace(view)) return `/${view}`;
    const section = sectionOf(view)!;
    return ["", section.id, tab === null ? null : section.tabs[tab].slug, entry].filter((p) => p !== null).join("/");
  }

  function titleOf({ view, tab, entry }: Route) {
    if (!view) return site;
    if (isPlace(view)) return `${PLACES[view].title} · ${site}`;
    const section = sectionOf(view)!;
    const heading = entry && entryIn(section.element, entry)?.querySelector("h3, h4")?.textContent?.trim();
    const name = heading || (tab === null ? section.title : `${section.title}: ${section.tabs[tab].title}`);
    return `${name} · ${site}`;
  }

  /** The route in the address bar, which is corrected if it needs to be. */
  function read(): Route {
    // Links from before the site had paths, such as /#about.
    const old = location.pathname === "/" && sections.find((s) => `#${s.id}` === location.hash);
    const route = old ? { ...HOME, view: old.side } : (parse(location.pathname) ?? HOME);
    const path = pathOf(route);
    if (old || path !== location.pathname) history.replaceState(null, "", path + location.search);
    document.title = titleOf(route);
    return route;
  }

  // The site scrolls to the route itself.
  history.scrollRestoration = "manual";
  let current = read();

  return {
    get route() {
      return current;
    },
    parse,
    pathOf,
    /** Writes a route to the address bar. A new view adds a history entry; a change within one does not. */
    navigate(route: Route) {
      const path = pathOf(route);
      if (path !== location.pathname)
        history[route.view === current.view ? "replaceState" : "pushState"](null, "", path + location.search);
      current = route;
      document.title = titleOf(route);
    },
    /** Calls back when Back or Forward changes the route. */
    listen(onChange: (route: Route) => void) {
      addEventListener("popstate", () => onChange((current = read())));
    },
    /** Takes ?plain out of the address, for a visitor who has gone into the room. */
    dropPlain() {
      const query = new URLSearchParams(location.search);
      if (!query.has("plain")) return;
      query.delete("plain");
      history.replaceState(null, "", location.pathname + (query.size ? `?${query}` : ""));
    },
    /** The part of the plain page that a route shows, if it is not the top. */
    element({ view, tab, entry }: Route): HTMLElement | null {
      const section = sectionOf(view);
      if (!section) return null;
      if (entry) return entryIn(section.element, entry) ?? null;
      return tab === null ? section.element : section.tabs[tab].element;
    },
  };
}
