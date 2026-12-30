// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRouter } from "../../src/router";
import { loadContent } from "./site";

/** A router that starts at an address. */
function routerAt(address: string) {
  history.replaceState(null, "", address);
  return createRouter();
}
const address = () => location.pathname + location.search + location.hash;

beforeEach(loadContent);
afterEach(() => vi.restoreAllMocks());

describe("addresses", () => {
  const paths = [
    "/",
    "/window",
    "/about",
    "/projects",
    "/projects/work",
    "/projects/personal",
    "/projects/work/jb-hunt",
    "/projects/personal/this-site",
    "/homelab",
    "/homelab/networking",
  ];
  it.each(paths)("%s round trips", (path) => {
    const router = routerAt(path);
    expect(router.pathOf(router.route)).toBe(path);
    expect(address()).toBe(path);
  });

  it("names the view, tab and entry", () => {
    expect(routerAt("/projects/personal").route).toEqual({ view: "right", tab: 1, entry: null });
    expect(routerAt("/homelab/networking").route).toEqual({ view: "rack", tab: null, entry: "networking" });
  });

  it.each([
    "/nope",
    "/about/nope",
    "/projects/nope",
    "/projects/work/nope",
    "/projects/personal/jb-hunt",
    "/projects/jb-hunt",
    "/homelab/networking/more",
    "/window/more",
  ])("%s is unknown and corrected to /", (path) => {
    expect(routerAt(path).route.view).toBeNull();
    expect(address()).toBe("/");
  });

  it("accepts a trailing slash", () => {
    expect(routerAt("/homelab/").route.view).toBe("rack");
    expect(address()).toBe("/homelab");
  });

  it.each([
    ["/#about", "/about"],
    ["/#projects", "/projects"],
    ["/#homelab", "/homelab"],
  ])("redirects the old link %s", (old, path) => {
    routerAt(old);
    expect(address()).toBe(path);
  });

  it("sets the title", () => {
    const titles = ["/", "/window", "/homelab", "/projects/work", "/projects/work/jb-hunt"].map(
      (path) => (routerAt(path), document.title),
    );
    expect(titles).toEqual([
      "Austin Calkins",
      "Window · Austin Calkins",
      "Homelab · Austin Calkins",
      "Projects: Work · Austin Calkins",
      "J.B. Hunt · Austin Calkins",
    ]);
  });

  it("takes a new section and tab from the page", () => {
    document.querySelector("#content")!.insertAdjacentHTML(
      "beforeend",
      `
      <section id="talks" data-screen="extra"><h2>Talks</h2>
        <div data-tab><h3>Given Lately</h3><article id="a-talk"><h4>A talk</h4></article></div>
      </section>`,
    );
    const router = routerAt("/talks/given-lately/a-talk");
    expect(address()).toBe("/talks/given-lately/a-talk");
    expect(router.element(router.route)!.id).toBe("a-talk");
  });
});

describe("history", () => {
  it("adds an entry for a new view and replaces it for a tab", () => {
    const router = routerAt("/");
    const push = vi.spyOn(history, "pushState");
    const replace = vi.spyOn(history, "replaceState");
    router.navigate({ view: "right", tab: null, entry: null });
    expect(push).toHaveBeenCalledTimes(1);
    router.navigate({ view: "right", tab: 1, entry: null });
    expect(replace).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledTimes(1);
    expect(address()).toBe("/projects/personal");
  });

  it("writes nothing for the address it is already at", () => {
    const router = routerAt("/homelab");
    const push = vi.spyOn(history, "pushState");
    const replace = vi.spyOn(history, "replaceState");
    router.navigate(router.route);
    expect(push).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("reads the address again after Back or Forward", () => {
    const router = routerAt("/");
    const onChange = vi.fn();
    router.listen(onChange);
    history.replaceState(null, "", "/homelab");
    dispatchEvent(new PopStateEvent("popstate"));
    expect(onChange).toHaveBeenCalledWith({ view: "rack", tab: null, entry: null });
    expect(router.route.view).toBe("rack");
  });

  it("keeps ?plain until it is dropped", () => {
    const router = routerAt("/?plain");
    router.navigate({ view: "rack", tab: null, entry: null });
    expect(address()).toBe("/homelab?plain");
    router.dropPlain();
    expect(address()).toBe("/homelab");
  });

  it("leaves other parameters when dropping ?plain", () => {
    routerAt("/about?plain&ref=mail").dropPlain();
    expect(address()).toBe("/about?ref=mail");
  });
});
