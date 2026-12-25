# Thinking Log

This is a sequential design log. It records the options, choices, and reasons behind the work in the order the prompts arrived. It is a decision record, not a full transcript of private reasoning.

Each entry links to its prompt in `doc/requirements.md` and names the assumptions it creates or uses in `doc/assumptions.md`.

## T-001 — First pass: a small food discovery app (P-001)

- **Date:** 2026-12-25
- **Input:** P-001 only.
- **Context:** The workspace was empty. The prompt gave a project name, Foodienod, and asked for clear docs plus sequential records. It did not name a product type or tech stack.
- **First interpretation:** Foodienod could be a small food discovery journal where a person browses dishes, filters them, and saves favourites.
- **Options considered:**
  1. Full-stack app with accounts and a database: strong base for a real service, but too broad before the product scope was known.
  2. Framework app (React/Vite): common for web apps, but adds dependencies and setup for an early prototype.
  3. Static web app with plain HTML, CSS, and ES modules: fast to run, easy to read, no install step.
- **Tentative choice:** Option 3, a browsing and favourites app.
- **Documentation plan:** `doc/requirements.md` for prompts and requirements, `doc/thinking-log.md` for sequential choices, `doc/decisions.md` for durable design choices, and `doc/README.md` as the index.
- **Open question:** What is Foodienod actually for?
- **What changed next:** P-002 answered the open question. See T-002.

## T-002 — Product direction: a three-sided food service (P-002)

- **Input:** P-002.
- **What P-002 adds:** Foodienod is an online service with three groups: foodie communities, professional chefs, and restaurants.
- **Effect on the plan:** The food-journal idea was too narrow. It covered only one side (foodies browsing food). It did not cover community interaction, chef dish creation, or restaurant promotion. No implementation files had been written yet, so the plan was replaced before building.
- **New product statement:** Foodienod is a shared table where foodies share honest bites, chefs test fresh dishes with community feedback, and restaurants promote offers.
- **First-version scope decision:** Build one static single-page prototype with all three groups. Do not build accounts, a server, or payments yet, because the requirements were still high-level and no stack or business rules were given.
- **Why a static prototype:** It lets the user see and test the core loops in a browser now. It keeps the project small. It gives clear boundaries for the next step: a real backend and accounts.
- **Options considered for scope:**
  1. Landing page only: clear message, but no way to test the three interactions.
  2. Static interactive prototype: shows all three groups with local interactions. Chosen.
  3. Full-stack minimum viable product with accounts and a database: closer to the final service, but too many unknown choices (auth, hosting, data model, payments, moderation).
- **Initial interaction choices:** community feed with likes and notes; chef test dishes with backing and feedback notes; restaurant offers with save and copy code. All stored in `localStorage`.
- **Risks noted:** local-only storage, untrusted user text, clipboard permission, storage quota, and fictional offers being mistaken for real discounts. These shaped the later implementation.

## T-003 — UX direction, ingredient graph, steps, and search (P-003 to P-005)

- **Inputs:** P-003, P-004, P-005.
- **What changed:** The main feature is no longer a feed or a static recipe list. It is an ingredient graph where the user picks or types 2–3 ingredients that link together into a dish. Clicking a dish shows steps. A search box also opens a recipe with instructions.
- **UX direction:** Clean and classy, with generous spacing, a warm paper base, deep forest studio panel, terracotta accents, serif display type, system sans-serif body text, and food emoji instead of external photos. No external fonts or images means no network dependency.
- **Graph options considered:**
  1. A graph library such as D3 or Cytoscape: powerful, but extra dependency and more API surface than a 3-node map needs.
  2. Pure CSS nodes with hard-coded lines: no dependency, but lines break when labels wrap or the screen changes width.
  3. Custom SVG edge layer plus absolutely positioned HTML nodes: small code, crisp text and emoji in the nodes, responsive positions computed from the stage size. Chosen.
- **Graph rules chosen:**
  - Selection size is 2 or 3. A fourth chip is disabled, and custom input is disabled at three picks.
  - Every selected ingredient must appear in the dish. This keeps the graph honest: the dish really uses what the user picked. If no dish uses every pick, the graph shows “No dish yet” and offers starter pairings.
  - Matching uses normalized ingredient keys, so “Tomatoes”, “tomato”, and “tomatoes” match.
  - The graph places ingredient nodes on one side (or across the top on narrow screens) and links them with a dashed pairing line and terracotta curves to one dish node. This reads as “these ingredients link together and build this dish”.
  - Alternative matches can replace the dish node without redrawing the whole page.
