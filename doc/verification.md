# Verification Record

- **Date:** 2026-12-25 (updated after P-036)
- **Environment:** macOS (darwin), Node v26.15.1, npm 11.21.3, Rust 1.100.1 / Cargo 1.100.1, Python 3.14.6, Lean 4.37.1, headless Google Chrome 159, Chrome DevTools Protocol for device emulation and scripted interaction.
- **Local server:** `npm start` → `python3 -m http.server 4173 --bind 127.0.0.1` → HTTP 200 at `http://127.0.0.1:4173/`.

## 1. Automated checks

### Syntax and unit tests — `npm run check`

Result: **exit 0; 15 tests, 15 pass, 0 fail.**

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
✔ layoutFlavourGraph uses the dense layout for the full database graph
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

- `doc/requirements.md` has P-001 to P-036 in order with prompt quotes and R1–R52 mapped to status and evidence (R33 recorded as partial because P-023 removed the dropdown; R38, R44, R45 partial; R41 done for the local 3-node cluster; R48, R49 blocked by no running board or compute host; R50 done for database search; R51 done for mouse clicks on graph nodes; R52 done for the full graph and ingredient list).
- `doc/thinking-log.md` has T-001 to T-023 in order.
- `doc/assumptions.md` has A-001 to A-057.
- `doc/decisions.md` has D-001 to D-039.
- `doc/database-guide.md` exists for P-025 to P-029: keyspace, complexity, WAL/snapshots, cluster, operation commands, backup/restore, promotion, security, scale plan, breakdown.
- `doc/recipe-submission-spec.md` exists for P-024 (12 sections: goal, stack, data model, image rules, form/procedure, API, moderation, publishing side effects, security/privacy, acceptance criteria, migration, open questions).
- `doc/task-plan.md` and `doc/board-tasks.csv` contain the plan and 50 task rows (34 earlier + DB-01 to DB-06 done, DB-07 to DB-09 backlog, UX-06 done, API-01 to API-04 done, OPS-04 blocked, OPS-05 backlog).
- `README.md` and `doc/README.md` point to the docs, run commands, database guide, and spec.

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
- The P-025 to P-029 change was committed and pushed on `main`; see the latest `git log` for the commit hash.

## 8. Database verification (P-025 to P-029)

### 8.1 Rust unit tests and build

Command: `cargo test --manifest-path database/Cargo.toml`

Result at P-029: **exit 0; 11 tests passed, 0 failed.** (P-031 added three tests and P-034 added one; current count is **15/15** in section 11.1.)

```text
btree::tests::insert_get_and_replace_work ... ok
btree::tests::range_and_prefix_scans_are_ordered_and_bounded ... ok
btree::tests::remove_rebalances_and_preserves_order ... ok
btree::tests::small_degree_handles_many_removals ... ok
btree::tests::tree_stays_shallow_and_comparisons_are_logarithmic ... ok
store::tests::normalization_matches_the_browser_rules ... ok
store::tests::put_match_search_neighbors_and_metadata ... ok
store::tests::persistence_replays_wal_and_snapshots ... ok
store::tests::update_replaces_old_edges_and_terms_and_delete_cleans_up ... ok
store::tests::invalid_dishes_are_rejected ... ok
store::tests::snapshot_install_replaces_state ... ok
```

`cargo build --release --manifest-path database/Cargo.toml` built `database/target/release/foodienod-db` (about 1.3 MB) with no warnings.

### 8.2 Catalog fetch

Command: `node scripts/fetch-catalog.mjs`

Result: exit 0; 26 TheMealDB letter calls plus the ingredient list and Wikidata SPARQL; no failed letters. Observed counts:

| Field | Count |
| --- | --- |
| `themealdbMealsMapped` | 790 |
| `wikidataRows` → `wikidataDishes` | 9,249 rows → 7,970 unique dishes |
| `seedDishes` | 11 |
| `dishes` | 8,771 |
| `dishesWithImages` | 4,873 |
| `dishesWithIngredients` | 801 |
| `ingredients` | 1,003 |
| `ingredientsWithImages` | 986 |
| `themealdbIngredientRows` | 992 |
| `skippedMeals`, `failedLetters` | 0, 0 |

### 8.3 Full cluster import

Three nodes were started with `bash scripts/db-cluster.sh up`: leader `127.0.0.1:7101`, followers `127.0.0.1:7102` and `127.0.0.1:7103`. The catalog was imported through the leader:

`database/target/release/foodienod-db import --catalog data/catalog/catalog.json --endpoint 127.0.0.1:7101`

Result: 1,003 ingredients and 8,771 dishes in 89 batches; wall time about 3.8 seconds. All three nodes reported the same final state after the failure tests and cleanup:

```json
{"dishes":8771,"ingredients":1003,"links":7932,"steps":5447,"searchTerms":221227,"seq":92,"lastBatchId":"92-1798241320494544000","dishesWithImages":4873,"ingredientsWithImages":986}
```

Read checks on followers:

- `stats` on 7102 and 7103 matched the leader.
- `match tomato basil --limit 5` on 7102 returned Margherita Pizza first (`missingCount 4`, `totalIngredients 6`), then Charred Corn Ragu, Ratatouille, and Summer Pistou.
- `neighbors tomato --limit 3` returned Charred Corn Ragu, Crispy Halloumi Couscous, and Margherita Pizza.
- `neighbors charred-corn-ragu --kind dish` returned the 8 ingredient lines in recipe order (pasta, corn, tomato, chilli, garlic, olive oil, …).
- `get-dish wikidata-q152088` on 7103 returned “fries”, country Belgium, description “deep-fried potatoes”, and a Commons `Special:FilePath/...?width=800` image URL.
- `get-ingredient tomato` on 7102 returned description, `imageUrl` (`TheMealDB .../Tomatoes.png`), and aliases.
- `metadata charred-corn-ragu` returned the tip, chef object, theme, and fictional-demo marker.
- `search "miso soup"` and `get-dish margherita-pizza` worked on follower nodes.

### 8.4 Failure and recovery runs

Test dish: `examples/dish-example.json` (id `db-example-tomato-basil-pasta`). Raw sequence and results:

| Step | Command / action | Observed result |
| --- | --- | --- |
| 1 | Write example dish with all 3 nodes up | `seq 90`, `ops 47`, `replicas 3`, no errors; node3 read returned the dish and metadata |
| 2 | Kill node3; write again through leader | `seq 91`, `replicas 2`, errors listed only `127.0.0.1:7103: Connection refused`; leader and node2 had it |
| 3 | Restart node3 | Log: `follower synced from 127.0.0.1:7101 at seq 91`; node3 read returned the dish; startup took about 15 seconds for 300k keys |
| 4 | Kill node2 and node3; write a different dish (`db-quorum-fail`) through leader | Exit 1: `quorum not reached: need 1 follower ack(s), got 0`; both errors were connection refused; leader `get-dish db-quorum-fail` returned `null` |
| 5 | Restart node2 and node3 | Both synced to `seq 91`; `get-dish db-quorum-fail` returned `null` on both (no ghost write) |
| 6 | Delete example dish through leader | `seq 92`, `replicas 3`, no errors; both followers returned `null` for the id |
| 7 | Kill leader; read Margherita Pizza from node2 | Succeeded: id, name, 6 ingredients, 5 steps |
| 8 | Write through node2 while leader was down | Exit 1: `forward to leader failed: connect 127.0.0.1:7101: Connection refused` |
| 9 | Restart leader; check all nodes | All healthy; identical counts, `seq 92`, same `lastBatchId` |

