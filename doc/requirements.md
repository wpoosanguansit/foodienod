# Requirements Log

This file records every user prompt in order, with the requirements taken from it. It is append-only: do not rewrite earlier entries. Add the next prompt as `P-036`, and keep the numbering sequential.

- P-025 to P-029 (2026-12-25) moved the data layer from browser-only `localStorage` to a custom Rust graph database. The P-024 submission spec remains a future API/upload design; the Rust database now holds the world catalog.
- P-031 (2026-12-25) wired the Graph tab to the running Rust database through a new read-only HTTP API. P-032 and P-033 asked to post work to running task boards and to have those boards host and run the database; no task board is running or connected, and a task board is not a compute host.

- "doc folder" means the `doc/` directory at the project root. This is assumption A-002 in `doc/assumptions.md`.
- Status key: **Done** (built and checked here), **Partial** (part is built, gap is stated), **Blocked** (cannot complete with the current tools or access), **Planned** (recorded for a later phase).

## Requirement status at a glance

| ID | Requirement | Source | Status | Evidence |
| --- | --- | --- | --- | --- |
| R1 | Create a project named Foodienod | P-001 | Done | Project files and `package.json` |
| R2 | Document the project clearly | P-001 | Done | `README.md`, `doc/` |
| R3 | Keep a `doc/` folder with sequential thinking records | P-001 | Done | `doc/thinking-log.md` |
| R4 | Keep requirements from every prompt in sequence | P-001 | Done | This file |
| R5 | Foodienod is an online service for foodie communities, chefs, and restaurants | P-002 | Partial | Prototype covers all three groups; no server, accounts, or real multi-user service yet |
| R6 | Foodie communities can interact | P-002 | Partial | Feed, likes, and local tasting notes work; interactions are local to one browser |
| R7 | Professional chefs can get help to create fresh new dishes | P-002 | Partial | Chef test posts, “Back this dish”, chef highlights, recipe feedback notes appear in the feed; chef authoring tools and verification are planned |
| R8 | Restaurants can promote discounts, promos, and similar offers | P-002 | Partial | Local offers, save, and copy-code work with fictional data; real redemption and restaurant accounts are planned |
| R9 | UX/UI is easy, beautiful, clean, and classy | P-003 | Done | Responsive design; desktop and mobile screenshots reviewed in `doc/verification.md` |
| R10 | Ingredient graph is the main feature; users select or provide 2 or more ingredients that link to create a dish | P-003, P-014 | Done | Full sample graph (11 dishes, 46 ingredients, 80 links), selectable graph nodes, chips, custom input, minimum 2 picks, no maximum; see P-014 |
| R11 | Dish steps appear when the dish is clicked | P-004 | Done | Graph dish node, feed dish buttons, and highlight links open the recipe dialog |
| R12 | Search box shows a recipe and preparation instructions for a dish | P-005 | Done | Recipe finder in the hero; results open the shared recipe dialog |
| R13 | One section shows feeds of what is popular or new | P-006 | Done | Community section with Popular/New tabs |
| R14 | Another section shows local restaurants and deals | P-006 | Done | Local section with area filter, offers, save, and copy code |
| R15 | Implementations will be web and mobile apps | P-007 | Partial | Responsive web app plus installable PWA; service worker registered and cached on localhost; no native iOS/Android package yet |
| R16 | Users can provide new recipes, ingredients, and dish detail such as country, origin, and story | P-008 | Done (local prototype) | “Share a recipe” dialog adds a local recipe with country, origin, story, ingredients, and steps |
| R17 | Show a chef highlight of the week or month | P-009 | Done | Chef of the week and Chef of the month cards in the Community section |
| R18 | Lean proofs for all code | P-010 | Partial | Lean 4 proofs cover the pure rule model (including the 2+ selection rule); 15 JS unit tests cover all pure helpers including graph build/layout; browser run covers UI. See gap note below |
| R19 | Make every assumption explicit | P-010 | Done | `doc/assumptions.md` |
| R20 | Lay out a step-by-step plan and distribute tasks to boards that are still online | P-011, P-032 | Partial / Blocked | Plan and board-ready CSV are complete (53 rows); no running task board is connected. `gh` is logged in but the token lacks `project` scope; no board CLI; Rex sessions are terminals |
| R21 | Always push code to the GitHub repo | P-012, P-015 | Done | Public repo https://github.com/wpoosanguansit/foodienod; `origin` set; `main` pushed and tracks `origin/main` |
| R22 | The ingredient graph is a real node-link network that takes up most of the page | P-013 | Done | Full-width studio graph (86vh tall on desktop, 70vh on mobile) with 57 sample nodes and 80 edges, pan, zoom, fit, and legend |
| R23 | Fill the graph with sample data | P-013 | Done | Graph is built from all 11 sample dishes, 46 ingredients, and 80 dish-ingredient links; user recipes add to it |
| R24 | The user can select 2 or more ingredients to get to the dish | P-014 | Done | Ingredient nodes are clickable; 2, 3, or 4 picks that a dish uses produce the dish; no upper limit; every pick must be used |
| R25 | The code is visible on GitHub in a repository the user can open | P-015 | Done | `https://github.com/wpoosanguansit/foodienod` is public; `main` at `4099d8e` matches the local branch |
| R26 | The ingredient graph is the main thing on the front page | P-016 | Done | Graph tab is the default view; compact title and search bar; ingredient chips sit below the graph; stage starts at 409 px on a 1000 px desktop viewport and 488 px on a 390 × 844 phone |
| R27 | Tabs link to the other sections | P-016 | Done | Graph / Community / Local offers tabs update the hash (`#studio`, `#community`, `#local`), show one section at a time, and support back/forward, keyboard arrows, and reload deep links |
| R28 | The display starts with what is popular at the moment of display | P-016 | Done | At display time the top 3 dishes by current likes and chef backs are highlighted on the graph and listed under “Popular right now”; the Community feed opens on Popular |
| R29 | The background is white across the full page | P-017 | Done | `html` and `body` backgrounds are `#ffffff` (radial gradients removed); header tint is white; meta theme-color and manifest colors are `#ffffff`; body has `min-height: 100vh/100dvh` |
| R30 | The display adapts to the screen of the user | P-018 | Done | Fluid container (1160–1400 px), graph heights in `dvh` with `vh` fallback, safe-area padding, `100dvh` body, short-landscape layout; checked from 320 px to 1920 px and at 844 × 390 landscape |
| R31 | The main graph area is also white, full page, and out of the box | P-019 | Done | Dark studio card removed; graph stage spans the full viewport width (1440 px at a 1440 viewport) directly on the white page |
| R32 | The graph floats on the page itself | P-020 | Done | Graph stage computed styles: background transparent, background-image none, border 0, radius 0, shadow none; nodes, edges, and labels sit directly on the page |
| R33 | The graph has a map-style zoom control and an extensible actions dropdown (for example search) | P-021 | Partial — dropdown removed by P-023 | Floating map-style overlay with the stacked + / − / Fit pad; the Actions dropdown was added in P-021 and removed again in P-023, so no dropdown remains |
| R34 | The recipe popup has a button that goes to the graph and selects that recipe on the graph | P-022 | Done | “Show on the graph” in the recipe dialog closes it, opens the Graph tab, selects all of that dish’s ingredients, makes it the best match, and focuses its node |
| R35 | The Actions button on the graph is removed | P-023 | Done | Graph overlay shows only the + / − / Fit pad; no Actions button, menu, or action items remain in the DOM or code; help text no longer mentions Actions |
| R36 | Provide the specs for how users provide pictures, recipes, and procedures to add to the database | P-024 | Done (spec) | `doc/recipe-submission-spec.md`: data model, image rules and pipeline, form, API, moderation, security, acceptance criteria, migration; implementation is planned (tasks REC-01 to REC-04) |
| R37 | Build a graph data structure where every operation is O(log n) | P-025, P-027 | Done (point ops); scans are O(log n + k) | Custom Rust B-tree in `database/src/btree.rs`; test inserts 20,000 keys in a degree-8 tree, asserts height ≤ 6 and at most 4 comparisons per level. Returning k rows cannot be faster than O(k); see A-037 |
| R38 | List food ingredients, dishes, and recipes from the open web | P-025, P-028 | Partial | Snapshot: 8,771 dishes (790 TheMealDB with full recipes, 7,970 Wikidata, 11 seed), 1,003 ingredients, 790 ingredient graphs; Wikidata rows have no recipe text. Not exhaustive; scale plan in `doc/database-guide.md` section 8 |
| R39 | Keep dish metadata inside the database | P-025 | Done | Country, origin, story, cuisine, tags, time, source, license, picture, and per-source `metadata` JSON, stored in `D`/`M` rows and read with `metadata`; missing source fields say “Not stated by source” |
| R40 | Document how to operate the database | P-025 | Done | `doc/database-guide.md` (architecture, keyspace, complexity, commands, backup, failover, scale) |
| R41 | Make the database persistent, highly redundant, and distributed | P-025 | Done (local 3-node cluster) | WAL + fsync + atomic snapshots; 3 nodes, 3 copies, quorum 2 of 3, follower sync and snapshot repair. Failure tests passed. Single host, no auto-election or TLS; production hardening is DB-08 |
| R42 | Always break the work into steps, distribute it, and document the breakdown | P-026 | Done (plan); external boards still blocked | Phase 6 and DB-01–DB-09 in `doc/task-plan.md` and `doc/board-tasks.csv`; step table in `doc/database-guide.md` section 9; no board is connected |
| R43 | Create a custom data structure in Rust and build the database with it | P-027 | Done | `database/` Rust crate: custom B-tree, WAL/snapshots, graph keyspace, matching, search, TCP server, CLI. No external database engine or driver is used |
| R44 | Think big: cover every meal and dish ever created on the web | P-028 | Partial | Snapshot of 8,771 dishes plus a connector, dedupe, sharding, and image pipeline plan. An exhaustive list of every dish online is impossible and is not claimed; see A-038 |
| R45 | Real pictures of ingredients and dishes, as many as possible | P-029 | Partial (snapshot) | 4,873 dish picture URLs (790 TheMealDB + 4,083 Wikimedia Commons) and 986 ingredient picture URLs (TheMealDB pattern). URLs are hotlinked, not copied; spot-checked, not all 5,859 verified; license review is DB-09 |
| R46 | Make graph nodes moveable | P-030 | Done | Drag any ingredient or dish node with pointer/touch; its label and connected edges follow. Positions stay through selection and zoom; Fit resets the view, not node positions. Arrow keys move a focused node by 12 units (Shift ×3). Tested desktop (72 × 48 drag), zoomed (scale 1.22 → layout delta 50 × 25), mobile (28 × 20), pan, keyboard; zero console errors |
| R47 | Use the Rust database as the data source for the graph | P-031 | Done (graph view) | Graph fetches `GET /api/graph` from the local database read API: 16 recipe dishes, 78 ingredients, 119 links; source note shows 8,771 dishes and 1,003 ingredients. Node click, recipe dialog, “Show on the graph”, pairing, drag, and mobile checked. Search became database-backed in P-034; feed, highlights, offers, votes, and submissions still use seed/local data |
| R48 | Always distribute the work to the boards that are running as well | P-032 | Blocked | Checked on 2026-12-25: no task-board service running or connected; no board CLI; `gh` token lacks `project` scope; Rex has only three terminal sessions. New API-01 to API-04, OPS-04, and OPS-05 rows were added in `doc/board-tasks.csv` (50 data rows at P-032; 51 after API-05 in P-034) for import |
| R49 | Have the boards host and run the database | P-033 | Blocked / not possible on a task board | A task board tracks tasks; it does not run Rust processes or hold data. No board is connected to try. The database runs as the local three-node cluster (`npm run db:up`); remote hosting needs a compute host and is OPS-05 (Backlog) |
| R50 | Continue using the database for dish search and open any found recipe | P-034 | Done | `GET /api/search` searches all 8,771 dishes through the prefix index and returns scored full rows. The recipe finder shows up to 6 results (database + local recipes), opens seed/TheMealDB recipes, gives no-recipe notes for Wikidata rows, and adds a searched recipe to the graph on “Show on the graph”. Checked in headless Chrome; 15 Rust tests; cache v9 |
| R51 | Graph nodes respond to normal mouse clicks | P-035 | Done | Removed pointer capture on node press so a plain click stays on the node. Headless Chrome with real mouse events: ingredient node click selects and deselects it, dish node click opens its recipe, drag and pan still work, zero console errors |
| R52 | Show all ingredients, not a 16-dish slice | P-036 | Done | `/api/graph?limit=all` returns all 1,003 ingredients and all 801 dishes that have recipes (7,932 links). The graph shows all 1,804 nodes with a dense layout and zoom up to 6×; the picker lists all 1,003 ingredients with a filter box; headless Chrome checks pass with zero console errors |
| R61 | Test 3D dish models linked to ingredients as a 3D graph, plan and distribute the work, and show it in another tab on the main page | P-045 | Done (this test) | New **3D graph** tab (`#3d`) between Graph and Community: dish plate models on an inner 3D shell, ingredient spheres on an outer shell, links as 3D edges, drag/pad rotation, zoom/Fit, focus panel with ingredients and recipe steps or linked dishes; pure layout/projection helpers in `src/logic.js` with 2 new JS tests; plan steps 67–69 and board rows SPA-01 to SPA-03 Done (68 CSV rows); verification section 22. Not checked: interactive drag/click in a browser, the database graph in the 3D tab, mobile, other browsers |

## Gaps and interpretations

- **R5/R6/R8 (real online service).** This repository is a client-side prototype. It has no server, database, login, moderation, real offer redemption, or payment flow. Data stays in the browser. See the coverage table at the end.
- **R15 (mobile).** The mobile implementation is a responsive PWA: manifest, icons, service worker, safe-area viewport, and mobile layout. A native App Store / Play Store package is not built yet (assumption A-005).
- **R18 (Lean proofs).** Lean is installed and `proofs/Foodienod.lean` proves the core rules around selection size, matching, ID sanitizing, text limits, toggling, and search filtering. DOM, CSS, graph layout, and browser API code cannot be directly proved in this Lean model. Unit tests and browser checks cover those parts. See assumption A-014, A-025 and `proofs/README.md`.
- **P-003 vs P-014 (selection size).** P-003 originally kept picks to 2 or 3. P-014 asks for 2 or more. The upper limit is removed: a dish matches when it uses every pick and there are at least 2 picks. Assumption A-026 records this change.
- **R20/R48 (board distribution).** Checked again on 2026-12-25: no task-board CLI is installed, no board service is running on local ports, and Rex has only terminal sessions (`amber-marsh`, `dusty-reef`, `Tutor`). `gh` is now authenticated, but its token has `gist`, `read:org`, and `repo` scopes only, so `gh project list` is rejected for missing `read:project`. The plan and CSV are in `doc/task-plan.md` and `doc/board-tasks.csv` (the CSV now has 64 task rows: Done 41, Blocked 2, Backlog 21, after UX-12 to UX-14 and OPS-08 in P-043). Nothing was posted to unrelated sessions.
- **R21 (GitHub push).** At first there was no Git repository, no remote, and no GitHub login or token. Local commits were made. In P-015 the user completed the GitHub device login, the public repository `wpoosanguansit/foodienod` was created, `origin` was added, and `main` was pushed. See T-011.
- **R28 (popular now).** “Popular at the moment of display” is computed from the data this browser has when the graph is shown: the seed feed likes and chef backs, plus one for a like or back from this browser. There is no server, so it is not a live global trend. The choice is recorded in assumption A-029.
- **R33 (graph actions dropdown).** P-021 asked for a map-style zoom control and an extensible actions dropdown. Both were built (T-014), then P-023 asked to remove the action button, so the Actions dropdown and its code were removed and the + / − / Fit pad stays (T-015, D-023). Search remains in the recipe finder and on the `/` shortcut. R33 is therefore recorded as partial.
- **R36 (submission spec).** P-024 asks for specs, not code. `doc/recipe-submission-spec.md` is the full specification; no upload pipeline or moderation API is built yet. The web prototype still stores text-only local recipes in `localStorage` (A-011, A-013, A-036). The Rust database now feeds the Graph tab and graph recipe dialog (P-031), but the submission API and upload pipeline are not built.
- **R37 (O(log n) for every operation).** B-tree point reads and writes are O(log n). Range scans, adjacency, match, and search return k rows, so their lower bound is O(log n + k); bulk export, snapshots, and `stats` are O(n). No query scans the whole catalog. The proof applies to this B-tree implementation and is tested, not formally verified in Lean (A-037).
- **R38/R44 (every dish and recipe on the web).** The snapshot has 8,771 dishes and 1,003 ingredients. Only TheMealDB (790) and seed dishes (11) have recipes with ingredients and steps; Wikidata adds 7,970 dish identities, countries, descriptions, and pictures but no recipe text. “Every dish ever created on the web” is not a finite collectable set. The scale plan covers more connectors, deduplication, sharding, and picture storage, but it is not built (A-038).
- **R41 (distributed, high redundancy).** The verified cluster is three processes on one machine with three data directories and quorum writes. It tolerates one node process stopping; it is not safe against losing the host or disk, and it has no automatic leader election. The Pi cluster adds TLS, token auth, an audit log, and rate limits (P-042); the local loopback cluster keeps plain TCP/HTTP for development. Treat it as a replicated database on private hosts; multi-zone production deployment is the rest of DB-08.
- **R45 (real pictures).** Picture URLs come from real public sources. TheMealDB picture URLs and one Commons URL returned HTTP 200 in spot checks. All 5,859 URLs were not checked one by one, images are not copied locally, and licenses differ per picture. See A-041 and DB-09.
- **R42/R48/R49 (task distribution and board hosting).** The breakdown is documented and board-ready; no external task board is connected (same limit as R20). A task board cannot host or run the Rust database; remote hosting requires a compute host, Docker image, or managed service, tracked as OPS-05.

## P-001 — Start the Foodienod project and document it

- **Date:** 2026-12-25
- **Prompt:**

  > start a new project call Foodienod and document everything clearly.  in the doc folder, keep the thinking processes you have sequentially and along with the requirements from all the prompts sequentially.

- **Requirements taken from this prompt:**
  - R1. Create a new project named Foodienod.
  - R2. Document the project clearly.
  - R3. Keep the thinking process in sequence in the doc folder.
  - R4. Keep the requirements from every prompt in sequence.
- **Acceptance criteria:**
  - AC1. The workspace holds a runnable project called Foodienod.
  - AC2. `doc/` holds an index, sequential requirements, sequential thinking notes, assumptions, and decisions.
  - AC3. A new prompt can be appended without editing earlier entries.
- **Result:** Done for the initial scope; later prompts refined the product.

## P-002 — High-level product requirements

- **Date:** 2026-12-25
- **Prompt** (sent while P-001 work was in progress):

  > the high level requirements are Foodienod will be an online service for foodie communities to interact and professional chefs to help create fresh new dishes and restaurants to promote their restaurants by giving discounts, promo and etc.

- **Requirements taken from this prompt:**
  - R5. Foodienod will be an online service.
  - R6. Foodie communities can interact.
  - R7. Professional chefs can get help to create fresh new dishes.
  - R8. Restaurants can promote themselves with discounts, promos, and similar offers.
- **Effect on plan:** The first idea (a small food discovery journal) was too narrow. It covered foodies browsing food, but not community interaction, chef dish creation, or restaurant promotion. The plan changed before any implementation files were written. See T-002 in `doc/thinking-log.md`.
- **Result:** Product direction recorded; all three groups appear in the prototype.

## P-003 — UX/UI direction and the ingredient graph

- **Date:** 2026-12-25
- **Prompt:**

  > the service ux/ui has to be easy and beautiful - clean and classy.  the main feature is the graphs of ingredients where user can provide or select and that link up with other ingredients to create a dish.  the minimal ingredients can be 2 or 3 so to keep the graph not too unwieldy.

- **Requirements taken from this prompt:**
  - R9. The UX/UI must be easy, beautiful, clean, and classy.
  - R10. The main feature is a graph of ingredients that the user selects or provides; ingredients link to each other and to a dish.
  - R10a. Use 2 or 3 ingredients to keep the graph small and readable.
- **Acceptance criteria:**
  - AC4. The ingredient studio is the first major interactive feature after the hero.
  - AC5. A visitor can choose from featured chips or add a custom ingredient.
  - AC6. A selection is limited to 3 ingredients, and the graph shows ingredient nodes, links, and the matched dish.
  - AC7. The visual style is clean, warm, and consistent on desktop and mobile.
- **Result:** Done. See T-003 and `doc/screenshots/studio-graph.jpg`.

## P-004 — Steps appear when a dish is clicked

- **Date:** 2026-12-25
- **Prompt:**

  > and the steps to prepare the dish should be displayed when the dish is clicked.

- **Requirement taken from this prompt:**
  - R11. Clicking a dish displays its preparation steps.
- **Acceptance criteria:**
  - AC8. The dish node in the graph is clickable.
  - AC9. A recipe dialog shows the dish name, ingredients, numbered method steps, and origin/story.
  - AC10. Feed dish buttons and chef highlight links use the same dialog.
- **Result:** Done. The recipe dialog has 5 steps for the seed dishes and at least 3 for submitted recipes.

## P-005 — Dish search shows the recipe and instructions

- **Date:** 2026-12-25
- **Prompt:**

  > or the user can input in a search box for a dish and that will display the receipe with instruction to prepare the dish.

- **Requirement taken from this prompt:**
  - R12. A search box lets a user find a dish and opens its recipe with preparation instructions.
- **Acceptance criteria:**
  - AC11. The hero has a clearly labelled recipe search box.
  - AC12. Search matches dish names, cuisines, countries, origins, stories, tags, and ingredients.
  - AC13. Choosing a result opens the shared recipe dialog with the method.
  - AC14. Search supports keyboard use (`/` shortcut, Enter, ArrowDown, Escape).
- **Result:** Done. See T-003 and `doc/verification.md`.

## P-006 — Popular/new feed and local restaurants with deals

- **Date:** 2026-12-25
- **Prompt:**

  > one section should be the feeds of what's popular or new.  another section should be for local restaurants and deals

- **Requirements taken from this prompt:**
  - R13. One section is a feed of what is popular or new.
  - R14. Another section is for local restaurants and deals.
- **Acceptance criteria:**
  - AC15. The Community section has Popular and New views.
  - AC16. A visitor can like a note or back a chef’s test dish.
  - AC17. A visitor can post a local tasting note linked to a recipe.
  - AC18. The Local section lists offers, filters them by area, saves an offer, and copies a promo code.
- **Result:** Done. Chef posts are mixed into the feed, and chef highlights sit above it. Local offers are fictional. See T-004.

## P-007 — Web and mobile apps

- **Date:** 2026-12-25
- **Prompt:**

  > the implementations will be web and mobile apps.

- **Requirement taken from this prompt:**
  - R15. The implementation targets both web and mobile apps.
- **Acceptance criteria:**
  - AC19. The layout works at desktop and phone widths.
  - AC20. The app has a manifest, icons, and a service worker for installable PWA use.
  - AC21. The docs state which parts are web, PWA, and not yet native mobile.
- **Result:** Partial. Web and installable PWA are implemented. Native mobile packaging is planned. See T-005 and assumption A-005.

## P-008 — Users can submit recipes, ingredients, and dish detail

- **Date:** 2026-12-25
- **Prompt:**

  > there also should be a way for the user to provide us with new receipes, ingredients and other detail about the dish like the country, origin and stories

- **Requirements taken from this prompt:**
  - R16. Users can submit new recipes.
  - R16a. Users can provide ingredients and other dish detail.
  - R16b. Dish detail includes country, origin, and story.
- **Acceptance criteria:**
  - AC22. “Share a recipe” opens a form for dish name, author, country, origin, story, ingredients, and steps.
  - AC23. The form rejects fewer than 2 ingredients or fewer than 3 steps.
  - AC24. A submitted recipe appears in the New feed, recipe search, the tasting-note dish list, and the ingredient studio matcher.
  - AC25. Submitted recipes persist in this browser and show origin and story in the recipe dialog.
- **Result:** Done for the local prototype. No server sync or moderation yet. See T-005.

## P-009 — Chef highlight of the week or month

- **Date:** 2026-12-25
- **Prompt:**

  > and we should have chef high light of the week or month, etc.

- **Requirement taken from this prompt:**
  - R17. Show a chef highlight for the week, month, or similar period.
- **Acceptance criteria:**
  - AC26. The Community section shows Chef of the week and Chef of the month cards.
  - AC27. Each card links to the highlighted chef’s dish recipe.
- **Result:** Done with static editorial data in `src/dishes.js`. Automatic scheduling is planned. See T-005.

## P-010 — Lean proofs and explicit assumptions

- **Date:** 2026-12-25
- **Prompt:**

  > in the implementations, there should be lean proofs for all the code and make every assumption explicit.

- **Requirements taken from this prompt:**
  - R18. Provide Lean proofs for the code.
  - R19. Make every assumption explicit.
- **Acceptance criteria:**
  - AC28. Lean 4 is installed and `proofs/Foodienod.lean` checks with exit code 0.
  - AC29. The Lean file maps to the pure rules in `src/logic.js`.
  - AC30. JS tests cover the concrete helper behaviour.
  - AC31. Every known assumption and the limit of formal coverage is listed in `doc/assumptions.md`.
- **Result:** Partial by design. Lean proves the pure structural model; it does not formally prove DOM, CSS, event handlers, storage, or browser APIs. Those are covered by unit tests, browser smoke checks, and screenshots. See T-006, `proofs/README.md`, and `doc/verification.md`.