- **Custom ingredient option:** Unknown custom ingredients still join the graph, but they only produce a dish when a recipe uses them. No fake match is invented. The UI says “Nothing uses all of those picks yet.”
- **Recipe detail choice:** One shared `<dialog>` serves the graph dish node, feed dish buttons, chef highlight links, and search results. This avoids four different detail views and keeps the method in one place.
- **Search choice:** Search is in the hero, not hidden in a menu. It matches names, cuisines, countries, origins, stories, tags, and ingredient labels. Enter opens the first result; ArrowDown moves into the list; Escape closes it; `/` focuses the box. Results and graph dishes open the same recipe dialog.
- **Data choice:** 11 seed recipes, each with at least 2 ingredients, at least 3 method steps, country, origin, and story. `starterPairings` must each produce a real match, and a unit test enforces that.

## T-004 — Community feed, chef highlights, and local offers (P-006, P-009)

- **Inputs:** P-006 and, later, P-009.
- **Feed options considered:**
  1. Separate Community and Chef sections: clearer labels, but more page length and duplicate cards.
  2. One Community section with chef posts mixed into the feed plus highlight cards above the feed. Chosen.
- **Feed choice:** Tabs switch between **Popular** (top 4 by likes/backs, including the user’s own support in the score) and **New** (newest local posts first, then seed items). Foodie posts have “Like”; chef test posts have “Back this dish”. The badge says what kind of post it is (“Chef’s test”, “New”, “Tasting note”, or “Your note”).
- **Tasting note choice:** The composer asks for a dish from the recipe list, not free text. This keeps every feed dish button able to open a real recipe. Local notes go to the top of New immediately.
- **Chef highlights:** P-009 asks for a chef highlight of the week or month. Chosen: two editorial cards at the top of Community — Chef of the week (Hana Sato) and Chef of the month (Arjun Mehta) — each with a quote and a link to that chef’s dish. The period is data in `chefHighlights`, not automatic scheduling yet.
- **Local section choice:** Four fictional offers across three fictional areas. Chips filter by area. Each card has “Save offer” and a code button that copies the code. “Demo offer” badges and section copy make clear that offers are not real. Real rules, expiry, redemption, and fraud checks are left for the server phase.
- **Storage choices:** Likes/backing are one support list keyed by feed item id; local notes are a separate list; local recipes are a separate list; saved offers are a separate list. Each key has a version suffix so a later schema can migrate cleanly.

## T-005 — Web and mobile, recipe submissions, and explicit origin detail (P-007, P-008)

- **Inputs:** P-007 and P-008.
- **Mobile options considered:**
  1. Build a native iOS/Android app now: too large for this phase, and the stack is still unset.
  2. Build a separate second mobile web project: duplicates the UI and slows learning.
  3. One responsive PWA with manifest, icons, service worker, safe-area viewport, and touch-friendly layout. Chosen as the smallest real mobile path.
- **PWA scope:** The service worker caches the app shell and uses network-first with cache fallback for same-origin GET requests. PWA install needs HTTPS or localhost. Installing on a physical phone and store packaging are not done yet.
- **Recipe submission choice:** A “Share a recipe” dialog opened from the header and the composer. Fields: dish name, optional author, country, optional origin/region, story, ingredients (one per line as `Ingredient | amount`), and steps (one per line). Validation requires name, country, story, at least 2 ingredients, and at least 3 steps.
- **Where a submitted recipe goes:** It is saved to `localStorage` as a new recipe, added to the front of New as a “New recipe” post, added to the tasting-note dish list, included in search, and included in graph matching. This makes the contribution loop real inside the prototype instead of a dead form.
- **Defaulted fields (explicit assumption):** The form does not yet ask for cooking time, difficulty, meal, or servings, so a submitted recipe defaults to 25 min, Easy, Community meal, 2 servings, and a pot emoji. Country becomes cuisine; blank origin becomes country. These are listed in `doc/assumptions.md`.
- **Seed origin detail:** All 11 seed recipes gained country, origin, and story fields. The recipe dialog shows origin above the description and the story in the footer. Stories are illustrative fictional copy, not academic sources.
- **Submission limits:** Up to 12 local recipes and 20 local feed posts. Text limits are enforced on the server side of the browser logic (text is trimmed and cut) and in the form fields.

## T-006 — Lean proofs and explicit assumptions (P-010)