During the first recovery attempt, a diagnostic check queried node3 while it was still replaying its WAL and syncing; this was a timing mistake in the test command, not a data error. A standalone restart measured about 15 seconds to sync, and the cluster script wait for followers was raised from 30 seconds to 60 seconds.

### 8.5 Picture checks

- TheMealDB ingredient URLs checked with HTTP HEAD: `Chicken`, `Chicken_Breast`, `Olive_Oil`, `Tomatoes`, `Tomato`, `Eggs`, `Egg` — all seven returned HTTP 200 `image/png`.
- Commons URL check: `https://commons.wikimedia.org/wiki/Special:FilePath/Papas%20fritas%20%28plato%29.jpg?width=800` followed redirects and returned HTTP 200 `image/jpeg`, 235,091 bytes.
- Coverage: 4,873 of 8,771 dishes and 986 of 1,003 ingredients have picture URLs. All 5,859 URLs were **not** checked one by one.

### 8.6 Not checked in the database work

| Item | Status | Reason / next step |
| --- | --- | --- |
| Automatic leader election and failover | Not built | Fixed leader; manual promotion in `doc/database-guide.md` section 6.8. DB-08. |
| Multi-host / multi-zone replication | Not built | All three nodes ran on loopback on one machine. DB-08. |
| TLS, authentication, rate limits | Not built | Plain JSON over loopback only. Do not expose ports 7101–7103. DB-08. |
| Millions-of-rows load test | Not run | Verified 8,771 dishes / 300k keys. Sharding and disk-page plan is documented, not implemented. DB-07. |
| Every source picture URL and license | Not verified | Sample checks only; 5,859 URLs and per-image license review are DB-09. |
| Browser UI connected to the Rust database | Graph view done in P-031; recipe finder done in P-034; other views not built | The Graph tab, graph recipe dialog, and recipe finder read `/api/graph` and `/api/search`. Feed, highlights, offers, votes, and submissions still use seed/local data; see sections 10 and 11. |
| Formal Lean proof of the Rust B-tree or server | Not done | 15 Rust tests and cluster failure runs cover the engine; see A-046. |

## 9. Graph node dragging verification (P-030)

Script: `/tmp/foodienod-node-drag-check.mjs` plus `/tmp/foodienod-node-pan-check.mjs`, run in headless Chrome 159 through CDP against `http://127.0.0.1:4173/` with cache disabled. Result: **all checks passed; zero console errors; cache `foodienod-shell-v7`.**

| Check | Observed |
| --- | --- |
| Desktop 1440 × 1000, scale 1 | Dragged `ingredient:tomato` by +72 × +48 screen px: transform (855.2, 519.7) → (927.2, 567.7), delta 72 × 48 |
| Label follows | Label group transform equal to node transform after drag |
| Connected edges follow | 4 edge `d` paths changed; unrelated edges stayed the same |
| Drag does not click | `.chip.is-selected` count stayed 0; 23 popular nodes stayed highlighted; no recipe dialog opened |
| Empty-space pan | On-screen empty SVG point (24, 479): viewport `translate(0.0 0.0) scale(1.000)` → `translate(40.0 20.0) scale(1.000)`; all node positions unchanged; selected chips 0 |
| Fit | Viewport restored to `translate(0.0 0.0) scale(1.000)`; moved node stayed at its user position |
| Arrow key | With node focused, ArrowRight moved it +12 layout units (x 927.2 → 939.2) |
| Drag while zoomed | At scale 1.220, a 61 × 30.5 screen drag moved `ingredient:olive oil` by 50 × 25 layout units (expected 50 × 25) |
| Mobile 390 × 844 | Dragged `ingredient:olive oil` by +28 × +20; transform delta 28 × 20; selected chips 0; `scrollWidth` 390 = `innerWidth` 390 |
| Cache and help | `caches.keys()` = `["foodienod-shell-v7"]`; help text now says “Drag a node to move it” and mentions arrow keys |
| Screenshot | `doc/screenshots/graph-node-dragged.jpg` (graph stage after the desktop drag) |

