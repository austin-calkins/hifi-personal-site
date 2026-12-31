import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { Window } from "happy-dom";
import { PLACES, slugOf } from "../src/router.ts";

/**
 * A Vite plugin that writes a copy of the built index.html for each address, with
 * its own title, description and link preview tags, since chat apps and search
 * engines read those without running the site. The addresses are the ones in
 * src/router.ts, and nginx serves only these, so other paths stay 404.
 *
 * SITE_URL, such as https://example.com, adds the tags that need a full address:
 * the canonical link and the preview picture.
 */
export function routePages() {
  let out = "";
  return {
    name: "route-pages",
    apply: "build",
    configResolved(config) {
      out = resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      const html = await readFile(join(out, "index.html"), "utf8");
      const origin = (process.env.SITE_URL ?? "").replace(/\/+$/, "");
      const pages = await routes(html);
      for (const page of pages) {
        const file = join(out, `${page.path.slice(1) || "index"}.html`);
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, withTags(html, page, origin));
      }
      this.info(`Pages: ${pages.map((p) => p.path).join(" ")}`);
      if (!origin) this.info("SITE_URL is not set, so link previews have no canonical address or picture.");
    },
  };
}

const text = (element) => element?.textContent.replace(/\s+/g, " ").trim() ?? "";
const all = (parent, selector) => [...parent.querySelectorAll(selector)];
const headings = (parent) => all(parent, "h4").map(text).join(", ");
/** The first paragraph that is not a date or a list of tools, or else the first list. */
const summary = (parent) => text(parent.querySelector("p:not([class])")) || all(parent, "li").map(text).join(", ");

/** Each address, with what to call it and how to describe it. */
async function routes(html) {
  // Only read, so nothing in it is run or fetched.
  const window = new Window({
    settings: {
      disableJavaScriptEvaluation: true,
      disableJavaScriptFileLoading: true,
      disableCSSFileLoading: true,
      handleDisabledFileLoadingAsSuccess: true,
    },
  });
  try {
    const content = new window.DOMParser().parseFromString(html, "text/html").querySelector("#content");
    const site = text(content.querySelector("h1"));
    const pages = [];
    const add = (path, name, description) =>
      pages.push({ path, title: name ? `${name} · ${site}` : site, description });
    const entries = (path, parent) => {
      for (const article of all(parent, "article[id]"))
        add(`${path}/${article.id}`, text(article.querySelector("h3, h4")), summary(article));
    };

    add("/", "", `${site}, ${text(content.querySelector(".role"))}`);
    for (const [id, { title, description }] of Object.entries(PLACES)) add(`/${id}`, title, description);
    for (const section of all(content, "section[data-screen]")) {
      const path = `/${section.id}`;
      const title = text(section.querySelector("h2"));
      const tabs = all(section, "[data-tab]");
      add(path, title, tabs.length ? headings(section) : summary(section));
      if (!tabs.length) entries(path, section);
      for (const tab of tabs) {
        const name = text(tab.querySelector("h3"));
        add(`${path}/${slugOf(name)}`, `${title}: ${name}`, headings(tab));
        entries(`${path}/${slugOf(name)}`, tab);
      }
    }
    return pages;
  } finally {
    await window.happyDOM.close();
  }
}

const escapeHtml = (value) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

function withTags(html, { path, title, description }, origin) {
  const tags = [
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
  ];
  if (origin) {
    tags.push(
      `<link rel="canonical" href="${escapeHtml(origin + path)}" />`,
      `<meta property="og:url" content="${escapeHtml(origin + path)}" />`,
      `<meta property="og:image" content="${escapeHtml(origin)}/room.webp" />`,
      `<meta name="twitter:card" content="summary_large_image" />`,
    );
  }
  // Functions, so that a $ in the text is not read as a pattern.
  return html
    .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${escapeHtml(title)}</title>`)
    .replace("</head>", () => `  ${tags.join("\n    ")}\n  </head>`);
}