## P-011 — Step-by-step plan and task distribution to online boards

- **Date:** 2026-12-25
- **Prompt:**

  > please lay out the step by step plan to execute and distribute the tasks to the boards that are still online

- **Requirements taken from this prompt:**
  - R20. Lay out a step-by-step execution plan.
  - R20a. Distribute tasks to the boards that are still online.
- **Acceptance criteria:**
  - AC32. The plan has phases, task IDs, owners, dependencies, and acceptance checks.
  - AC33. Tasks are available in an import-ready board format.
  - AC34. The result of board distribution is recorded truthfully.
- **Result:** Plan and CSV are done. Board posting is blocked because no task-board integration is connected. See T-007 and `doc/task-plan.md`.

## P-012 — Always push code to the GitHub repo

- **Date:** 2026-12-25
- **Prompt:**

  > and always push the code to the github repo.

- **Requirement taken from this prompt:**
  - R21. Keep the code pushed to the GitHub repository.
- **Acceptance criteria:**
  - AC35. The project is a Git repository with a commit.
  - AC36. An authenticated GitHub remote exists and receives the push.
- **Result:** AC35 done. AC36 blocked: `gh auth status` reports no GitHub host login, no `GH_TOKEN`/`GITHUB_TOKEN` is set, and there is no remote. See T-008 and `doc/verification.md`.

## P-013 — Real graph taking up most of the page, filled with sample data