First pan attempt: the test used a point at y = 1233, below the 1000 px viewport, so no pointer event reached the graph; the rerun picked an on-screen empty SVG point and passed. The R34/R35 click checks were also rechecked here: dragging an ingredient did not select it, and no recipe opened.

**Not checked:** dragging with a physical touch finger on a real phone (mobile viewport was tested with emulated mouse pointer events; `.gnode` has `touch-action: none`); persistence of moved positions across reload (by design session-only); a separate “reset node layout” control (not built; Fit is view-only).

## 10. Database-backed graph verification (P-031 to P-033)

Environment: same date and tools as the top of this file. The test cluster was rebuilt cleanly after the `R` index and B-tree delete fix, then imported through the leader.

### 10.1 Database and API

- `cargo test --manifest-path database/Cargo.toml`: **14 passed, 0 failed at P-031** (P-034 added one test; current count 15/15 in section 11.1). New P-031 tests: `removing_missing_keys_never_changes_the_tree`, `parses_query_strings_and_allows_only_loopback_origins`, `graph_payload_uses_the_source_index_and_dish_edges`; existing store test also checks `dishes_by_source` before and after delete.
- Fresh cluster import: `npm run db:import -- --endpoint 127.0.0.1:7101` → 1,003 ingredients, 8,771/8,771 dishes. All three nodes at `seq 89`, same `lastBatchId`, counts 8,771 dishes / 1,003 ingredients / 7,932 links.
- `curl http://127.0.0.1:7104/api/graph?limit=16` → `{"ok":true}`, `meta`: totalDishes 8,771, totalIngredients 1,003, totalLinks 7,932, shownDishes 16, shownIngredients 78, shownLinks 119, seq 89. 16 dishes (11 seeds, then `themealdb-52764` … `themealdb-52769`), 94 graph nodes, 119 edges.
- Follower read APIs: `http://127.0.0.1:7105/api/graph?limit=2` and `:7106` returned `ok True`, 2 shown dishes, total 8,771 each.
- Replicated write/delete with the new `R` index: put `examples/dish-example.json` through leader 7101 → `seq 90`, `ops 48`, `replicas 3`, no errors; `get-dish` on follower 7103 returned the dish. Delete through follower 7102 (forwarded to leader) → `seq 91`, `ops 44`, `replicas 3`; all three nodes then reported 8,771 dishes and `seq 91` with the same `lastBatchId`. `delete-dish does-not-exist` returned `error: dish 'does-not-exist' not found`; node1 and the HTTP API stayed healthy.
- `GET /api/health` on 7104 returned `ok:true` with stats. No automated HTTP socket test was added; route parsing, query decoding, CORS, and payload shape are unit-tested directly.

### 10.2 Browser check

Script: `/tmp/foodienod-db-graph-check.mjs` in headless Chrome 159 via CDP, cache disabled, `localStorage` cleared, 1440 × 1000 and 390 × 844.

| Check | Observed |
| --- | --- |
| Source note | `Rust database · 8,771 dishes · 1,003 ingredients · showing 16` |
| Visible graph stats | Dishes 16, Ingredients 78, Links 119 |
| Graph DOM | 94 `.gnode` (16 dish, 78 ingredient), 119 `.gedge`; has seed `dish:margherita-pizza` and TheMealDB `dish:themealdb-52764` … `52769` |
| Network | Resource timing included `http://127.0.0.1:7104/api/graph?limit=16` |
| ARIA | `Graph of 16 dishes linked to 78 ingredients from the Foodienod database` |
| Popular now | 23 popular nodes highlighted on the initial graph |
| DB dish recipe | Clicked `dish:themealdb-52764` → dialog `Garides Saganaki`, meta `Recipe details not stated by source`, 8 ingredient lines, 5 steps, Show on the graph button present |
| Show on the graph | Best title `Garides Saganaki`, 8 selected nodes, 1 best node, count pill `8 selected`, Graph tab active |
| Pairing | Tomato + basil → best title `Margherita Pizza`, 2 selected nodes, 1 best node |
| Node drag after DB load | Dragged `ingredient:bread` by +48 × +30 → layout delta 48 × 30; selected chips 0; recipe dialog stayed closed |
| Mobile 390 × 844 | Source note present; 94 nodes (16 dishes); `scrollWidth` 390 = `innerWidth` 390 |
| Cache | `caches.keys()` = `["foodienod-shell-v8"]` at P-031; v9 after P-034 |
| Console | Zero errors and zero exceptions |
| Screenshot | `doc/screenshots/graph-database.jpg` — inspected; 11 seed dishes + 5 TheMealDB dishes are visible. Long ingredient labels overlap in a few crowded spots (cosmetic follow-up). |

