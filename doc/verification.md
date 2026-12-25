# Verification Record

- **Date:** 2026-12-25 (updated after P-024)
- **Environment:** macOS (darwin), Node v26.15.1, npm 11.21.3, Python 3.14.6, Lean 4.37.1, headless Google Chrome 159, Chrome DevTools Protocol for device emulation and scripted interaction.
- **Local server:** `npm start` → `python3 -m http.server 4173 --bind 127.0.0.1` → HTTP 200 at `http://127.0.0.1:4173/`.

## 1. Automated checks

### Syntax and unit tests — `npm run check`

Result: **exit 0; 14 tests, 14 pass, 0 fail.**

```text
✔ toggleId adds and removes an id without changing the input
✔ sanitizeIds keeps only known, unique ids
✔ text helpers trim, limit, and capitalize safely
✔ normalizeIngredient handles plurals, aliases, and punctuation
✔ findDishMatches requires at least 2 picks and uses every pick
✔ every starter pairing has at least one real dish
✔ searchDishes finds names, countries, and ingredients
✔ recipe line parsing keeps labels, amounts, and steps
✔ seed recipes carry complete detail for every dish
✔ buildFlavourGraph links every sample dish and ingredient
✔ resolveSection maps hashes to a known section and falls back to the graph
✔ rankPopularDishes ranks by current feed activity and local support
✔ layoutFlavourGraph is deterministic and keeps nodes inside the stage
✔ dishIngredientKeys returns normalized unique keys for a dish
```

All six `src/*.js` files also pass `node --check`.

### Lean proofs — `npm run proof`

Result: **exit 0, no warnings.**

Command: `lean proofs/Foodienod.lean` (Lean 4.37.1, no Mathlib).

The file checks these declarations:

- `match_has_valid_size` and `match_uses_every_pick` — now `ValidSelection n := 2 ≤ n` (no upper bound)
- `four_picks_can_match` — four picks match when the dish uses all four (replaces the old `four_picks_do_not_match`)
- `sanitize_members_are_original_and_allowed` and `sanitize_does_not_grow`
- `clamp_respects_limit`
- `toggle_grows_by_at_most_one`
- `search_results_satisfy_filter`

See `proofs/README.md` for how each theorem maps to `src/logic.js` and where the formal model stops. `buildFlavourGraph` and `layoutFlavourGraph` are covered by unit tests; the force layout is not proved in Lean (assumption A-025). The display helpers `resolveSection`, `rankPopularDishes` (P-016), and `dishIngredientKeys` (P-022) are tested in JS only (assumption A-029).

### PWA files and service-worker registration

- `node --check sw.js` → exit 0.
- `manifest.webmanifest` parsed as JSON: name “Foodienod”, icons `assets/icon-192.png` (192×192), `assets/icon-512.png` (512×512), and `assets/favicon.svg` (any).
- In headless Chrome at `http://127.0.0.1:4173/`, `navigator.serviceWorker.ready` resolved with active worker `http://127.0.0.1:4173/sw.js`; `caches.keys()` returned `["foodienod-shell-v6"]`.
- `manifest.webmanifest` `theme_color` and `background_color` are `#ffffff`; `index.html` meta theme-color is `#ffffff`.

## 2. Browser render check

Fresh browser state on the current build showed:

| Check | Observed |
| --- | --- |
| Default view | Graph tab active; only the `#studio` panel is visible |
| Initial graph nodes | 57 (11 dish, 46 ingredient) |
| Initial graph edges | 80 |
| Graph stats shown in studio header | Dishes 11 · Ingredients 46 · Links 80 |
| Empty graph state | None; the full sample graph is visible before any pick |
| Initial match panel | “What are you craving?” with “Popular right now” (3 dishes) and starter pairings |
| Popular highlight at start | 3 dish nodes, 22 edges, 3 dish labels: Charred Corn Ragu 128 votes, Miso Peach Sorbet 86 votes, Coffee Beet Tamal 64 votes |
| Graph view controls | Floating map-style pad with 3 buttons (+ Zoom in, − Zoom out, Fit graph to screen); no Actions button or menu |
| Recipe dialog | Footer has “Show on the graph →” next to “Back to the kitchen” |
| Feed cards on Popular | 4 |
| Chef highlight cards | 2 |
| Local offer cards | 4 |
| Desktop 1440 × 1000 | Graph stage 1440 × 860 px (full viewport width), starts at y = 409 px; 591 px of graph visible in the first screen |
| Mobile 390 × 844 | Graph stage 390 × 591 px, starts at y = 488 px; 356 px visible; compact mode |
| Page background | `rgb(255, 255, 255)` on `html` and `body` |
| Graph stage box | computed background transparent, background-image none, border 0, border-radius 0, box-shadow none |
| Page console errors | 0 |