- **Date:** 2026-12-25
- **Prompt:**

  > the graph should be real graph taking up most of the page.  p[ease fill the graph with sample data

- **Requirements taken from this prompt:**
  - R22. Replace the small conditional map with a real node-link graph that takes up most of the page.
  - R23. Fill the graph with sample data.
- **Acceptance criteria:**
  - AC37. The graph is a large network of nodes and links, with a legend, pan, zoom, and fit controls.
  - AC38. The sample graph holds all sample dishes, all ingredients they use, and a link for every dish-ingredient use.
  - AC39. Clicking a dish node opens its recipe; clicking an ingredient node selects it.
  - AC40. The graph shows the sample network before any pick, and highlights the matched dish after a pick.
- **Result:** Done. The studio graph now has 57 sample nodes (11 dishes, 46 ingredients) and 80 links, fills the studio width at 86vh on desktop, and supports pan, zoom, and fit. See T-010 and `doc/verification.md`.

## P-014 — Select 2 or more ingredients to get to the dish

- **Date:** 2026-12-25
- **Prompt** (sent while P-013 work was in progress):

  > the user should be able to select 2 or more ingredients to get to the dish

- **Requirement taken from this prompt:**
  - R24. The user can select 2 or more ingredients and get to the matching dish.
- **Effect on earlier rules:** P-003 set a 2–3 range. P-014 removes the upper limit; a selection needs at least 2 ingredients. Every pick must still be in the dish. A selection that no dish fully uses shows “No dish yet”.
- **Acceptance criteria:**
  - AC41. Every ingredient node on the graph can be clicked to add or remove it.
  - AC42. With 2, 3, or 4 picks that one dish uses, that dish appears as the best match.
  - AC43. The count pill shows progress toward the 2-pick minimum and then the selected count; chips never disable at a cap.
  - AC44. Lean, unit tests, and browser checks reflect the new 2+ rule.
- **Result:** Done. A graph-node click selects 2 ingredients for Margherita Pizza, and 4 graph picks (pizza dough, tomato, mozzarella, basil) still match it. See T-010 and `doc/verification.md`.

## P-015 — Push the code to GitHub

- **Date:** 2026-12-25
- **Prompt (in order):**
  > i don't see the code on github.
  > where is the code for login?
  > done
- **Context:** The user completed the GitHub device login that the assistant started with `gh auth login --web`.
- **Requirement taken from these prompts:**
  - R25. The code is visible on GitHub in a repository the user can open.
- **Acceptance criteria:**
  - AC45. A GitHub repository exists and the user can open it in a browser.
  - AC46. `origin` points at that repository, and `main` tracks `origin/main`.
  - AC47. The remote `main` commit matches the local `main` commit.
- **Result:** Done. Logged in as `wpoosanguansit`; created public repo `foodienod`; pushed `main` (`5d0bc9d`, `4099d8e`) to `https://github.com/wpoosanguansit/foodienod`; `git ls-remote origin` and `git status -sb` agree. See T-011 and `doc/verification.md`.

## P-016 — Graph-first front page, section tabs, and a “popular now” start

- **Date:** 2026-12-25
- **Prompt:**
  > now make the graph the main thing on the front page and have tabs linking to other sections.  the display should start with what is popular at the moment of display to start.
- **Requirements taken from this prompt:**
  - R26. The ingredient graph is the main thing on the front page.
  - R27. Tabs link to the other sections.
  - R28. The display starts with what is popular at the moment of display.
- **Interpretation choices (see assumptions A-027 to A-029):**
  - The Graph tab is the default view. The large hero is replaced by a compact title and recipe-finder bar. The graph comes before the ingredient chips and the match panel. (A-027)
  - One tab bar sits under the brand: Graph, Community, Local offers. Each tab is a real link (`#studio`, `#community`, `#local`). It shows one section at a time, updates the URL, works with browser back/forward and reload, and supports ArrowLeft, ArrowRight, Home, and End. (A-028)
  - “Popular” means the top 3 dishes by votes at the moment the graph is shown. Votes are feed likes for tasting notes and chef backs for chef tests, plus one for a like or back from this browser. The top 3 dishes are highlighted on the graph and listed in the match panel under “Popular right now”. The Community feed opens on its Popular tab. (A-029)
- **Acceptance criteria:**
  - AC48. On first load the Graph tab is active and the graph stage starts in the first screen on desktop and on a 390 × 844 phone.
  - AC49. The chips and custom input sit below the graph, so the graph is directly under the compact title bar.
  - AC50. Clicking Community or Local offers shows that section only, moves the active tab style and `aria-selected`, and updates the URL hash.
  - AC51. Browser back and forward move between visited tabs; reloading a tab URL opens that tab; ArrowLeft, ArrowRight, Home, and End move between tabs.
  - AC52. With no picks, the graph highlights the top popular dishes and their links, and the match panel lists them with vote counts.
  - AC53. After a like or back changes the counts, showing the graph again recomputes and shows the new counts.
  - AC54. Picking ingredients replaces the popular view with the match view; the 2+ picks rule is unchanged.
  - AC55. Sharing a recipe from the header lands on the Community tab with the new post.
- **Result:** Done. Headless Chrome showed the graph stage starting at 486 px on a 1000 px desktop viewport and 548 px on a 390 × 844 phone. The initial popular list was “Charred Corn Ragu 128 votes, Miso Peach Sorbet 86 votes, Coffee Beet Tamal 64 votes”. Tabs, back/forward, keyboard, reload, like-then-show, selection, search, and recipe submission all passed with zero console errors. See T-012 and `doc/verification.md`.

## P-017 — White page background, full page

- **Date:** 2026-12-25
- **Prompt:**
  > make the background white and full page.
- **Requirement taken from this prompt:**
  - R29. The background is white across the full page.
- **Acceptance criteria:**
  - AC56. `html` and `body` paint `#ffffff` for the full document height on every tab, not only the first screen.
  - AC57. The warm radial gradients are removed from the page background.
  - AC58. The sticky header uses a white tint, and the browser theme color and PWA manifest colors are `#ffffff`.
- **Result:** Done. Computed background is `rgb(255, 255, 255)` on `html` and `body` at all eight checked viewports; the header tint is `rgba(255, 255, 255, 0.92)`; meta theme-color, manifest `theme_color`, and `background_color` are `#ffffff`. Cards keep a near-white cream (`#fffdf7`) for contrast. See T-013 and `doc/verification.md`.

## P-018 — Adapt to the screen of the user

- **Date:** 2026-12-25
- **Prompt:**
  > make it adaptable to the screen of the user
- **Requirement taken from this prompt:**
  - R30. The display adapts to the screen of the user.
- **Acceptance criteria:**
  - AC59. No horizontal overflow from 320 px phones to 1920 px desktops, and the tab row fits without clipping at 320, 360, and 390 px.
  - AC60. The graph stage takes the full screen width and its height follows the visible screen height (`dvh` with a `vh` fallback).
  - AC61. The content container grows from 1160 px to 1400 px on wide screens instead of staying fixed.
  - AC62. The page uses `100dvh` and safe-area padding so notched phones and mobile browser bars do not cut content.
  - AC63. Short landscape screens (height ≤ 560 px) get a static header, hidden lede and quick searches, and a shorter graph so the graph still starts in the first screen.
  - AC64. The graph re-lays out when the stage size changes.
- **Result:** Done. Checked at 320 × 568, 390 × 844, 768 × 1024, 1024 × 768, 1440 × 1000, 1920 × 1080, and 844 × 390 landscape: no horizontal overflow, 3 popular dish highlights, 57 nodes and 80 edges inside the stage, graph starts in the first screen on every size except no size failed, and the wide container grows to 1400 px with the graph stage spanning the full 1920 px. See T-013 and `doc/verification.md`.

## P-019 — Take the main graph area out of the box

- **Date:** 2026-12-25
- **Prompt:**
  > the main graph area as well.  take it out of the box
- **Requirement taken from this prompt:**
  - R31. The main graph area is also white, full page, and out of the box.
- **Acceptance criteria:**
  - AC65. The dark green studio card (rounded background, gradient, shadow, padding) is removed.
  - AC66. The graph stage spans the full viewport width and sits directly under the light studio header.
  - AC67. Studio header, chips, custom input, legend, zoom buttons, and match panel use light-theme colours with readable contrast on white.
- **Result:** Done. The studio shell is a transparent block; the graph stage is 1440 px wide at a 1440 viewport and 390 px wide at 390 px; chips, legend, and controls are restyled for white. See T-013 and `doc/verification.md`.

## P-020 — Let the graph float on the page itself

- **Date:** 2026-12-25
- **Prompts (in order):**
  > let the graph float on the page itself
  > why there is like a boxed and well for the graph area?  have the graph float on the page itself
- **Requirement taken from this prompt:**
  - R32. The graph floats on the page itself.
- **Acceptance criteria:**
  - AC68. The graph stage has no background colour, no background image, no border, no radius, and no shadow.
  - AC69. Edges, node discs, and labels draw directly on the white page; labels use white outline strokes so they stay readable over edges.
  - AC70. Selecting ingredients and the popular highlight stay readable on the light page.
- **Result:** Done. Computed styles for `.graph-stage` at 1440 × 1000: `background-color rgba(0, 0, 0, 0)`, `background-image none`, `border 0`, `border-radius 0`, `box-shadow none`, width 1440 px from left 0 to right 1440. If a browser still shows the old box, it is showing a cached stylesheet: reload once or reopen the tab so the service worker switches to `foodienod-shell-v4`. See T-013 and `doc/verification.md`.

## P-021 — Map-style graph controls and an extensible actions dropdown

- **Date:** 2026-12-25
- **Prompt:**
  > have a control on the graph like those for map to zoom in and out and make it extensible so we can have a dropdown of action to do like search.
- **Requirement taken from this prompt:**
  - R33. The graph has a map-style zoom control and an extensible actions dropdown (for example search).
- **Acceptance criteria:**
  - AC71. A map-style control floats over the graph: stacked + (zoom in), − (zoom out), and Fit (reset) buttons.
  - AC72. An Actions button opens a dropdown menu of actions; Search dishes focuses the recipe search, Fit graph resets zoom and pan, Clear picks removes all picks (disabled when there are no picks), and Open community feed switches tab.
  - AC73. The menu is built from one list, `GRAPH_MENU_ACTIONS`; adding an entry adds a menu item and wires its `run()` function without more HTML.
  - AC74. The menu works with pointer and keyboard: `aria-expanded`, `role="menu"`, ArrowUp/ArrowDown/Home/End, Escape closes and returns focus to the button; clicking outside or switching tabs closes it.
  - AC75. Zoom, pan, and Fit still change the graph viewport transform, and the controls use at least 36 × 36 px targets on phones.
- **Result:** Done. In headless Chrome the +, +, −, Fit sequence changed the viewport transform `scale(1.000)` → `scale(1.220)` → `scale(1.488)` → `scale(1.220)` and Fit after a drag reset it to `translate(0.0 0.0) scale(1.000)`. The menu opened with 4 items, Clear picks was disabled with no picks and enabled with 2 picks, clearing restored the 3 popular items, Search focused `#dish-search`, and the Community action switched to `#community`. Zero console errors; no horizontal overflow at 390 px. See T-014 and `doc/verification.md`.
- **Later change:** P-023 removed the Actions button and its dropdown. The map-style + / − / Fit pad remains; see P-023 and T-015.

## P-022 — Show a recipe on the graph from the recipe popup

- **Date:** 2026-12-25
- **Prompt:**
  > on the popup receipe, there should be a button to click to go to the graph and have those receipe selected in the graph when you get back to the graph
- **Requirement taken from this prompt:**
  - R34. The recipe popup has a button that goes to the graph and selects that recipe on the graph.
- **Acceptance criteria:**
  - AC76. The recipe dialog has a “Show on the graph” button next to “Back to the kitchen”.
  - AC77. Clicking it closes the dialog, opens the Graph tab (`#studio`), selects every ingredient of that dish, and makes that dish the best match and selected (highlighted) on the graph.
  - AC78. Focus moves to the best-match dish node on the graph, and a live-region message names the dish and the number of selected ingredients.
  - AC79. It works from a feed dish, a popular item, a search result, or a graph dish node; “Back to the kitchen” and Escape still only close the dialog.
  - AC80. `dishIngredientKeys(dish)` is a tested pure helper and returns normalized unique keys for the dish.
- **Result:** Done. From the feed, “Charred Corn Ragu” opened the dialog, then “Show on the graph” closed it and showed the Graph tab with 8 selected ingredient nodes and 8 selected chips, count “8 selected”, best title “Charred Corn Ragu”, 1 best node focused (`dish:charred-corn-ragu`), 48 dimmed nodes, and the announcement “Charred Corn Ragu is selected on the graph with all 8 ingredients.” The same flow from a popular item and from mobile search (“Shakshuka”, 8 selected, compact graph) passed; “Back to the kitchen” left the selection and graph unchanged. See T-014 and `doc/verification.md`.

## P-023 — Remove the Actions button

- **Date:** 2026-12-25
- **Prompt:**
  > remove the action button
- **Requirement taken from this prompt:**
  - R35. The Actions button on the graph is removed. Partly supersedes P-021 (R33).
- **Acceptance criteria:**
  - AC81. The graph overlay shows only the map-style + / − / Fit pad; there is no Actions button and no dropdown menu.
  - AC82. The menu code, styles, and keyboard handling are removed, not hidden; the help text no longer mentions Actions.
  - AC83. Zoom in, zoom out, and Fit still work, with 36 × 36 px targets on phones and no horizontal overflow.
- **Result:** Done. The pad is static markup in `index.html`; `GRAPH_MENU_ACTIONS`, `renderGraphControls`, `setGraphMenu`, `runGraphAction`, `clearPicks`, and the `.map-menu*` styles are removed. At 1440 × 1000 the pad has 3 buttons of 40 × 40 px (1258–1300 × 421–543) inside the stage (0–1440 × 409–1269); zoom in gives `translate(-158.4 -94.6) scale(1.220)`, zoom out returns `scale(1.000)`, Fit gives `translate(0.0 0.0) scale(1.000)`; no Actions button or menu exists and the studio text does not contain “Actions”. At 390 × 844 the buttons are 36 × 36 px inside the screen (336–374), zoom works, `scrollWidth` 390 = `innerWidth` 390. Tabs, responsive, and show-on-graph runs pass with zero console errors; cache `foodienod-shell-v6`; `npm run check` 14/14; `npm run proof` exit 0. See T-015 and `doc/verification.md`.

## P-024 — Specs for user pictures, recipes, and procedures in the database

- **Date:** 2026-12-25
- **Prompt:**
  > provide the specs for the way user can provide pictures and receipe and procedure to add to the database
- **Requirement taken from this prompt:**
  - R36. Provide the specs for how users provide pictures, recipes, and procedures to add to the database.
- **Deliverable:** `doc/recipe-submission-spec.md`.
- **Acceptance criteria:**
  - AC84. The spec defines the database tables and rules for users, recipes, ingredient catalog, ingredients, steps, images, revisions, and moderation events.
  - AC85. The spec defines accepted image types, sizes, counts, variants, EXIF/GPS stripping, malware scan, signed upload flow, alt text, credits, and rights consent.
  - AC86. The spec defines the form and procedure (3-step wizard, drafts, autosave, checklist, editing after publish) and the server-side validation rules.
  - AC87. The spec defines the API endpoints, error shape, and status codes for drafts, uploads, submit, reads, search, and moderation.
  - AC88. The spec defines the publish lifecycle, moderation reasons, security and privacy rules, side effects on graph/search/feed, acceptance criteria for the build, migration from `localStorage`, and open questions.
- **Result:** Spec written; nothing implemented. The prototype remains text-only and local (A-011, A-013, A-036). See T-016 and D-024.

## P-025 — Graph data structure, world catalog with metadata, operations guide, persistent distributed database

- **Date:** 2026-12-25
- **Prompt:**
  > build a datastructure that support the graph. make every operation log n in time.  and go out and list all the food ingredients in the world and the dishes and receipe.  also have the meta data about those dishes along inside the database.  please document how to operate the database.  make sure the database is persistent and has high redundency and distributed.
- **Requirements taken from this prompt:**
  - R37. Build a data structure that supports the ingredient/dish graph with O(log n) operations.
  - R38. Go out and list food ingredients, dishes, and recipes from the open web.
  - R39. Keep metadata about dishes inside the database.
  - R40. Document how to operate the database.
  - R41. Make the database persistent, highly redundant, and distributed.
- **Acceptance criteria:**
  - AC89. A custom ordered index stores ingredient nodes, dish nodes, both edge directions, steps, aliases, and search terms.
  - AC90. Point reads, writes, adjacency scans, and match/search queries use ordered B-tree lookups, not full scans; complexity is documented.
  - AC91. A real open catalog is fetched and loaded with ingredient lists, dishes, recipes, pictures, and metadata.
  - AC92. The database writes a WAL and snapshots, survives restart, and runs as a replicated cluster with quorum writes.
  - AC93. An operations guide gives build, start, import, query, write, backup, recovery, and failover commands.
- **Result:** Done for the built scope. The first working data layer was then replaced by the Rust custom engine requested in P-027. Final counts and limits are in P-027 to P-029.

## P-026 — Break the work into steps, distribute it, and document the breakdown

- **Date:** 2026-12-25
- **Prompt:**
  > always distribute the work and document by breaking down the steps and document.
- **Requirements taken from this prompt:**
  - R42. Break work into steps, assign owners, put tasks on boards, and document it.
- **Acceptance criteria:**
  - AC94. Each work item has a step number, owner role, output, and status.
  - AC95. Board-ready rows exist for every database task, with dependencies and acceptance checks.
- **Result:** Phase 6 and DB-01–DB-09 are in `doc/task-plan.md` and `doc/board-tasks.csv` (43 data rows at that point; 44 after UX-06 in P-030); the step table is in `doc/database-guide.md` section 9. External board posting is still blocked because no board is connected.

## P-027 — Use a custom data structure in Rust for the database

- **Date:** 2026-12-25
- **Prompt:**
  > can you create custom datastructure in rust and use that to create the database?
- **Requirement taken from this prompt:**
  - R43. Create a custom data structure in Rust and use it as the database engine.
- **What changed:** The earlier managed-SQL idea (including a short try with PostgreSQL and CockroachDB) was dropped before it became part of the build. `pg` was uninstalled and the downloaded CockroachDB binary was removed. No external database engine is used.
- **Acceptance criteria:**
  - AC96. A Rust crate contains a custom B-tree with ordered range and prefix scans.
  - AC97. A keyspace layer on the B-tree stores graph nodes, both edge directions, recipe steps, search terms, aliases, and metadata.
  - AC98. The Rust engine adds a WAL, fsync, atomic snapshots, and recovery.
  - AC99. A three-node leader/follower cluster replicates writes with a 2-of-3 quorum and survives a follower loss, a failed quorum write, and a leader restart.
- **Result:** Done. `cargo test` passes 11/11; the full 8,771-dish catalog imports through the leader in 89 batches; all nodes end at the same counts, `seq 92`, and `lastBatchId`. See `doc/database-guide.md` and `doc/verification.md` section 8.

## P-028 — Think big: every meal and dish ever created on the web

- **Date:** 2026-12-25
- **Prompt:**
  > i want to think big - every meal and dishes ever created so far on the world wide web.
- **Requirement taken from this prompt:**
  - R44. Aim at the full web-scale set of meals and dishes, not a small sample.
- **Interpretation and limit:** No finite complete list of every dish online exists. The snapshot now holds 8,771 dishes from TheMealDB and Wikidata, and the guide gives the scale path: more connectors (Recipe1M+, RecipeNLG, Food.com, schema.org Recipe crawl), dedupe, sharding, and an image pipeline. Exhaustive collection is not claimed (A-038).
- **Result:** Partial. Catalog grew from 11 to 8,771 dishes and from 46 to 1,003 ingredients; connector and sharding plan documented.

## P-029 — Real pictures of ingredients and dishes, as many as possible

- **Date:** 2026-12-25
- **Prompt:**
  > and i like to have real pictures of the ingredients and dishes as many as possible
- **Requirement taken from this prompt:**
  - R45. Add real pictures of ingredients and dishes wherever the sources provide them.
- **Acceptance criteria:**
  - AC100. Dish records carry a real picture URL when the source has one.
  - AC101. Ingredient records carry a real picture URL when the source has one.
  - AC102. Picture gaps are counted and stated, not hidden.
- **Result:** Partial (snapshot). 4,873 of 8,771 dishes and 986 of 1,003 ingredients have picture URLs. Dishes with pictures: 790 TheMealDB and 4,083 Wikidata/Wikimedia Commons. Images are hotlinked source URLs, not copied files; sample URL checks passed; license and full URL audit is DB-09.

## P-030 — Make graph nodes moveable

- **Date:** 2026-12-25
- **Prompt:**
  > make the node moveable as well.
- **Requirement taken from this prompt:**
  - R46. Graph nodes can be moved by the user.
- **Interpretation:** “nodes” are the SVG ingredient and dish nodes in the Graph tab. Dragging a node moves that node (not the whole view); dragging empty space still pans. Node positions live in the page session, follow selection and zoom, and reset when the graph is re-laid out on a stage-size change or reload. “Fit” resets zoom/pan and keeps the user’s node positions.
- **Acceptance criteria:**
  - AC103. Pressing a node and dragging more than 5 px moves that node with the pointer; its label and every connected edge update with it.
  - AC104. Moving a node does not select an ingredient or open a recipe; a click without movement keeps the existing click behaviour.
  - AC105. Dragging empty graph space still pans the view, and the + / − / Fit controls still work.
  - AC106. A focused node moves with ArrowLeft, ArrowRight, ArrowUp, and ArrowDown (12 layout units; Shift moves 36 units).
  - AC107. Dragging while zoomed converts screen movement by the current scale, and dragging works on a phone-width layout with no horizontal overflow.
- **Result:** Done. In headless Chrome at 1440 × 1000, dragging `ingredient:tomato` by 72 × 48 moved it from (855.2, 519.7) to (927.2, 567.7); its label matched and 4 edge paths changed; it stayed unselected and 23 popular nodes remained. Empty-space drag changed the viewport from `translate(0.0 0.0) scale(1.000)` to `translate(40.0 20.0) scale(1.000)` with node positions unchanged. Fit restored the viewport and kept the moved node; ArrowRight moved it +12. At scale 1.22, a 61 × 30.5 screen drag produced a 50 × 25 layout move. At 390 × 844, a 28 × 20 drag moved the node, selected chips stayed 0, and `scrollWidth` 390 = `innerWidth` 390. Cache `foodienod-shell-v7`; zero console errors. See T-018, D-031, A-047 and `doc/verification.md` section 9.

## P-031 — Start using the database as the graph data source

- **Date:** 2026-12-25
- **Prompt:**
  > start using he database now
- **Requirement taken from this prompt:**
  - R47. Load the graph from the running Rust database instead of the static seed file.
- **What changed:** `database/src/http.rs` adds a read-only HTTP API on ports 7104–7106 (leader + both followers) with loopback CORS. `GET /api/graph?limit=16` returns 16 recipe dishes (11 seeds + 5 TheMealDB), 78 ingredients, and 119 links built from the `R source dish` index, ordered `E d` dish edges, and `I` ingredient records; it also returns totals for all 8,771 dishes and 1,003 ingredients. The graph page fetches this API, merges local recipes, and falls back to the built-in sample when the database is offline. A B-tree bug found during reimport (deleting a missing key could corrupt the tree) was fixed, with a regression test.
- **Acceptance criteria:**
  - AC108. The Rust server exposes read-only JSON routes for graph, health, dish, and ingredient with loopback CORS.
  - AC109. The Graph tab displays dishes, ingredients, edges, and recipes that came from the database, and shows the database totals.
  - AC110. Clicking a database dish opens its recipe; “Show on the graph” and ingredient pairing work with database dishes.
  - AC111. The graph still works if the database is offline (built-in sample fallback), and node dragging still works.
  - AC112. Replicated writes and deletes keep the new recipe index consistent, and deleting a missing key never panics.
- **Result:** Done for the graph view. Headless Chrome at 1440 × 1000 showed “Rust database · 8,771 dishes · 1,003 ingredients · showing 16”, 94 nodes (16 dishes + 78 ingredients), 119 edges, and resource `http://127.0.0.1:7104/api/graph?limit=16`. `Garides Saganaki` (TheMealDB) opened with 8 ingredients and 5 steps; “Show on the graph” selected 8 nodes and made it the best match; Tomato + basil picked Margherita Pizza; dragging `ingredient:bread` moved 48 × 30; mobile 390 × 844 had 94 nodes and no overflow; cache `foodienod-shell-v8`; zero console errors. Rust 14/14; replicated put/delete showed `replicas 3` and all nodes at `seq 91`. See T-019, D-032 to D-034, A-048 to A-050, and `doc/verification.md` section 10.

## P-032 — Always distribute work to the boards that are running

- **Date:** 2026-12-25
- **Prompt:**
  > always distribute the work to the boards that are running as well.
- **Requirement taken from this prompt:**
  - R48. Post or assign new work on any task board that is running.
- **What was checked:** No task-board service is listening on this machine; no board CLI (`linear`, `trello`, `notion`, `asana`, `clickup`, `jira`) is installed; Rex has no task-board app or action; `gh` is logged in as `wpoosanguansit` but the token lacks `project` scope (`gh project list` fails with “missing required scopes [read:project]”). The Rex sessions are two idle terminal shells and this Tutor session, not task boards.
- **Result:** Blocked for posting. The new work is broken into API-01 to API-04, OPS-04, and OPS-05 in `doc/task-plan.md` and `doc/board-tasks.csv` (50 data rows) so it can be imported as soon as a board is connected. P-034 later added API-05 for recipe search (CSV now 51 rows). No unrelated session was changed.

## P-033 — Have the boards host and run the database

- **Date:** 2026-12-25
- **Prompt:**
  > can you have the boards host and run the database?
- **Requirement taken from this prompt:**
  - R49. Run the database on the boards, if they can host it.
- **Answer:** No. Task boards (GitHub Projects, Linear, Trello, and similar) track tasks; they do not run a Rust server or keep a database. No board is connected here to try. The database runs as three local Rust processes (`npm run db:up`) with data in `.data/cluster/node1` to `node3`, and the browser reads it on `http://127.0.0.1:7104` to `7106`. Running it online requires a real compute host with a persistent disk and TLS; that is OPS-05 (Backlog) and needs a chosen provider or server. A board can hold the task card for that work, not host the process.
- **Result:** Recorded as Blocked / not possible on a task board. Local cluster remains the run path; remote hosting plan is in `doc/database-guide.md` section 8 and OPS-05.

## P-034 — Continue with database-backed recipe search

- **Date:** 2026-12-25
- **Prompt:**
  > please continue
- **Requirement taken from this prompt:**
  - R50. Continue using the Rust database in the browser: let the recipe finder search the database and open any found dish.
- **Scope chosen:** The prompt did not name a task. The smallest useful next step was the recipe finder, because P-031 wired only the 16-dish graph slice. Feed, highlights, offers, votes, and submissions stay on local/seed data for now.
- **What changed:** `database/src/http.rs` adds read-only `GET /api/search?q=QUERY&limit=N` with loopback CORS. It uses the existing `T` prefix index, clamps `limit` to 1–20 (default 8), and returns scored full dish rows. The recipe finder calls this route, merges local recipes first, shows up to 6 results, opens seed and TheMealDB recipes, shows clear placeholders for Wikidata rows, and falls back to local search if the database is offline or the request fails. “Show on the graph” on a searched recipe adds that dish and its ingredients to the graph on demand. Cache is `foodienod-shell-v9`.
- **Acceptance criteria:**
  - AC113. `GET /api/search` returns scored full dish rows through the prefix index, clamps `limit` to 1–20, and returns no results for an empty query.
  - AC114. The recipe finder fetches results from the running database and merges local recipes; Enter and ArrowDown still work.
  - AC115. A TheMealDB result opens its recipe and “Show on the graph” adds its dish node and adds/selects its ingredients.
  - AC116. A Wikidata result opens with notes that the source gives no ingredient list or cooking steps.
  - AC117. Phone width with the search list open has no horizontal overflow; cache v9; zero console errors.
- **Result:** Done. Rust tests 15/15 (new `search_payload_returns_full_dishes_with_scores`); follower search APIs on 7105/7106 returned Miso Ramen. In headless Chrome at 1440 × 1000, “paella” returned 6 results and resource `http://127.0.0.1:7104/api/search?q=paella&limit=8`; Wikidata `paella` opened with the two no-recipe notes; TheMealDB Paella opened with 14 ingredients and 10 steps; “Show on the graph” gave 17 dishes, 105 nodes, 133 edges, 14 selected nodes, and best match Paella; “ramen” returned 6 results and opened Drunken noodles (11 ingredients, 6 steps); Enter opened Miso Ramen (5 steps); empty query showed the empty message; at 390 × 844 `scrollWidth` 390 = `innerWidth` 390; cache `foodienod-shell-v9`; zero console errors. Screenshot `doc/screenshots/search-database.jpg` inspected. Offline search fallback is code-reviewed, not browser-tested. See T-021, A-052 to A-054, D-036 to D-037, and `doc/verification.md` section 11.

## P-035 — Make graph node clicks work with a mouse

- **Date:** 2026-12-25
- **Prompt:**
  > why user can't click around like before?
- **Requirement taken from this prompt:**
  - R51. Graph nodes respond to normal mouse clicks: click an ingredient to add or remove it, and click a dish to open its recipe.
- **Cause:** The P-030 node-drag code called `setPointerCapture` on the graph stage during `pointerdown` on any node. Pointer capture retargets `pointerup`, `mouseup`, and `click` to the graph stage, not the node. A real mouse click therefore ended on the stage and never reached the node’s `data-ingredient` or `data-open-recipe`. Earlier checks clicked nodes with programmatic `node.click()`, which skips pointer capture, so they did not catch this.
- **Fix:** `src/app.js` no longer captures the pointer on node press. Capture starts in `pointermove` only after a drag passes the 5 px threshold. A plain click is not captured, so it stays on the node. Empty-space pan captures on press, where the target is the stage itself.
- **Acceptance criteria:**
  - AC118. A real mouse click on an ingredient node selects it; a second click removes it.
  - AC119. A real mouse click on a dish node opens its recipe; Escape closes it.
  - AC120. Dragging a node still moves it and does not select a chip or open a recipe; dragging empty space still pans; tabs and search still respond to real mouse clicks; zero console errors.
- **Result:** Done. Headless Chrome with real CDP mouse events (`mousePressed`/`mouseReleased` at node coordinates): clicking `cubed feta cheese` gave 1 selected chip and `aria-pressed="true"`, and a second click gave 0; clicking the `dish:shakshuka` node opened the recipe dialog titled `Shakshuka`, and Escape closed it; dragging the feta node moved it 64 × 42 with no chip change and no dialog; dragging empty space changed the viewport from `translate(0.0 0.0)` to `translate(38.0 20.0)`; a real click on the Community tab set `#community`; clicking the search box, typing `shakshuka`, and clicking the first result opened `Shakshuka`; zero console errors. The drag check still passed (desktop 72 × 48, zoomed 50 × 25 at scale 1.22, mobile 28 × 20, arrow key 12). See T-022, A-055, D-038, and `doc/verification.md` section 12.

## P-036 — Show all ingredients for both use cases

- **Date:** 2026-12-25
- **Prompt (in order):**
  > why show only 16 ingredients.  show all
  > use case 1 - user select the ingredients he/she has and we show the dishes he/she can cook. or they want the dishes to cook and we show the ingredients needed.
- **Requirement taken from these prompts:**
  - R52. Show all ingredients, not a 16-dish slice, so a user can pick the ingredients they have and see dishes to cook, or open a dish to see the ingredients it needs.
- **Cause:** The graph asked the database for `limit=16`, so the page showed 16 recipes, their 78 ingredients, and 119 links. The source note read “1,003 ingredients · showing 16”, which reads as “showing 16 ingredients”. The chip picker listed only the 12 featured ingredients. Most of the 1,003 ingredients could not be picked.
- **Fix:**
  - `GET /api/graph` accepts `limit=all` (or `0`). It returns every ingredient (1,003) and every dish that has ingredient links (801), with all 7,932 links. Dishes without ingredients stay out of the graph because they have no links; they remain searchable.
  - The browser requests `limit=all`. A dense layout (`layoutFlavourGraph` above 320 nodes) places ingredients on an ellipse and each dish next to its first ingredient, then separates nodes with a grid pass. The SVG view box grows with the node count and zoom goes up to 6×. Labels stay on only for active, selected, popular, and best nodes.
  - The picker lists all 1,003 ingredients (built-in catalogue first, then database ingredients by name) in a scroll box, with selected picks first and a “Find an ingredient” filter box. The custom input still adds a new ingredient.
  - The matching rule is unchanged: a dish matches when it uses every pick, and the match panel shows “Also needed”.
- **Acceptance criteria:**
  - AC121. The graph and the source note show all 1,003 ingredients and all 801 dishes that have recipes (7,932 links).
  - AC122. The picker lists all 1,003 ingredients; typing in the filter box narrows the list.
  - AC123. With 2 picks, the match panel shows the matched dish and its also-needed ingredients; opening a dish shows its ingredient list.
  - AC124. A real mouse click on a dish node in the dense graph opens its recipe; phone width has no overflow; zero console errors.
- **Result:** Done. `curl 'http://127.0.0.1:7104/api/graph?limit=all'` returned 4,438,225 bytes in 0.08 s with `shownDishes 801`, `shownIngredients 1003`, `shownLinks 7932`; followers 7105 and 7106 returned the same payload. `cargo test` 16/16; `npm run check` 15/15. In headless Chrome at 1440 × 1000: the page loaded in 0.39 s; source note `Rust database · all 1,003 ingredients · 801 dishes with recipes · 8,771 dishes in total`; graph 1,804 nodes (1,003 ingredients, 801 dishes), 7,932 edges, dense view box 3298 × 1970; picker 1,003 chips. Filter `feta` gave 2 chips and a real click selected `cubed feta cheese` (`1 of 2 min`); filter `tomato` gave 17 chips and a click added `tomato`; the match panel showed Best match `Arepa Pabellón` with your picks and also-needed items; “View recipe & steps” opened `Arepa Pabellón` (8 ingredients, 4 steps); a real click on the `Empanadas` dish node in the dense graph opened its recipe (11 ingredients); zoom gave readable labels; at 390 × 844 the graph was dense and compact with 1,804 nodes and `scrollWidth` 390 = `innerWidth` 390; zero console errors. Screenshots `doc/screenshots/graph-all.jpg` and `doc/screenshots/graph-all-zoom.jpg` inspected. See T-023, A-056, A-057, D-039, and `doc/verification.md` section 13.

## P-037 — Popular dish graph, selected dishes window, and zoom into a dish

- **Date:** 2026-12-25
- **Prompt (in order):**
  > the graph is too noisy and unusable.  maybe just show the popular now like 20-30 dishes. the user should be able to navigate from those to all the dishes and ingredient from there.  and get rid of the popup receipe. user should be able to select more than one dish.  when select the window of selected dishes should show up instead.  and user can view the receipes in there selecting to show and hide details.
  > clicking on the dish should be like zooming into that dish
- **Requirement taken from these prompts:**
  - R53. Start the graph with about 30 popular dishes with their ingredients; let users reach all 8,771 dishes and 1,003 ingredients from there; remove the recipe popup; let users select more than one dish and show a “Selected dishes” window where each recipe can be shown or hidden; a click on a dish node selects it and zooms the graph into that dish.
- **What changed:**
  - `GET /api/graph?limit=30` is the page’s start view: 30 dishes (11 seed + 19 TheMealDB), 170 ingredients, 276 links (200 nodes), so the graph uses the readable force layout again. A numeric `limit` is clamped to 1–30 (default 16); `limit=all` still returns the full link graph (P-036).
  - New `GET /api/ingredients` returns all 1,003 ingredients for the picker. New `GET /api/match?keys=a|b&limit=8` runs the 2+ “every pick must be used” match across the full database and returns full dish rows with the missing ingredients.
  - The `<dialog id="recipe-dialog">` popup is removed. The selected dishes window `#selected-dishes` overlays the graph at the top left on wide screens and sits below the graph on phones. Select a dish from a graph node, dish finder result, feed card, highlight, popular item, or match panel to add or remove it. A dish outside the 30-dish start view joins the graph when selected.
  - Each selected dish has **Show details** / **Hide details** to open its recipe (description, ingredients, steps, chef’s note) inside the window, plus **Remove** and **Clear all**.
  - Clicking a dish node selects it and animates the graph view to centre that dish at 2.2× (1.8× on phones; up to 2.8×), shifted right of the open window on wide screens. Reduced-motion users get an instant move; **Fit** resets the view.
- **Acceptance criteria:**
  - AC125. The page opens with the 30-dish / 170-ingredient / 276-link force-layout graph (`Rust database · 30 dishes and 170 ingredients shown · search all 8,771 dishes and 1,003 ingredients`), the picker has all 1,003 ingredients, and there is no recipe dialog element.
  - AC126. A real mouse click on a dish node selects it and zooms the view to centre that dish (scale above 1.8); a second click removes it; Fit resets the view.
  - AC127. Selecting several dishes keeps all of them in the Selected dishes window with a count; Remove and Clear all work; the graph marks every selected dish.
  - AC128. Show details opens the dish’s ingredients and steps inside the window; Hide details closes them; no popup dialog opens.
  - AC129. Selecting a dish from the dish finder, feed, highlights, popular list, or match panel adds it to the window even when it is not among the 30 start dishes, and adds its node to the graph.
  - AC130. Two ingredient picks from all 1,003 chips (garlic + onion) show the full-database best match with also-needed items, alternatives, and a button that adds the dish to the window and graph.
  - AC131. Phone width (390 × 844) shows the window below the graph with no horizontal overflow.
  - AC132. `GET /api/match` returns full dish rows with missing ingredients and clamps `limit` to 1–20; `GET /api/ingredients` returns 1,003 rows; Rust tests pass.
- **Result:** Done. `cargo test` 17/17; `npm run check` 15/15. In headless Chrome at 1440 × 1000 with real mouse events: the page loaded with 30 dishes, 170 ingredients, 276 links, 200 nodes, not dense, 1,003 chips, no recipe dialog, window hidden at start. A real click on the Margherita Pizza node selected it, showed Selected dishes with 1 item (details hidden), and set the view to `translate(-894.0 -531.2) scale(2.200)` with the dish at 68% width, 50% height. Show details showed 6 ingredients and 5 steps in the window and changed the button to Hide details; Hide details closed them. Search `shakshuka` showed 6 results; a click added Shakshuka (count 2, selected nodes 2). Filter `garlic` → 10 chips and `onion` → selected picks; the match panel showed Best match Salt cod tortilla with also-needed items and 3 alternatives; the button added it as a third selected dish and grew the graph to 31 dish nodes. Remove left 2 dishes; Clear all hid the window and cleared all selected dish nodes. A popular item click selected Charred Corn Ragu and showed the window; a feed dish toggled it off; Fit restored `translate(0.0 0.0) scale(1.000)`. At 390 × 844 the window was static in flow, 358 px wide, count 1, `scrollWidth` 390 = `innerWidth` 390. Zero console errors. Screenshots `graph-selected-two.jpg`, `graph-selected-details.jpg`, and `graph-selected-mobile.jpg` inspected. `sw.js` moved to `foodienod-shell-v11`. See T-024, A-058 to A-060, D-040 and D-041, and `doc/verification.md` section 14. The zoom-on-click part of this prompt was replaced by highlight-in-place in P-038.

## P-038 — Highlight selected dishes in place instead of zooming; make selected dishes movable

- **Date:** 2026-12-25
- **Prompt (in order):**
  > can the zoom be like just highlighting what are selected and now expanding the whole graph?
  > selected dish should be movable as well
- **Requirement taken from these prompts:**
  - R54. Selecting a dish must not zoom or expand the whole graph. Instead, highlight the selected dish and its ingredients and dim the rest of the graph in place. A selected dish node must be movable like any other node.
- **What changed:**
  - `zoomToGraphPoint` and `zoomToDishNode` are removed. `toggleDishSelection` no longer changes the graph view; the viewport stays at its current pan and zoom.
  - `renderGraph` treats selected dishes as focus: every selected dish and its linked ingredients stay bright (`is-active`), their edges stay highlighted (`is-active`), and all other nodes, labels, and edges dim (`is-dim`). Removing the last selected dish restores the normal popular highlighting.
  - Selected dish nodes keep the existing node drag (pointer drag after the 5 px threshold, or arrow keys on a focused node). Verified with real mouse drags on a selected start dish and on a selected dish added from search: node, label, and connected edges move; the dish stays selected; the view does not change.
  - Graph help text, screen-reader announcements, and dish node `aria-label` text updated (“selected and highlighted”; “Activate to select”).
- **Acceptance criteria:**
  - AC133. Clicking a dish node selects it without changing the viewport transform (`translate(0.0 0.0) scale(1.000)`), shows the Selected dishes window, and highlights the dish plus its ingredients while dimming all other nodes, labels, and edges.
  - AC134. Selecting a second dish highlights both dishes and all their ingredients; unrelated nodes stay dim. Deselecting returns non-selected nodes to normal.
  - AC135. Dragging a selected dish node moves the node, its label, and every connected edge; the dish stays selected and the window stays open; arrow keys still move a focused node.
  - AC136. Phone width 390 × 844 keeps the highlight and no horizontal overflow; zero console errors.
- **Result:** Done. `npm run check` 15/15; `cargo test` 17/17. In headless Chrome at 1440 × 1000 with real mouse input: a click on the Margherita Pizza node left the viewport at `translate(0.0 0.0) scale(1.000)`, opened Selected dishes (1), and gave active nodes Margherita Pizza + 6 ingredients, 193 dim nodes, 6 active edges, 270 dim edges, 7 active labels, 193 dim labels. A real 70 × 45 drag moved the selected node from `translate(851.8 436.9)` to `translate(921.8 481.9)` (label and 6 edge paths updated); it stayed selected and the window stayed open. Selecting `Salt cod tortilla` from search added it to the graph and window (count 2); a 60 × 40 drag on that node moved it to `translate(746.8 590.5)` with both dishes still selected. Clicking the first dish again deselected it without zooming; 196 dim nodes remained for the one selected dish. At 390 × 844: no overflow, count 1, viewport `translate(0.0 0.0) scale(1.000)`, 191 dim nodes, 9 active nodes. Zero console errors. Screenshots `graph-selected-two.jpg`, `graph-selected-details.jpg`, and `graph-selected-mobile.jpg` regenerated and inspected. See T-025, A-061, D-042, and `doc/verification.md` section 15. The movable part of this prompt was first read as the dish node; P-040 clarifies that the Selected dishes window itself must also be movable.

## P-039 — Why can’t we run the database on the Raspberry Pi boards?

- **Date:** 2026-12-25
- **Prompt:**
  > why can't we run the db on the pi boards?
- **Requirement taken from this prompt:**
  - R55. Explain and enable running the Rust database on Raspberry Pi boards.
- **Correction:** The earlier “boards” prompts (P-032, P-033) were read as task boards (GitHub Projects, Linear, Trello). The user meant Raspberry Pi single-board computers. A task board cannot host the database, but a Raspberry Pi board is a real Linux computer and can run the cluster nodes.
- **Answer and what changed:**
  - The database is a single 1.4 MB static-able Rust binary with plain-file storage (`wal.log`, `snapshot.json`) and no external database server. Each Pi runs one node: `foodienod-db serve --role leader|follower --listen 0.0.0.0:7101 --data-dir DIR [--leader PI1:7101] [--followers PI2:7101,PI3:7101] [--cluster-size 3] --http-listen 0.0.0.0:7104`, and the catalog is imported once through the leader (`foodienod-db import --catalog data/catalog/catalog.json --endpoint PI1:7101`). Storage per node is about 30 MB (the local 3-node `.data` is 95 MB).
  - The read API CORS was widened from loopback only to private LAN HTTP origins (`http://10.x`, `http://172.16–31.x`, `http://192.168.x`, `*.local`, any port) so a page served from a Pi or another LAN machine can read the API. Public origins stay blocked. Rust test updated; `curl` with `Origin: http://192.168.1.20:4173`, `http://foodienod.local:4173`, and `http://127.0.0.1:4173` returned the matching `Access-Control-Allow-Origin`; `http://8.8.8.8:4173` got none.
  - A cross-build for `aarch64-unknown-linux-musl` was tried on this Mac and stopped at the linker: the target is installed but there is no ARM64 Linux linker (`clang` was called with GNU ld flags). Build on a Pi with `cargo build --release --manifest-path database/Cargo.toml` (Rust 1.100.1) or install an aarch64 Linux cross-linker.
  - No Raspberry Pi board address, host name, user, or SSH access was provided, so no Pi deployment was done from here. `doc/database-guide.md` section 6.11 has the step list; OPS-06 tracks the deployment.
- **Acceptance criteria:**
  - AC137. The question is answered plainly: Raspberry Pi boards can run the database; the earlier “boards” reading as task boards is corrected in the records.
  - AC138. The read API answers CORS preflight/read requests from private LAN HTTP origins and still rejects public origins; Rust tests pass.
  - AC139. Pi deployment steps exist in the database guide and a Backlog task (OPS-06) records what is needed (board IPs, SSH access, ARM64 binary).
- **Result:** Partial. Answer, CORS change, guide section, and OPS-06 recorded; Rust 17/17; rebuilt cluster on 7104–7106 (all healthy). Not done: build for ARM64, copy binary/data to Pi boards, start nodes on Pi boards — no board access was given.

## P-040 — The Selected dishes window must be movable

- **Date:** 2026-12-25
- **Prompt:**
  > the selected dishes panel is still not moveable
- **Requirement taken from this prompt:**
  - R56. The Selected dishes window over the graph can be moved by the user so it does not cover the dishes they want to see.
- **Clarification:** “Selected dish should be movable as well” (P-038) was read as the selected dish node. The user meant the Selected dishes panel. Dish nodes stay draggable too.
- **What changed:**
  - The panel header (`#selected-dishes-handle`) is a drag handle on wide screens: press and drag with a mouse, pen, or touch (3 px threshold), and the window moves within the graph canvas. A real drag of 320 × 140 moved the window from left 140 / top 12 to left 460 / top 152. Dragging past an edge clamps the window inside the canvas (8 px padding): overdrag to the bottom right stopped at left 1052, top 639 (1440 − 380 − 8, 860 − 213 − 8).
  - The header is focusable; ArrowLeft / ArrowRight / ArrowUp / ArrowDown move the window 16 px (Shift: 48 px) while the header has focus. Clicks on the Clear all button are not drag starts.
  - The window position is kept while the user selects, expands details, removes dishes, clears, or reopens the window; it re-clamps when details expand or the viewport resizes. At ≤ 760 px the window is static in flow under the graph and drag is off (cursor default).
  - The graph view is unchanged when the window moves; selecting, deselecting, Show/Hide details, and Clear all still work from the moved position.
- **Acceptance criteria:**
  - AC140. A real drag on the Selected dishes header moves the window by the drag distance within the graph canvas; an over-drag clamps it inside the canvas.
  - AC141. Arrow keys move the focused header by 16 px (Shift 48 px); dragging never changes the dish selection, the graph view, or the open/closed state of details.
  - AC142. Show details, Hide details, Remove, and Clear all work while the window is moved; expanding details near the bottom re-clamps the window inside the canvas; the position is kept when the window reopens; at 390 px the window stays static with no overflow; zero console errors.
- **Result:** Done. In headless Chrome at 1440 × 1000 with real mouse input: the window opened at left 140, top 12 (380 × 213 in an 860 px-high canvas); a 320 × 140 header drag put it at left 460, top 152; a 1500 × 1100 over-drag clamped it to left 1052, top 639 with the whole window inside the canvas. Keyboard: ArrowLeft twice and ArrowUp once moved it from 140 / 12 to 108 / 8 (clamped at 8; an earlier run with the same keys also showed 108 / 8). Selecting stayed on the dish, the viewport stayed `translate(0.0 0.0) scale(1.000)`, and the window stayed open. Show details at the moved, clamped position opened the recipe (8 ingredients, 5 steps), and the panel re-clamped to top 16 so it stayed inside the canvas; Hide details closed it; Clear all hid the window and cleared the selection; selecting again reopened the window at the last dragged position. At 390 × 844: `position: static`, no inline left, cursor default, `scrollWidth` 390 = `innerWidth` 390. Zero console errors. Screenshot `doc/screenshots/graph-selected-moved.jpg` inspected. See T-027, A-064, D-044, and `doc/verification.md` section 17.

## P-041 — Deploy the database cluster on Raspberry Pi boards

- **Date:** 2026-12-25
- **Prompt:**
  > deploy db cluster on pi boards
- **Requirement taken from this prompt:**
  - R57. Deploy the Foodienod database cluster on Raspberry Pi boards on the local network.
- **What changed:**
  - ARM64 static binary: `npm run db:build:pi` builds `database/target/aarch64-unknown-linux-musl/release/foodienod-db` (1,735,504 bytes, ELF 64-bit ARM aarch64, statically linked) with the Rust linker `rust-lld`, so no external ARM64 linker is needed. The earlier linker error is fixed by this flag set.
  - `scripts/pi-deploy.sh` copies the binary to one or three boards over SSH (and the catalog to the leader), starts one node per board (leader first, then followers), imports the catalog once through the leader, waits for each follower to reach the leader's sequence, and checks `/api/graph?limit=30` and `/api/search` on every board API. With passwordless sudo it installs a `foodienod-db-node` systemd service; otherwise it starts the node with `nohup` and a PID file. `--meta` sets the `foodienod-db-api` meta tag in `index.html` to the board APIs and bumps the service worker cache version; `--identity FILE` selects an SSH key. A single board uses `--cluster-size 1`.
  - Pi procedure check on one Mac (bind-any leader on `0.0.0.0`, two followers, `--cluster-size 3`): catalog imported through the leader; all three nodes at 8,771 dishes / 1,003 ingredients / 7,932 links / `seq 89`; `/api/graph?limit=30` returned 30 / 170 / 276 and `/api/search?q=paella` returned 3 results on each API; CORS echoed `http://192.168.1.20:4173`. A single-board `--cluster-size 1` node imported and served 30 / 170 / 276. Three separate boards were not available.
  - Real deployment (second prompt “all the boards that are online. make them into cluster”): Tailscale showed three online Pi nodes — `pi03` (`100.65.202.98`, LAN `192.168.1.153`), `pi05` (`100.119.254.28`, LAN `.155`), and `pi10` (`100.68.167.38`, LAN `.160`); the other Pi nodes were offline. All three are Arch Linux ARM aarch64, with passwordless sudo and SSH key login as `infra` using `~/.ssh/id_ecdsa`. Each board's `infra_filter` nftables firewall drops LAN input except SSH, so the cluster uses Tailscale IPs; `--tailnet` was added to the script for this.
  - `scripts/pi-deploy.sh --identity ~/.ssh/id_ecdsa --tailnet --meta infra@100.65.202.98 infra@100.119.254.28 infra@100.68.167.38` installed the ARM64 binary and catalog under `~/foodienod`, installed and started the `foodienod-db-node` systemd service on all three (leader `pi03`, followers `pi05` and `pi10`), imported 8,771 dishes / 1,003 ingredients / 7,932 links through the leader (`seq 89`), and brought both followers to `seq 89`. All three APIs report `ok=true` with 8,771 / 1,003 / 7,932, `seq 89`; `/api/graph?limit=30` = 30 dishes / 170 ingredients / 276 links and `/api/search?q=paella&limit=3` = 3 results on each; CORS echoes `http://192.168.1.20:4173`. `--meta` set `index.html` to `http://100.65.202.98:7104,http://100.119.254.28:7104,http://100.68.167.38:7104` and bumped `sw.js` from v11 to v12. Script fixes from the real run: copy the binary to `foodienod-db.new` then `mv -f` (a running service holds the old file), `ssh -x` (no X11 warning), an `ip -4` address fallback (`hostname` is missing on the boards), and `--tailnet`.
  - Live checks (follow-up prompt “test that.”): headless Chrome loaded the page from the Pi APIs (30 dishes / 170 ingredients / 276 links; `paella` search returned 6 results; zero console errors). With the leader `pi03` stopped, both follower APIs still served reads and the browser fell over from `pi03` to follower `pi05` for graph, ingredients, and search; writes failed until the leader was started again. With follower `pi10` stopped, a put-dish and a delete-dish through the leader committed with 2 of 3 nodes (`seq 89 → 90 → 91`); after `pi10` started, it synced to `seq 91`. All three boards were rebooted and the service came back active on its own at `seq 91`. From this Mac, the LAN API addresses timed out (firewall drops them), so API access needs Tailscale or a firewall change.
- **Acceptance criteria:**
  - AC143. An ARM64 Linux binary builds on this Mac with `npm run db:build:pi` and is statically linked.
  - AC144. `scripts/pi-deploy.sh` deploys one or three boards with SSH key access: one node per board, catalog imported once through the leader, followers at the leader's sequence, and each read API answers the 30-dish graph and search.
  - AC145. With `--meta`, `index.html` lists the board API URLs in `foodienod-db-api` and the service-worker cache version increases.
- **Result:** Done. The ARM64 static binary built on this Mac, and `scripts/pi-deploy.sh` deployed the 3-node cluster (leader + 2 followers) to the three online Pi boards over Tailscale as user `infra`. All three nodes are active, enabled, healthy, and hold 8,771 dishes / 1,003 ingredients / 7,932 links (`seq 89` after deploy, `seq 91` after the test writes); each read API returns the 30-dish start graph and `paella` search; `index.html` points at the Pi API URLs and `sw.js` is v12. Live checks passed: browser page from the Pi APIs, follower failover when the leader is stopped (reads work, writes fail), 2-of-3 write quorum with one follower down, follower catch-up after restart, and auto-start after a reboot of all three boards. Not available without a firewall change: API access from a LAN device that is not on Tailscale. See T-028, D-045, D-046, A-065, A-066, and `doc/verification.md` sections 18 and 19.

## P-042 — Secure the database (TLS, token, audit log, rate limits)

- **Date:** 2026-12-26
- **Prompt (in order):**
  > there is no security around the database at all.
  > distribute the work and document the changes
- **Requirement taken from these prompts:**
  - R58. Put real security around the database: encrypt traffic with TLS, require a secret token for commands and writes, record security events in an audit log, and limit request rates. Distribute the security work and document all changes.
- **What changed:**
  - `database/src/tls.rs`: TLS for the TCP node port (7101) and the HTTP read API (7104) with rustls + ring. The deploy script makes one cluster CA and one node certificate per board (SAN: board IP, 127.0.0.1, localhost, Tailscale DNS name). Peers verify node certificates against the cluster CA (`--tls-ca`).
  - Token auth: every TCP request must carry the token when the node has `--token-file`; the compare is constant-time; a missing or wrong token returns `unauthorized` and writes an `auth_failed` audit line. Followers check the token before forwarding a write; replication and snapshot repair also carry the token.
  - `database/src/audit.rs`: append-only JSON-lines audit log (`--audit-log FILE`) with Unix timestamp: `write` (ok, op, seq, ops, replicas, peer), `auth_failed`, `rate_limited`, `snapshot_served`, `snapshot_installed`.
  - `database/src/rate.rs`: per-IP fixed window: HTTP read API 120 requests per 10 s → 429 Too Many Requests; TCP 300 per 10 s → rate-limit error; loopback peers are exempt; the first rejection per window writes one audit line.
  - The read API stays read-only public catalog data, so it uses TLS + CORS + rate limit but no token. `/api/health` reports `security: { tls, auth, audit }`.
  - `scripts/pi-deploy.sh`: generates `~/.foodienod/tls` (CA + node certs) and `~/.foodienod/token` (mode 600, outside the repository), copies the CA cert, node cert/key, and token to each board (`~/foodienod/tls`, `~/foodienod/token`), starts nodes with the TLS, token, and audit flags, checks HTTPS health/graph/search with the CA, sets `index.html` meta to `https://...` URLs, and bumps `sw.js` to v13. `npm run db:build:pi` and the script use `cargo zigbuild` because rustls builds the ring C/assembly code for ARM64.
  - Deployed on the three Pi boards: all three nodes at `seq 93`, 8,771 dishes / 1,003 ingredients / 7,932 links; HTTPS APIs verified with the CA; TCP without a token or with a wrong token rejected; plain TCP and plain HTTP refused; the audit log recorded auth failures, writes, and rate-limit hits; 180 rapid search requests gave 120 × 200 and 60 × 429; headless Chrome loaded the page from `https://100.65.202.98:7104` with the cluster certificate (30 dishes / 170 ingredients / 276 links, `paella` 6 results, zero console errors).
  - Work distribution: new board rows DB-10 (TLS), DB-11 (token, audit, rate limits), and OPS-07 (Pi deploy + page HTTPS) are Done in `doc/board-tasks.csv` and `doc/task-plan.md` step 64; DB-08 stays Backlog for the remaining hardening. No task board is connected (OPS-04 Blocked), so the rows are in the CSV and plan only.
- **Acceptance criteria:**
  - AC146. With TLS configured, a client that trusts the CA can use the TCP port and the HTTP API over HTTPS; a client without the CA, or a plain-TCP client, cannot.
  - AC147. With a token configured, every TCP command without the correct token fails with `unauthorized`; write, replication, forward, and snapshot sync work with it.
  - AC148. Writes, auth failures, snapshot transfers, and rate-limit hits appear as JSON lines in the audit log.
  - AC149. More than 120 HTTP requests per 10 s from one non-loopback IP get 429 and one `rate_limited` audit line; the limit resets after 10 s.
  - AC150. The deployed Pi cluster serves the page over HTTPS from `foodienod-db-api` (`https://` URLs), and the `sw.js` cache version is bumped.
- **Result:** Done. Rust tests 20/20 (new: TLS round trip with token auth, audit log, rate limiter, audit file test); `npm run check` 15/15. Local 3-node Mac cluster: HTTPS graph 30 / 170 / 276, follower read, write through a follower forwarded with TLS + token (`replicas 3`), delete at `seq 91`, audit log lines present. Pi cluster: leader `https://100.65.202.98:7104` and both followers return `security {tls:true, auth:true, audit:true}` and 30 / 170 / 276; no-token and wrong-token TCP requests return `unauthorized`; plain HTTP/TCP gets no HTTP response (TLS alert); writes `seq 92 → 93` with `replicas 3`; `audit.log` shows `snapshot_served`, `auth_failed`, `write`, and `rate_limited`; 180 rapid search requests = 120 × 200, 60 × 429, and the next request after the window was 200; browser check with the cluster certificate: meta HTTPS, API requests to `https://100.65.202.98:7104`, 30 dishes / 170 ingredients / 276 links, `paella` 6 results, zero console errors. Not checked: trusting the CA in this Mac's system keychain (needs an admin password; the page check used Chrome's SPKI allowlist for the cluster certificate), other devices, Tailscale `serve` HTTPS (not enabled on this tailnet). See T-029, D-047, D-048, A-067 to A-070, and `doc/verification.md` section 20.