A first script run used the wrong TheMealDB id (`themealdb-52772`) and a second run tried to click a pairing button that is intentionally hidden while picks are active; both were test-script mistakes, fixed by selecting the first real TheMealDB node and removing the extra click. The product checks above then passed.

### 10.3 Board and hosting checks (P-032, P-033)

- `lsof -nP -iTCP -sTCP:LISTEN`: no task-board service; listening items were system services, Zed, Python 4173, Chrome 9222, and the database ports.
- Bundled board CLIs: `linear`, `trello`, `notion`, `asana`, `clickup`, `jira` absent. `gh` is logged in as `wpoosanguansit`, token scopes `gist`, `read:org`, `repo`; `gh project list --owner wpoosanguansit` fails with “missing required scopes [read:project]”.
- Rex: sessions `amber-marsh` (idle shell, `Documents/Projects/rex`), `dusty-reef` (idle shell, `~`), `Tutor` (this session); actions are tutor/system actions, not a task board.
- Result: nothing posted; OPS-01 and OPS-04 remain Blocked. No task board is a compute host, so remote database hosting is Backlog OPS-05. CSV had 50 data rows at P-032 (Done 28, Blocked 2, Backlog 20); after P-034 it has 51 (Done 29, Blocked 2, Backlog 20).

### 10.4 Not checked / still open

- Offline fallback when all three HTTP ports are down was built and the fallback branch is code-reviewed, but not exercised in a browser run; the graph fields and source note for the fallback are the existing static sample (11 dishes / 46 ingredients / 80 links).
- Full cluster failure suite (follower loss, two-follower quorum fail, leader down/restart, follower recovery) was run in P-025/P-029 before the `R` index change; P-031 re-ran a fresh import and a replicated put/delete plus follower API reads, not the whole failure table. `BTree::remove` missing-key behaviour is covered by a new unit test.
- Physical phone touch drag, screen reader pass, multi-host TLS/hosted deployment, and write API for browser submissions were not tested/built.
- Search was not database-backed at P-031; P-034 added it and section 11 covers the new check. Community feed, highlights, offers, votes, and submissions are still not database-backed (A-048, A-052).

## 11. Database-backed recipe search verification (P-034)

Environment: same date and tools as the top of this file. The cluster was rebuilt from the P-034 release binary and started on the same three nodes; all nodes reported 8,771 dishes, 1,003 ingredients, 7,932 links, and `seq 91`. The follow-up prompt was “please continue”; the chosen scope was database-backed recipe search.

### 11.1 Database and API

- `cargo test --manifest-path database/Cargo.toml`: **15 passed, 0 failed.** New test: `search_payload_returns_full_dishes_with_scores` (two dishes, scores > 0, full ingredients, empty query for no match).
- `curl 'http://127.0.0.1:7104/api/search?q=paella&limit=3'` → 3 results: `themealdb-53151 Paella` (score 8, 14 ingredients, 10 steps), `wikidata-q212121 paella` (score 8, 0 ingredients, 0 steps), `themealdb-52942 Roast fennel and aubergine paella` (score 8, 15 ingredients, 4 steps).
- Follower search APIs: `http://127.0.0.1:7105/api/search?q=ramen&limit=1` and `:7106` returned `Miso Ramen`.
- Limits: `limit=999` → `limit 20` with 20 results; empty/no `q` → `{"ok":true,"query":"","results":[]}`.
- The route reads through the existing prefix index and then point-reads each result dish; it adds no new index and no write route.