## 3. Scripted interaction runs (Chrome DevTools Protocol)

### Graph run (P-013, P-014)

Fresh state cleared first. Real DOM clicks and key events were dispatched against the build at the time (the zoom buttons moved into the floating pad in P-021).

| Flow | Observed |
| --- | --- |
| Initial desktop graph | 57 nodes, 80 edges; count pill “0 of 2 min”; no dimmed nodes |
| Click graph ingredient Tomato, then Basil | 2 selected ingredients; best dish “Margherita Pizza”; count “2 selected”; 50 nodes dimmed; 1 best dish |
| Remove both, then click four graph ingredients: pizza dough, tomato, mozzarella, basil | 4 selected; best dish still “Margherita Pizza”; count “4 selected” |
| Click the best dish node | Recipe dialog opens; title “Margherita Pizza”; 5 steps; origin “Italy · Naples, Campania” |
| Zoom in, then Fit | Viewport transform `translate(-115.5 -94.4) scale(1.220)` → `translate(0.0 0.0) scale(1.000)` |
| Drag the desktop graph | Viewport transform changed to `translate(60.0 50.0) scale(1.000)` |
| Focus Mango node and press Enter | Ingredient count changed to “5 selected” |
| Initial mobile graph (390 × 844) | 57 nodes, 80 edges; compact mode; count “0 of 2 min”; no overflow (`scrollWidth` 390 = `innerWidth` 390) |
| Click mobile graph Tomato, then Basil | “Margherita Pizza”; count “2 selected”; 1 best dish |
| Page errors during graph run | 0 |

A deterministic layout check also measured the closest pair of node centres: 59.2 px on desktop (stage 1052 × 860) and 30.9 px on phone (stage 330 × 591). The minimum-repulsion tuning and final spread-to-fit step were added after the first screenshot showed nodes crowded against the stage edges.

### Tabs, Popular now, and layout run (P-016 to P-022)

Fresh browser state cleared first. Run at 1440 × 1000 and 390 × 844. Final run after P-023, with the Actions button removed.

| Flow | Observed |
| --- | --- |
| Fresh load | Hash empty; selected tab `studio`; visible panel `[studio]` |
| Layout at 1440 × 1000 | Header 125 px, front bar 166 px, studio shell top 380 px, stage top 409 px, stage 1440 × 860 px, 591 px visible |
| Layout at 390 × 844 | Header 106 px, compact mode, stage top 488 px, stage 390 × 591 px, 356 px visible |
| Popular list on graph start | Charred Corn Ragu 128 votes, Miso Peach Sorbet 86 votes, Coffee Beet Tamal 64 votes; 3 popular dish nodes, 22 popular edges, 3 popular dish labels |
| Click first popular item | Recipe dialog opens; title “Charred Corn Ragu”; 5 steps (desktop and mobile) |
| Click Community tab | Hash `#community`; visible `[community]`; feed view “Popular”; 4 posts; first dish “Charred Corn Ragu”; panel top 125 px |
| Click Local offers tab | Hash `#local`; visible `[local]`; 4 offers; 4 area chips |
| Browser Back twice | `#community` → `#studio`, with the matching tab selected each time |
| ArrowRight, then End on the tab bar | Focus moves to Community, then to Local offers |
| Set `#local` and reload | Local offers panel stays visible after reload |
| Like Coffee Beet Tamal in Community, then open the Graph tab | Its popular score changes from 64 votes to 65 votes |
| Select Tomato and Basil on the graph | Best match “Margherita Pizza”; 2 selected; popular nodes 3 → 0; popular list cleared; 50 nodes dimmed |
| Press `/` on the Local offers tab | Graph tab opens; focus moves to the recipe search input |
| Search “shakshuka” and open the result | Recipe dialog “Shakshuka”, 5 steps; focus returns to the search input after close |
| “Share a recipe” from the header with “Lemon Orzo” | Dialog closes; Community tab becomes active (`#community`); feed view “New”; card with “Lemon Orzo” present and focused |
| Mobile overflow | Initial 390 / 390 (scrollHeight 2363); Community 390 / 390 (3607); Local offers 390 / 390 (2296) |
| Page console errors | 0 |