## P-043 — Port the web UI to Effect and Effect UI

- **Date:** 2026-12-26
- **Prompts (in order):**
  > try to update the web ui to use effect-ts and effect-ui
  > plan and distribute the work to pi boards as always
- **Requirement taken from these prompts:**
  - R59. Move the web UI to Effect (effect-ts) and Effect UI, keep every existing feature, and plan and distribute the work with the usual task-plan and board CSV rows.
- **What changed:**
  - The whole browser UI is now one Effect UI component in TypeScript under `src/ui/`: `model.ts` (Schema `Model` and `Msg` tagged enum), `App.ts` (pure `update`, Commands for API loads, match fetch, search, clipboard, focus, panel drag, and a custom hash Subscription), `view.ts` and `sections.ts` (graph studio, Selected dishes window, picker, match panel, Community, Local offers, Share a recipe dialog), `derive.ts`, `data.ts`, and `api.ts`. `main.ts` mounts the component with `BrowserHost.mount` under `Layer.launch` and registers `sw.js`.
  - Seed data and pure rules stay in `src/data.js` and `src/logic.js`, so the 15 JS unit tests and the Lean model still cover them. The old `src/app.js` vanilla UI is removed.
  - Build: Vite + TypeScript (`vite.config.ts`, `tsconfig.json`, `npm run dev`, `npm run build` → `dist/`, `npm run preview`, `npm start` = build + preview on `127.0.0.1:4173`). A `closeBundle` step copies `assets/`, `manifest.webmanifest`, and `sw.js` into `dist/` so the page paths and `scripts/pi-deploy.sh` stay the same; `base: "./"` keeps relative URLs. `dist/` is gitignored.
  - `sw.js` is `foodienod-shell-v14`: it caches the page shell and assets only (the hashed bundle is cached at runtime on fetch). `scripts/pi-deploy.sh` prints the build + serve command.
  - Checked: `npm run check` passes (`tsc --noEmit` 0 errors, 15/15 JS tests); `vite build` builds about 325 kB JS (107 kB gzip) and 47 kB CSS; headless Chrome 159 shows zero console errors in every flow: Rust database 30 dishes / 170 ingredients / 276 links, picks and matching, Selected dishes window and details, drag and keyboard move, search, filter, zoom/Fit, Community tab and hash, feed post and support, Local offers filter/save, submit dialog, offline sample, and the HTTPS Pi API with the cluster CA. Screenshots reviewed for Studio, Community, Local offers, and the dialog.
  - Work distribution: new board rows UX-12 (Effect UI port), UX-13 (Vite build + service worker v14 + remove old UI), UX-14 (verify + document) are Done; OPS-08 (serve built `dist/` from a Pi board) is Backlog. `doc/task-plan.md` step 65 and `doc/board-tasks.csv` (64 rows) hold the rows. No task board is connected (OPS-04 Blocked), so the rows are in the CSV and plan only.
- **Acceptance criteria:**
  - AC151. The page is rendered by an Effect UI component (`effect/ui`) with a Schema model, pure update, and Commands for side effects; `src/app.js` is no longer loaded or present.
  - AC152. Every feature from UX-01 to UX-11 still works in the browser: graph studio, picks/matching, Selected dishes window (move, details), search, drag/keyboard node move, pan/zoom/Fit, Community, Local offers, Share a recipe dialog, offline fallback, and PWA registration, with zero console errors.
  - AC153. `npm run check` passes (`tsc --noEmit` and 15 JS tests) and `npm run build` writes `dist/index.html` with `./assets/`, `manifest.webmanifest`, `sw.js`, and the hashed bundle.
  - AC154. `npm start` serves the built UI at `http://127.0.0.1:4173/`; `sw.js` is v14 and caches shell + assets only.
  - AC155. The work is split into numbered steps and CSV board rows (UX-12 to UX-14 Done, OPS-08 Backlog) and documented in the records.
- **Result:** Done. `tsc --noEmit` 0 errors; `node --test` 15/15; `vite build` passes; headless Chrome flows pass with 0 console errors (local database, offline sample, Pi HTTPS APIs; interactions, drag, keyboard, dialog, feed, offers, search); screenshots reviewed for Studio, Community, Local offers, and Share a recipe dialog. Follow-up checks passed: panel arrow keys (+16, Shift +48), Escape and close button close the dialog (backdrop click does not, same as the old UI), clipboard copy succeeds with permission and the failure path resets after 1.8 s, phone 390 × 844 with touch (no horizontal overflow, chip tap → match, select → static window, details → 5 steps, touch node drag, tab tap), service-worker update from a seeded v13 cache and offline reload from cache, and a fresh-clone `npm ci` + `npm run check` + `npm run build`. Not checked: Firefox (not installed), Safari (`safaridriver` needs the admin password), Brave separately, a real phone, and serving `dist/` from a Pi (OPS-08). See T-030, D-049 to D-051, A-071 to A-074, and `doc/verification.md` section 21.

## P-044 — Follow-up browser checks and backdrop-click close

- **Date:** 2026-12-26
- **Prompts (in order):**
  > please check what was not checked
  > i want backdrop-click close added
  > yes commit the code and the docs
- **Requirement taken from these prompts:**
  - R60. Check the items left open after the Effect UI port, close the Share a recipe dialog on a click on the backdrop, and commit the code and documents when asked.
- **What changed:**
  - `src/ui/sections.ts`: the Share a recipe `<dialog>` has `.on("click", Msg.SubmitDialogClosed())`, and the form inside has a no-op click handler (`.on("click", () => undefined)`). Effect UI sends a click only to the innermost element with a handler for that event, so clicks inside the form stop at the form and clicks on the dialog itself (the backdrop) close it. Escape, the close button, and Cancel still close the dialog. This changes the point recorded in P-043 (the old UI did not close on a backdrop click).
  - Follow-up checks: panel arrow keys, Escape/Cancel/close button, clipboard copy (success and failure paths), phone 390 × 844 with touch, service-worker update from a seeded v13 cache, offline reload from cache, and a fresh-clone `npm ci` + `npm run check` + `npm run build`. Results are in `doc/verification.md` sections 21.3 and 21.5.
  - Work distribution: UX-15 (backdrop close + follow-up checks) Done in `doc/board-tasks.csv` (65 rows) and `doc/task-plan.md` step 66.
- **Acceptance criteria:**
  - AC156. A click on the backdrop of the Share a recipe dialog closes it; clicks on the heading, inputs, textarea, and empty parts of the form keep it open; Escape, Cancel, and the close button close it.
  - AC157. The items left open after P-043 are checked and recorded; the code and documents are committed when the user asks.
- **Result:** Done. Desktop: clicks on the heading, dish-name input, story textarea, and an empty part of the form kept the dialog open; backdrop clicks left (40, 500), right (1400, 120), and below (720, 985) closed it; Escape, Cancel, and the X button closed it. Phone 390 × 844: touch inside the form kept it open; touch on the backdrop at (4, 833) closed it. 0 console errors. `npm run check` passes (`tsc --noEmit` 0 errors, 15/15 JS tests) and `npm run build` passes. Not checked: Firefox (not installed), Safari (`safaridriver` needs the admin password), Brave separately, a real phone, and serving `dist/` from a Pi (OPS-08). See T-031, D-052, and `doc/verification.md` sections 21.3 to 21.5.

## P-045 — 3D dish models and ingredients as a 3D graph tab

- **Date:** 2026-12-27
- **Prompts (in order):**
  > i want to test out another idea of 3d models of dishes that are connected to their ingredients as a 3d graphs.  can you plan step by step and distribute the work? show this in another tab on the main page.
  > distribute the work to pi boards that are online.
- **Requirements taken from these prompts:**
  - R61. Test 3D models of dishes connected to their ingredients as a 3D graph.
  - R61a. Plan the work step by step and distribute it.
  - R61b. Show the 3D graph in another tab on the main page.
  - R61c. Distribute the work to the Pi boards that are online.
- **What changed:**
  - New **3D graph** tab in the main tab bar (`#studio`, `#3d`, `#community`, `#local`). It sits between Graph and Community, works with the URL hash, back/forward, reload, and tab arrow keys.
  - 3D scene: dishes are drawn as plate models (rim, inner well, shadow, food emoji) on an inner shell, and ingredients as spheres on an outer shell. Links from the current graph are drawn as depth-sorted 3D edges. The scene uses the same graph data as the Graph tab (database 30 dishes / 170 ingredients when online, built-in sample when offline).
  - Rendering: a small custom 3D projection in `src/logic.js` (`layoutSpatialGraph`, `projectSpatialNode`) and SVG in `src/ui/spatial.ts`. No WebGL or new package is added. Nodes scale with depth and are drawn far to near.
  - Controls: drag the scene to rotate (yaw and pitch); view pad buttons rotate left/right, tilt up/down, zoom in/out, and reset; arrow keys on a focused model rotate the scene, Enter/Space focus it.
  - Focus panel: select a dish model to focus its links and show its ingredients (amounts) and numbered steps; select an ingredient button or sphere to see the dishes that use it; select Clear focus or select the model again to return to the whole cloud.
  - State: `view3d {yaw, pitch, zoom}`, `drag3d`, and `spatialFocus` in the Effect UI model; messages `SpatialPointerDown`, `SpatialNodeActivated`, `SpatialNodeKey`, `RotateSpatial`, `ZoomSpatial`, `ResetSpatialView`. Styles are in `assets/sections.css`; `sw.js` moves to `foodienod-shell-v15`.
  - Work distribution: Phase 8 in `doc/task-plan.md` (steps 67–69) and board rows SPA-01 (3D helpers + tests), SPA-02 (3D tab UI + styles), SPA-03 (verification + records), all Done in `doc/board-tasks.csv` (68 data rows). No task board is connected (OPS-04 Blocked); the online Pi boards run only the database, so nothing was posted to them (A-076, same rule as A-073).
- **Acceptance criteria:**
  - AC158. The main page has a 3D graph tab (`#3d`) that shows dish models linked to ingredient models as a 3D graph.
  - AC159. The 3D scene rotates, tilts, zooms, and resets, and dish and ingredient models can be focused.
  - AC160. Selecting a dish model shows its ingredient list and recipe steps in the tab.
  - AC161. The pure 3D layout and projection helpers are covered by JS tests; `npm run check` and `npm run build` pass.
  - AC162. The step-by-step plan and board rows are recorded in the docs and CSV; the Pi board distribution is recorded truthfully.
- **Result:** Done for the test tab and records. `npm run check` passes (`tsc --noEmit` 0 errors, 17/17 JS tests) and `npm run build` passes. Headless Chrome on the built page at `#3d` (Pi HTTPS not trusted in that run, so the built-in sample shows): the 3D graph tab is active, the section has 11 dish models, 46 ingredient spheres, and 81 links, the source note reads “Database offline · showing built-in sample”, and the screenshot shows the tab, intro, legend, view pad, and the 3D cloud. Not checked: interactive drag, rotate buttons, node clicks, focus panel, and zoom in a browser; the database-backed 30 / 170 / 276 graph in the 3D tab; phone/touch layout; other browsers. See T-032, D-053, D-054, A-075, A-076, and `doc/verification.md` section 22.

## Coverage and gaps

| Area | In this prototype | Needed for the real online service |
| --- | --- | --- |
| Ingredient graph (browser UI) | Graph tab is the front page: full-width graph floating on a white page, loaded from the Rust database API with 30 start dishes (11 seed + 19 TheMealDB), 170 ingredients, and 276 links (force layout; offline fallback to 11 seed dishes). Users navigate from there to all 8,771 dishes through `/api/search` and all 1,003 ingredients through the picker and `/api/ingredients`; selecting any dish adds it to the graph and to the Selected dishes window (movable by its header, Show/Hide details inside the window), and highlights that dish and its ingredients in place while the rest dims (no zoom; selected dish nodes are movable). 2+ picks match across the full database through `/api/match` with also-needed lists and alternatives; drag nodes with pointer/touch or arrow keys, pan/zoom, + / − / Fit pad, Popular now highlight at display time. No recipe popup; the UI is server-rendered HTML with htmx 2.0.11 fragments from `server/index.js` and a small Vite-built bundle (P-046) | Make the feed, highlights, offers, votes, and submissions read and write the database; larger ingredient ontology, allergens, dietary rules, personalisation, clustering, live popularity |
| Graph database engine | Rust custom B-tree with graph keyspace: 8,771 dishes, 1,003 ingredients, 7,932 links, 5,447 steps, 221,227 search terms, 1,024 aliases; WAL + snapshots; 3-node replicated cluster with quorum 2 of 3; TLS, token auth, audit log, and rate limits on the Pi cluster (P-042) | Sharding for millions of rows, disk-backed pages, automatic failover, multi-zone deployment, load tests, per-user roles, CA key rotation |
| World catalog and pictures | 790 TheMealDB full recipes + 7,970 Wikidata dishes + 11 seed dishes; 4,873 dish picture URLs and 986 ingredient picture URLs | More connectors, dedupe, canonical dish ids, verified image copies and CDN, license register, exhaustive crawl policy |
| Database operations and distribution | `doc/database-guide.md`, cluster script, 9 DB board rows, phase plan; local cluster tested including node loss and recovery; Raspberry Pi path documented (section 6.11), LAN CORS enabled, ARM64 static binary (`npm run db:build:pi`) and `scripts/pi-deploy.sh`; 3-node Pi cluster deployed on `pi03` / `pi05` / `pi10` over Tailscale (8,771 / 1,003 / 7,932, seq 93 on each node; page meta lists the HTTPS Pi APIs; OPS-06 and OPS-07 Done); TLS with a cluster CA, TCP token auth, audit log, and HTTP/TCP rate limits (DB-10, DB-11 Done) | Board import (still blocked), monitoring, backup automation, restore drills, remaining DB-08 items (automatic failover, 3+ failure domains, load test, image CDN, CA key rotation) |
| Recipes and search | Recipe finder searches the database (8,771 dishes, scored full rows, up to 6 shown) plus local recipes, opens seed/TheMealDB recipes or no-recipe notes for Wikidata rows, and selects dishes into the Selected dishes window; local submissions still stay in `localStorage` | Server-backed recipes, picture uploads, versioning, moderation, review workflow — spec in `doc/recipe-submission-spec.md` |
| Community feed | Popular/New tabs, likes, chef backing, local tasting notes | Accounts, shared feed, comments, follows, reporting and moderation |
| Chef tools | Chef test posts, backs, chef highlights, recipe submission for all users | Verified chef profiles, authoring studio, structured feedback, scheduling for highlights |
| Local offers | Area filter, save, copy code, demo labels | Restaurant accounts, real offer rules, expiry, redemption, billing, anti-fraud |
| Web and mobile | Server-rendered htmx 2.0.11 UI (P-046) with a Vite-built browser bundle, PWA manifest, icons, service worker v19, the 3D graph tab (P-045), and the live car map on web, Android, and iOS (P-051) | HTTPS hosting, install testing on real devices, native packaging if needed |
| Proofs and tests | Lean model proofs (pure rules plus the car popup toggle and fade), 43 JS unit tests, 20 Rust unit tests, headless browser runs, Android emulator run, iOS UI test | Backend/API property proofs, CI, accessibility audit, broader browser matrix, formally verified graph layout and ranking |
| Accounts and safety | Database: TLS, TCP token, audit log, rate limits (P-042). Browser app: no user accounts | User accounts and roles, privacy policy, content rules, data deletion, legal review |
| User pictures and database submissions | Spec only (`doc/recipe-submission-spec.md`); browser prototype saves text recipes in `localStorage`; Rust database stores catalog metadata and picture URLs | Implement REC-01 to REC-04 and connect the Rust engine to the submission API and image pipeline |
| Delivery | GitHub repository at https://github.com/wpoosanguansit/foodienod | CI pipeline, hosting, monitoring |

## P-046 — Upgrade the web UI to htmx (server-rendered fragments)

- **Date:** 2026-12-27
- **Prompts (in order):**
  > can you upgrade to use htmx?
  > plan and distribute the work to online pi boards.
