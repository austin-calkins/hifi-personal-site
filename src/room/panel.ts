/** The text panel, which holds a copy of the section the camera is on. */
export function createPanel(element: HTMLElement, contact: HTMLElement) {
  return {
    element,
    fill(section: HTMLElement) {
      element.replaceChildren(...[...section.children].map((c) => c.cloneNode(true)));
      // The About panel borrows the contact links from the page's header.
      if (section.dataset.app === "terminal") element.append(contact.cloneNode(true));
      element.scrollTop = 0;
      for (const article of element.querySelectorAll<HTMLElement>("article[id]")) {
        // The plain page keeps the id; this is a copy of it.
        article.dataset.entry = article.id;
        article.removeAttribute("id");
      }
      element.setAttribute("aria-label", section.querySelector("h2")!.textContent!);
    },
    /** Scrolls to one entry, and returns its place among those beside it. */
    reveal(entry: string) {
      const article = element.querySelector<HTMLElement>(`[data-entry="${entry}"]`)!;
      element.scrollTop = article.offsetTop - 8;
      return [...article.parentElement!.querySelectorAll("article")].indexOf(article);
    },
  };
}