- **Input:** P-010.
- **What “Lean proofs for all the code” can mean here:** Lean proves properties of a mathematical model. It cannot directly prove DOM rendering, CSS appearance, event listeners, localStorage, clipboard behaviour, or third-party browser APIs.
- **Options considered:**
  1. Claim full formal verification of the web app: not truthful and not achievable with this stack.
  2. Skip formal methods and rely on tests: faster, but ignores the explicit request for Lean.
  3. Write a Lean 4 model of the pure rule layer, prove its key invariants, test every pure JS helper with `node:test`, and test the browser UI with headless Chrome. Chosen.
- **Lean model coverage:** `proofs/Foodienod.lean` models selection size (2–3), the “every pick must be used” match rule, sanitizing stored ids, clamping text length, toggling ids, and filter-based search soundness. It proves that a 4-pick selection cannot match, sanitized ids come from the original list and allow-list, sanitizing and clamping never grow past their bounds, toggle grows by at most one, and search results satisfy the filter.
- **Lean gaps made explicit:** Strings are modelled as character lists; Unicode normalization, whitespace collapsing, aliases, ranking scores, and plural rules are tested in JS, not proved in Lean. DOM/UI code is not modelled. These are assumptions A-014 and A-015.
- **Why this is honest:** Every pure helper exported from `src/logic.js` has a unit test (9 tests total) and the core rules also have Lean proofs. The browser smoke run exercises the integration and records actual results. The docs name what is not proved.
- **Assumption log:** Created `doc/assumptions.md` with numbered assumptions A-001 onward. Every assumption referenced by another doc has a matching number.

## T-007 — Step-by-step plan and board distribution (P-011)

- **Input:** P-011.
- **Plan output:** `doc/task-plan.md` has phases from done foundation work to production features, with tasks, owners, dependencies, and acceptance checks. `doc/board-tasks.csv` is the import-ready task list.
- **Board discovery:** Checked for `linear`, `trello`, `notion`, `asana`, `clickup`, `jira`, and `gh` CLI tools, plus connected Rex sessions. No task-board CLI or MCP board tool was available. `gh` is installed but not logged in.
- **Rex check:** Rex lists three sessions (`amber-marsh`, `dusty-reef`, `Tutor`). `Tutor` is this session; the other two are terminal sessions with no board app or board label. The Rex guide describes terminals, tabs, and panes, not task boards. Nothing was sent into those sessions, because changing unrelated workspaces would be risky and would not meet “distribute to boards”.
- **Decision:** Do not pretend to post to boards. Record the block, create a CSV that can be imported into GitHub Projects, Linear, Trello, or similar, and list the exact next step: connect/authenticate a board tool, then import `doc/board-tasks.csv` or copy the task table.
- **Status:** Plan done; distribution blocked.

## T-008 — GitHub push (P-012)

- **Input:** P-012.
- **Starting state:** The directory was not a Git repository. `gh auth status` reported no login on any host. `GH_TOKEN` and `GITHUB_TOKEN` were absent. No remote existed, and no repository URL was supplied.
- **Options considered:**
  1. Create a public GitHub repository with no authentication: not possible.
  2. Run interactive `gh auth login`: needs the user to finish a browser or token flow; cannot be completed autonomously.
  3. Initialise Git, commit locally, record the exact push command, and ask the user to authenticate or provide the repo URL. Chosen.
- **Local Git work:** `git init -b main`, stage all project files, commit with a message that says why, and confirm `git status` is clean. No remote is added because the correct owner/repo URL is unknown.
- **What remains for the user or next session:** Authenticate `gh` (`gh auth login`) or add a remote URL, then `git push -u origin main`. Every later change should be committed and pushed after checks pass.

## T-009 — Verification and final choices

- **Checks run:** Syntax checks for all JS modules; 9 unit tests; Lean proof check; local server smoke; headless Chrome DOM dump; full-page screenshots at 1440 px and 390 px; scripted interaction flow (graph, recipe dialog, search, note, support, recipe submission, local offers, persistence); overflow checks; console error capture.
- **Fix found during checks:** The initial app draft imported a helper that had been removed during the redesign. Syntax checks caught it before browser testing; the import was removed. Lean produced two deprecation warnings (`if_true`, `if_false`), which were replaced with `ite_true` and `ite_false`.
- **Visual review:** Desktop and mobile full-page screenshots, the selected-ingredient graph, and the recipe dialog were inspected. The layout is clean and readable at both widths. The first mobile screenshot looked clipped only because the image was captured at 2× pixel density and cropped at 390 raw pixels; after downscaling the full 780 px image to 390 CSS pixels, the page is correct and `scrollWidth` equals the viewport width.
- **Still unverified:** Physical phone PWA install/offline mode, Safari and Firefox rendering, screen-reader audit, real GitHub push, real external board posting, and any multi-user sync (there is no backend).