### Graph controls run (P-021, P-023)

Fresh state, Graph tab, 1440 × 1000 and 390 × 844. The P-021 run tested the Actions dropdown; P-023 removed it, so the final run below checks the pad only.

| Flow | Observed |
| --- | --- |
| Pad in DOM (desktop) | 3 buttons: Zoom in (+), Zoom out (−), Fit graph to screen; 40 × 40 px each; controls rect 1258–1300 × 421–543 inside the stage (0–1440 × 409–1269) |
| Actions button / menu | `[data-graph-menu-toggle]` absent; `#graph-actions-menu` absent; `[data-graph-action]` count 0; the word “Actions” is not in `#studio` text |
| Zoom in | `translate(0.0 0.0) scale(1.000)` → `translate(-158.4 -94.6) scale(1.220)` |
| Zoom out | `translate(-158.4 -94.6) scale(1.220)` → `translate(0.0 -0.0) scale(1.000)` |
| Fit | `translate(0.0 0.0) scale(1.000)` |
| Desktop width overflow | None (`scrollWidth` 1440 = `innerWidth` 1440) |
| Pad mobile 390 × 844 | 3 buttons of 36 × 36 px; controls rect 336–374 × 496–606 inside the stage (0–390 × 488+); zoom in gives `scale(1.220)`; Fit resets |
| Mobile overflow | `scrollWidth` 390 = `innerWidth` 390 |
| Page console errors | 0 |
| Earlier P-021 run (now removed) | Menu opened with 4 items; Clear picks disabled with no picks and enabled with 2; clearing restored 3 popular items; Search focused `#dish-search`; Community action switched to `#community`; ArrowDown moved focus; Escape closed and returned focus; outside click and tab switch closed the menu |

### Show-on-graph run (P-022)

Final run after P-023. The script was updated to reload instead of clearing picks through the removed Actions menu.

| Flow | Observed |
| --- | --- |
| Dialog button | Footer button text “Show on the graph →”, visible, inside the dialog footer |
| Feed → Charred Corn Ragu → Show on the graph | Dialog closed; tab `studio`; hash `#studio`; visible `[studio]`; 8 selected ingredient nodes and 8 selected chips; count pill “8 selected”; best title “Charred Corn Ragu”; 1 best node; 48 dimmed nodes; 0 popular nodes; focus on `dish:charred-corn-ragu` (best); announcement “Charred Corn Ragu is selected on the graph with all 8 ingredients.” |
| Popular item → Show on the graph | Tab `studio`; best title “Charred Corn Ragu”; 8 selected nodes; 1 best node |
| Mobile search “Shakshuka” → dialog | 8 selected nodes; best “Shakshuka”; 1 best node; count “8 selected”; best node focused; compact graph; 390 / 390 overflow; button 316 × 44 px inside a 352 px dialog |
| Close-only path | Dialog closed; selection and best dish unchanged (“Shakshuka”, 8 selected) |
| Page console errors | 0 |

### Responsive run (P-018 to P-023)

Fresh state; Graph tab; measured in headless Chrome with device metrics override after the controls change.