- **Requirements taken from these prompts:**
  - R62. Upgrade the web UI to use htmx.
  - R63. Plan the work step by step and distribute it to the online Pi boards.
- **What changed:**
  - Full rewrite of the browser UI from the Effect UI single-page app to server-rendered HTML with htmx 2.0.11 fragments. The user chose the full rewrite when asked to pick the scope.
  - New Node HTTP server `server/index.js`: serves the page shell and static files, keeps per-browser session state (cookie `foodienod_sid`, memory only), and handles `/htmx/` actions: pick, custom-ingredient, pairing, graph-node, spatial-node, dish-toggle, dish-details, clear-dishes, search-submit, search-suggestion, search-close, feed-tab, support, post, area, offer-save, copy-result, copy-reset, submit-open, submit-close, submit-recipe, hydrate, stage. Live fragments: `GET /htmx/search` (outer swap of `#search-results`) and `GET /htmx/picker` (outer swap of `#ingredient-picker`).
  - `server/render.js` renders all sections, the 2D graph SVG, the Selected dishes window, the submit dialog, and the 3D scene data. `src/state.js` holds the data helpers, derived view data, and transitions (tested). `src/client/main.js` is the small browser bundle: htmx config (sync unsent form text, stage size, focus), tabs/hash, 2D graph pan/zoom and node drags, 3D rendering/rotation/free drag, Selected dishes window drag, dialog open/close, copy code, keyboard shortcuts, and focus restoration.
  - `server/api.js` reads the Rust database from Node (graph, ingredients, match, search) with board failover: the three HTTPS Pi APIs first with the cluster CA from `~/.foodienod/tls/ca.crt` (`FOODIENOD_CA_FILE` overrides), then loopback `127.0.0.1:7104–7106`, then the built-in sample.
  - The four `localStorage` keys are still written and are restored into a new session by `POST /htmx/hydrate` when they hold data.
  - Removed `src/ui/*` (Effect UI TypeScript), `tsconfig.json`, and the `effect`, `typescript`, and `@types/node` dependencies; added dependency `htmx.org` 2.0.11. Scripts: `npm start` / `npm run dev` (Vite build, then `node server/index.js`), `npm run preview` (server only), `npm run build` (Vite), `npm run check` (`node --test tests/logic.test.js tests/state.test.js`, 28 tests). `sw.js` moves to `foodienod-shell-v18`.
  - Work distribution: Phase 9 in `doc/task-plan.md` (steps 70–73) and CSV rows HTM-01 (server + fragments + state), HTM-02 (client bundle + cleanup), HTM-03 (verification + records + distribution), all Done in `doc/board-tasks.csv` (71 data rows). The online Pi boards (`pi03`, `pi05`, `pi10`) run only the database cluster and no task board is connected (OPS-04 Blocked), so nothing was posted to them (A-078, same rule as A-073 and A-076).
- **Acceptance criteria:**
  - AC163. The page HTML is rendered by the server and interactions use htmx requests and fragments; htmx is the only new dependency.
  - AC164. Graph, 3D graph, Community, Local offers, search, picker, match, Selected dishes window, recipe submit dialog, and copy code work on the htmx version at desktop and phone widths.
  - AC165. `npm run check` (28/28) and `npm run build` pass.
  - AC166. The plan steps and board rows are recorded; the Pi board distribution is recorded truthfully.
- **Result:** Done. `npm run check` passes 28/28 JS tests; `npm run build` passes (86.72 kB JS, 26.14 kB gzip). Headless Chrome checked the built page with the Pi HTTPS database graph (30 dishes / 170 ingredients / 276 links) and the offline sample (11 / 46 / 80): real-mouse picks, live search results, picker filter, best match, dish selection window + details, 2D node drag, 3D rotate/drag/dish click/ingredient focus, feed support, tasting note, recipe submit, offer filter/save, copy code + reset, dialog open/focus/close, reload restore from `localStorage`, and mobile 390 × 844 with no horizontal overflow. Zero console errors. Not checked: Firefox, Safari, a real phone, a task-board post (none connected), and serving the page from a Pi (OPS-08). See T-033, D-055, D-056, A-077, A-078, and `doc/verification.md` section 23.

## P-047 — Spread out and present the 3D graph

- **Date:** 2026-12-27
- **Prompt:**
  > make the 3d graph spread out and present to look at
- **Requirement:** R64. Make the 3D graph tab wider-spread and easier to look at.
- **What changed:**
  - `layoutSpatialGraph`: dish shell radius 62 → 96 (plate model radius 22 → 19) and ingredient shell radius 112 → 132 (sphere radius 11 → 7.5), so dish models spread over most of the stage instead of the center and less bubble pile-up happens.
  - `projectSpatialNode`: camera distance 560 → 440 for stronger near/far size difference; `projectSpatialScene`: node size cap 1.35 → 1.12 so fitted nodes stay apart.
  - `guessDishEmoji` in `src/logic.js`: database dishes without a picture icon get a food emoji from name keywords (pasta, stew, tart, salmon, kapsalon, etc.) instead of the generic plate icon. Used by `mergeDatabaseDish` and `currentGraph`.
  - `src/client/main.js` 3D drawing: smaller plate and sphere shapes, depth opacity (far nodes, labels, and edges fade), dish labels alternate above/below to reduce overlap; mobile (≤760 px) hides dish labels except the active/selected ones.
  - `assets/sections.css`: soft radial backdrop behind the 3D scene, lighter sphere and edge colors, depth opacity variables.
  - Work record: step 74 in `doc/task-plan.md`, CSV row SPA-04 (Done, 72 data rows), T-034, D-057, verification section 24.
- **Acceptance criteria:**
  - AC167. Dish models spread across most of the 3D view, with fewer node and label overlaps than before.
  - AC168. The 3D scene has depth cues and a clean backdrop; database dishes show food emojis when no icon is stored.
  - AC169. `npm run check` and `npm run build` pass; existing 3D interactions still work; mobile view stays clean and inside the screen.
- **Result:** Done. Desktop 1440 × 1100: dish bounds grew from 634 × 382 px to 881 × 515 px, average dish width 135 → 107 px, node overlaps 271 → 124, dish–dish overlaps 28 → 10, dish–ingredient overlaps 90 → 58, label–label overlaps 3 → 1, label–shape hits 71 → 44. Mobile 390 × 844: labels hidden until a dish or ingredient is active (0 visible label overlaps). `npm run check` 28/28, `npm run build` passes (main-DxT6ZNkv.js, 87.14 kB / 26.32 kB gzip), full headless Chrome flow check passed with 0 console errors. Screenshots reviewed: default 3D desktop and mobile. Not checked: Firefox, Safari, a real phone, touch rotation.

## P-048 — Hover summary card for graph nodes

- **Date:** 2026-12-27
- **Prompt:**
  > when we hover over a node in the graph, it should somehow shows a neat summary of the node. it might zoom in to show the name clearly or show popup the detail of the node without select it first.
- **Requirement:** R65. Show a neat summary of a node on hover, before selecting it.
- **What changed:**
  - Server: `nodeSummaries(m)` in `server/render.js` builds a summary for every node in the current graph (2D and 3D) and embeds it as JSON (`#node-summaries`) inside the app fragment. Dish summaries show emoji, name, place (cuisine/country, de-duplicated), time/difficulty, ingredient and step counts, and a short description. Ingredient summaries show name, “Used by N dishes in this view”, up to three dish names plus “+N more”, and the catalog description when present.
  - Client: `src/client/main.js` shows one floating card (`#node-tip`) anchored above the hovered `.gnode` or `.spatial-node`, flipping below when there is no room and clamping to the viewport. It works on mouse hover in both the Graph and 3D graph tabs and on keyboard focus. It hides on pointer leave, pointer down, drag, scroll, tab change, swap, and resize. Touch does not trigger it, so a tap still selects as before. Nothing is selected by hovering.
  - `assets/sections.css`: `.node-tip` card styles (cream card, emoji badge, kind label, title, meta, description, hint line) and a small-screen size.
  - Tests: `tests/state.test.js` checks the embedded JSON and the dish/ingredient summary content (29 tests total).
  - Work record: step 75 in `doc/task-plan.md`, CSV row UX-16 (Done, 73 data rows), T-035, D-058, verification section 25.
- **Acceptance criteria:**
  - AC170. Hovering a dish or ingredient node shows its name and a short summary without selecting it.
  - AC171. The card follows the node, stays inside the screen, and hides when the pointer leaves or a drag/scroll/swap starts.
  - AC172. Keyboard focus shows the same card; existing click, drag, and touch behavior is unchanged; `npm run check` and `npm run build` pass.
- **Result:** Done. 29/29 tests pass; build passes (`main-Cs7euYWB.js`, 89.89 kB / 27.06 kB gzip). Headless Chrome with real mouse moves on the Pi database graph: dish hover showed “Margherita Pizza · DISH · Italian · Italy · 30 min · Easy · 6 ingredients · 5 steps” plus description and “Click to select this dish”; moving away hid it; selection stayed hidden; ingredient hover showed “Tomato · Used by 7 dishes in this view” with dish names; 3D dish and ingredient hovers showed their summaries; keyboard focus on Miso Ramen showed its card; 0 console errors. Screenshots reviewed: `/tmp/tip-dish.png`, `/tmp/tip-3d.png` (tooltip visible on both). Not checked: Firefox, Safari, a real phone, touch devices (no hover event).

## P-049 — Make hover and magnification work on the 3D graph

- **Date:** 2026-12-27
- **Prompt:**
  > i still don't see hover and maginifying on the 3d graph at all. please distribute the work, get it done and commit
- **Requirements taken from these prompts:**
  - R66. Make hover and magnification work clearly on the 3D graph.
  - R67. Distribute the work and commit the changes.
- **What changed:**
  - 3D hover magnify: every 3D node now has a label and an inner `.spatial-shape` group. On mouse hover (or keyboard focus) the node grows to 1.5× around its center, gets a stronger outline, is moved to the front of the node draw order, and its label moves to the front, grows to 14 px bold, and is pushed slightly away from the enlarged model. Ingredient labels stay hidden until the node is active, selected, or hovered. Hover during a drag is ignored.
  - The hover summary card from P-048 works with the magnified node; both are driven by `pointerover`/`pointerout`/`focusin`/`focusout` in `src/client/main.js`.
  - Why the user saw nothing: an open tab keeps the old bundle until it is reloaded, and the earlier pass had only the summary card, not a zoom effect. `GET /` sends `Cache-Control: no-store`, so a normal reload gets the current page (`main-C5d4qE4w.js`). The service worker is network-first.
  - Work distribution: Phase 9 steps 76–77 and CSV rows SPA-05 (3D hover magnify) and SPA-06 (verification, records, commit), both Done; CSV now has 75 data rows. No task board is connected (OPS-04 Blocked); work is recorded in the plan and CSV only (A-078).
  - Commit: all pending work from P-046 to P-049 is committed.
- **Acceptance criteria:**
  - AC173. Hovering a dish or ingredient in the 3D graph visibly enlarges it, brings it to the front with its name label on top, and shows the summary card without selecting it.
  - AC174. Leaving, dragging, scrolling, or switching tabs clears the hover state.
  - AC175. `npm run check` and `npm run build` pass; the full browser flow check passes with 0 console errors.
- **Result:** Done. Headless Chrome with real mouse moves on the Pi database graph: hovering Shakshuka gave `matrix(1.5, 0, 0, 1.5, 0, 0)` on the plate, the node and its 14 px “Shakshuka” label last in draw order, and the summary card visible; hovering Sugar gave the same growth with its label and card; moving away cleared everything; hovering then dragging moved the node and left no hover state; 0 console errors. 29/29 tests pass; build passes (91.29 kB / 27.35 kB gzip); full htmx flow check passes. Screenshots reviewed: `/tmp/mag-dish.png`, `/tmp/mag-ing.png`. Not checked: Firefox, Safari, a real phone.

## P-050 — Restore node selection and make double-click select a node

- **Date:** 2026-12-27
- **Prompt:**
  > the graph loses the selecting node function now. restore that.
  >
  > make double click to select the node
- **Requirements taken from these prompts:**
  - R68. Restore selecting graph nodes in the Graph tab and the 3D graph tab.
  - R69. A double-click on a node selects it; a single click does not change the selection.
- **What changed:**
  - Root cause of the missing 3D selection: hover magnify moves the hovered node to the front of its SVG group. During a pointer press, `focusin` re-ran that move, so the browser cancelled the `click` on the node. `markSpatialHover` now skips the reorder when focus comes from a pointer press; keyboard focus still raises the node.
  - Node selection now uses a `dblclick` handler for `.gnode` and `.spatial-node` in `src/client/main.js`. Single click only focuses or hovers. Enter/Space on a focused node stays as a keyboard shortcut. A drag still does not select.
  - Hover hints (`nodeSummaries`), graph and 3D help text, and node ARIA labels now say double-click.
- **Acceptance criteria:**
  - AC176. A single click on a node selects nothing.
  - AC177. A double-click on a 2D or 3D dish node selects or removes it; a double-click on an ingredient adds a pick in the Graph tab and focuses it in the 3D graph.
  - AC178. Drag, hover magnify, and keyboard selection still work; `npm run check` and `npm run build` pass.
- **Result:** Done. Headless Chrome with real mouse input: single click on a 2D dish or a 3D dish changed nothing; double-click on a 2D dish (`avocado-toast`) selected it; double-click on a 2D ingredient (`pasta`) added a pick; double-click on a 3D dish (`themealdb-52774`) selected it; double-click on an unobstructed 3D ingredient (`mozzarella ball`) focused it; 3D hover still gave `matrix(1.5, 0, 0, 1.5, 0, 0)`; dragging a 3D node did not change the selection; Enter on a focused 3D dish toggled it; 0 console errors. 29/29 tests pass; build passes (`main-CrtmukHD.js`, 91.38 kB / 27.37 kB gzip). Not checked: Firefox, Safari, a real phone or touch double-tap.

## P-051 — Live car map component (web and mobile)

- **Date:** 2026-12-27
- **Prompt:**
  > create another folder structure in Foodienod - components/map
  >
  > now plan and execute the plan by distributing the work to the pi boards, build an industrial strenght map component for web and mobile phones.  for the web use effect-ts and htmx and for mobile apps use the functional libraries arrow-kt and bow. the map components have to use the free maplibre and the other library we use in zerok project
  >
  > the map should be able to show 1000 of active cars on the road that show their movements.
- **Requirements taken from these prompts:**
  - R70. Add a `components/map` folder structure to Foodienod.
  - R71. Plan the work and execute it by distributing work to the online Pi boards (`pi03`, `pi05`, `pi10`).
  - R72. Build a live map component for web with Effect-TS, htmx, MapLibre GL JS, and OpenFreeMap (the free style/tile provider used in ZeroK).
  - R73. Build mobile map components with Arrow-KT (Android) and Bow (iOS), MapLibre, and OpenFreeMap.
  - R74. Show 1,000 active cars on roads with visible movement.
- **Plan:** `doc/map-plan.md`; shared contract in `components/map/shared/` (contract, 91-road San Francisco network, simulation rules).
- **Acceptance criteria:**
  - AC176. Web map tab shows OpenFreeMap tiles with MapLibre and 1,000 moving car markers.
  - AC177. Web simulation uses Effect-TS; controls are htmx-driven; pause/resume, speed scaling, select, and follow work.
  - AC178. Android component compiles and Arrow-KT unit tests pass.
  - AC179. iOS core compiles and Bow tests pass.
  - AC180. Updates are capped at 20 Hz, hidden views pause, and cleanup releases resources.
  - AC181. `npm run check` and `npm run build` pass and records are updated.
- **Result:** Done. pi03 supplied the web component and `#map` tab (branch `map/pi03-web`), pi10 supplied the iOS package (branch `map/pi10-ios`), and the Mac integrated both and built the Android component after pi05 became unreachable over SSH. Web: 40/40 JS tests and Vite build pass; headless Chrome shows OpenFreeMap tiles, 1,000 car markers, moving positions at 20 Hz, pause/resume, speed scaling, car selection and follow, with 0 console errors. Android: `:map:testDebugUnitTest` 7/7 and `map-debug.aar` built. iOS: 12/12 tests and the full package (core + MapLibre UI) build on the iOS Simulator. Shared road network: 67 roads, 646 points, 163 km, clipped away from the bay. See verification section 28.

## P-052 — Graph flicker on node selection (double-click)

- **Date:** 2026-12-27
- **Prompt:**
  > when i double click there is a big flicker across the graph.  why?
  >
  > the graph still flicker real bad when node is selected
- **Requirements taken from these prompts:**
  - R75. Selecting a node must not blank, jump, or flicker the Graph or 3D graph.
  - R76. Hover magnify, the hover card, and 2D pan/zoom must stay in place across the selection swap.
- **What changed:**
  - Cause: every node toggle returns the whole app fragment and swaps `#app` innerHTML. The 3D stage is empty in the server HTML and was drawn in `initView()` on `htmx:afterSettle`, after the browser could paint, so the 3D graph went blank then appeared. The 2D graph was painted at its default view before `applyGraphView()` and `applyGraphMoves()` ran, so it jumped.
  - Fix in `src/client/main.js`: `initView()` now runs on `htmx:afterSwap`, synchronously before the next paint. `htmx:beforeSwap` records the node under the pointer or focus, and `initView()` restores its focus, hover magnify, and summary card after the swap. The ResizeObserver now redraws the 3D stage only when its size really changes, not on its first report. `pointerdown` no longer clears the 3D hover (it clears when a drag starts), so the node no longer shrinks for a frame on press.
  - Pan/zoom is kept when the layout key changes (`initView()` no longer resets `client.view`). `applySection` calls `fitGraphStage()` when the Graph tab is shown, so switching from the 3D tab matches the stage size before the next selection instead of re-laying out during it.
- **Acceptance criteria:**
  - AC182. A double-click on a 2D or 3D node keeps the graph drawn in every frame; the 3D stage is never empty and the hovered node keeps its 1.5× magnify and hover card.
  - AC183. 2D pan/zoom stays the same during and after the selection swap.
  - AC184. Selection still works; `npm run check` and `npm run build` pass.
- **Result:** Done. Headless Chrome with real mouse input, 200 nodes / 276 edges: 3D double-click on `themealdb-52774` gave 52 sampled frames with 0 blank, 0 lost hover, 0 lost magnify, selection applied, hover card visible; 2D double-click on `avocado-toast` with zoom 1.488 and pan kept the view transform in all 51 sampled frames, selection applied; 3D tab to Graph tab switch now sends the stage size on load and the view stays after double-click; 0 console errors. `npm run check` 40/40 pass; `npm run build` passes (`main-urLGHwCE.js`, 1,242.05 kB / 328.27 kB gzip, larger because the live car map with MapLibre is now in the bundle).

## P-053 — Double-click selection broken after a rebuild

- **Date:** 2026-12-27
- **Prompt:**
  > it is broken.  now we can't double click to select
- **Requirements taken from this prompt:**
  - R77. A double-click on a 2D or 3D node selects it in the running app.
  - R78. After `npm run build` creates a new bundle, the next page load must load the new client script, not a deleted file.
- **What changed:**
  - Root cause found: `clientEntry()` in `server/index.js` cached the Vite manifest entry in `clientEntryPromise` for the whole life of the server. A rebuild (the live car map work) changed the hashed bundle name and deleted the old file, so the server kept serving HTML that asked for the old script (`GET /assets/main-….js` returned 404). No client script ran, so double-click, hover, tabs, and the 3D view did nothing. `clientEntry()` now reads `dist/.vite/manifest.json` on each page load and keeps the last known entry only if the manifest cannot be read.
  - Node selection no longer uses the browser `dblclick` event. `selectNodeOnClick()` pairs two `click` events on the same node (same kind and id, same tab, within 500 ms). The browser drops `dblclick` when the node is raised or replaced between the clicks, or when the pointer drifts a little. A drag clears the pending click (`client.lastNodeClick`), so a drag still cannot select. The 3D node drag threshold is now 5 px (same as 2D) so small hand jitter during a double-click is not a drag.
  - Keyboard focus on 3D nodes: raising a focused SVG node moves it in the DOM and drops focus, so Enter and the arrow keys stopped working. `markSpatialHover` now marks the move (`client.raising`), `focusout` ignores that brief blur, and `focusin` restores focus once in a microtask.
- **Acceptance criteria:**
  - AC185. After a rebuild, `GET /` names the current bundle and the script loads with status 200.
  - AC186. Two clicks on the same 2D or 3D node select it, with or without the browser `dblclick` event.
  - AC187. A drag followed by a single click does not select; Enter on a focused 2D or 3D node still toggles the selection.
  - AC188. No flicker regression; `npm run check` and `npm run build` pass.
- **Result:** Done. `clientEntry()` now follows a manifest change at once (checked by renaming the manifest entry: `/` switched to the new name, status 200, then back). Headless Chrome with real mouse input: 2D and 3D both select on two plain clicks (`clickCount` 1, no browser `dblclick`) and on a normal double-click; drag + single click selects nothing; Enter on a focused node selects in both tabs; 0 console errors. Flicker frame check still gives 0 blank frames, 0 lost hover, 0 changed view frames. `npm run check` 40/40 pass; `npm run build` passes.

## P-054 — Bring the docs up to date with the 3D graph and push

- **Date:** 2026-12-27
- **Prompt:**
  > please update the docs to be current on the 3d graph and push it
- **Requirement taken from this prompt:**
  - R79. The docs describe the 3D graph tab as it works now, and the update is pushed to GitHub.
- **What changed:**
  - Root `README.md` and `doc/README.md` now describe the current 3D graph: hover magnify (1.5×, bold 14 px label, summary card), single click only focuses or hovers, double-click selects a dish or focuses an ingredient (two clicks on the same node within 500 ms), free model drag with a 5 px threshold, view pad and arrow-key rotation, Enter/Space, and the pre-paint swap that keeps the hovered node so the view does not flash. Tracking lists P-045 and P-047 to P-053, SPA-01 to SPA-10.
  - Index lines and counts are current: P-001 to P-054, R1–R79, T-001 to T-041, A-001 to A-080, D-001 to D-064, 85 CSV rows, 40/40 JS tests, and the htmx server-rendered UI instead of the removed Effect UI. The P-046 status no longer says 29 tests, and `doc/README.md` has one current 3D graph status line.
  - D-060 points to D-063 for the click-pair change; D-064 records this docs baseline; A-075 no longer says Effect UI.
  - No code changed.
- **Acceptance criteria:**
  - AC189. Root `README.md` and `doc/README.md` describe the 3D graph controls, hover magnify and card, double-click selection, and the no-flash swap as built.
  - AC190. Index limits, test counts, CSV row count, and assumption/decision ranges match the current files.
  - AC191. The docs commit is pushed to `origin/main`.
- **Result:** Done. The docs were updated and checked against the 3D code in `src/client/main.js`, `server/render.js`, and `src/state.js`. `npm run check` 40/40 pass (no code changed). The commit was pushed to `origin/main`. See T-041, D-064, and `doc/verification.md` section 31.

## P-055 — Current screenshots and the 3D graph shown in the docs

- **Date:** 2026-12-27
- **Prompts (in order):**
  > Recipe finder searching the Rust database
  >
  > Selected dishes window with recipe details over the graph broken
  >
  > and the 3d graph is not described and shown in the doc
- **Requirements taken from these prompts:**
  - R80. The docs show current screenshots for the recipe finder and the Selected dishes window, and describe and show the 3D graph.
- **Cause:** the three README screenshots (`graph-database.jpg`, `search-database.jpg`, `graph-selected-details.jpg`) were captured before the htmx rewrite: they show the old tab bar, old hero, and old recipe popup, not the current app. `doc/screenshots/` had no 3D graph screenshot, so the 3D graph was described in text but not shown.
- **What changed:**
  - Fresh 1440 × 1000 screenshots from the running app replace `graph-database.jpg`, `search-database.jpg`, and `graph-selected-details.jpg`. The recipe finder shows 6 results from the Rust database for “paella”; the Selected dishes window shows Paella with its ingredients and method over the dimmed graph.
  - New `doc/screenshots/3d-graph.jpg` (whole cloud) and `doc/screenshots/3d-graph-hover.jpg` (hover magnify and summary card), plus a “3D graph tab” section with both images and the controls in `README.md`; `doc/README.md` points to them.
  - The flows were checked live before capture in headless Chrome: search returned database results, selecting opened Selected dishes (count 1), Show details showed the recipe and 10 steps, the 3D tab drew 211 nodes, and hover magnify and the card worked, with 0 console errors.
- **Acceptance criteria:**
  - AC192. The README recipe finder and Selected dishes screenshots show the current UI.
  - AC193. The 3D graph is shown with at least one current screenshot and described in `README.md`, and referenced in `doc/README.md`.
  - AC194. The recipe finder, Selected dishes details, and 3D graph flows pass in headless Chrome with 0 console errors; docs are committed and pushed.
- **Result:** Done. Headless Chrome 1440 × 1000 on `http://127.0.0.1:4173/`: source note “Rust database · 30 dishes and 170 ingredients shown · search all 8,771 dishes and 1,003 ingredients”; “paella” returned 6 results (Paella `themealdb-53151`, paella, Roast fennel and aubergine paella, Arroz al horno, Arroz con gambas y calamar, Spanish seafood rice); selecting the first result opened Selected dishes (count 1, title Paella); Show details showed its ingredients and 10 method steps; the 3D tab drew 211 nodes and hover magnify on Pad See Ew showed 1 hovered node and the summary card; 0 console errors and 0 failed requests. Screenshots reviewed and copied to `doc/screenshots/`. `npm run check` 40/40 pass (no code changed). Committed and pushed to `origin/main`. See T-042, D-065, and `doc/verification.md` section 32.