## T-010 — Large sample graph and 2+ picks (P-013, P-014)

- **Inputs:** P-013 (real graph taking up most of the page, filled with sample data) and, while that work was in progress, P-014 (the user can select 2 or more ingredients to get to the dish).
- **What changed:** The old studio graph was a small three-node map that stayed empty until picks were made. The new graph is the main object in the studio: a node-link network of all sample dishes and ingredients, with selection, pan, zoom, and fit controls.
- **Sample data choice:** Every dish becomes a dish node; every ingredient used by at least one dish becomes an ingredient node; every dish-ingredient use becomes an edge. The 11 seed recipes give 46 ingredients and 80 links (57 nodes total). Unused catalogue items are left out because a graph full of isolated nodes is noise. User-submitted recipes are added to the same graph.
- **Graph options considered:**
  1. A graph library (D3, Cytoscape): more features, but adds a runtime dependency and bundle. Still not needed.
  2. Hand-placed sample coordinates: tidy for one fixed data set, but breaks when a user adds a recipe or the stage resizes.
  3. Deterministic force-directed layout in `layoutFlavourGraph` plus SVG nodes, SVG edges, and labels: no dependency, rebuilds on resize, and keeps the data honest. Chosen.
- **Layout tuning:** The first force version pushed most nodes into the stage borders and overlapping labels. The cause was repulsion that was too strong for the number of edges and weak attraction/gravity. The final version lowers repulsion, raises attraction and gravity, adds a real collision gap, and then spreads the settled network to fill the stage while keeping margins. The unit test checks bounds and determinism.
- **Page layout choice:** The studio keeps a compact header and one control bar (chips, custom input, count), then gives the graph the full studio width at `clamp(580px, 86vh, 940px)` on desktop and `clamp(460px, 70vh, 640px)` on phones. The match panel sits below the graph instead of beside it so the network is not squeezed into a narrow column.
- **Rendering and interaction choice:** Ingredient and dish nodes are SVG groups with `role="button"`, keyboard focus, and aria labels. Labels live in a separate top layer so a node circle cannot hide a dish name; dish names use up to two lines. Clicking an ingredient toggles it; clicking a dish opens the shared recipe dialog. Drag pans, zoom buttons magnify around the centre, and Fit resets the view. On compact screens, ingredient and dish labels appear only for selected ingredients and the best dish.
- **Selection rule effect (P-014):** P-003 originally capped picks at 3. P-014 says “2 or more”, so the upper limit is removed. `findDishMatches` now needs at least 2 normalized picks and still requires every pick to be in the dish. The “honest match” rule stays: four picks that a dish uses can match, while a large incompatible set shows “No dish yet”. The picker never disables chips or the custom field, and the count pill shows progress toward the 2-pick minimum.
- **Lean effect:** `ValidSelection` becomes `2 ≤ n`; the old `four_picks_do_not_match` theorem is replaced by `four_picks_can_match`. New unit tests cover building the full sample graph and laying it out within bounds on desktop and phone sizes. The force layout remains tested, not proved in Lean (assumption A-025).
- **Checks and fixes:** `npm run check` passes 11/11 tests; `npm run proof` exits 0. A headless Chrome run confirms 57 nodes and 80 edges, selecting 2 graph nodes gives Margherita Pizza, selecting 4 graph ingredients (pizza dough, tomato, mozzarella, basil) still gives Margherita Pizza, dish click opens the 5-step recipe, zoom/pan/fit change the transform, keyboard Enter selects a node, no page errors occur, and there is no horizontal overflow at 1440 px or 390 px. Desktop and phone graph screenshots were reviewed after adjusting the layout.

## T-011 — Push the code to GitHub (P-015, R21, R25)

- **Inputs:** The user said the code was not visible on GitHub, asked where the login code was, and then said “done” after approving the device login.
- **What changed:** The assistant started `gh auth login --web` in the background, gave the user the one-time code `BF30-2B67` and the URL `https://github.com/login/device`, and waited. After the user approved, `gh auth status` showed login as `wpoosanguansit` with `repo` scope. The repository `foodienod` did not exist, so it was created as a public repository from this project, `origin` was added, and `main` was pushed.
- **Options considered:**
  1. Ask the user for a repository URL and a token: works, but asks the user to do setup the assistant can do after device login.
  2. Create a private repository: safer by default, but the user could not open it without a GitHub login and the goal was to see the code. Chose public; the user can change visibility in GitHub settings if wanted.
  3. Create the repository under the authenticated account with `gh repo create --source=. --remote=origin --push`: no guessing of owner or URL, one command sets `origin` and pushes. Chosen.