### 11.2 Browser check

Script: `/tmp/foodienod-db-search-check.mjs` in headless Chrome 159 via CDP, cache disabled, service worker bypassed, `localStorage` cleared, 1440 × 1000 and 390 × 844. Result: **9 check groups passed, exit 0, zero console errors and exceptions.**

| Check | Observed |
| --- | --- |
| Initial graph | Source note `Rust database · 8,771 dishes · 1,003 ingredients · showing 16`; 94 nodes (16 dishes), 119 edges |
| Search request and results | Typed `paella`: 6 results and resource `http://127.0.0.1:7104/api/search?q=paella&limit=8`; first three were Paella, Wikidata paella, and Roast fennel and aubergine paella; recipe rows showed “Open recipe →”, Wikidata showed “Open dish →” |
| Wikidata recipe dialog | Clicked Wikidata `paella` → title `paella`, meta `Recipe details not stated by source`, ingredient note `This source gives no ingredient list yet.`, step note `This source gives no cooking steps yet.`, 0 ingredients, 0 steps |
| TheMealDB recipe dialog | Clicked `themealdb-53151` → title `Paella`, 14 ingredients, 10 steps |
| Show on the graph | Best title `Paella`, best node `Paella — dish`, 17 dishes, 105 nodes, 133 edges, 14 selected nodes, count pill `14 selected`, Graph tab active |
| Ramen search and dialog | Typed `ramen`: 6 results; first was `themealdb-53193 Drunken noodles (pad kee mao)` with “Open recipe →”; it opened with 11 ingredients and 6 steps |
| Enter key | Typed `Miso ramen` and sent Enter before the list painted → opened `miso-ramen` with 5 steps |
| Empty search | `zzzznotadish` → `No dish matches “zzzznotadish”. Try “ramen”, “paella”, or “tomato”.` |
| Phone 390 × 844 with list open | 6 results; `scrollWidth` 390 = `innerWidth` 390; list left 27, right 363 |
| Cache and console | `caches.keys()` = `["foodienod-shell-v9"]`; zero console errors and exceptions |
| Screenshot | `doc/screenshots/search-database.jpg` — inspected; the search card shows 6 paella results over the graph with full titles and “Open recipe →” / “Open dish →” labels. The dropdown covers the graph stats while open (normal overlay). |

The first script run printed all checks as passed with `failures: []`, but the script exited 13 because it awaited `Page.close` before closing the WebSocket. The close line was removed and the script was rerun; it then printed the same passing result and exited 0.

**Not checked:** offline search fallback when all API ports are down (code path only, not exercised); local recipe results mixed into a database search in a browser run; physical phone input; screen reader pass.

### 11.3 Still open

- Community feed, chef highlights, local offers, feed votes, and recipe submissions still read/write seed data or `localStorage`; they are not in the database yet.
- The read API is still loopback-only, unauthenticated, and has no TLS or write route. Online hosting remains Backlog OPS-05. No running task board was found; CSV rows are ready for import.

## 12. Mouse click fix verification (P-035)

Environment: same date and tools as the top of this file; web server on `127.0.0.1:4173`, database cluster running (all nodes `seq 91`). The prompt was “why user can't click around like before?”.

### 12.1 Cause and fix

