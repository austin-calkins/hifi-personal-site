import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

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
      const pages = routes(html);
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

// The text stays as it is in the HTML, with its entities, ready to go back into HTML.
const text = (html = "") => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const first = (html, pattern) => text(html.match(pattern)?.[1]);
const slugOf = (title) => title.toLowerCase().replace(/\s+/g, "-");
const headings = (html) => [...html.matchAll(/<h4>([\s\S]*?)<\/h4>/g)].map((m) => text(m[1])).join(", ");
/** The first paragraph that is not a date or a list of tools, or else the first list. */
const summary = (html) =>
  first(html, /<p>([\s\S]*?)<\/p>/) ||
  [...html.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => text(m[1])).join(", ");

/** Each address, with what to call it and how to describe it. */
function routes(html) {
  const site = first(html, /<h1>([\s\S]*?)<\/h1>/);
  const pages = [];
  const add = (path, name, description) =>
    pages.push({ path, title: name ? `${name} · ${site}` : site, description });
  const entries = (path, body) => {
    for (const [, id, article] of body.matchAll(/<article id="([^"]+)">([\s\S]*?)<\/article>/g))
      add(`${path}/${id}`, first(article, /<h[34]>([\s\S]*?)<\/h[34]>/), summary(article));
  };

  add("/", "", `${site}, ${first(html, /<p class="role">([\s\S]*?)<\/p>/)}`);
  add("/window", "Window", "The view from the cabin window: snowy pines and mountains.");
  for (const [, attributes, body] of html.matchAll(/<section\s([^>]*data-screen[^>]*)>([\s\S]*?)<\/section>/g)) {
    const path = `/${attributes.match(/\bid="([^"]+)"/)[1]}`;
    const title = first(body, /<h2>([\s\S]*?)<\/h2>/);
    const tabs = body.split(/<div data-tab\b[^>]*>/).slice(1);
    add(path, title, tabs.length ? headings(body) : summary(body));
    if (!tabs.length) entries(path, body);
    for (const tab of tabs) {
      const name = first(tab, /<h3>([\s\S]*?)<\/h3>/);
      add(`${path}/${slugOf(name)}`, `${title}: ${name}`, headings(tab));
      entries(`${path}/${slugOf(name)}`, tab);
    }
  }
  return pages;
}

function withTags(html, { path, title, description }, origin) {
  const attribute = (value) => value.replace(/"/g, "&quot;");
  const tags = [
    `<meta name="description" content="${attribute(description)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${attribute(title)}" />`,
    `<meta property="og:description" content="${attribute(description)}" />`,
  ];
  if (origin) {
    tags.push(
      `<link rel="canonical" href="${attribute(origin + path)}" />`,
      `<meta property="og:url" content="${attribute(origin + path)}" />`,
      `<meta property="og:image" content="${attribute(origin)}/room.webp" />`,
      `<meta name="twitter:card" content="summary_large_image" />`,
    );
  }
  // Functions, so that a $ in the text is not read as a pattern.
  return html
    .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${title}</title>`)
    .replace("</head>", () => `  ${tags.join("\n    ")}\n  </head>`);
}