- **Checks and fixes:** `gh repo view` reports `https://github.com/wpoosanguansit/foodienod PUBLIC main`; `git ls-remote origin` and the local `HEAD` both show `4099d8e548586abb53334cdd1deaf74b95f30bd9`; `git status -sb` shows `## main...origin/main` with no changes.
- **Still open:** P-011 board distribution is still blocked because no task-board tool is connected. `doc/board-tasks.csv` is ready to import.

## T-012 — Graph-first front page, section tabs, and Popular now (P-016)

- **Inputs:** R26 “make the graph the main thing on the front page”, R27 “have tabs linking to other sections”, and R28 “the display should start with what is popular at the moment of display to start”.
- **What changed:** The old front page had a tall hero (headline plus a large search card) and then long sections for the graph, community, and local offers, all stacked on one page. The hero pushed the graph below the first screen, especially on phones. Now the page opens on a Graph tab with a compact title and search bar, the graph directly below it, and the ingredient chips after the graph. Community and Local offers sit in their own tab panels.
- **Options considered:**
  1. Keep all sections stacked and only make the header links jump to them: small change, but the graph still sits below a hero and the “other sections” are not tabs.
  2. Tabs that only scroll to stacked sections: still shows all sections at once, which keeps the local offers and feed competing with the graph on the first page.
  3. Tab panels that show one section at a time, driven by the URL hash: the graph is the only thing on the first page, other sections are one click away, and back/forward, reload, and shared links still work. Chosen.
- **Graph-first layout choice:** The hero became a slim `front-bar` with the headline “Two or more ingredients. One memorable dish.” on the left and a compact recipe finder on the right. The picker chips and custom input moved below the graph and its help line, above the match panel. On phones the studio lede is hidden and the stats stay on one row. Measured result: the graph stage starts at 486 px on a 1440 × 1000 desktop (514 px of graph visible in the first screen) and at 548 px on a 390 × 844 phone (296 px visible). The stage is still 86vh on desktop and 70vh on phones.
- **Tabs choice:** Three links, `Graph` (`#studio`), `Community` (`#community`), and `Local offers` (`#local`), form a `role="tablist"`. Clicking a tab calls `showSection()`, which toggles `hidden` on the three panels, updates `aria-selected` and roving `tabIndex`, and pushes the hash with `history.pushState`. `popstate` and `hashchange` resync from the URL, so back/forward and brand clicks work. Reloading `#community` or `#local` opens that panel; an unknown hash falls back to the graph. The first tab label is `Graph` rather than `Ingredient graph` so all three tabs fit on a 320 px phone without horizontal scrolling (measured row width 299 px inside 288 px of content at 320 px... see check note in verification; the row fits at 390, 360, and 320 CSS px).
- **Popular-now choice:** “Popular at the moment of display” is computed when the graph renders, not stored: `rankPopularDishes(dishes, feedItems, supportIds, 3)` in `src/logic.js` adds each feed item's likes (foodie notes) or chef backs (chef tests), plus one when this browser has liked or backed that item, keeps dishes with a score above zero, sorts by score then name, and returns the top 3. The match panel lists them under “Popular right now” with vote counts, and the graph gives those dish nodes and their links a gold highlight. With no picks the whole graph stays readable; selecting any ingredient clears the popular highlight and shows the usual match view. The Community feed already defaulted to its Popular tab, so it also starts with what is popular. No server exists, so this is the current state in this browser (assumption A-029).
- **Checks and fixes:** `npm run check` passes 13/13 tests (two new: `resolveSection`, `rankPopularDishes`); `npm run proof` exits 0 (Lean rule model unchanged). Headless Chrome (1440 × 1000 and 390 × 844) confirmed: initial Graph tab active with one visible panel; 57 nodes / 80 edges; 3 popular dish nodes, 22 popular edges, 3 popular dish labels; popular list = Charred Corn Ragu 128 votes, Miso Peach Sorbet 86 votes, Coffee Beet Tamal 64 votes; popular item opens the 5-step recipe; after liking Coffee Beet Tamal in Community and returning to the graph its score shows 65 votes; tabs switch panels and hash; back returns Community then Graph; arrow keys move focus and the panel; `#local` reload opens Local offers; Slash from Local returns to Graph and focuses search; Shakshuka search opens 5 steps; header “Share a recipe” lands on Community/New with the new card focused; selecting Tomato + Basil gives Margherita Pizza with 0 popular highlights; zero console errors; no horizontal overflow on any tab at 390 px. Tab row fits at 390, 360, and 320 px after shortening the first label and tightening mobile padding. Screenshots in `doc/screenshots/` were refreshed.
- **Still open:** No live global popularity (no backend). Board distribution (P-011) is still blocked.