## P-056 — README screenshot files reported broken

- **Date:** 2026-12-27
- **Prompt:**
  > ngredient studio graph loaded from the Rust database
  >
  > Recipe finder searching the Rust database are broken
- **Requirements taken from this prompt:**
  - R81. The README screenshots display reliably on GitHub, and the two flows they show still work in the running app.
- **Checks:**
  - Running app (headless Chrome 1440 × 1000, `http://127.0.0.1:4173/`): Graph tab loaded 200 nodes and 276 edges from the Rust database with source note “Rust database · 30 dishes and 170 ingredients shown · search all 8,771 dishes and 1,003 ingredients”. Search “paella” returned 6 results; selecting Paella opened Selected dishes (count 1) and highlighted 1 dish node and 14 edges. 0 console errors and 0 failed requests.
  - GitHub: the README images are valid JPEG 1440 × 1000 files (200, image/jpeg). Repeated raw downloads returned intermittent 503 “Backend.max_conn reached” from `raw.githubusercontent.com`; the GitHub page then shows broken images for a random subset of the five screenshots.
- **What changed:**
  - Re-encoded the five README screenshots (`graph-database.jpg`, `search-database.jpg`, `graph-selected-details.jpg`, `3d-graph.jpg`, `3d-graph-hover.jpg`) at 1440 × 1000, quality 70, stripped metadata and progressive JPEG: about 270 kB → 110–167 kB each. Content and dimensions are unchanged.
  - README image links now use the jsDelivr GitHub CDN (`https://cdn.jsdelivr.net/gh/wpoosanguansit/foodienod@main/doc/screenshots/...`), because `raw.githubusercontent.com` returned intermittent 503 errors. jsDelivr returned 200 image/jpeg for all five files on repeated requests.
- **Acceptance criteria:**
  - AC195. The five README screenshots are smaller valid JPEG files with unchanged dimensions and content, and they display on GitHub.
  - AC196. The Graph tab and recipe finder work against the Rust database with 0 console errors.
- **Result:** Done. Re-encoded and checked the images by viewing them. Verified the live Graph tab and recipe finder flows in headless Chrome (0 console errors, 0 failed requests). The README images load on GitHub after the push. No code changed.

## P-057 — Car popup toggles on a second click

- **Date:** 2026-12-27
- **Prompts (in order):**
  > click again to close the popup or it just fade away gradually
  >
  > it should popup immdidately when click and fade out gradually.  or  disappear when click again or popup another when click on other cars.
- **Requirements taken from these prompts:**
  - R82. Tapping a car shows its driver popup at once. The popup follows the car and fades out gradually as the car nears the map edge. Tapping the selected car again closes the popup. Tapping another car shows that car's popup.
- **What changed:**
  - Web (`components/map/web/map-view.ts`): a `popupOpen` flag; clicking the selected car again closes the popup; a new car selection opens it. `#map-canvas` exposes `data-map-popup` = `open` or `closed` for checks.
  - Android (`CarMapController.kt`, `CarMap.kt`): `isPopupOpen`, `tapNearest()` closes the popup when the tapped car is the selected car, otherwise selects the new car and opens its popup. The popup has content description `Driver popup`.
  - iOS (`FoodienodMapController.swift`, `FoodienodMapRepresentable.swift`, `FoodienodMapView.swift`): `isPopupOpen`; `selectNearest` closes the popup when the tapped car is selected, otherwise selects the new car and opens its popup. The selected-car label exposes the popup state as its accessibility value for the UI test.
- **Acceptance criteria:**
  - AC197. A click or tap on a car shows the popup immediately, and it still follows the car and fades gradually at the map edge.
  - AC198. Clicking or tapping the selected car again closes the popup; clicking or tapping another car shows that car's popup.
  - AC199. Web checks and builds, Android tests and build, and iOS package/UI tests pass; docs are committed and pushed.
- **Result:** Done. Chrome and Brave headless checks: clicking a car opened its popup (`popup: open`, 1 popup), clicking the same car again closed it (`popup: closed`, 0 popups), clicking again opened it again; 0 console errors. Android emulator: initial popup nodes 1; tap selected `car-0434` and popup nodes 1; same tap again gave popup nodes 0 with `car-0434` still selected; a third tap opened a popup for the nearest car `car-0736`. iOS UI test tapped a car (`car-0340`), tapped again at the same point, got the popup state `popup closed`, and passed 1/1 (12.2 s); screenshots `driver-popup` and `driver-popup-closed` attached. `npm run check` 43/43 pass, `npm run build` passes, Android `:map:testDebugUnitTest` and `:sample:assembleDebug` pass, iOS `static-check.mjs` passes. See T-044, D-067, and `doc/verification.md` section 35.

## P-058 — Popup fades out in 5 seconds without another click

- **Date:** 2026-12-27
- **Prompt:**
  > should fade out in 5 secs if nothing else is click
- **Requirement taken from this prompt:**
  - R83. After a car popup opens, it fades out linearly to opacity 0 over 5 seconds if no car is clicked again. Clicking another car or the same car again before the fade ends resets the 5-second timer and shows the popup again. After the popup fades out, clicking the car opens it again.
- **What changed:**
  - Web (`map-view.ts`): `popupOpenedAt` + `popupAutoAlpha()` (5 s linear fade); opacity is `min(edgeAlpha, autoAlpha)`. A `requestAnimationFrame` ticker keeps the fade smooth while the simulation is paused; when the timer ends, the popup is marked closed and removed.
  - Android (`CarMapController.kt`, `CarMap.kt`): `popupOpenedAtMs`, `popupAutoAlpha` (5 s), and `isPopupVisible`; the existing 50 ms projection loop applies `min(edgeAlpha, autoAlpha)` and updates a Compose state for the auto alpha so the popup is removed when it reaches 0, even if edge fade already made it transparent.
  - iOS (`FoodienodMapController.swift`, `FoodienodMapRepresentable.swift`): `popupOpenedAt`, `popupAutoAlpha` (5 s), `refreshPopupState()`, and `isPopupVisible`. A 20 Hz `Timer` in the coordinator refreshes the popup alpha and closes it after the fade, even while the simulation is paused.
  - Behavior is the same on web, Android, and iOS: tap another car opens its popup with a fresh 5 s fade; tap the selected car during the fade closes it at once; tap the selected car after it fades opens it again; the popup still follows the car and uses the edge fade as well.
- **Acceptance criteria:**
  - AC200. An opened popup fades linearly to 0 over about 5 seconds when no car is clicked, on web, Android, and iOS.
  - AC201. Clicking another car or the same car before the fade ends restarts the full popup; clicking the selected car again closes it immediately; after the fade, clicking the car opens it again.
  - AC202. Web checks and builds, Android tests and build, and iOS package/UI tests pass; docs are committed and pushed.
- **Result:** Done. Chrome and Brave (simulation paused): popup opacity 0.976/0.984 at open, 0.779/0.775 after 1 s, 0.374/0.375 after 3 s, closed with 0 popups by 6 s; clicking the same car during the fade closed it at once; reopening gave 0.977/0.982, 0.476/0.477 at 2.5 s, closed by 6 s; clicking the faded car opened it again at 0.981/0.982; 0 console errors. Android emulator: initial popup node present, gone after about 7 s idle; tap on the map center selected `car-0268` with a popup node present at about 2 s and gone by about 6 s with `car-0268` still selected; a new tap opened a popup for `car-0174` and the next tap closed it while keeping `car-0174`. iOS UI test passed 1/1 (18.9 s): popup shown for `car-0340`, second tap closed it, reopened popup closed itself after 6 s idle with `car-0340` still selected; screenshots `driver-popup`, `driver-popup-closed`, `driver-popup-auto-faded` reviewed. `npm run check` 43/43 pass, `npm run build` passes, Android `:map:testDebugUnitTest` and `:sample:assembleDebug` pass, iOS `static-check.mjs` passes. See T-045, D-068, and `doc/verification.md` section 36.

## P-059 — Prove the current state in Lean and documentation

- **Date:** 2026-12-27
- **Prompt:**
  > please prove that everything is correct so far in both lean and documentation
- **Requirement taken from this prompt:**
  - R84. All checks pass (JS tests, Lean proofs, Rust tests), and the documentation counts and numbering match the files.
  - R85. The Lean proofs cover the car popup toggle and 5-second fade rules (P-057, P-058) as well as the existing pure selection, search, and toggle rules.
- **What changed:**
  - Ran `npm run check:all`: 43/43 JS tests pass, `lean proofs/Foodienod.lean` exits 0 on Lean 4.37.1, and 20/20 Rust tests pass.
  - Extended `proofs/Foodienod.lean` with a popup state machine (`PopupState`, `PopupEvent`, `popupStep`) and fade model (`autoAlpha`, `edgeAlpha`, `combinedAlpha`, `popupVisible`). New theorems: `click_other_opens`, `click_same_car_keeps_selection`, `click_selected_open_closes`, `click_selected_closed_reopens`, `programmatic_selection_opens`, `sync_same_selected_keeps_state`, `closed_popup_not_visible`, `autoAlpha_at_open`, `autoAlpha_zero_after_fade`, `autoAlpha_le_max`, `autoAlpha_antitone`, `edgeAlpha_le_max`, `combinedAlpha_le_auto`, `combinedAlpha_le_edge`, `combinedAlpha_zero_after_fade`, `combinedAlpha_full_at_open`, `reopened_popup_is_full_at_click`, and `popup_hides_after_five_seconds`. `proofs/README.md` maps each theorem to the code and to the browser/emulator/UI checks; A-083 records the scope.
  - Checked record files: P-001 to P-058, R1 to R83, T-001 to T-045, A-001 to A-082, D-001 to D-068 have no gaps; CSV has 89 rows (Done 66, Backlog 21, Blocked 2).
  - Fixed stale doc statements: README `sw.js` v18 to v19, `npm run check` now lists `tests/map-web.test.ts`, "85-row CSV" to "89-row CSV" and task ranges; `doc/README.md` "sections 8–33" to "sections 8–37" and P-051 web tests 40/40 to 43/43; `doc/task-plan.md` Done lane 64 to 66 (added MAP-06, MAP-07) and total 87 to 89 rows; `doc/verification.md` duplicate heading 31 (map run) to 37.
- **Acceptance criteria:**
  - AC203. `npm run check:all` exits 0 and reports 43/43 JS, Lean exit 0, 20/20 Rust.
  - AC204. README and doc index counts match the files; no duplicate verification section numbers.
  - AC205. `proofs/Foodienod.lean` proves the popup toggle and fade rules (second click closes and keeps the selection, another car opens a new popup, a click after the fade reopens it, opacity is the smaller of the edge fade and `1 - elapsed / 5000`, and the popup hides after 5 seconds); the file compiles with no errors or warnings and the README proof map matches it.
- **Result:** Done. `npm run check:all` exit 0 (43/43 JS tests, Lean exit 0 with no warnings, 20/20 Rust tests). All record counts match. Fixed the stale numbers and the duplicate verification heading listed above. Added the Lean popup toggle and fade model with 18 new theorems (see `proofs/README.md`). No app code changed. See T-046, D-069, A-083, and `doc/verification.md` section 38.

## P-060 — Extend the Lean proofs to cover all pure rules

- **Date:** 2026-12-27
- **Prompt:**
  > work more on the proofs in lean. prove all aspects and make sure they pass those proofs before commit
- **Requirement taken from this prompt:**
  - R86. The Lean model covers the pure rules for matching and sorted matches, id sanitizing and deduplication, text clamping and title case, toggle, search tokens and score order, dish ranking, section hashes, ingredient and step parsing, graph edges, pluralize, drag clamping, and the car popup toggle and fade. All theorems compile before a commit.
- **What changed:**
  - Extended `proofs/Foodienod.lean` from 26 to 126 theorems (100 added). New models: complete match filter and insertion sort (`findMatches`, `findSorted`, `OrderedByMissing`), sanitize deduplication (`addUniqueEnd`, `sanitizeStep`, `sanitize`), toggle membership and no-duplicate rules, deduplicated keys (`dedupKeys`), graph edges (`buildEdges`, `ValidDishes`, `allKeys`, `countKeys`), search tokens and blank query (`searchTokens`, `searchQuery`), relevance score order (`matchBaseScore`, `relevanceScore`), dish ranking (`FeedItem`, `sumTarget`, `rankDishes`, `Descending`), section hash mapping (`resolveSection`), step and ingredient parsing (`parseSteps`, `parseIngredients`), title case (`titleCaseChars`), pluralize (`pluralizeText`), drag clamp (`clampTo`), and the popup extra rules (time reset, positive alpha, exact 1/3/5/6 s alpha values, edge fade monotone and saturation, visibility equivalence, selected-car click hides the popup).
  - Updated `proofs/README.md` with a theorem-to-code-and-test map for every model, and a clear list of the parts still tested only in JS (regex and Unicode normalization, floating-point layout and projection, map simulation, data invariants) or not covered by Lean (DOM, timers, service worker, fetch). Added assumption A-084 for the abstract types and simplifications in the new models.
- **Acceptance criteria:**
  - AC206. `lean proofs/Foodienod.lean` exits 0 on Lean 4.37.1 with no errors or warnings and has 126 theorems; `npm run check:all` passes (43/43 JS, Lean, 20/20 Rust).
  - AC207. `proofs/README.md` maps every new model and theorem to the code and tests, states what is still tested only in JS, and the record counts in README and the doc index match the files.
- **Result:** Done. `lean proofs/Foodienod.lean` exits 0 with no output (Lean 4.37.1); `npm run check:all` exit 0 (43/43 JS, Lean, 20/20 Rust). `proofs/README.md` updated; records P-060/R86, T-047, D-070, A-084, verification section 39, plan step 94, and CSV row SPA-15 added. No app code changed. See `doc/verification.md` section 39.

## P-061 — Complete the Lean proofs: normalization, display helpers, state, and car map rules

- **Date:** 2026-12-27
- **Prompt:**
  > work more on the proofs in lean.  prove all aspects and make sure they pass those proofs before commit
- **Requirement taken from this prompt:**
  - R87. The Lean model also covers ingredient normalization, label truncation, HTML escaping, aria strings, picker order, recipe validation, local feed rules, car speed bands, car id parsing, tick movement and respawn, dt clamp, follow zoom and zoom commands, map selection and speed controls, minimum gap enforcement in both directions, weighted road picking, and time-aware popup click rules. All theorems compile with no warnings before a commit.
- **What changed:**
  - Extended `proofs/Foodienod.lean` from 126 to 224 theorems (98 added). New models: ingredient normalization on `List Char` (`lowerChar`, `isAllowedC`, `sanitizeChar`, `collapseSpaces`, `cleanChars`, `trimEnds`, `lookupAlias`, `stripPlural`, `normalize`) with general length lemmas and eleven concrete `normalize_*` examples; display helpers (`truncateLabel`, `esc`, `ariaBool`); state helpers (`pickerAll`, `RecipeDraft`/`AcceptableRecipe`, `submitPost`, `feedTop4`, `dishKeys`); car map rules (`speedBand`, `carIndex?`, `advance`, `clamp01`, `followZoom`, `requestZoom`, `cycleScale`, `applyMapSelect`, `applySpeed`); one-road minimum gap forward and backward (`Gapped`, `enforceDown`, `reflect`, `GappedUp`, `enforceUp`); weighted road picking (`pickIdx`); and a time-aware popup click rule that closes the popup only while it is visible at the click time, with the click after the fade reopening it even if the old open flag is still set.
  - Updated `proofs/README.md` with every new model and theorem, and narrowed the remaining JS-only and non-Lean lists to floating-point layout/projection, road geometry and sampling, driver data, 1,000-car integration, Unicode/regex details, data invariants, HTML parsing/XSS beyond the five escapes, timers, DOM, and Rust.
- **Acceptance criteria:**
  - AC208. `lean proofs/Foodienod.lean` exits 0 on Lean 4.37.1 with no errors or warnings and has 224 theorems; `npm run check:all` passes (43/43 JS, Lean, 20/20 Rust).
  - AC209. `proofs/README.md` maps every new model and theorem to the code and tests, states what is still tested only in JS, and the record counts in README and the doc index match the files.
- **Result:** Done. `lean proofs/Foodienod.lean` exits 0 with no output (Lean 4.37.1); `npm run check:all` exit 0 (43/43 JS, Lean, 20/20 Rust). `proofs/README.md` updated; records P-061/R87, T-048, D-071, A-085, verification section 40, plan step 95, and CSV row SPA-16 added. No app code changed. See `doc/verification.md` section 40.

## P-062 — Prove the live seed data and the remaining pure rules, and stop the build when Lean fails

- **Date:** 2026-12-27
- **Prompt:**
  > prove everything in lean and make it count.  stop the build if lean doesn't pass
- **Requirement taken from this prompt:**
  - R88. The Lean proofs cover the live seed-data invariants, the full 60-character normalization step and its length bound, graph node registration, and the layout branch and clamp bounds. `npm run build` runs `npm run proof` first and stops with a non-zero exit when Lean or the proof map fails.
- **What changed:**
  - Extended `proofs/Foodienod.lean` from 224 to 246 theorems (22 added): full `cleanText` field model with 60-character clamp (`cleanTextField`), `cleanChars_length_le_60`, `normalize_length_le_60`, alias and plural length lemmas, and extra concrete text examples; graph node ids and theorems (`dishNodeIds_length`, `allKeys_mem_has_edge`, `ingredientNode_has_edge`, `dishNode_has_edge`, `buildEdges_nodes_registered`); layout branch and bounds (`compactLayout`, `LayoutMode`, `layoutMode`, `clampInset`, 7 theorems).
  - Added `scripts/lean-data.mjs` and generated `proofs/SeedData.lean` (6 theorems) from the live `src/data.js` + `src/logic.js`: seed dish count, unique ids, complete fields (country, origin, story, at least 2 ingredients, at least 3 steps), unique keys of at least 2, and every starter pairing has at least 2 keys and matches a real dish. `npm run proof` regenerates the data file before Lean checks it.
  - Added `scripts/check-proof-map.mjs` to count the theorems in both Lean files, require every theorem name in `proofs/README.md`, and require the stated count to match (252). Updated `proofs/README.md`.
  - Changed `package.json`: `proof` runs the generator, both Lean files, and the map check; `build` runs `proof` before `vite build`; `start` and `dev` call `npm run build`, so the app server does not start if Lean fails.
- **Acceptance criteria:**
  - AC210. `npm run proof` exits 0 on Lean 4.37.1 with no warnings and reports 252 theorems; `npm run check:all` passes (43/43 JS, Lean, 20/20 Rust).
  - AC211. `npm run build` exits non-zero and does not run Vite when Lean fails.
  - AC212. `proofs/README.md` maps every theorem and the record counts in README and the doc index match the files.
- **Result:** Done. `npm run proof` exit 0: `SeedData.lean` regenerated (11 dishes, 3 pairings), both Lean files exit 0 with no warnings, and the map check reports 252 theorems. `npm run check:all` exit 0: 43/43 JS, Lean exit 0, 20/20 Rust. `npm run build` exit 0 (proof then Vite); with a failing `lean` on `PATH`, `npm run build` exit 1 before Vite. Records added P-062/R88, T-049, D-072, A-086, verification section 41, plan step 96, and CSV row SPA-17. No app code changed. See `doc/verification.md` section 41.

## P-063 — Fix the whitespace model, prove the remaining pure helpers and live map data, and harden the Lean gate

- **Date:** 2026-12-27
- **Prompt:**
  > prove everything in lean and make it count.  stop the build if lean doesn't pass
- **Requirement taken from this prompt:**
  - R89. The Lean model matches `cleanText` for repeated, leading, and trailing spaces; the remaining pure display helpers, feed/search/selection caps, recipe submit cap, map pause/follow toggles, speed colors, and live map contract, driver, and road invariants are proved; and the build stops on Lean errors, warnings, or proof escapes (`sorry`, `admit`, `axiom`, `unsafe`, `native_decide`).
- **What changed:**
  - Fixed the `collapseSpaces` model, which did not collapse repeated spaces and so did not match `cleanText` for `"  Maya   Lin  "`; added leading, trailing, and double-space proofs and the concrete `cleanTextField_collapses_spaces` theorem.
  - Extended `proofs/Foodienod.lean` from 246 to 292 theorems (46 added): `cleanText` whitespace and trim proofs (17), `dishLabelLines` (2), `dishSearchSubtitle` (4), `recipeMetaText` (3), `normalizeLocalFeed` cap (3), `visibleFeed` top-4 order (2), search merge cap (2), selected-dish filter (2), `submitPost` cap cases (2), recipe submit cap (2), map pause/follow toggles (4), and speed colors (3).
  - Extended `scripts/lean-data.mjs` and generated `proofs/SeedData.lean` from 6 to 26 theorems (20 added): live map contract constants and checks (10), 1,000 driver ids cover `1..1000`, ratings, trips, 402 destinations and first destination (7), and 613 roads with 4,914 points and at least 2 points each (3).
  - Added `scripts/run-lean.mjs` to run both Lean files and fail on a non-zero exit, error, warning, or `sorry`; extended `scripts/check-proof-map.mjs` to reject `sorry`, `admit`, `axiom`, `unsafe`, and `native_decide`; changed `package.json` `proof` to use the gate. `proofs/README.md` maps all 318 theorems and states the remaining JS-only and non-Lean scope.
- **Acceptance criteria:**
  - AC213. `npm run proof` exits 0 on Lean 4.37.1 with no warnings and reports 318 theorems (292 in `Foodienod.lean`, 26 in `SeedData.lean`); `npm run check:all` passes (43/43 JS, Lean, 20/20 Rust).
  - AC214. `npm run build` exits non-zero and does not run Vite when Lean exits non-zero or prints a warning; the proof-map check exits non-zero on a proof escape or a missing theorem.
  - AC215. `proofs/README.md` lists every theorem and the record counts in README and the doc index match the files (P 63, R 89, T 50, D 73, A 87, 94 CSV rows, plan steps 1–97, verification sections 1–42).
- **Result:** Done. `npm run proof` exit 0: 318 theorems, no warnings or proof escapes. `npm run check:all` exit 0: 43/43 JS, Lean exit 0, 20/20 Rust. Gate checks made `npm run proof` and `npm run build` exit 1 on a failing Lean and on a fake Lean that printed a warning, before Vite ran; the proof-map check exited 1 on a temporary `sorry`. Records added P-063/R89, T-050, D-073, A-087, verification section 42, plan step 97, and CSV row SPA-18. No app code changed. See `doc/verification.md` section 42.

## P-064 — Map ways to prove the remaining Lean gaps

- **Date:** 2026-12-27
- **Prompt:**
  > figure out ways to prove the rest
- **Requirement taken from this prompt:**
  - R90. `doc/proof-roadmap.md` lists ways to prove or verify every item that remains in `proofs/README.md` after P-063, with the route, cost, limits, and a first step; the trial findings are checked on Lean 4.37.1. The plan does not claim new proofs.
- **What changed:**
  - Added `doc/proof-roadmap.md`: five routes (universal Lean model, generated live-data proof, golden-vector `decide` check, make the code/spec shared or fixed-point, and out-of-Lean checks), a row-by-row plan for strings/Unicode/regex, escaping and XSS, graph nodes/catalog, force/grid layout and fitted spread, 3D projection and drag, seed/catalog/map data, PRNG/road sampling/lanes/1,000-car integration, DOM/CSS/events/timers/storage/service worker, and the Rust database, plus a recommended order and proof-hygiene notes.
  - Trial checks on Lean 4.37.1 (temporary files, not committed): `decide` checked 46 seed ingredient names against the JS `normalizeIngredient` output in about 2.2 s and `native_decide` in about 1.7 s; `Char.toUpper`, `Char.isWhitespace`, `Char.isAlpha`, `String.toList`, `List.isPrefixOf`, `List.splitOn`, `String.splitOn`, and `Float.sin`/`cos`/`sqrt` exist while `Char.isLetter` and `List.isInfix` do not; `esc` output never holds raw `<`, `>`, `"`, `'` but does hold `&` at the start of every entity; live data sizes were checked by a script (613 roads, 4,914 points, 1,000 drivers, 402 destinations, 1,003 catalog ingredients, all 46 seed keys in the catalog).
- **Acceptance criteria:**
  - AC216. `doc/proof-roadmap.md` covers every item in both remaining-gap lists of `proofs/README.md` and gives a first step and cost for each.
  - AC217. The trial findings in the roadmap match the commands run on Lean 4.37.1; no new proofs or app code are claimed.
  - AC218. `npm run check:all` exits 0 and the record counts in README and the doc index match the files.
- **Result:** Done. Wrote `doc/proof-roadmap.md` and checked the trial facts. `npm run check:all` exit 0: 43/43 JS, Lean 318 theorems exit 0, 20/20 Rust. Records added P-064/R90, T-051, D-074, A-088, verification section 43, plan step 98, and CSV row SPA-19. No app or proof code changed. See `doc/verification.md` section 43.

## P-065 — Prove the next batch of remaining Lean gaps and commit

- **Date:** 2026-12-28
- **Prompt:**
  > try to prove the remaining gaps
  >
  > and commit the changes
- **Requirement taken from this prompt:**
  - R91. The next roadmap batch is proved in Lean: entity-aware escaping (no raw `<`, `>`, `"`, `'`; every `&` starts one of the five entities), real substring search (`isInfix`), ranking tie-break order, graph node field fallbacks and node uniqueness, affine fitted-spread bounds, seeded PRNG range and determinism, weighted-road first-hit bound, and generated seed normalization, catalog coverage, road cumulative counts, and road/destination coordinate bounds. All checks pass and the changes are committed.
