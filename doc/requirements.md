# Requirements Log

This file records every user prompt in order, with the requirements taken from it. It is append-only: do not rewrite earlier entries. Add the next prompt as `P-016`, and keep the numbering sequential.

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
| R18 | Lean proofs for all code | P-010 | Partial | Lean 4 proofs cover the pure rule model (including the 2+ selection rule); 11 JS unit tests cover all pure helpers including graph build/layout; browser run covers UI. See gap note below |
| R19 | Make every assumption explicit | P-010 | Done | `doc/assumptions.md` |
| R20 | Lay out a step-by-step plan and distribute tasks to boards that are still online | P-011 | Partial / Blocked | Plan and board-ready CSV are complete; no connected task board was available |
| R21 | Always push code to the GitHub repo | P-012, P-015 | Done | Public repo https://github.com/wpoosanguansit/foodienod; `origin` set; `main` pushed and tracks `origin/main` |
| R22 | The ingredient graph is a real node-link network that takes up most of the page | P-013 | Done | Full-width studio graph (86vh tall on desktop, 70vh on mobile) with 57 sample nodes and 80 edges, pan, zoom, fit, and legend |
| R23 | Fill the graph with sample data | P-013 | Done | Graph is built from all 11 sample dishes, 46 ingredients, and 80 dish-ingredient links; user recipes add to it |
| R24 | The user can select 2 or more ingredients to get to the dish | P-014 | Done | Ingredient nodes are clickable; 2, 3, or 4 picks that a dish uses produce the dish; no upper limit; every pick must be used |
| R25 | The code is visible on GitHub in a repository the user can open | P-015 | Done | `https://github.com/wpoosanguansit/foodienod` is public; `main` at `4099d8e` matches the local branch |

## Gaps and interpretations

- **R5/R6/R8 (real online service).** This repository is a client-side prototype. It has no server, database, login, moderation, real offer redemption, or payment flow. Data stays in the browser. See the coverage table at the end.
- **R15 (mobile).** The mobile implementation is a responsive PWA: manifest, icons, service worker, safe-area viewport, and mobile layout. A native App Store / Play Store package is not built yet (assumption A-005).
- **R18 (Lean proofs).** Lean is installed and `proofs/Foodienod.lean` proves the core rules around selection size, matching, ID sanitizing, text limits, toggling, and search filtering. DOM, CSS, graph layout, and browser API code cannot be directly proved in this Lean model. Unit tests and browser checks cover those parts. See assumption A-014, A-025 and `proofs/README.md`.
- **P-003 vs P-014 (selection size).** P-003 originally kept picks to 2 or 3. P-014 asks for 2 or more. The upper limit is removed: a dish matches when it uses every pick and there are at least 2 picks. Assumption A-026 records this change.
- **R20 (board distribution).** No task-board tool or CLI was found in the environment, and `gh` is not authenticated. The plan, task list, and ready-to-import CSV are in `doc/task-plan.md` and `doc/board-tasks.csv`. Nothing was sent to unrelated terminal sessions.
- **R21 (GitHub push).** At first there was no Git repository, no remote, and no GitHub login or token. Local commits were made. In P-015 the user completed the GitHub device login, the public repository `wpoosanguansit/foodienod` was created, `origin` was added, and `main` was pushed. See T-011.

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

## Coverage and gaps

| Area | In this prototype | Needed for the real online service |
| --- | --- | --- |
| Ingredient graph | Full sample graph (11 dishes, 46 ingredients, 80 links), 2+ picks with no upper limit, graph nodes, featured chips, custom input, matched dish, alternative matches, pan/zoom | Larger ingredient ontology, synonyms, allergens, dietary rules, personalisation, graph clustering |
| Recipes and search | 11 seed recipes plus local submissions, search, shared recipe dialog, country/origin/story | Server-backed recipes, media, versioning, moderation, review workflow |
| Community feed | Popular/New tabs, likes, chef backing, local tasting notes | Accounts, shared feed, comments, follows, reporting and moderation |
| Chef tools | Chef test posts, backs, chef highlights, recipe submission for all users | Verified chef profiles, authoring studio, structured feedback, scheduling for highlights |
| Local offers | Area filter, save, copy code, demo labels | Restaurant accounts, real offer rules, expiry, redemption, billing, anti-fraud |
| Web and mobile | Responsive web app, PWA manifest, icons, service worker | HTTPS hosting, install testing on real devices, native packaging if needed |
| Proofs and tests | Lean model proofs, 11 unit tests, headless browser run | Backend/API property proofs, CI, accessibility audit, broader browser matrix, formally verified graph layout |
| Accounts and safety | None | Auth, privacy policy, content rules, rate limits, data deletion, legal review |
| Delivery | Local Git commit | GitHub remote, CI pipeline, hosting, monitoring |