## T-013 — White page, adaptable layout, unboxed floating graph (P-017 to P-020)

- **Inputs (in order):** P-017 “make the background white and full page.”; P-018 “make it adaptable to the screen of the user”; P-019 “the main graph area as well.  take it out of the box”; P-020 “let the graph float on the page itself” and “why there is like a boxed and well for the graph area?  have the graph float on the page itself”.
- **What changed:** The page background was warm paper (`#f6f1e7`) with two radial tints. The studio was a large dark green rounded card, and the graph sat inside a second dark rounded stage with a dot grid, border, and inner shadow. Now the page is plain white for its full height, the studio card is gone, and the graph stage is transparent with no border, radius, or shadow. The graph runs edge to edge on the white page and only nodes, edges, labels, and the small legend/zoom controls remain.
- **White page choice:** `--paper` is `#ffffff`; `html` and `body` paint `#ffffff`; `body` has `min-height: 100vh` and `100dvh` so short pages still fill the screen and the background covers the full document. The sticky header tint changed to `rgba(255, 255, 255, 0.92)`; meta theme-color, manifest `theme_color`, and `background_color` are `#ffffff`. Content cards keep the near-white cream (`#fffdf7`) with a hairline border so they still read as cards.
- **Adaptable layout choice:** The `.container` width is now `min(clamp(1160px, 80vw, 1400px), calc(100% - 2 * gutter))`, so it keeps the previous 1160 px on a 1440 screen and grows to 1400 px on very wide screens. Graph heights use `dvh` with a `vh` fallback: 86vh desktop, 78vh up to 1000 px, 70vh up to 640 px. `body` adds safe-area padding left and right. A new `(max-height: 560px) and (orientation: landscape)` rule makes the header static, hides the studio lede and quick searches, uses two front-bar columns, and sets the graph to `clamp(340px, 76dvh, 560px)`. The existing ResizeObserver and window resize handlers rebuild the layout when the stage size changes.
- **Unboxed graph choice:** The HTML was restructured so `.studio-head` sits in the normal container, while `#studio-shell` is a transparent full-width wrapper that holds the full-bleed `.graph-frame` and a container for the controls and match panel. `.graph-stage` is `border: 0; background: transparent;` with no radius or shadow. The SVG edge, node, and label colours were inverted for a light page: warm grey edges (`rgba(28, 40, 34, 0.18)`), white ingredient discs with a soft dark ring, theme-coloured dish discs, dark ink labels with a white outline stroke, terracotta for picks, gold for popular, dark ring for best match. Legend, zoom buttons, chips, custom input, stats, and match panel were restyled for the light background.
- **Two other options considered:** (1) Keep the dark stage inside an otherwise white page — rejected because the graph would still look like a boxed well. (2) Use a CSS breakout (`width: 100vw`) on the old container — rejected because a visible scrollbar makes 100vw wider than the viewport and adds horizontal overflow; moving the graph frame outside the container is cleaner and was chosen.
- **Checks and fixes:** `npm run check` 13/13 pass; `npm run proof` exits 0. Headless Chrome at 1440 × 1000 confirmed computed styles on `.graph-stage`: background `rgba(0, 0, 0, 0)`, image `none`, border `0`, radius `0`, shadow `none`, width 1440 px, left 0. Multi-viewport run (320 × 568, 390 × 844, 768 × 1024, 1024 × 768, 1440 × 1000, 1920 × 1080, 844 × 390 landscape): zero horizontal overflow, tabs fit at 320/360/390, 57 nodes and 80 edges inside the stage, 3 popular dish highlights, graph begins in the first screen at every size (landscape starts at 371 px on a 390 px screen after the short-screen rule). Service worker cache is `foodienod-shell-v4`. The tab/popular/search/submit flow run was repeated after the restyle: all passed with zero console errors at desktop and 390 × 844. Screenshots in `doc/screenshots/` were replaced with the white, unboxed version.
- **Note on the repeated “boxed” report:** The user sent the box complaint while the unboxing was still being built. The final build has no box; a browser that still shows one is using the old cached stylesheet from the earlier service worker (`foodienod-shell-v2/v3`). One reload activates cache v4. The old README screenshot was also replaced.
- **Still open:** No live global popularity, no backend, no external board distribution (P-011).

## T-014 — Map-style graph controls and “Show on the graph” (P-021, P-022)

