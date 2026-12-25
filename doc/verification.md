# Verification Record

- **Date:** 2026-12-25 (updated after P-013, P-014, and P-015)
- **Environment:** macOS (darwin), Node v26.15.1, npm 11.21.3, Python 3.14.6, Lean 4.37.1, headless Google Chrome 159, Chrome DevTools Protocol for device emulation and scripted interaction.
- **Local server:** `npm start` → `python3 -m http.server 4173 --bind 127.0.0.1` → HTTP 200 at `http://127.0.0.1:4173/`.

## 1. Automated checks

### Syntax and unit tests — `npm run check`

Result: **exit 0; 11 tests, 11 pass, 0 fail.**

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
✔ layoutFlavourGraph is deterministic and keeps nodes inside the stage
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

See `proofs/README.md` for how each theorem maps to `src/logic.js` and where the formal model stops. `buildFlavourGraph` and `layoutFlavourGraph` are covered by the two new unit tests; the force layout is not proved in Lean (assumption A-025).

### PWA files and service-worker registration

- `node --check sw.js` → exit 0.
- `manifest.webmanifest` parsed as JSON: name “Foodienod”, icons `assets/icon-192.png` (192×192), `assets/icon-512.png` (512×512), and `assets/favicon.svg` (any).
- In headless Chrome at `http://127.0.0.1:4173/`, `navigator.serviceWorker.ready` resolved with active worker `http://127.0.0.1:4173/sw.js`, scope `http://127.0.0.1:4173/`, and cache `foodienod-shell-v2`.

## 2. Browser render check

Fresh browser state on the current build showed:

| Check | Observed |
| --- | --- |
| Initial graph nodes | 57 (11 dish, 46 ingredient) |
| Initial graph edges | 80 |
| Graph stats shown in studio header | Dishes 11 · Ingredients 46 · Links 80 |
| Empty graph state | None; the full sample graph is visible before any pick |
| Initial match panel | “What are you craving?” with starter pairings |
| Feed cards on Popular | 4 |
| Chef highlight cards | 2 |
| Local offer cards | 4 |
| Desktop studio | shell 1160 × 1652 px; graph stage 1052 × 860 px |
| Mobile studio | shell 358 × 1720 px; graph stage 330 × 591 px, compact mode |
| Page console errors | 0 |

## 3. Scripted interaction runs (Chrome DevTools Protocol)

### Graph run (P-013, P-014)

Fresh state cleared first. Real DOM clicks and key events were dispatched against the current build.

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

### Regression run on the current build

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
| Desktop 1440 × 1000 | 1440 | 1425 (scrollbar inset) | None |
| Mobile 390 × 844 (mobile mode, DPR 2) | 390 | 390 | None |

Screenshots reviewed after capture (files in `doc/screenshots/`):

- `desktop-full.jpg` — full page at 1440 px, 5018 px tall.
- `mobile-full.jpg` — full page at 390 CSS px, 8161 CSS px tall (780 × 16322 raw px).
- `graph-sample.jpg` — studio with the full sample network before any pick (11 dishes, 46 ingredients, 80 links).
- `studio-graph.jpg` — Tomato + Basil selected: network highlighted, best dish node and recipe button, “Also matches” card.
- `graph-mobile.jpg` — phone studio with Tomato + Basil selected: compact graph with labels only for selected ingredients and best dish.
- `recipe-dialog.jpg` — Margherita Pizza dialog: origin, tags, ingredient amounts, chef’s note, numbered method, story.

Visual findings after the final layout tuning:

- The graph is the largest block in the studio and fills the stage width. On desktop it shows every sample dish and ingredient with edges, labels, a legend, zoom buttons, and Fit.
- Nodes and edges are spread across the stage instead of clustering on the borders. Labels sit in a separate top SVG layer so node circles do not hide dish names; dish names use up to two lines.
- A few long dish labels still sit close to neighbouring nodes on the dense desktop graph, but they remain readable. On phones, labels are hidden except for selected ingredients and the best dish to avoid clutter.
- The hero, controls, match panel, feed, and dialogs show no clipped content or overlapping controls at either width.

## 5. Documentation checks

- `doc/requirements.md` has P-001 to P-015 in order with prompt quotes and R1–R25 mapped to status and evidence.
- `doc/thinking-log.md` has T-001 to T-011 in order.
- `doc/assumptions.md` has A-001 to A-026 (A-006 note and A-026 record the move from 2–3 picks to 2+ picks).
- `doc/decisions.md` has D-001 to D-018.
- `doc/task-plan.md` and `doc/board-tasks.csv` still contain the plan and 27 task rows.
- `README.md` and `doc/README.md` point to the docs and run commands.

## 6. Not verified / blocked

| Item | Status | Reason / next step |
| --- | --- | --- |
| GitHub push | **Done (P-015)** | User completed the device login. Public repo created at https://github.com/wpoosanguansit/foodienod; `origin` set; `main` pushed and tracks `origin/main`. `git ls-remote origin` shows `4099d8e` on `refs/heads/main`, the same as local `HEAD`; `git status -sb` shows no local changes. |
| Task-board distribution | **Blocked** | No board CLI or board tool was available; Rex sessions are terminal workspaces and were left unchanged. Import `doc/board-tasks.csv` once a board is connected. |
| PWA install and offline mode on a physical phone | Not checked | Service worker registration and cache v2 were verified on localhost. The actual install prompt, standalone launch, and offline reload on physical iOS/Android devices were not exercised. |
| Safari, Firefox, and older browsers | Not checked | Only headless Chrome was tested. |
| Screen-reader and formal WCAG audit | Not checked | Best-effort semantics, labels, focus handling, keyboard node activation, and live regions are present. |
| Real multi-user sync | Not applicable yet | No backend. All notes, recipes, support, and saves stay in one browser profile. |
| Real offers or promotions | Not applicable yet | Offers are fictional and labelled “Demo offer”. |
| Clipboard success in every context | Not checked in this run | The copy button and fallback path were exercised in the earlier baseline run; clipboard contents were not asserted. |
| Lean proofs for DOM/UI code or graph layout | Not claimed | Lean covers the pure rule model only. See assumptions A-014, A-015, and A-025. |

## 7. Git and GitHub state

- The project is a Git repository on branch `main`, tracking `origin/main`.
- Baseline commit: `5d0bc9d` (initial prototype and docs).
- Graph update commit: `4099d8e` (large sample graph and 2+ picks). Both are pushed.
- Remote: `origin` = `https://github.com/wpoosanguansit/foodienod.git`.
- Repository: public, `https://github.com/wpoosanguansit/foodienod`, default branch `main`.
- Login: GitHub CLI as `wpoosanguansit` through device login; token is stored in the system keyring and refreshes automatically.