- A diagnostic run with real CDP mouse events logged `pointerdown:dish:themealdb-52769`, then `pointerup:graph-stage`, `mouseup:graph-stage`, and `click:graph-stage`; the recipe dialog did not open.
- Cause: `pointerdown` on a node called `el.graphStage.setPointerCapture(...)`. Pointer capture sent `pointerup` and the following `click` to the graph stage, so the node’s `data-ingredient` / `data-open-recipe` click never fired. Earlier browser checks used programmatic `node.click()`, which bypasses pointer events and capture, so they passed.
- Fix: `src/app.js` captures the pointer for node drags in `pointermove` after the 5 px drag threshold is crossed, not on `pointerdown`. Empty-space pan captures on press, where the target is already the stage. `sw.js` is unchanged (cache v9; the service worker is network-first, so the updated `src/app.js` is served).

### 12.2 Browser check

Script: `/tmp/foodienod-node-click-check.mjs` in headless Chrome 159 via CDP with real `mousePressed`/`mouseReleased` input, cache disabled, `localStorage` cleared, 1440 × 1000. Result: **all check groups passed, exit 0, zero console errors and exceptions.**

| Check | Observed |
| --- | --- |
| Ingredient node click | Clicked `cubed feta cheese` node → 1 selected chip, `aria-pressed="true"`, recipe dialog closed |
| Ingredient node click again | Second click → 0 selected chips |
| Dish node click | Clicked `dish:shakshuka` node → recipe dialog open, title `Shakshuka` |
| Escape | Pressed Escape → recipe dialog closed |
| Node drag | Dragged the feta node → moved 64 × 42, recipe dialog closed, chips 0 before and 0 after |
| Empty-space pan | Dragged on empty graph space → viewport `translate(0.0 0.0) scale(1.000)` → `translate(38.0 20.0) scale(1.000)` |
| Tab click | Clicked Community tab → hash `#community`, `#community` panel shown |
| Search click | Clicked the search box, typed `shakshuka` → 6 results; clicked the first result → recipe dialog open, title `Shakshuka` |
| Console | Zero console errors and exceptions |

Also reran `/tmp/foodienod-node-drag-check.mjs`: desktop drag 72 × 48 with label and edge updates, zoomed drag 50 × 25 at scale 1.22, mobile 390 drag 28 × 20 with no overflow, arrow key move 12, cache `foodienod-shell-v9`, zero console errors. The generated drag screenshot was restored from Git because this fix did not change the drag behaviour.

**Not checked:** physical touch input on a phone; harness scripts that call programmatic `node.click()` still bypass pointer capture, so the real-mouse script above is now the check for node clicks.

### 12.3 Still open

- No data or API change; the open database items from section 11.3 remain.

## 13. Full ingredient graph verification (P-036)

Environment: same date and tools as the top of this file; release binary rebuilt, cluster restarted on the same data (all nodes `seq 91`), web server on `127.0.0.1:4173`. Prompts: “why show only 16 ingredients. show all” and “use case 1 - user select the ingredients he/she has and we show the dishes he/she can cook. or they want the dishes to cook and we show the ingredients needed.”

### 13.1 Database and API

- `cargo test --manifest-path database/Cargo.toml`: **16 passed, 0 failed.** New test: `graph_payload_all_includes_every_ingredient_and_linked_dishes` (two linked dishes, one unlinked ingredient; `limit=0` returns 2 dishes, 3 ingredients, 5 nodes, 4 edges).
- `curl 'http://127.0.0.1:7104/api/graph?limit=all'` → HTTP 200, 4,438,225 bytes in 0.08 s; `meta`: `shownDishes 801`, `shownIngredients 1003`, `shownLinks 7932`, `totalDishes 8771`, `totalIngredients 1003`, `limit 0`. Payload: 801 dishes, 1,003 ingredients, 1,804 graph nodes, 7,932 edges.
- Followers `7105` and `7106` returned the same 4,438,225-byte payload in 0.07 s. One first read on `7106` took 25.5 s while the follower finished its start-up sync; later reads were 0.07 s.
- `GET /api/graph` with a number still returns the capped slice (default 16, max 24), so the P-031/P-034 checks stay valid.
- `/api/search?q=shakshuka` still returned 200 in 0.001 s.