- **Inputs:** P-021 “have a control on the graph like those for map to zoom in and out and make it extensible so we can have a dropdown of action to do like search.” and P-022 “on the popup receipe, there should be a button to click to go to the graph and have those receipe selected in the graph when you get back to the graph”.
- **Controls choice:** Replaced the three flat zoom buttons in the legend row with a map-style control that floats over the graph at the top-right edge of the content: a vertical pad (+ / − / Fit) and an Actions button below it. The pad sits inside `.graph-canvas` so `renderGraph()` (which rewrites the stage SVG) never removes it. `pointer-events: none` on the wrapper lets drags pass through the empty overlay area; only the buttons take pointer events. Light buttons on white with a soft shadow, 40 px targets on desktop and 36 px on phones.
- **Extensibility choice:** Actions are one data list, `GRAPH_MENU_ACTIONS` in `src/app.js`: `{ id, label, hint, run, enabled? }`. `renderGraphControls()` builds the dropdown from it; `updateGraphControls()` updates disabled states; `runGraphAction(id)` runs the chosen entry; the dropdown item carries `data-graph-action`. To add an action (for example random dish, export, filters) add one entry. Search reuses the same `openRecipeSearch()` helper as the `/` shortcut. Current actions: Search dishes, Fit graph, Clear picks (disabled with no picks), Open community feed.
- **Other options considered:** native `<select>` (simple, but no hints, poor styling match, no per-item disabled state with styling); a second row of always-visible buttons (no room on phones and not “a dropdown”); the data-list dropdown was chosen.
- **Accessibility and closing:** `aria-haspopup="menu"`, `aria-expanded`, `aria-controls`, `role="menu"`, `role="menuitem"`; opening focuses the first enabled action; ArrowUp/ArrowDown/Home/End move; Escape closes and returns focus to the Actions button; clicking outside, switching tabs, or stepping past the last item with Tab closes the menu.
- **Show-on-graph choice:** Added `dishIngredientKeys(dish)` in `src/logic.js` (normalized, unique keys; tested). The recipe dialog gets a primary “Show on the graph →” button beside the ghost “Back to the kitchen” button. `showDishOnGraph(dishId)` sets `state.selectedIngredients` to every key of that dish (via `ingredientFromKey`), sets `state.preferredDishId = dish.id`, closes the dialog, opens the Graph tab, re-renders, and moves focus to the best-match dish node once the dialog `close` event fires (`pendingGraphFocus`). The dish is then highlighted as the best match and all other nodes dim; the live region announces the dish and ingredient count. “Back to the kitchen”, the close icon, Escape, and backdrop clicks keep their old close-only behaviour. It works from any recipe entry point: feed card, popular item, search result, or graph dish node.
- **Checks and fixes:** `npm run check` 14/14 pass (new `dishIngredientKeys` test); `npm run proof` exits 0. Controls run at 1440 × 1000: initial controls overlay at left 1214–1300, top 421–589 inside the graph stage (0–1440, 409–1269); zoom `scale(1.000)` → `1.220` → `1.488` → `1.220`; drag + Fit → `translate(0.0 0.0) scale(1.000)`; menu opens (236 px wide, 4 items; Clear picks disabled), ArrowDown moves to Fit graph, Escape closes and returns focus to the Actions button; Search action focuses `#dish-search`; Fit action resets; Clear picks enabled with 2 picks then clears to 0 and brings back 3 popular items; Community action opens `#community`; outside click and tab switch close the menu. Mobile 390 × 844: controls fit inside the screen (left 295–374), 36 px buttons, zoom works, menu opens at 160–374; no horizontal overflow; zero console errors. Show-on-graph run: feed → Charred Corn Ragu → 8 selected nodes/chips, best node focused, 48 dimmed, announcement shown; popular item and mobile search (Shakshuka, 8 selected, compact) passed; close-only unchanged; zero console errors. Responsive run repeated after the controls: graph still starts in the first screen at 320, 390, 768, 1024, 1440, 1920, and 844 × 390 landscape, with zero horizontal overflow and cache `foodienod-shell-v5`.
- **Still open:** P-011 board distribution remains blocked. No backend for live popularity.

## T-015 — Remove the Actions button (P-023)

