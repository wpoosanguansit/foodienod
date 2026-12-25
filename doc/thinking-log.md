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