### 13.2 Browser check

Scripts: `/tmp/foodienod-all-check.mjs`, `/tmp/foodienod-all-interact.mjs`, `/tmp/foodienod-all-verify.mjs`, and `/tmp/cdp-filter-debug.mjs` in headless Chrome via CDP at 1440 × 1000 and 390 × 844. Result: **all checks passed, zero console errors and exceptions.**

| Check | Observed |
| --- | --- |
| Initial load | `Page.reload` with cache disabled: 0.39 s until the source note appeared; `Rust database · all 1,003 ingredients · 801 dishes with recipes · 8,771 dishes in total`; stats Dishes 801, Ingredients 1003, Links 7932; dense stage (`is-dense`); view box `0 0 3298 1970`; 1,003 ingredient nodes, 801 dish nodes, 7,932 edges; 23 popular labels at rest |
| Picker | 1,003 chips (catalogue first, then database rows by name) |
| Filter | Typed `feta` in `#ingredient-filter` → 2 chips: `cubed feta cheese` and `feta`; `tomato` → 17 chips; clearing the filter returned 1,003 chips |
| Pick from filter | Real mouse click on the first `feta` result selected `cubed feta cheese` (`1 of 2 min`); second pick `tomato`; match panel showed `No dish yet` for that pair; an earlier run with `Black beans` + `Tomato` showed `Best match Arepa Pabellón` with your picks and also-needed items |
| Recipe from match | Real click on “View recipe & steps” for the earlier run opened `Arepa Pabellón` with 8 ingredients and 4 steps |
| Dish node in dense graph | Real mouse click on the `Empanadas` dish node opened its recipe with 11 ingredients |
| Graph node toggle | Real mouse click on the selected `ingredient:black bean` node removed the pick (selected chips `tomato` only) |
| Zoom | Zoom in showed readable ingredient and dish labels at scale 1.49; zoom limit is 6× on the dense graph |
| Phone 390 × 844 | Dense compact graph, 1,804 nodes, view box `0 0 2166 2166`, 1,003 chips; `scrollWidth` 390 = `innerWidth` 390 |
| Console | Zero console errors and exceptions in all runs |
| Cache | `sw.js` moved to `foodienod-shell-v10` |
| Screenshots | `doc/screenshots/graph-all.jpg` (overview: all 1,804 nodes, no clipping, popular labels) and `doc/screenshots/graph-all-zoom.jpg` (zoomed: readable dish/ingredient labels) — inspected |

First draft of the dense layout put every dish at the average position of all its ingredients, which packed 801 dishes into the centre and overlapped discs on a 3,963 × 2,367 canvas. The shipped layout places each dish beside its first ingredient with a deterministic offset, uses smaller dense radii (30 dish / 16 ingredient), a 3,298 × 1,970 canvas, and 64 separation passes; the inspected overview has no heavy stacking.

Script notes: the first interaction script used `scrollIntoView` with smooth page scrolling, so some click coordinates were stale and one run typed into the page instead of the filter; the verify script focused the filter directly and scrolled with `behavior: 'instant'`. Those were harness issues, not page bugs; the retest is recorded above.

**Not checked:** physical phone touch on the dense graph, screen reader, offline fallback with the cluster stopped, partial-match rules (unchanged by design).

### 13.3 Still open

- Community feed, highlights, offers, votes, and submissions still use seed data or `localStorage`; there is no write API.
- No running task board; UX-08 is recorded in the CSV only (53 data rows). Remote hosting stays Backlog OPS-05.
- “Show all ingredients” shows all 1,003 ingredients and the 801 dishes that have recipe links. The 7,970 Wikidata dishes without ingredient links remain searchable but are not graph nodes (A-056).