| Viewport | `scrollWidth` / `innerWidth` | Container | Graph stage (w × h, top) | Graph height in first screen | Tabs fit | Background |
| --- | --- | --- | --- | --- | --- | --- |
| 320 × 568 phone | 320 / 320 | 288 | 320 × 460, top 485 | 83 px | Yes (288 / 288) | white |
| 390 × 844 phone | 390 / 390 | 358 | 390 × 591, top 488 | 356 px | Yes (358 / 358) | white |
| 768 × 1024 tablet | 768 / 768 | 707 | 768 × 780, top 544 | 480 px | Yes (707 / 707) | white |
| 1024 × 768 laptop | 1024 / 1024 | 960 | 1024 × 660, top 407 | 361 px | Yes (960 / 960) | white |
| 1440 × 1000 desktop | 1440 / 1440 | 1160 | 1440 × 860, top 409 | 591 px | Yes (1160 / 1160) | white |
| 1920 × 1080 wide | 1920 / 1920 | 1400 | 1920 × 929, top 409 | 671 px | Yes (1400 / 1400) | white |
| 844 × 390 landscape phone | 844 / 844 | 780 | 844 × 340, top 354 | 36 px | Yes (780 / 780) | white |

- On every viewport: 57 nodes and 80 edges inside the stage, 3 popular dish highlights, `html` and `body` background `rgb(255, 255, 255)`, body has no background image, zero console errors.
- Tab row fit was also measured at 360 × 780: scroll width 328 = client width 328.
- On the 320 × 568 phone, switching to Community showed `#community`, only the Community panel visible, `scrollWidth` 320 = `innerWidth` 320.
- On the 844 × 390 landscape phone the header is static and the graph starts at y = 354 px after the short-screen rule.
- Service worker cache after these runs: `foodienod-shell-v6`.

### Regression run on the P-013/P-014 build

| Flow | Observed |
| --- | --- |
| Search “shakshuka” and open first result | Title “Shakshuka”; 5 steps; origin “Tunisia / Egypt · North Africa and the Levant” |
| Post tasting note as Sam for Miso Ramen | New tab active; first card dish “Miso Ramen”; badge “Your note” |
| Like the new note | Support count 0 → 1; pressed state true |
| Filter local offers to Riverside | 2 offer cards |
| Save first Riverside offer | Saved count 0 → 1 |
| Submit recipe “Lemon Orzo” (Greece, Crete, story, 3 ingredients, 3 steps) | No form error; New feed first dish “Lemon Orzo”; graph dish count 11 → 12; edge count 80 → 83; 12 dish nodes in graph |
| Search “Lemon Orzo” and open it | Title “Lemon Orzo”; 3 steps; origin “Greece · Crete” |
| Reload page | Lemon Orzo still in dish select; saved count still 1; graph dish count still 12 |
| Page console errors during regression | 0 |

## 4. Layout and visual review

Measured in headless Chrome with device metrics override:

| Viewport | `innerWidth` | `scrollWidth` | Horizontal overflow |
| --- | --- | --- | --- |
| Desktop 1440 × 1000 | 1440 | 1440 | None |
| Mobile 390 × 844 (mobile mode, DPR 2) | 390 | 390 | None |

Screenshots reviewed after capture (files in `doc/screenshots/`):

- `desktop-full.jpg` — full page at 1440 px with the white page, tabs, popular start, and floating graph pad.
- `mobile-full.jpg` — full page at 390 CSS px.
- `studio-graph.jpg` — first screen at 1440 px: header, tabs, compact front bar, search card, studio header, legend, and the floating graph.
- `graph-sample.jpg` — graph with the full sample network before any pick (11 dishes, 46 ingredients, 80 links) and the + / − / Fit pad; no Actions button.
- `graph-mobile.jpg` — phone graph in compact mode.
- `front-mobile.jpg` — phone first screen.
- `tabs-community.jpg`, `tabs-local.jpg` — Community and Local offers tab panels on desktop.
- `mobile-community.jpg` — Community tab on a phone.
- `recipe-dialog.jpg` — full Charred Corn Ragu dialog (scrolled out for the shot): origin, tags, story, ingredient amounts, chef’s note, numbered method, and the “Show on the graph →” footer button.
- `show-on-graph.jpg` — after “Show on the graph”: Graph tab with the dish best match, its 8 ingredients selected, the rest dimmed, and focus ring on the dish node.
- `graph-controls.jpg` — the graph with the map-style + / − / Fit pad floating at the top-right.
- `responsive-1920.jpg`, `responsive-320.jpg`, `responsive-landscape.jpg` — wide desktop, small phone, and landscape phone.

