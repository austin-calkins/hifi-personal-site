# URL routing and deep linking: staged plan

Goal: every view has its own address. Visiting it, sharing it, reloading it and using Back and Forward all work, in the room and on the plain page.

The earlier build plan, including the Blender coordinates for each model, is in [`archive/initial-site-plan.md`](archive/initial-site-plan.md).

## Routes

| Path | Room | Plain page |
| --- | --- | --- |
| `/` | Home view | Top of the page |
| `/about` | Terminal monitor | About section |
| `/projects` | Projects monitor, first tab | Projects section |
| `/projects/work` | Work tab | Work entries |
| `/projects/personal` | Personal tab | Personal entries |
| `/homelab` | Server rack | Homelab section |
| `/window` | Looking out of the window | Top of the page |

Adding `?plain` to any of these, such as `/homelab?plain`, lands on the plain page.

The names come from `index.html`: a section's `id`, and a tab's `<h3>` in lower case. A new section or tab needs no new route code: the build writes its page, which is what nginx serves (stage 5). The `window` route is the exception, as it has no section.

## Decisions

| Question | Choice | Why |
| --- | --- | --- |
| Real paths or `#` fragments? | Real paths, with the History API | Clean links, and the server can answer each one. Needs an nginx change. |
| Does Back step through tabs? | No: a tab change replaces the history entry, a view change adds one | Back leaves the monitor, however many tabs were opened. |
| Does a deep link skip the loading screen? | No | "Enter the room" still asks first, then the camera glides to the linked view. |
| Unknown paths | nginx answers 404 | A mistyped link should not look like it worked. |
| What does `?plain` do? | Lands on the plain page without the loading screen or model downloads. It stays in the address while on the plain page and is dropped by "View the room" | A reload or shared link stays plain, but a link copied from the room does not |
| A router library? | No | There are only a few routes, and the site has no UI framework. |

Not in scope: addresses for terminal commands, the snake game, camera angles or the sound setting.

## Stage 1: Addresses in the room

- [x] Add `src/router.ts` with no Three.js in it: turns a path into `{ view, tab }` and back, using the names in `index.html`. An unknown path gives the home view and is corrected to `/`. A trailing slash is accepted.
- [x] In `src/main.ts`, split `focus(view)` in two: `navigate(route)` writes the history entry, and `focus` only moves the camera and fills the panel.
- [x] Send every way of changing view through `navigate`: the menu buttons, clicking the monitors, rack and window, and Escape. Escape during a game still only quits the game.
- [x] Send both ways of changing tab through it too: `selectTab` and a click on the canvas (which calls `tabbed.click` directly today).
- [x] On `popstate`, apply the route without writing history.
- [x] Apply the address on first load. `show3d(true)` calls `focus(null)` today, which would lose it, so it must restore the current route.
- [x] Set `document.title` for each route, such as `Homelab · Austin Calkins`.
- [x] In `nginx.conf`, serve `index.html` for the routes above, keeping `Cache-Control: no-cache`. Don't fall back for every path, so that missing files stay 404. Since stage 5, nginx serves each route's own page instead of holding a list of routes. Vite's dev and preview servers already fall back.

**Done when:** each route opens the right view after a reload, Back and Forward move the camera, and both work in the Docker image.

## Stage 2: The plain page

- [x] On the plain page, scroll to the current route's section or tab, including after the frame rate check gives up on the room.
- [x] Make the `<nav>` links update the path. Keep their `href="#about"` form in the HTML, so they still work without JavaScript.
- [x] Redirect old `/#about`, `/#projects` and `/#homelab` links to the new paths.
- [x] "Plain page" and "View the room" keep the current route.
- [x] Support `?plain`: the inline script in `index.html` leaves off the `loading` class, which `src/main.ts` already reads as "start on the plain page". The router keeps the parameter as described above.

**Done when:** switching between the room and the page keeps your place, and old `#` links still work.

## Stage 3: Focus and announcements

- [x] A deep link to `/about` focuses the prompt on a desktop, and not on a phone. "Enter the room" focuses the Room button today, which would take focus away again.
- [x] Back and Forward announce the view, and never leave focus on something hidden.
- [x] Back during a game quits it cleanly.

**Done when:** every route can be reached and left with the keyboard alone, and on a phone.

## Stage 4: Links to single entries (optional)

For sharing one job or project, such as `/projects/work/jb-hunt` or `/homelab/networking`.

- [x] Give each `<article>` an `id` in `index.html`, rather than deriving it from its heading, so that rewording a heading does not break a link.
- [x] Scroll the text panel, the monitor timeline and the plain page to the entry. The timeline in `src/scene/projects.ts` needs a way to scroll to an entry by index.
- Dropped: a "copy link" button beside each entry in the panel was built, then removed as unwanted.

**Done when:** an entry's link opens with that entry in view.

## Stage 5: Link previews (optional)

Chat apps and search engines mostly read the HTML without running it, so stages 1 to 4 give every link the same preview.

- [x] At build time, write a copy of `index.html` for each route with its own title, description, canonical URL and Open Graph tags, and have nginx serve it.

**Done when:** a pasted link to `/homelab` previews as Homelab.

## Checking

There are no tests yet. For each stage, run `npm run typecheck`, then check in `npm run preview` and in the Docker image (only Docker uses `nginx.conf`):

- Load each route directly, then reload it.
- Home → About → Projects → switch tab → Back → Back → Forward.
- A deep link with the room, with "Read the plain page", and with JavaScript off.
- `/?plain` and `/homelab?plain` show the plain page with no flash of the loading screen and no requests for models or light maps.
- A made-up path returns 404 in Docker.

## Afterwards

- [x] Update `README.md` with the routes, and `CLAUDE.md`, which still points to this file for Blender coordinates.