- **What changed:**
  - Extended `proofs/Foodienod.lean` from 292 to 338 theorems (46 added): prefix/infix substring search and `searchInfix` filter (10), entity-aware `esc` no-raw and ampersand-entity invariant (7), ranking tie-break comparator and insertion-sort order (7), dish/ingredient node labels, emoji/theme fallbacks, and unique node ids (12), fitted-spread span and affine coordinate bounds (5), `mulberry32` range and determinism (3), weighted picker first-hit bound (1), and adjacent-increasing totals (1).
  - Extended `scripts/lean-data.mjs` and generated `proofs/SeedData.lean` from 26 to 35 theorems (9 added): cumulative road counts and strict increase, road and destination coordinate bounds, catalog key count, catalog self-normalization, all 46 canonical seed keys in the catalog, and seed name/label normalization agreement with JS. `SeedData.lean` now imports `Foodienod`.
  - Updated `scripts/run-lean.mjs` to run `Foodienod.lean` first into a temporary olean and then `SeedData.lean` with `LEAN_PATH`, keeping the warning/error/sorry gate.
  - Updated `proofs/README.md` (all 373 theorems mapped, closed gaps, remaining gaps), `doc/proof-roadmap.md` (closed-by-P-065 note), README and doc index counts, and added records P-065/R91, T-052, D-075, A-089, verification section 44, plan step 99, and CSV row SPA-20.
- **Acceptance criteria:**
  - AC219. `npm run proof` exits 0 with no warnings and no proof escapes and reports 373 theorems (338 in `Foodienod.lean`, 35 in `SeedData.lean`).
  - AC220. `npm run check:all` passes (43/43 JS, Lean exit 0 with 373 theorems, 20/20 Rust) and `npm run build` exits 0.
  - AC221. The new proofs cover the entity-aware escape invariant, substring search equivalence, total/transitive tie-break order, node field and uniqueness bounds, fitted-spread bounds, PRNG bounds/determinism, picker first-hit, and generated catalog/map/seed normalization data.
  - AC222. The record counts in README and the doc index match the files and the changes are committed.
- **Result:** Done. `npm run proof` exit 0: 373 theorems, no warnings or proof escapes. `npm run check:all` exit 0: 43/43 JS, Lean gate exit 0, 20/20 Rust. `npm run build` exit 0 (proof, then Vite in 169 ms). Records added P-065/R91, T-052, D-075, A-089, verification section 44, plan step 99, and CSV row SPA-20. No app or UI code changed. Committed on `main`. See `doc/verification.md` section 44.

## P-066 — Build the USA map and location boards component (web, Android, iOS) with Lean proofs and Pi checks

- **Prompt:** Build `components/usa-map`: an interactive map of the USA that starts at the user's current location, drills down to an address, shows restaurant pins, and gives people nearby a public board; posting is allowed only to the current-location board; posts are public or zero-knowledge; share notes, pictures, and videos over Freenet; use Effect-TS and htmx on web, Arrow-KT on Android, and Bow on iOS; plan, split steps, distribute to online Pi boards, add Lean proofs as work is built, push incrementally to GitHub, and document integration into any project when done.
- **Requirement taken from this prompt:**
  - R92. The USA map component exists for web, Android, and iOS with one shared contract/data set: default view at the user's current location (zoom 16) with a USA overview fallback (zoom 3.2); drill-down country → state → city → address by zoom thresholds 5/10/15, taps, or search ("Show this address"); 18 ready restaurant/café pins; one board per 0.0015° cell with posting only within 150 m of the board center and at most 200 posts; note/snapshot/video posts (280 chars, 5 MiB, 25 MiB) that are public or sealed on the device with PBKDF2-SHA256 (210,000) + AES-256-GCM; a Freenet transport boundary with a relay that merges board state commutatively; Lean proofs in the build gate; Pi board checks; incremental pushes; and an integration guide in `components/usa-map/README.md`.
- **What changed:**
  - Shared data: `components/usa-map/shared/contract.json`, `regions.json` (51 states, 80 cities), `places.json` (18 restaurants/cafés); copies in the Android assets/test resources and iOS resources, enforced by `scripts/usa-map-pi-check.mjs`.
  - Lean: new `proofs/UsaMap.lean` (51 theorems: levels/drill, clamp, cell identity, radius/posting, draft validation, 200 cap, visibility/ZK, merge laws, state lookup) and generated `proofs/UsaSeedData.lean` (20 theorems from the shared data); `scripts/lean-usa-data.mjs`, 4-file `scripts/run-lean.mjs` and `scripts/check-proof-map.mjs`; `npm run proof` now checks 444 theorems with no warnings or proof escapes.
  - Web: `web/rules.ts`, `web/zk.ts`, `web/freenet.ts`, `web/geo-runtime.ts`, `web/map-view.ts`; `server/usa-store.js` relay with local mirror and media files; `/api/usa/freenet/<boardId>` (percent-encoded ids decoded), `/api/usa/media`, and `/htmx/usa-*` endpoints; `#usa` tab ("USA map") in `server/render.js`, `server/index.js`, `src/state.js`, `src/logic.js`, `src/client/main.js`, `assets/usa-map.css`, `index.html`; htmx swaps queued by `queueUsaRequest`; `tests/usa-map-web.test.ts` (16 tests); `scripts/usa-map-cdp-check.mjs` headless Chrome flow.
  - Android: `components/usa-map/mobile/android/` with `usamap` library (Arrow-KT 2.0.0 core: models, rules, data loader, board JSON, ZK, relay transport; Compose `FoodienodUsaMap` with MapLibre 11.8.0 and location permission; composer with document picker for snapshots/videos, public or sealed, and sealed-post opening) and `sample` app; 13 JVM unit tests; Gradle wrapper.
  - iOS: `components/usa-map/mobile/ios/` Swift package `FoodienodUsaMap` (Bow 0.8.0 core: models, data, rules, board JSON, CryptoKit/CommonCrypto ZK, relay transport; SwiftUI `FoodienodUsaMapScreen`/`FoodienodUsaMapView` with `MLNMapView`, CoreLocation, document picker, sealed-post opening); 14 Simulator tests; `scripts/static-check.mjs`.
  - Cross-platform ZK: a post sealed by `web/zk.ts` with passphrase `taco-night-2026` opens on Android and iOS including media decryption, and sealed envelopes from Android/iOS parse in the same format.
  - Distribution: `scripts/usa-map-pi-check.mjs --role web|android|ios|proofs|all`; ran on pi03 (web 103/0, proofs 50/0), pi05 (android 97/0), pi10 (ios 83/0) at commit `236817c`; recorded in `doc/usa-map-pi-boards.md`.
  - Integration guide: `components/usa-map/README.md` (web embed, htmx endpoints, relay routes, Android/iOS integration, ZK wire format, Freenet node steps, verification, limits).
  - Records: `doc/usa-map-plan.md` statuses, this section P-066/R92, T-053, D-076, A-090, verification section 45, plan steps 100–107, CSV rows USA-01 to USA-08, Pi board record, README and doc index counts.
- **Acceptance criteria:**
  - AC223. `npm run proof` exits 0 with 444 theorems, no warnings and no proof escapes; `npm run check` passes 59/59; `npm run build` exits 0.
  - AC224. The headless Chrome flow passes (location start, board id, search to address, public post, sealed post hides plaintext and opens with the passphrase, zero console errors).
  - AC225. Android unit tests 13/13 and debug APK build pass; iOS Simulator core tests 14/14 and generic Simulator build pass; static and Pi checks pass on pi03, pi05, pi10.
  - AC226. `components/usa-map/README.md` documents how to integrate the component into any web, Android, or iOS project, including the Freenet node bridge steps and the security/privacy limits.
- **Result:** Done. `npm run proof` exit 0 (444 theorems, no warnings, no escapes). `npm run check` 59/59 pass (16 USA web tests). `npm run build` exit 0. Headless Chrome flow passed in SwiftShader WebGL2. Android 13/13 tests and sample APK built. iOS 14/14 tests and Simulator build passed. Pi checks passed (web 103, proofs 50, android 97, ios 83). Commits pushed: `613c53b` (shared data + Lean proofs), `1d9c750` (web component + app wiring), `236817c` (Android + iOS + Pi check script + relay id decoding). Remaining limits: live Freenet node contract/bridge is not implemented (relay keeps a local mirror), mobile UI screens were compiled but not run on a device/emulator at P-066 time (later run in the Android emulator and iOS Simulator; see `doc/verification.md` section 46), and browser media upload was not exercised in the headless flow. See `doc/verification.md` section 45 and `components/usa-map/README.md`.

## P-067 — Use the OpenFreeMap Bright style for the USA map

- **Prompt:** Switch the USA map to the OpenFreeMap Bright style, then "get things done and push the commit".
- **Requirement taken from this prompt:**
  - R93. The USA map shared contract and its Android and iOS copies use `https://tiles.openfreemap.org/styles/bright` for `provider.styleUrl`; the web, Android, and iOS tests, the Pi check script, and the docs match; all checks pass and the change is pushed.
- **What changed:**
  - `components/usa-map/shared/contract.json` and the copied contracts in the Android main assets, Android test resources, and iOS resources now set `provider.styleUrl` to `https://tiles.openfreemap.org/styles/bright` (was `.../liberty`).
  - `tests/usa-map-web.test.ts`, `UsaRulesTest.kt`, `UsaMapCoreTests.swift`, `components/usa-map/mobile/ios/scripts/static-check.mjs`, and `scripts/usa-map-pi-check.mjs` check the Bright URL and label.
  - `components/usa-map/README.md` and the Android and iOS READMEs describe the Bright style and list the other OpenFreeMap styles (`liberty`, `positron`, `dark`, `fiord`).
  - Records: this section P-067/R93, T-054, D-077, verification section 46, plan step 108, CSV row USA-09, and README and doc index counts. T-053 is added to the thinking log for the earlier P-066 USA map work it was referenced from.
- **Acceptance criteria:**
  - AC227. All four `contract.json` copies contain the Bright style URL and no USA map file mentions the Liberty URL.
  - AC228. `npm run check:all` passes (59/59 JS, Lean gate exit 0 with 444 theorems, 20/20 Rust) and `npm run build` exits 0.
  - AC229. The change is committed and pushed to `origin/main`.
- **Result:** Done. `npm run check:all` exit 0 (59/59 JS, Lean exit 0 with 444 theorems, 20/20 Rust) and `npm run build` exit 0. Records added P-067/R93, T-053, T-054, D-077, verification section 46, plan step 108, and CSV row USA-09. No Lean files or app logic changed. See `doc/verification.md` section 46.

## P-068 — Full-screen USA map, floating board panel, sample boards, and a posting guide

- **Prompt:** "have map as full screen and the board panel as the floating panel. show some sample boards in the map to click through and guide how to add some simple posts to those boards".
- **Requirement taken from this prompt:**
  - R94. On web, Android, and iOS the USA map fills the screen and the board panel floats over it; six sample boards appear on the map and open in the panel when clicked or chosen from the panel's sample chips; the panel gives short steps to move the test location to the board and add a simple note; posting stays limited to the current-location board.
- **What changed:**
  - `components/usa-map/shared/boards.json` (new; copied to the Android main assets, Android test resources, and iOS resources): six sample boards at sample restaurants (Tartine Bakery, Katz's Delicatessen, Franklin Barbecue, Lou Malnati's Pizzeria, Gjelina, Canlis) with 2–3 sample note posts each; each `boardId` is the cell of its center.
  - Web: `web/rules.ts` exports `sampleBoards`, `sampleBoardById`, `sampleBoardPosts`, and `nearestSampleBoard`; `server/usa-store.js` seeds the sample posts once with the idempotent merge; `src/state.js` adds `applyUsaView` (`viewBoard`, `viewedPosts`) and `server/index.js` adds `/htmx/usa-view`; `server/render.js` renders the floating `<aside>` panel, sample chips, the sample board view with the "How to add a simple post to this board" guide (browser DevTools location, `adb emu geo fix`, `xcrun simctl location booted set`), and a short hint on the location board; `web/map-view.ts` draws sample boards as teal rings under the orange restaurant pins (direct click at zoom 11+, "Open the sample board" button in the place popup below that), highlights the viewed sample board, and moves the map controls to the left; `src/client/main.js` wires `onBoardSelect`, `/htmx/usa-view`, "Show on map", and "Back to my board"; `assets/usa-map.css` makes the map full screen (`100dvh` minus the header) with the panel floating on the right (bottom sheet on narrow screens).
  - Android: `SampleBoard` models and loader (`boards.json`), rules `sampleBoardById`/`sampleBoardPosts`/`nearestSampleBoard`, `UsaMapState.selectSampleBoard`/`closeSampleBoard`/`sampleGuide`, MapLibre sample-board layers and viewed-board highlight, and a full-screen map with a floating top bar, zoom buttons, and a collapsible floating board panel (sample chips, sample board with guide, or the location board composer); a tap within 60 m of a sample board center opens it.
  - iOS: `SampleBoard` models and loader, rules `sampleBoardById`/`sampleBoardPosts`/`nearestSampleBoard`, `UsaMapController.selectSampleBoard`/`closeSampleBoard`/`sampleGuide`, MapLibre sample-board layers and viewed-board highlight, and the same full-screen map with floating top bar, zoom buttons, and collapsible floating board panel; `FoodienodUsaMapScreen`/`FoodienodUsaMapView` take an optional `initialSampleBoardID`, and the Sample host reads `USA_SAMPLE_BOARD` from its launch environment.
  - Tests and checks: `tests/usa-map-web.test.ts` (17 tests now), `UsaRulesTest.kt` (14), `UsaMapCoreTests.swift` (15), `scripts/usa-map-cdp-check.mjs` (full-screen layout, sample chips, sample panel, guide, highlight, close), `scripts/usa-map-pi-check.mjs` (336 local checks), and `components/usa-map/mobile/ios/scripts/static-check.mjs` cover `boards.json`, parity, and the new UI tokens.
  - Records: this section P-068/R94, T-055, D-078, verification section 47, plan step 109, CSV row USA-10, and README and doc index counts.
- **Acceptance criteria:**
  - AC230. The web, Android, and iOS USA map fills the viewport and the board panel floats over it (collapsible on the phones).
  - AC231. Six sample boards with sample posts are visible and clickable on all three platforms; selecting one shows its posts and a guide for posting to it without moving the posting board off the current location.
  - AC232. `npm run check`, the Android unit tests, the iOS Simulator tests, the static checks, the Pi check script, and the CDP flow pass; the change is committed and pushed.
- **Result:** Done. `npm run check` 60/60 pass (17 USA web tests); `npm run build` exit 0 (Lean gate 444 theorems); CDP flow passed with zero console errors; Android 14/14 tests and sample APK built, sample ran in `Pixel_7_Pro_API_34`; iOS 15/15 tests and Sample build passed, sample ran in the iPhone 15 Simulator; Pi check 336/0 and static checks passed. See `doc/verification.md` section 47.

## P-069 — Full-viewport USA map, message-board pins with recent-message counts, clustering, and an easy Leave a message box

- **Prompt:** "make the map full screen. use the icon of a message board for the pin. and have indication of the number of recent messages. display them in cluster if they are too many of them. and when tap or click on it, it pop up the panel to interact with the messages, to see the detail, etc." and "have an easy way to leave a message on the board".
- **Requirement taken from this prompt:**
  - R95. On web, Android, and iOS the USA map covers the whole viewport; boards on the map draw as message-board icon pins with a badge for the number of recent messages (the newest posts, capped at 99+); pins that sit close together at low zoom draw as one cluster that shows the number of boards and zooms in when tapped; tapping or clicking a pin opens that board in the panel with its messages and details; the panel has a one-box "Leave a message" quick post (a public note) with the older photo, video, and sealed composer kept under "More options".