Visual findings after the final layout tuning:

- The graph is the largest block in the studio and fills the stage width. On desktop it shows every sample dish and ingredient with edges, labels, a legend, and the floating pad.
- Nodes and edges are spread across the stage instead of clustering on the borders. Labels sit in a separate top SVG layer so node circles do not hide dish names; dish names use up to two lines.
- A few long dish labels still sit close to neighbouring nodes on the dense desktop graph, but they remain readable. On phones, labels are hidden except for selected ingredients, the best dish, and popular dishes.
- The hero, controls, match panel, feed, and dialogs show no clipped content or overlapping controls at either width.
- The Actions dropdown from P-021 was removed in P-023; the two menu screenshots were deleted.

## 5. Documentation checks

- `doc/requirements.md` has P-001 to P-024 in order with prompt quotes and R1–R36 mapped to status and evidence (R33 recorded as partial because P-023 removed the dropdown).
- `doc/thinking-log.md` has T-001 to T-016 in order.
- `doc/assumptions.md` has A-001 to A-036.
- `doc/decisions.md` has D-001 to D-024.
- `doc/recipe-submission-spec.md` exists for P-024 (12 sections: goal, stack, data model, image rules, form/procedure, API, moderation, publishing side effects, security/privacy, acceptance criteria, migration, open questions).
- `doc/task-plan.md` and `doc/board-tasks.csv` contain the plan and 34 task rows (27 baseline + UX-03, UX-04, UX-05 done; REC-01 to REC-04 backlog from the P-024 spec).
- `README.md` and `doc/README.md` point to the docs, run commands, and spec.

## 6. Not verified / blocked

| Item | Status | Reason / next step |
| --- | --- | --- |
| GitHub push | **Done (P-015, kept current)** | User completed the device login. Public repo at https://github.com/wpoosanguansit/foodienod; `origin` set; `main` pushed and tracks `origin/main`. See section 7. |
| Task-board distribution | **Blocked** | No board CLI or board tool was available; Rex sessions are terminal workspaces and were left unchanged. Import `doc/board-tasks.csv` once a board is connected. |
| User picture uploads, database, and API (P-024) | **Not built (spec only)** | P-024 asked for specs. The server, schema, storage, and upload pipeline in `doc/recipe-submission-spec.md` are planned (REC-01 to REC-04). |
| PWA install and offline mode on a physical phone | Not checked | Service worker registration and cache v6 were verified on localhost. The actual install prompt, standalone launch, and offline reload on physical iOS/Android devices were not exercised. |
| Safari, Firefox, and older browsers | Not checked | Only headless Chrome was tested. |
| Screen-reader and formal WCAG audit | Not checked | Best-effort semantics, labels, focus handling, keyboard node activation, and live regions are present. |
| Real multi-user sync | Not applicable yet | No backend. All notes, recipes, support, and saves stay in one browser profile. |
| Real offers or promotions | Not applicable yet | Offers are fictional and labelled “Demo offer”. |
| Clipboard success in every context | Not checked in this run | The copy button and fallback path were exercised in the earlier baseline run; clipboard contents were not asserted. |
| Lean proofs for DOM/UI code or graph layout | Not claimed | Lean covers the pure rule model only. See assumptions A-014, A-015, and A-025. |

## 7. Git and GitHub state

- The project is a Git repository on branch `main`, tracking `origin/main`.
- Commits: `5d0bc9d` (initial prototype and docs), `4099d8e` (large sample graph and 2+ picks), `397aeb6` (PWA, search, recipe dialog, feed, local offers, recipe submission, chef highlights), then the P-016 to P-024 change (tabs, Popular now, white floating graph, map pad, show-on-graph, submission spec, docs) committed and pushed on `main`.
- Remote: `origin` = `https://github.com/wpoosanguansit/foodienod.git`.
- Repository: public, `https://github.com/wpoosanguansit/foodienod`, default branch `main`.
- Login: GitHub CLI as `wpoosanguansit` through device login; token is stored in the system keyring and refreshes automatically.