- **Input:** P-023 “remove the action button”.
- **Interpretation:** “the action button” is the Actions ▾ button added to the graph in P-021 (the only button with that name). The map-style + / − / Fit pad stays, because that was the core of P-021 and has no “Actions” label.
- **Options considered:** (a) hide the Actions button with CSS and leave the menu code dormant; (b) remove only the button but keep the menu functions; (c) remove the button, menu, data list, styles, and handlers completely. Chose (c): dead code and hidden focusable elements are a maintenance and accessibility risk, and nothing else used the menu functions. Searching is still available in the recipe finder and by pressing `/`.
- **Changes:** `index.html` holds the pad as static markup inside `#graph-controls` (role `group`, label “Graph view controls”); `src/app.js` drops `GRAPH_MENU_ACTIONS`, `graphMenuOpen`, `isGraphActionEnabled`, `renderGraphControls`, `updateGraphControls`, `setGraphMenu`, `runGraphAction`, `clearPicks`, the menu click/keydown branches, the outside-click close, and the `renderGraphControls()` start call. `assets/styles.css` drops the `.map-menu*` rules and the `--menu` mobile rules. `sw.js` cache name goes to `foodienod-shell-v6`. The graph help text now says “Use + and − on the graph to zoom and Fit to reset. Press / to search.”
- **Checks and fixes:** Pad check at 1440 × 1000: 3 buttons only (Zoom in, Zoom out, Fit graph to screen), 40 × 40 px, at 1258–1300 × 421–543 inside the stage (0–1440 × 409–1269); `[data-graph-menu-toggle]` absent, `#graph-actions-menu` absent, `[data-graph-action]` count 0, text “Actions” absent from `#studio`. Transforms: `translate(0.0 0.0) scale(1.000)` → zoom in `translate(-158.4 -94.6) scale(1.220)` → zoom out `translate(0.0 -0.0) scale(1.000)` → Fit `translate(0.0 0.0) scale(1.000)`. Mobile 390 × 844: 36 × 36 px buttons at 336–374 × 496–606, inside the stage (0–390 × 488+), zoom in works, `scrollWidth` 390 = `innerWidth` 390. `npm run check` 14/14; `npm run proof` exit 0; show-on-graph script updated to reload instead of clearing picks from the removed menu and passes again; tabs and responsive runs pass with zero console errors and cache `foodienod-shell-v6`. Screenshots refreshed; the two menu screenshots were deleted.
- **Still open:** none for this prompt. If an actions menu is wanted again later, restore the data-list pattern from T-014 as an opt-in list; the current prompt explicitly removed it.

## T-016 — Specs for user pictures, recipes, and procedures in the database (P-024)

- **Input:** P-024 “provide the specs for the way user can provide pictures and receipe and procedure to add to the database”.
- **Scope choice:** This is a specification request, not a build request, so no code or schema migration was written. The deliverable is `doc/recipe-submission-spec.md`, written so a backend team can implement it without another discovery pass. The prototype keeps its local, text-only submission form (A-011, A-013).
- **Structure chosen:** ten parts — goal; proposed stack; data model (users, recipes, ingredient catalog, recipe ingredients, steps, images, revisions, moderation events); image rules (accepted types, 10 MB cap, variants, EXIF/GPS stripping, malware scan, signed uploads, alt text, credit, rights consent); form and procedure (3-step wizard, parsing ingredient lines, step photos, drafts and autosave in IndexedDB, checklist, edit-after-publish); API (endpoints, upload ticket example, submit checklist, status codes); moderation lifecycle; publishing side effects on graph, search, and feed; security and privacy; acceptance criteria, migration from `localStorage`, and open questions.
- **Key choices:** (1) Postgres as the store, with a managed host such as Render as one candidate; object storage plus CDN for photos; a worker for image variants; no provider integrated yet (D-024). (2) Presigned direct uploads, because photo files should not pass through the API. (3) Originals are stripped of EXIF/GPS and not served publicly; four WebP variants (320/640/1280/2048). (4) One cover photo is required to publish; up to 8 images per recipe. (5) Every user recipe and every image is reviewed by a human before first publish; target 48 hours. (6) Publishing links ingredients to the graph catalog and emits a feed item, matching how the prototype handles submissions. (7) Drafts use IndexedDB (text and image blobs) because `localStorage` is too small and synchronous for photos.
- **Options considered and rejected:** allowing image URLs instead of uploads (broken links, no EXIF control, hotlinking, no moderation of the bytes); storing images as Postgres blobs (backups and CDN delivery get heavy); publishing immediately without review (abuse and copyright risk); free-form ingredient text with no catalog link (the graph could not use new recipes).
- **Checks:** Docs-only change, so no code check is needed beyond confirming the doc links and counts. The spec has 12 sections and no code or test changes; `npm run check` and `npm run proof` stay as recorded in `doc/verification.md` (14/14 tests, Lean exit 0).
- **Still open:** the six questions in spec section 12 (hosting, auth, cover requirement, moderators, fast-track, retention) need product answers before REC-01 starts.