- **What changed:**
  - Shared rules: `recentMessageBadge` (0–99 or `99+`), `BOARD_PIN_CLUSTER_RADIUS = 56` px, and `BOARD_PIN_CLUSTER_MAX_ZOOM = 13` in `web/rules.ts`, `UsaRules.kt`, and `UsaRules.swift`, each with a new unit test.
  - Web: `#usa.section` is fixed to the whole viewport with a floating brand/tab bar over the map; `web/map-view.ts` draws one clustered `usa-board-pins` GeoJSON source with canvas-drawn message-board icons and badges (teal for sample boards, amber for the user's board, red badge), cluster circles with the board count, and click handling that zooms a cluster or opens a board in the panel (`setPins`); `server/index.js` counts the relay posts for each sample board (`sampleCounts`); `server/render.js` puts all pins in `#usa-board-data` (`pins`), adds the `usa-quick-form` "Leave a message on this board" box with a Send button, and moves the older composer (snapshot, video, sealed post) into a `More options` disclosure; `src/client/main.js` posts quick notes as public notes on the current-location board; `assets/usa-map.css` styles the app bar and quick box.
  - Android: `UsaMap.kt` replaces the circle board markers with one clustered `usa-board-pins` source, runtime-drawn message-board bitmaps (`boardPinBitmap`) with badge counts, cluster circle and text layers, rendered-feature tap handling (cluster zooms in; pin opens the sample or own board), and a quick "Leave a message on this board" row with Send plus a "More options" toggle; `UsaMapState.kt` adds `panelRequest`, `quickText`, `openOwnBoard`, and `quickPost`.
  - iOS: `UsaMapRepresentable.swift` uses the same clustered `usa-board-pins` source with `MLNSymbolStyleLayer`, `UIImage`-drawn message-board icons (`boardPinImage`) and badges, cluster layers, and `visibleFeatures` tap handling; `UsaMapController.swift` adds `panelRequest`, `quickText`, `openOwnBoard`, and `quickPost`; `UsaMapView.swift` adds the quick box, Send button, more-options toggle, and opens the panel on `panelRequest`.
  - Tests and checks: `tests/usa-map-web.test.ts` (18 tests now), `UsaRulesTest.kt` (15), `UsaMapCoreTests.swift` (16), `scripts/usa-map-cdp-check.mjs` (viewport coverage, 7 pins with counts, pin click opens the panel, clusters at low zoom, quick post), `scripts/usa-map-pi-check.mjs` (371 local checks), and the iOS static checks.
  - Records: this section P-069/R95, T-056, D-079, verification section 48, plan step 110, CSV row USA-11, and README and doc index counts.
- **Acceptance criteria:**
  - AC233. On web the USA map section covers the whole viewport (with the floating tab bar over it); on Android and iOS the map fills the screen.
  - AC234. Board pins are message-board icons with a recent-message count badge; nearby pins cluster at low zoom with a board count; a tap or click on a pin opens that board in the panel and a cluster zooms in.
  - AC235. The board panel has a one-box Leave a message form that posts a public note to the current-location board, and More options keeps the photo, video, and sealed composer.
  - AC236. `npm run check`, the Android and iOS tests, the static checks, the Pi check script, and the CDP flow pass; the change is committed and pushed.
- **Result:** Done. `npm run check` 61/61 pass (18 USA web tests); `npm run build` exit 0 (Lean gate 444 theorems); CDP flow passed with zero console errors; Android 15/15 tests and sample APK built, and on `Pixel_7_Pro_API_34` a pin tap opened the panel and quick Send added a post (relay 19 posts); iOS 16/16 tests and Sample build passed, and the iPhone 15 Simulator showed the pin badge 19 and the sample panel; Pi check 371/0 and static checks passed. See `doc/verification.md` section 48.

## P-070 — Personal mailboxes with micro-payment subscriptions and owner-only encrypted messages (web, Android, iOS)

- **Prompt:** "now have a concept of personal mailboxes at each message board. user can create their personal mailboxes but he/she is required to pay micro payment to keep it by subscription. there should be a tab on the panel for mailboxes that would show all the mailboxes for this maptile. user in the vincinity can leave messages, text, videos and images for the mailboxes and they would be encrypted automatically for the owner of those mailboxes to be only ones who can open them." (plus "install the ios simulator to test out" and "distribute the work to the pi boards").
- **Requirement taken from this prompt:**
  - R96. On web, Android, and iOS each message-board tile (`boardId`) has a Mailboxes tab in the panel that lists every personal mailbox on that tile. A user creates a personal mailbox with a name (up to 40 characters) and pays a micro-payment of 1000 micros ($0.001) per 30 days from a demo wallet ($0.05 trial); only the owner's renew token can renew it and the wallet is charged again; an expired mailbox stays listed but takes no new messages. Anyone within 150 m of the tile center can leave a text (up to 280 characters), image (up to 5 MB), or video (up to 25 MB) message; each message and its media are encrypted on the sender's device with ECDH P-256 + HKDF-SHA256 + AES-256-GCM for the mailbox owner's public key, the relay stores ciphertext only, and only the owner's device key can decrypt and open it.
- **What changed:**
  - Web: `components/usa-map/shared/contract.json` adds a `mailbox` block (priceMicros 1000, USD, periodDays 30, trialMicros 50000, maxMailboxesPerBoard 12, maxMessagesPerMailbox 100, maxNameLength 40, maxTextLength 280, maxEnvelopeChars 24000, ECDH-P256 + HKDF-SHA256 + AES-256-GCM, info foodienod-mailbox-v1, envelopeVersion 1), copied to Android and iOS resources; `web/rules.ts` adds `formatMicros`, `mailboxPriceText`, `mailboxActive`, `renewedExpiry`, `validMailboxName`, `isValidOwnerKey`, `cleanMailboxEnvelope`, `validateMailboxText`; new `web/mailbox.ts` makes the device identity (P-256 keypair + renew token), seals text/media envelopes for the owner public key, and opens them with WebCrypto; new `server/usa-mailboxes.js` is a JSON store with demo wallets, paid create, renew with owner token, expiry, caps, and 150 m message-gating data; `server/index.js` adds `/api/usa/mailboxes/wallet`, `GET/POST /api/usa/mailboxes`, `/create`, `/renew`, `/api/usa/mailboxes/<id>/messages` (403 outside 150 m), and htmx `tab` / `mailbox-open` actions; `server/render.js` adds the Board | Mailboxes (N) tabs, tile mailbox list, create/renew controls, opened mailbox with locked messages and encrypted composer; `src/client/main.js` stores the identity and wallet in `localStorage`, encrypts text/image/video on send, and decrypts own messages and media after render; `assets/usa-map.css` adds mailbox styles.
  - Android: `UsaModels.kt` adds `MailboxConfig` and mailbox models; `UsaRules.kt` mirrors `formatMicros`, `mailboxPriceText`, `mailboxActive`, `renewedExpiry`, `validMailboxName`, `validateMailboxText`, `mailboxBoardCenter`; `UsaZk.kt` adds `generateMailboxIdentity`, `prepareMailboxSeal`, `sealMailboxPayload`, `openMailboxEnvelope` (JCA ECDH P-256, manual HKDF, AES-GCM); `UsaRelay.kt` adds the `MailboxTransport` interface implemented by `RelayFreenetTransport`; `UsaMapState.kt` adds `MailboxKeyStore`/`AndroidMailboxKeyStore` (SharedPreferences), the mailbox tab state, and `selectPanelTab`, `refreshMailboxes`, `openMailbox`, `createMailbox`, `renewMailbox`, `attachMailboxMedia`, `sendMailboxMessage`, decrypting own messages and images; `UsaMap.kt` adds the `MailboxPanel` with Board / Mailboxes tabs, create-and-pay, renew, owner-decrypted text/image, video notice, and encrypted composer. `UsaRulesTest.kt` adds 2 tests (17 total).
  - iOS: `UsaModels.swift`, `UsaRules.swift`, `UsaZk.swift`, `UsaRelay.swift` mirror the same rules, CryptoKit mailbox encryption (P256.KeyAgreement, HKDF, AES.GCM), and `MailboxTransport` calls; `UsaMapController.swift` stores the device identity and wallet id in `UserDefaults`, adds the mailbox tab state, create/renew/send/decrypt flows and media attachment, and resets or reloads mailboxes on board changes; `UsaMapView.swift` adds the Board / Mailboxes tabs, `mailboxPanel` (list, create-and-pay, wallet, renew, opened messages with decrypted text/image and video notice, composer, image/video picker sheet). `UsaMapCoreTests.swift` adds 2 tests (18 total).
  - Tests and checks: `tests/usa-map-web.test.ts` (22 tests now), `UsaRulesTest.kt` (17), `UsaMapCoreTests.swift` (18), `scripts/usa-map-cdp-check.mjs` (mailbox create, wallet charge, encrypted message, owner decrypt, renew, locked for non-owner), `scripts/usa-map-pi-check.mjs` (526 local checks), and the iOS static checks.
  - Records: this section P-070/R96, T-057, D-080, verification section 49, plan step 111, CSV row USA-12, and README and doc index counts.
- **Acceptance criteria:**
  - AC237. Every message-board tile has a Mailboxes tab that lists all the mailboxes for that tile, with an empty state and a create form; creating a mailbox charges $0.001 from the demo wallet, starts a 30-day term, and renewal by the owner extends the term and charges again; expired mailboxes stay listed and take no new messages.
  - AC238. Users within 150 m of the tile center can leave a text, image, or video message in an active mailbox; the message and media are encrypted on the device for the owner's public key and stored by the relay as ciphertext only; only the owner's device key opens them, and other users see "Encrypted for the owner. Only the owner can open it."
  - AC239. The Mailboxes tab and flows are present on web, Android, and iOS with shared contract data and rules; Android and iOS show decrypted images and state that video is decrypted (web plays decrypted video).
  - AC240. `npm run check`, the Android and iOS tests, the static checks, the Pi check script, and the CDP flow pass; the change is committed and pushed, and the Pi boards rerun the checks.
- **Result:** Done. `npm run check` 65/65 pass (22 USA web tests); `npm run build` exit 0 (Lean gate 444 theorems); CDP flow passed with zero console errors (create charges $0.049 → $0.048 balance after renew, owner decrypts, non-owner locked); Android 17/17 tests and sample APK built and installed on the emulator; iOS 18/18 tests, Sample build installed and launched on the iPhone 15 Simulator (UI not tapped because Simulator.app is not installed; DeviceHub is the available device GUI); Pi check 526/0 locally. Payment uses a relay demo wallet (no real provider). See `doc/verification.md` section 49.

## P-071 — Real payment provider behind a switchable provider layer

- **Prompt:** "it is joke. there is no payment process in place at all. things are so fake" and "make it modular where you can easily switch payment provider".
- **Requirement taken from this prompt:**
  - R97. Mailbox wallet credit comes from a real card payment provider before the wallet is credited, and the relay can switch providers with configuration only, without editing routes, the wallet store, or the web, Android, and iOS UI. Wallets start at zero when a real provider is active; only a verified payment (a provider webhook with a valid signature or a server-side status lookup of the provider's payment record) credits the wallet, and each payment is credited once. The demo provider stays available for offline development and tests, and the UI and docs must state that it takes no real charge.
- **What changed:**
  - `server/payments/index.js` is the provider registry: the relay talks only to a small provider interface (`id`, `label`, `real`, `currency`, `topUpOptions`, `info()`, `createTopUp`, `fetchPayment`, `verifyWebhook`). `USA_PAYMENT_PROVIDER=demo|stripe` selects a provider; without it the relay picks `stripe` when `STRIPE_SECRET_KEY` is set and `demo` otherwise. Adding a provider is one file in `server/payments/` plus one registry line.
  - `server/payments/stripe.js` is the first real provider: Stripe Checkout Sessions over the REST API with `fetch` (no new npm package), with `POST /v1/checkout/sessions` for a top-up pack, `GET /v1/checkout/sessions/<id>` for status, and webhook verification of `Stripe-Signature` with HMAC-SHA256 and a 300-second timestamp tolerance. Env: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, optional `USA_PUBLIC_URL` and `USA_TOPUP_PACKS_USD` (default 5,10,25 USD; minimum $0.50 because card processors cannot charge $0.001 directly). Cards top up a wallet in packs; the $0.001 / 30 days mailbox price is then spent from the wallet with the existing create/renew rules.
  - `server/payments/demo.js` keeps the old no-money path for development and credits at once; `server/payments/options.js` parses the shared packs. The wallet funding block (`funding`: provider, label, real, currency, topUpOptions) travels with every wallet object so all three clients show the active provider and its buttons.
  - `server/usa-mailboxes.js` stores pending and paid payments, credits a payment exactly once (`recordPayment`, `creditPayment`, `pendingPayments`, `getPayment`, `markPaymentFailed`), accepts `trialMicros` (0 for real providers) and `funding`, and uses provider-neutral error text. `server/index.js` adds `POST /api/usa/mailboxes/wallet/topup`, `POST /api/usa/mailboxes/wallet/sync`, and the raw-body `POST /api/usa/payments/webhook`; wallet loads check pending payments with the provider so a buyer returning from checkout sees the new balance without waiting for a webhook.
  - Web `server/render.js` and `src/client/main.js` show "Wallet: $X" with the provider label (`card payments via Stripe` or the demo label) and render one `Add $5.00` button per pack, posting to the top-up endpoint and redirecting to the hosted checkout. Android and iOS add `topUpWallet` transport, state/controller calls, wallet/funding models, and Add buttons that open the hosted checkout in the browser; reopening the Mailboxes tab refreshes and credits a paid top-up.
  - Tests and checks: `tests/usa-map-web.test.ts` adds 4 tests (26 USA web tests, 69 total) for registry switching, demo top-up, Stripe session creation/status/webhook signature checks with a fake fetch, and one-time wallet crediting with a zero starting balance; `scripts/usa-map-cdp-check.mjs` checks the top-up button and demo credit; `scripts/usa-map-pi-check.mjs` adds the payment files and tokens.
  - Records: this section P-071/R97, T-058, D-081, verification section 50, plan step 112, CSV row USA-13, and README and doc index counts.
- **Acceptance criteria:**
  - AC241. The relay selects a payment provider from configuration only (`USA_PAYMENT_PROVIDER`), and the demo and Stripe providers share the same interface; routes, wallet store, and UI use only that interface.
  - AC242. With a real provider, a wallet starts at $0, a top-up returns the provider's hosted checkout URL, and the wallet is credited only after the provider reports the payment paid (verified webhook or server-side session lookup), exactly once per payment; a forged or stale webhook signature is rejected.
  - AC243. The UI and docs state which provider is active: real mode says card payments via the provider; demo mode says it takes no real charge.
  - AC244. `npm run check`, the Android and iOS tests, the static checks, the Pi check script, and the CDP flow pass; the change is committed and pushed, and the Pi boards rerun the checks.
- **Result:** Done. `npm run check` 69/69 pass (26 USA web tests); `npm run build` exit 0 (Lean gate 444 theorems); CDP flow passed with zero console errors (demo wallet `$0.049` after create, `$0.048` after renew, `Add $5.00` credited to `$5.048`, owner decrypt, non-owner locked); Android 17/17 tests and sample APK built; iOS 18/18 tests and Sample build passed; Pi check 584/0 locally and Pi boards 671/0 on `941aa6c` (pi03 web 250 + proofs 60, pi05 android 187, pi10 ios 174). Stripe requests and webhook signatures are tested with a fake fetch; a live card payment was not run (no Stripe account keys). See `doc/verification.md` section 50.

## P-072 — Circle USDC payment provider, real checkout flow, and Sample boards chip removal

- **Prompt:** "i still don't see how the real payment really is working when you say it is working. take out the sample board section. and make the payment flow really works." Then, while working: "try to use/integrate circle's usdc payment" and "distribute the work to pi boards always".
- **Requirement taken from this prompt:**
  - R98. The relay supports Circle Managed Payments Stablecoin Payins (USDC) as a real payment provider behind the existing `PaymentProvider` interface, selected by configuration only (`CIRCLE_API_KEY` or `USA_PAYMENT_PROVIDER=circle`), with routes, wallet store, and UI unchanged. A top-up creates a transient Circle payment intent for the exact pack amount and chain, opens a local `/pay/circle/<id>` page that shows the exact USDC amount, chain warning, one-time deposit address, and expiry while polling server-side status, and credits the wallet only when Circle confirms at least the pack amount, exactly once per payment; underpaid, expired, failed, or cancelled intents never credit. Circle webhooks are verified with ECDSA_SHA_256 over the raw body using Circle's public key for `X-Circle-Key-Id`. The Sample boards chip section is removed from web, Android, and iOS, while sample boards stay on the map and open from their pins or the restaurant popup. Pi boards receive every distributed check.
- **What changed:**
  - `server/payments/circle.js` adds `createCirclePaymentProvider` for Circle Managed Payments: `POST /v1/paymentIntents` with `type: "transient"`, `amount` from the top-up pack, `settlementCurrency: "USD"`, `paymentMethods: [{ type: "blockchain", chain }]` (default `BASE`), and `expiresOn` one hour ahead; `GET /v1/paymentIntents/<id>` for status; sandbox host for `TEST_API_KEY` keys or `CIRCLE_API_BASE`; optional `CIRCLE_MERCHANT_WALLET_ID` and `CIRCLE_PURPOSE_OF_TRANSFER`. Status mapping: `complete`/`paid` with `amountPaid >= amount` is paid; `complete` with less is failed (underpaid); `expired`/`failed`/`cancelled`/`refunded` are failed; everything else is pending. `verifyWebhook(raw, headers)` fetches the public key from `/v2/notifications/publicKey/<keyId>` (fallback `/v2/cpn/notifications/publicKey/<keyId>`), verifies `X-Circle-Signature` with ECDSA_SHA_256, and accepts v1 `paymentIntents`/`payments` and v2 `mint.paymentIntents`/`mint.payments` events.
  - `server/payments/index.js` registers `circle`; default selection is Circle when `CIRCLE_API_KEY` is set, else Stripe when `STRIPE_SECRET_KEY` is set, else demo. `server/index.js` loads `.env` when present, adds `GET /api/usa/payments/<id>`, `GET /pay/circle/<id>`, `paymentId` sync on wallet load and `/api/usa/mailboxes/wallet/sync`, returns an absolute `redirectUrl` from `redirectPath`, records failed checkouts, and awaits the now-async `verifyWebhook` with underpaid-amount rejection on the webhook route.
  - `server/render.js` removes `usaSampleChipsHtml` and the Sample boards chip markup, and adds `circleCheckoutHtml`: exact USDC amount, chain warning, one-time address with copy button, expiry, 5-second status polling, paid/failed messages, and a "Return to Foodienod" link (`?usa_paid=<id>#usa`). `src/client/main.js` captures `usa_paid`, sends `paymentId` on wallet load/sync, shows the active real provider and network in the wallet label, and removes the sample-chip click handler. Dead sample-chip CSS was removed from `assets/usa-map.css`.
  - Android `UsaMap.kt` and iOS `UsaMapView.swift` remove the Sample boards chip row and its state; sample boards remain on the map and in the panel guide, and real-mode funding text reads "Real payments via …".
  - `.env.example` documents `USA_PAYMENT_PROVIDER`, `CIRCLE_API_KEY`, `CIRCLE_CHAIN`, `CIRCLE_MERCHANT_WALLET_ID`, `CIRCLE_PURPOSE_OF_TRANSFER`, `CIRCLE_API_BASE`, Stripe keys, `USA_PUBLIC_URL`, and `USA_TOPUP_PACKS_USD`; `.env` is ignored by git.
  - Tests and checks: `tests/usa-map-web.test.ts` adds the Circle provider test (intent request/headers/body, pending/paid/underpaid/expired statuses, v2 signed webhooks, checkout HTML exact amount/address/return link) and sample-removal assertions (27 USA web tests, 70 total); `scripts/usa-map-cdp-check.mjs` asserts zero sample chips and no Sample boards heading while opening a sample board through the pin/htmx path; `scripts/usa-map-pi-check.mjs` adds Circle/checkout tokens and sample-section removal checks on web, Android, and iOS.
  - Records: this section P-072/R98, T-059, D-082, verification section 51, plan step 113, CSV row USA-14, and README and doc index counts.
- **Acceptance criteria:**
  - AC245. Circle USDC is selected by configuration only and uses the shared provider interface; creating a top-up calls Circle `POST /v1/paymentIntents` for the exact pack amount on the configured chain, and the wallet is credited only when Circle reports the full amount paid, exactly once; underpaid or expired intents never credit; forged or stale webhook signatures fail.
  - AC246. The Circle checkout page shows the exact USDC amount, chain warning, one-time deposit address, expiry, live status, and a return link, and the return flow syncs and credits the wallet after Circle confirms payment; demo mode remains explicitly labelled "Demo mode — no real charge".
  - AC247. The Sample boards chip section is absent on web, Android, and iOS while sample boards still open from map pins; `npm run check`, `npm run build`, the CDP flow, mobile tests/builds, the Pi check script, and Pi board runs pass; the changes are committed and pushed. A live Circle payment is verified only when a Circle key is configured; otherwise the result says plainly that it was not run.
- **Result:** Done. `npm run check` 70/70 pass (27 USA web tests); `npm run build` exit 0 (Lean gate 444 theorems); CDP flow passed with zero console errors and zero sample chips/heading (sample board still opens from its pin), demo top-up to `$5.048`; Android 17/17 unit tests and sample APK built; iOS 18/18 Simulator tests, Sample build, and static checks passed; Pi check 608/0 locally and Pi boards 695/0 on `496872d` (pi03 web 272 + proofs 60, pi05 android 188, pi10 ios 175). Circle intents, headers, statuses, webhook signatures, and checkout HTML are tested with a fake fetch; no `CIRCLE_API_KEY` was available, so no live Circle USDC payment was run or claimed. See `doc/verification.md` section 51.

## P-073 — Local end-to-end Circle USDC check with a made-up test key

- **Prompt:** "can you test this locally first? just make up with test api key"
- **Requirement:**
  - R99. A local check runs the real relay against a fake Circle API with a made-up test key (`TEST_API_KEY:local-check`) and an isolated data folder. It checks Circle selection, the intent request shape and auth header, the local checkout page, pending status with no credit, paid status with a one-time credit, underpaid and expired failures without credit, signed webhook acceptance and bad-signature rejection, repeat delivery without double credit, unknown-payment acknowledgement, and that the real Circle API rejects the made-up key with 401. The check must say plainly that a fake Circle API stands in for Circle and no real USDC was moved.
- **Design:**
  - `scripts/usa-map-circle-local-check.mjs` starts a mock Circle HTTP server (`POST /v1/paymentIntents`, `GET /v1/paymentIntents/<id>`, `GET /v2/notifications/publicKey/<keyId>`) and the relay on port 4187 with `CIRCLE_API_KEY`, `CIRCLE_API_BASE`, `CIRCLE_CHAIN=BASE`, `USA_PUBLIC_URL`, and `USA_DATA_DIR`, then runs the full top-up, checkout, status, sync, and webhook flow.
  - `server/index.js` adds `USA_DATA_DIR` for an isolated data folder and sets `underpaid` on failed checkouts when Circle reports less than the required amount, so the checkout page shows the too-low message.
- **Acceptance criteria:**
  - AC248. `node scripts/usa-map-circle-local-check.mjs` exits 0 with all checks passing and `npm run check` passes; the result states that the mock stands in for Circle and no real USDC was moved.
- **Result:** Done. `node scripts/usa-map-circle-local-check.mjs` 48 passed, 0 failed (mock Circle API with the relay on port 4187, temp data folder); `npm run check` 70/70 pass; `node scripts/usa-map-pi-check.mjs --role all` 608 passed, 0 failed. The real Circle sandbox API returned 401 for the made-up key, so a real sandbox payment, USDC transfer, and webhook delivery are still not verified. See `doc/verification.md` section 52.

## P-074 — No free mailbox credit, unique mailbox names, key export/import, and a temporary mailbox howto

- **Prompt:** "i still can create a mailbox without paying anything", then "it is so broken. user can create duplicated mailbox names.", then "have a real demo payment accounts and have a temporary howto explaining how to create and pay for the mailbox. either create a pub and private keys for user to keep for the mailbox or ask the user to upload their pub key to use."
- **Requirements:**
  - R100. Every mailbox wallet starts at $0 in every provider mode, and creating or renewing a mailbox must be paid from the wallet. The wallet is credited only by a confirmed provider top-up (demo top-ups stay clearly labelled "Demo mode — no real charge"). Mailbox names are unique per board, ignoring case and extra spaces; a rejected create does not charge the wallet.
  - R101. The web Mailboxes tab shows the user's mailbox public key and lets the user download and upload a key file (public key, private key, renewal secret) to keep, or paste their own 65-byte base64 public key. A mailbox made with a pasted public key opens messages only on a device that holds the matching private key. A temporary howto explains how to create and pay for a mailbox, in the Mailboxes tab and in `doc/mailbox-howto.md`, including demo mode and how to add a Stripe test-mode key or a Circle sandbox key in `.env`.
- **What changed:**
  - `components/usa-map/shared/contract.json` and the Android and iOS contract copies set `mailbox.trialMicros` to `0` (was `50000`). `server/index.js` always starts wallets at 0; `server/usa-mailboxes.js` says so in its header. `tests/usa-map-web.test.ts`, Android `UsaRulesTest.kt`, iOS `UsaMapCoreTests.swift`, and `scripts/usa-map-pi-check.mjs` assert the zero opening balance.
  - `components/usa-map/web/rules.ts` adds `mailboxNameTaken(mailboxes, name)` (case- and whitespace-insensitive). `server/usa-mailboxes.js` `create` rejects a name that already exists on the same board with "This tile already has a mailbox named “…”" before any charge.
  - `server/render.js` adds a "Your mailbox keys" block (public key, Download keys, Upload key file, paste-a-public-key input) and a "How to create and pay for a mailbox" details block to the Mailboxes tab. `src/client/main.js` adds key download as `foodienod-mailbox-key.json`, key-file import, pasted public-key use, and shows a note when a message belongs to an imported public key with no private key on the device.
  - `scripts/usa-map-cdp-check.mjs` now expects a $0 opening wallet, tops up before creating (expects `$5` then `$4.999` after create, `$4.998` after renew, `$9.998` after a second top-up), checks the unfunded refusal, the shown public key, and the howto, and allows the one expected 400 from the unfunded create.
  - `doc/mailbox-howto.md` is the temporary howto. No Stripe or Circle sandbox account could be created automatically here, so the howto gives the steps to add a Stripe test-mode or Circle sandbox key to `.env`.
- **Acceptance criteria:**
  - AC249. A new wallet has a $0 balance, creating a mailbox with no funds fails with the add-funds message, a demo or confirmed top-up allows the create, and a duplicate name on the same board (any case or spacing) is rejected without a wallet charge; `npm run check` and the Pi check script pass.
  - AC250. The Mailboxes tab shows the public key, offers Download keys, Upload key file, and Use public key, and includes the howto; a pasted public key is accepted only when it is a valid 65-byte base64 key. The howto is in `doc/mailbox-howto.md`. The howto and key controls are checked by source/render checks; browser clicks are not claimed unless a browser run says so.
- **Result:** Done. `npm run check` 70/70 pass; `node scripts/usa-map-pi-check.mjs --role all` 608 passed, 0 failed; `npx vite build` exit 0; iOS static checks passed. Against a fresh relay data folder: new wallet balance 0, create without funds rejected ("Not enough wallet balance"), demo top-up to 5,000,000 micros, create succeeded and charged 1,000 micros to 4,999,000, duplicate "  BOX   a " rejected with the balance unchanged. The relay on port 4173 was restarted with the new code and its local mailbox data file was moved to `mailboxes.before-p074.json.bak` (old wallets had trial money and duplicate names). The key download/upload/paste buttons and the howto were checked as rendered HTML and built JS, not by clicking in a browser. A real paid top-up still needs a Stripe test-mode or Circle sandbox key. See `doc/verification.md` section 53.

## P-075 — Pay at create ($0.01), password-manager key saving, industrial-grade checks, and Pi work distribution

- **Prompt:** "i don't see how the user can pay creating the mailbox. price the mailbox at $0.01", then "and offer to save the key to Apple's Passwords Key and the similar one on Android Pass Key wallet", then "make this industrial grade app. break down the task and distribute the work to pi boards."
- **Requirements:**
  - R102. A mailbox costs $0.01 (10,000 micros) per 30 days in the shared contract and both mobile copies. The Mailboxes tab shows the payment step (wallet balance and Add buttons) directly before Create & pay $0.01 and before Renew — $0.01, so a user can see how to pay when creating or renewing. A create or renew with not enough balance is refused and points to the Add buttons.
  - R103. The web Mailboxes tab offers "Save key to Apple Passwords / Google Password Manager" (Credential Management API `PasswordCredential`; when a browser lacks it, the key file downloads instead with a clear message). Android offers "Save key to Google Password Manager" through Android Credential Manager `CreatePasswordRequest`. iOS offers "Save key to Apple Passwords" by saving the key JSON to synchronizable iCloud Keychain. The key stays on the device/vault; the relay never sees the private key.
  - R104. The work is broken into tasks and assigned to the Pi boards: pi03 checks web and Lean proofs, pi05 checks Android, and pi10 checks iOS by pulling the pushed commit and running `scripts/usa-map-pi-check.mjs --role <role>`.
- **Changes:**
  - Contract copies: `components/usa-map/shared/contract.json`, Android main/test copies, and the iOS resource copy set `mailbox.priceMicros` to 10000; web/Kotlin/Swift tests and `scripts/usa-map-pi-check.mjs` expect $0.01.
  - `server/render.js` puts a "Pay for your mailbox · $0.01 / 30 days" box (wallet line, Add buttons, two steps) before the Create and Renew buttons, adds the Save key to Passwords button, and updates the howto text. `src/client/main.js` adds `mailboxKeyPayload` and `saveMailboxKeyToPasswords`, scrolls to the payment box on an insufficient-balance refusal, and handles the new button. `assets/usa-map.css` styles the payment box.
  - Android `UsaMapState.kt` adds `mailboxKeyExportJson` and `setMailboxStatusMessage`; `UsaMap.kt` adds `saveMailboxKeyToPasswordManager` with `CredentialManager`, `CreatePasswordRequest`, and the Save button; `build.gradle.kts` adds `androidx.credentials:credentials:1.3.0` and `credentials-play-services-auth:1.3.0`.
  - iOS `UsaMapController.swift` adds `saveMailboxKeyToPasswords` using Security framework `SecItemAdd`/`SecItemUpdate` with `kSecAttrSynchronizable`; `UsaMapView.swift` adds the button.
  - `scripts/usa-map-cdp-check.mjs` expects $4.99, $4.98, and $9.98, checks the payment step and the Save key button, and waits for the mailbox list to return before checking the wallet.
  - `doc/mailbox-howto.md` is updated for $0.01 and password-manager saving.
- **Acceptance criteria:**
  - AC251. The contract price is 10,000 micros ($0.01) on web, Android, and iOS; an unfunded create is refused; a funded create and renew each charge $0.01; the Mailboxes tab shows the payment step before Create & pay and before Renew.
  - AC252. The Save key button exists on web, Android, and iOS and uses the platform password-manager/passkey wallet APIs (web `navigator.credentials.store`, Android `CreatePasswordRequest`, iOS synchronizable Keychain). The button clicks are not claimed as browser/device-verified unless a run says so.
  - AC253. `npm run check`, the Pi check script, `npx vite build`, and the CDP check pass; the commit is pushed; the Pi boards run their role checks and the results are recorded.
- **Result:** Done. `npm run check` 70/70, `node scripts/usa-map-pi-check.mjs --role all` 619/0, `npx vite build` exit 0, and the headless Chrome CDP flow passed with zero console errors (wallet $0 → $4.99 after create ($0.01) → $4.98 after renew ($0.01) → $9.98 after a $5.00 demo top-up; payment step and Save key button found). The password-manager buttons were not clicked in a browser, on an Android emulator, or on an iOS simulator; Android unit tests (`./gradlew :usamap:testDebugUnitTest`) and iOS package tests (18/18) pass. Pi boards on `f02d78c`: pi03 web 276/0 + proofs 60/0, pi05 android 193/0, pi10 ios 177/0 (706/0). A real paid top-up still needs a Stripe test-mode or Circle sandbox key. See `doc/verification.md` section 54.

## P-076 — A wallet top-up must not add fake money when no payment provider is set

- **Prompt:** "i still don't see the real payment workflow.  i can add money into the wallet which is bogus."
- **Requirement taken from this prompt:**
  - R105. With no payment provider key, the relay must not credit a wallet: the Mailboxes tab shows no Add buttons, and a top-up request is refused with a message that names `STRIPE_SECRET_KEY` (Stripe card), `CIRCLE_API_KEY` (USDC), and `USA_PAYMENT_PROVIDER=demo` (local play money only).
  - R106. When `STRIPE_SECRET_KEY` is set, the Add button opens Stripe Checkout for a real card payment and the wallet is credited once, only after the relay confirms the paid session with Stripe server-side. Demo play money is available only with an explicit `USA_PAYMENT_PROVIDER=demo` and stays labelled "Demo mode — no real charge".
- **Changes:**
  - New `server/payments/unconfigured.js` provider with no top-up packs; `createTopUp` returns a refusal error and never credits. `server/payments/index.js` makes it the fallback when no key is set; `demo` now requires `USA_PAYMENT_PROVIDER=demo`. `server/index.js` comment is updated.
  - `src/client/main.js` shows the "Real payment is not active" note in the top-up box when the provider is `unconfigured`; `server/render.js` payment hints no longer assume an Add button is always present and the howto explains the three modes.
  - `scripts/usa-map-pi-check.mjs` checks the new provider and client tokens; `tests/usa-map-web.test.ts` expects the `unconfigured` default and adds a test that its top-up is refused.
  - `.env.example`, `README.md`, `doc/mailbox-howto.md`, `doc/README.md`, and `components/usa-map/README.md` describe the real Stripe card flow and the explicit demo opt-in.
- **Acceptance criteria:**
  - AC254. A relay started with no payment keys reports `funding.provider = "unconfigured"`, has no top-up options, refuses `POST /api/usa/mailboxes/wallet/topup`, and keeps the wallet balance at $0.
  - AC255. `USA_PAYMENT_PROVIDER=demo` still credits labelled play money, and with `STRIPE_SECRET_KEY` set the Add button leads to Stripe Checkout and the return flow credits only a paid session.
  - AC256. `npm run check`, the Pi check script, `npx vite build`, the demo-mode CDP check, and the Pi board role checks pass; the commit is pushed; results are recorded.
- **Result:** Done for the no-fake-money refusal. `npm run check` 71/71, `node scripts/usa-map-pi-check.mjs --role all` 629/0, `npx vite build` exit 0. A relay with no keys refused the top-up and kept the balance at $0; the demo-mode CDP flow passed with zero console errors. Pi boards on `676f6f2`: pi03 web 286/0 + proofs 60/0, pi05 android 193/0, pi10 ios 177/0 (716/0). A real Stripe card top-up was not run because no Stripe test or live key is available here. See `doc/verification.md` section 55.
