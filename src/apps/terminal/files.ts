// The page's content as the terminal's files, so the text comes from index.html.
import { slugOf } from "../../router";
import { blocksOf, textOf } from "../../scene/canvas";
import { HEADING, LINK, type Line, line } from "./lines";

export const fileName = (title: string) => `${slugOf(title)}.txt`;

/** A file for each section. A section with tabs is one for each tab, such as work.txt and personal.txt. */
export function createFiles(sections: HTMLElement[]): Map<string, HTMLElement> {
  return new Map(
    sections.flatMap((s) => {
      const tabs = [...s.querySelectorAll<HTMLElement>("[data-tab]")];
      return (tabs.length ? tabs : [s]).map(
        (e) => [fileName(textOf(e.querySelector(e === s ? "h2" : "h3")!)), e] as [string, HTMLElement],
      );
    }),
  );
}

/** The text of a section, as `cat` prints it. */
export function contents(source: HTMLElement): Line[] {
  const out: Line[] = [];
  for (const child of blocksOf(source)) {
    // The file's name already says which section or tab this is.
    if (child.tagName === "H2" || (child.tagName === "H3" && source.hasAttribute("data-tab"))) continue;
    if (child.tagName === "H3" || child.tagName === "H4") {
      if (out.length) out.push(line(""));
      out.push(line(textOf(child), HEADING));
    } else if (child.tagName === "UL" || child.tagName === "OL") {
      for (const li of child.children) out.push(line(`- ${textOf(li)}`));
    } else out.push(line(textOf(child)));
  }
  return out;
}

/** The contact links, which are in the page's header. */
export const contactLinks = (): Line[] =>
  [...document.querySelectorAll<HTMLAnchorElement>("#content .contact a")].map((a) =>
    line(`${textOf(a)}  ${a.host.replace(/^www\./, "")}${a.pathname}`, LINK),
  );
