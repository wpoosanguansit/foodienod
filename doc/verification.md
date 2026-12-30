# Verification Record

- **Date:** 2026-12-27 (updated after P-059; earlier sections keep their original dates)
- **Environment:** macOS (darwin), Node v26.15.1, npm 11.21.3, Rust 1.100.1 / Cargo 1.100.1, Python 3.14.6, Lean 4.37.1, headless Google Chrome 159, Chrome DevTools Protocol for device emulation and scripted interaction.
- **Local server:** `npm start` builds and serves the Node htmx server on `http://127.0.0.1:4173/` (HTTP 200). Earlier browser checks ran `python3 -m http.server 4173 --bind 127.0.0.1` against the old static build.

## 1. Automated checks

### Syntax and unit tests — `npm run check`

Result (P-059 run): **exit 0; 43 tests, 43 pass, 0 fail** (`tests/logic.test.js`, `tests/state.test.js`, `tests/map-web.test.ts`).

Result at the first run (P-003): exit 0; 15 tests, 15 pass, 0 fail:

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

P-059 added the car popup toggle and fade model (web, Android, and iOS rules): `PopupState`, `PopupEvent`, `popupStep`, `autoAlpha`, `edgeAlpha`, `combinedAlpha`, `popupVisible`, and the theorems `click_other_opens`, `click_same_car_keeps_selection`, `click_selected_open_closes`, `click_selected_closed_reopens`, `programmatic_selection_opens`, `sync_same_selected_keeps_state`, `closed_popup_not_visible`, `autoAlpha_at_open`, `autoAlpha_zero_after_fade`, `autoAlpha_le_max`, `autoAlpha_antitone`, `edgeAlpha_le_max`, `combinedAlpha_le_auto`, `combinedAlpha_le_edge`, `combinedAlpha_zero_after_fade`, `combinedAlpha_full_at_open`, `reopened_popup_is_full_at_click`, and `popup_hides_after_five_seconds`.

See `proofs/README.md` for how each theorem maps to `src/logic.js` and the car popup rules, and where the formal model stops. `buildFlavourGraph` and `layoutFlavourGraph` are covered by unit tests; the force layout is not proved in Lean (assumption A-025). The display helpers `resolveSection`, `rankPopularDishes` (P-016), and `dishIngredientKeys` (P-022) are tested in JS only (assumption A-029).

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

(Recorded at P-036; the current record audit and counts are in section 38.)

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

## 14. Popular dish graph, selected dishes window, and dish zoom verification (P-037)

Environment: same date and tools as the top of this file; release binary rebuilt and the cluster restarted on the same data (all nodes `seq 91`), web server on `127.0.0.1:4173`. Prompts: “the graph is too noisy and unusable. maybe just show the popular now like 20-30 dishes…”, plus “clicking on the dish should be like zooming into that dish”.

### 14.1 Database and API

- `cargo test --manifest-path database/Cargo.toml`: **17 passed, 0 failed.** New test: `match_payload_returns_full_dishes_with_missing_lines` (two dishes; every picked key required; missing lines; `limit` clamp).
- `GET http://127.0.0.1:7104/api/ingredients` → 1,003 rows with `key`, `name`, `description`, `imageUrl`.
- `GET /api/match?keys=tomato%7Cbasil` → 4 results, including Margherita Pizza with `missingCount` 4; `keys=garlic%7Conion` → Salt cod tortilla, Air fryer patatas bravas, Algerian Kefta (Meatballs), Antiguan Breakfast, Bistek; `keys=tomato%7Ccubed%20feta%20cheese` → 0 results (no dish uses both), so the picker test used garlic + onion.
- `GET /api/graph?limit=30` → `meta.shownDishes 30`, `shownIngredients 170`, `shownLinks 276`, 200 nodes. Numeric `limit` is clamped to 1–30 (`MAX_GRAPH_DISHES`); default is 16; `limit=all` still returns the P-036 full graph (801 dishes / 1,003 ingredients / 7,932 links).
- `npm run check`: 15/15 JS tests.

### 14.2 Browser check

Scripts: `/tmp/foodienod-dishes-check.mjs` and `/tmp/foodienod-p037-extra.mjs` in headless Chrome via CDP at 1440 × 1000 and 390 × 844, using real `mousePressed`/`mouseReleased` input, `Page.reload` with cache disabled. Result: **all check groups passed, zero console errors and exceptions.**

| Check | Observed |
| --- | --- |
| Initial load | `Rust database · 30 dishes and 170 ingredients shown · search all 8,771 dishes and 1,003 ingredients`; stats Dishes 30, Ingredients 170, Links 276; 200 graph nodes (30 dish, 170 ingredient); stage is not dense (`is-dense` absent); 1,003 picker chips; no `#recipe-dialog` element; `#selected-dishes` exists and is hidden |
| Dish node click + zoom | Real click on the Margherita Pizza node → Selected dishes window shown with 1 item (`Margherita Pizza`), details hidden, button `Show details`; viewport changed to `translate(-894.0 -531.2) scale(2.200)`; node centre at 68% width, 50% height of the 1440 px stage (right of the open window); node marked selected |
| Show details | Real click → details shown in the window, 6 ingredients and 5 steps, button `Hide details`, `aria-expanded="true"`, no `dialog[open]` |
| Hide details | Real click → details hidden again, button `Show details` |
| Second dish from search | Typed `shakshuka` in the dish finder → 6 results labelled `Select dish →`; real click on the first result → count 2, titles `Margherita Pizza`, `Shakshuka`, both nodes selected, search list closed; view moved to `translate(-866.0 -1003.9) scale(2.800)` |
| Full-database match | Filter `garlic` → 10 chips; picked `garlic`; filter `onion` → picked `onion`; match panel showed `Best match Salt cod tortilla`, `Your picks Garlic · Onion`, `Also needed Olive Oil, Jersey Royal Potatoes, Egg, Parsley +1 more`, 3 alternatives, button `Select dish and show recipe →` |
| Add matched dish | Real click on the match button → count 3 (added `Salt cod tortilla`), dish nodes 30 → 31, selected nodes 3, window still shown |
| Remove / Clear all | `Remove` on the first dish → count 2; `Clear all` → window hidden, 0 selected dish nodes |
| Other dish triggers | `feed-dish[data-select-dish]` 4, `highlight-link[data-select-dish]` 2, `[data-open-recipe]` 0, `#recipe-dialog` absent; a real click on the popular item selected `Charred Corn Ragu` and showed the window (details hidden) |
| Fit | Viewport returned to `translate(0.0 0.0) scale(1.000)` |
| Phone 390 × 844 | Window `position: static` (in flow below the graph), 358 px wide, count 1 after selecting `Shakshuka` from search; `scrollWidth` 390 = `innerWidth` 390 |
| Console | Zero console errors and exceptions in both runs |
| Cache | `sw.js` moved to `foodienod-shell-v11`; the long-lived multi-tab test browser first listed an old `foodienod-shell-v9` key, and after re-registration listed `[\"foodienod-shell-v11\"]` |
| Screenshots | `doc/screenshots/graph-selected-two.jpg` (two selected dishes with the zoomed graph in force layout), `doc/screenshots/graph-selected-details.jpg` (Charred Corn Ragu details open inside the window), `doc/screenshots/graph-selected-mobile.jpg` (window in flow under the graph at 390 px) — inspected |

Notes: an earlier test picked `feta` + `tomato`, which showed `No dish yet`; `curl` confirmed `/api/match` returns 0 rows for that pair (no recipe uses both), so the test was changed to `garlic` + `onion`. That earlier run was a harness choice, not a page bug. Feed test detail: the first feed card is Charred Corn Ragu, the same dish the popular list had just selected, so the feed click toggled it off (count 1 → 0) as designed.

**Not checked:** physical phone touch, screen reader, reduced-motion behaviour in a real browser (the code skips the animation with `prefers-reduced-motion`), offline fallback with the cluster stopped, and local-recipe (no database) rendering of the new window.

### 14.3 Still open

- Community feed, highlights, offers, votes, and submissions still use seed data or `localStorage`; there is no write API.
- No running task board; UX-09 is recorded in the CSV only (54 data rows). Remote hosting stays Backlog OPS-05.
- The 30-dish start view is a slice: 11 seed + 19 TheMealDB dishes. The 7,970 Wikidata rows without ingredient links remain searchable but do not become graph nodes (A-056).


## 15. Highlight-in-place selection and movable selected dishes verification (P-038)

Prompts: “can the zoom be like just highlighting what are selected and now expanding the whole graph?” and “selected dish should be movable as well”. Changes: `zoomToGraphPoint`/`zoomToDishNode` removed; `renderGraph` focuses on selected dishes (dish + ingredients bright, rest dim); selected dish nodes use the existing drag. Rust 17/17, `npm run check` 15/15, cluster rebuilt and healthy on 7104–7106.

Script: `/tmp/foodienod-highlight-check.mjs` (headless Chrome via CDP, real mouse press/move/release, 1440 × 1000 and 390 × 844, cache disabled). Result: **all checks passed, zero console errors and exceptions.**

| Check | Observed |
| --- | --- |
| Select a dish node | Real click on the Margherita Pizza node: viewport stayed `translate(0.0 0.0) scale(1.000)`; Selected dishes window shown with count 1; active nodes = Margherita Pizza + 6 ingredients; 193 dim nodes; 6 active edges; 270 dim edges; 7 active labels; 193 dim labels |
| Drag the selected dish | Real 70 × 45 drag: node `translate(851.8 436.9)` → `translate(921.8 481.9)`, screen centre (851.8, 587.5) → (921.8, 632.5); label moved to the same transform; 6 connected edge paths updated; still selected; window still shown; viewport unchanged |
| Select from search and drag | `salt cod tortilla` in the finder → real click on the first result added `dish:themealdb-53171` to the graph and window (count 2); a real 60 × 40 drag moved it to `translate(746.8 590.5)`; both dishes stayed selected; viewport unchanged |
| Deselect by node click | Real click on the first dish node: count 1 (Salt cod tortilla), 196 dim nodes, viewport unchanged (no zoom) |
| Phone 390 × 844 | Selecting `Shakshuka` from search: no overflow (`scrollWidth` 390 = `innerWidth` 390), count 1, viewport `translate(0.0 0.0) scale(1.000)`, 191 dim nodes, 9 active nodes |
| Console | Zero console errors and exceptions |
| Screenshots | `doc/screenshots/graph-selected-details.jpg` (Margherita Pizza highlighted, details open in window), `graph-selected-two.jpg` (Margherita Pizza + Shakshuka highlighted, all else dim), `graph-selected-mobile.jpg` — regenerated and inspected |

**Not checked:** physical touch drag on a phone, screen reader, keyboard arrow move of a selected dish (unchanged code path, earlier checked for ingredients).

### 15.1 Still open

- The earlier zoom-on-click behaviour recorded in section 14.2 is superseded by this section; section 14 remains as the P-037 record.
- Pi board deployment is tracked in section 16.

## 16. Raspberry Pi board question and LAN CORS verification (P-039)

Prompt: “why can't we run the db on the pi boards?” Correction: “boards” means Raspberry Pi single-board computers, not task boards.

- Code: `database/src/http.rs` `allowed_origin` now also allows private LAN HTTP origins (`http://10.x`, `http://172.16–31.x`, `http://192.168.x`, `*.local`; any port) in addition to loopback. Public origins stay rejected. Assertions added to `parses_query_strings_and_allows_only_loopback_origins`.
- `cargo test --manifest-path database/Cargo.toml`: **17 passed, 0 failed.** Release binary rebuilt; cluster restarted on the same data; `/api/health` returned 200 on 7104, 7105, and 7106; `/api/graph?limit=30` still 30 / 170 / 276.
- `curl -H 'Origin: …' http://127.0.0.1:7104/api/health`: `http://127.0.0.1:4173` → `Access-Control-Allow-Origin: http://127.0.0.1:4173`; `http://192.168.1.20:4173` → same origin echoed; `http://foodienod.local:4173` → same origin echoed; `http://8.8.8.8:4173` → no header.
- ARM64 cross-build attempt: `cargo build --release --manifest-path database/Cargo.toml --target aarch64-unknown-linux-musl` failed at the link step because this Mac has no ARM64 Linux linker (`clang: error: linker command failed with exit code 1`; GNU ld options rejected by the Apple linker). The `aarch64-unknown-linux-musl` target itself is installed.
- Data footprint for planning: `.data` (3 nodes) 95 MB; release binary 1.4 MB (macOS x86_64).

**Not checked / not done:** no ARM64 binary was produced; no Raspberry Pi board was contacted, copied to, or started; no network scan was done and no board IP, host name, SSH user, or OS version was provided. Steps are written in `doc/database-guide.md` section 6.11 and tracked as OPS-06.


## 17. Movable Selected dishes window verification (P-040)

Prompt: “the selected dishes panel is still not moveable”. Change: the `#selected-dishes-handle` header drags the window inside `.graph-canvas` (3 px threshold, clamped with 8 px padding), arrow keys on the focused header move it 16 px (Shift 48), clicks on Clear all do not start a drag, and `renderSelectedDishes` re-clamps after content renders and on window resize; at ≤ 760 px the window is static and drag is off.

Scripts: `/tmp/foodienod-panel-drag-check.mjs`, `/tmp/foodienod-panel-drag2.mjs`, `/tmp/foodienod-panel-drag3.mjs` in headless Chrome via CDP with real mouse press/move/release at 1440 × 1000 and 390 × 844. Result: **all checks passed after one fix, zero console errors and exceptions.**

| Check | Observed |
| --- | --- |
| Default position | Window shown after selecting `Shakshuka` from the finder: left 140, top 12, 380 × 213 in an 860 px-high, 1440 px-wide canvas; `position: absolute`; no inline left/top |
| Header drag | Real 320 × 140 drag from the header: left 140 → 460, top 12 → 152 (inline `460px` / `152px`); graph viewport stayed `translate(0.0 0.0) scale(1.000)`; dish still selected; window open; details closed |
| Over-drag clamp | Real 1500 × 1100 drag: stopped at left 1052, top 639 (1440 − 380 − 8, 860 − 213 − 8); whole window inside the canvas |
| Keyboard move | Focused header + ArrowLeft, ArrowLeft, ArrowUp: 140 / 12 → 108 / 8 (horizontal −32 px, top clamped at 8) |
| Show details at moved position | Real click on the moved `Show details`: details open with 8 ingredients and 5 steps, button `Hide details`; the window had been at top 639 and re-clamped to top 16 (height 836 in an 860 px canvas) so it stayed fully inside |
| Hide details | Real click: details hidden; window stays at the moved position |
| Clear all / reopen | Real click on the moved `Clear all`: window hidden, 0 selected dish nodes; selecting a dish again reopened the window at the last dragged position (108 / 8) |
| Phone 390 × 844 | `position: static`, no inline left, header `cursor: default`, `scrollWidth` 390 = `innerWidth` 390, count 1 |
| Console | Zero console errors and exceptions across the three runs |
| Screenshot | `doc/screenshots/graph-selected-moved.jpg` (window moved to the middle of the graph, Shakshuka highlighted) — inspected |

Fix found during the check: the first build called the clamp before the list rendered, so expanding details on a window near the bottom let it grow below the canvas (top 639 with height 836). Moving the clamp call after `innerHTML` fixed it (top 16, inside = true).

**Not checked:** physical touch drag (pointer events use the same code path), screen reader announcement of the window move, persistence of the window position across a page reload (position is kept in page memory only).

### 17.1 Still open

- Window position is not saved in `localStorage`; reload resets it to the top-left default (A-064).
- Pi board deployment is section 18 / OPS-06.

## 18. Raspberry Pi ARM64 build and deploy script verification (P-041)

Prompt: “deploy db cluster on pi boards”.

- **Code:** `package.json` script `db:build:pi`; `scripts/pi-deploy.sh` (one or three boards over SSH; systemd or `nohup`; catalog import through the leader; API checks; `--meta`).
- **ARM64 build:** `npm run db:build:pi` finished with exit 0. `file database/target/aarch64-unknown-linux-musl/release/foodienod-db` → `ELF 64-bit LSB executable, ARM aarch64, version 1 (SYSV), statically linked, not stripped`; size 1,735,504 bytes. `RUSTFLAGS="-C linker=rust-lld -C link-self-contained=yes -C link-arg=-static"` uses the `rust-lld` from the Rust toolchain, so the earlier linker failure no longer blocks the build.
- **Script syntax:** `bash -n scripts/pi-deploy.sh` exit 0; `--help` lists the options. The `--meta` update logic was first run against a copy of `index.html` and `sw.js` in `/tmp/fake-root`: meta content `http://192.168.1.11:7104,http://192.168.1.12:7104`, and `CACHE_NAME` changed from `foodienod-shell-v11` to `foodienod-shell-v12` (the real deploy later changed the repository files; see below).
- **Pi start/import/read procedure on one Mac (`/tmp/pi-sim.sh`, macOS release binary, bind-any leader):** leader `serve --role leader --listen 0.0.0.0:17101 --cluster-size 3 --followers 127.0.0.1:17102,127.0.0.1:17103 --http-listen 0.0.0.0:17104`, two followers on loopback ports, `import --catalog data/catalog/catalog.json --endpoint 127.0.0.1:17101`. Results: all three nodes `dishes 8771, ingredients 1003, links 7932, seq 89`; `GET /api/graph?limit=30` on ports 17104, 17105, 17106 each `30 dishes, 170 ingredients, 276 links`; `GET /api/search?q=paella&limit=3` returned 3 results on each; `Origin: http://192.168.1.20:4173` echoed `Access-Control-Allow-Origin: http://192.168.1.20:4173`. Single board: leader with `--cluster-size 1`, import, graph `30 dishes, 170 ingredients, 276 links`.
- **First run defect:** the check read `g.links.length`; the real payload has `graph.edges` (plus `dishes`, `ingredients`, `meta`). Fixed in the script and re-run green.
- **Board access (second prompt “all the boards that are online. make them into cluster”):** Tailscale lists 3 online Pi nodes: `pi03` (`100.65.202.98`, LAN `192.168.1.153`), `pi05` (`100.119.254.28`, LAN `192.168.1.155`), `pi10` (`100.68.167.38`, LAN `192.168.1.160`); the other Pi nodes were offline. All three are Arch Linux ARM aarch64, 117 GB free, 879 MB RAM, with passwordless sudo and SSH key login as `infra` using `~/.ssh/id_ecdsa`. Each board runs an `infra_filter` nftables firewall with input policy drop: only SSH and `tailscale0` are accepted, so LAN ports 7101/7104 are dropped. A LAN SSH test as `infra` worked; LAN HTTP did not. `--tailnet` was added to the script to use each target host (Tailscale IP) as its cluster and API address.
- **Real deploy:** `scripts/pi-deploy.sh --identity ~/.ssh/id_ecdsa --tailnet --meta infra@100.65.202.98 infra@100.119.254.28 infra@100.68.167.38` exit 0. It copied the 1.7 MB ARM64 binary to all three boards and the catalog to the leader, installed the enabled `foodienod-db-node` systemd unit on each (leader `pi03`; followers `pi05`, `pi10`), and imported through the leader: 8,771 dishes, 1,003 ingredients, 7,932 links, `seq 89`; both followers reached `seq 89`. Checks from this Mac: `/api/health` on each Pi API → `ok=true, dishes=8771, ingredients=1003, links=7932, seq=89`; start graph 30 dishes / 170 ingredients / 276 links on each; search `paella` 3 results on each; `Access-Control-Allow-Origin: http://192.168.1.20:4173` echoed. `systemctl is-active` = active and `is-enabled` = enabled on all three. `--meta` set `index.html` meta to `http://100.65.202.98:7104,http://100.119.254.28:7104,http://100.68.167.38:7104` and bumped `sw.js` to `foodienod-shell-v12`. The local page server at `127.0.0.1:4173` returns HTTP 200 for `index.html`.
- **Fixes from the real run:** the first deploy failed on leader health because the leader listened but the LAN address is firewalled (`--tailnet` fixed it); the next failed to overwrite the binary on a running service (`scp: dest open "foodienod/foodienod-db": Failure`), fixed by copying to `foodienod-db.new` and `mv -f`; `-x` and an `ip -4` address fallback were added because the boards have no `hostname` command.

Section 18 left four items unchecked; section 19 covers them. OPS-06 is Done.

## 19. Raspberry Pi cluster live checks (P-041 follow-up)

Prompt: “test that.” (the not-checked items from section 18). Cluster now at `seq 91` after one put-dish and one delete-dish test write (data still 8,771 dishes / 1,003 ingredients / 7,932 links).

- **Browser from the Pi APIs:** headless Chrome (CDP, 1440 × 1000) loaded `http://127.0.0.1:4173/index.html` with cache ignored. Loaded meta = `http://100.65.202.98:7104,http://100.119.254.28:7104,http://100.68.167.38:7104`; requests went to `http://100.65.202.98:7104/api/graph?limit=30` and `/api/ingredients`; the page showed “Rust database · 30 dishes and 170 ingredients shown · search all 8,771 dishes and 1,003 ingredients”, 30 dish nodes, 170 ingredient nodes, 276 links. Typed `paella` in the finder → `http://100.65.202.98:7104/api/search?q=paella&limit=8`, 6 results shown; zero console errors. Screenshot `/tmp/pi-browser.jpg`.
- **Leader stop (`pi03`):** `sudo systemctl stop foodienod-db-node` on pi03 → pi03 API down; pi05 and pi10 APIs still `ok=true, seq 89, 8,771 dishes`; follower `/api/graph?limit=30` = 30 / 170 / 276. A write through follower pi05 failed with `forward to leader failed: connect 100.65.202.98:7101: Connection refused` (single leader, manual promotion per D-027). Browser reload with the leader down: the page tried `100.65.202.98:7104`, failed over to follower `100.119.254.28:7104`, and loaded graph, ingredients, and `paella` search (6 results) with zero console errors. After `sudo systemctl start` on pi03: all three `ok=true, seq 89`.
- **One follower down (`pi10`):** stopped pi10, then `put-dish ~/foodienod/example-dish.json` through the leader on pi03 committed with 2 of 3 nodes (leader + pi05): `seq 90`, 8,772 dishes on pi03 and pi05; the reply listed the pi10 connect error. `delete-dish db-example-tomato-basil-pasta` committed at `seq 91`, 8,771 dishes. After `sudo systemctl start` on pi10 its journal showed `follower synced from 100.65.202.98:7101 at seq 91`; all three nodes then reported `ok=true, seq 91, 8,771 dishes, 7,932 links`, and `/api/dish?id=db-example-tomato-basil-pasta` returned 404 on all three. `example-dish.json` was removed from the boards after the test.
- **Reboot auto-start:** `sudo systemctl reboot` on all three boards; about 55 s later all three APIs were back. Uptime 1 minute, `foodienod-db-node` active and enabled on each, `ok=true, seq 91, 8,771 dishes, 1,003 ingredients, 7,932 links` on each. The browser check ran again after the reboot with the same result as the first run.
- **LAN without Tailscale:** from this Mac, `/api/health` at `http://192.168.1.153:7104`, `.155`, and `.160` each timed out after 4 s (the `infra_filter` firewall drops LAN 7104, as in section 18). A device that is not on the tailnet cannot reach the API; use Tailscale or change the firewall rules.
- **Not checked:** power-loss reboot, browser on a phone or another tailnet device (headless Chrome on this Mac only), automatic leader election (not built; single leader with manual promotion).

## 20. Database security verification (P-042)

Prompts: “there is no security around the database at all.” and “distribute the work and document the changes”. Environment: 2026-12-26, same Mac and three Pi boards; new Rust modules `tls.rs`, `audit.rs`, `rate.rs`; the ARM64 build now uses `cargo zigbuild`.

### 20.1 Rust tests and local cluster

- `bash -n scripts/pi-deploy.sh` exit 0. `npm run check` 15/15.
- `cargo test --manifest-path database/Cargo.toml`: **20 passed, 0 failed.** New tests: `server::tests::tls_token_auth_audit_and_rate_limits_work` (TLS client with the test CA; no token → `unauthorized`; right token → health `tls/auth/audit` true, `put_dish` seq 1, `get_dish`; wrong token → `unauthorized`; plain client cannot talk to the TLS port; audit file has `auth_failed` and `write` lines; rate limiter returns `Limited`), `audit::tests::audit_log_appends_json_lines`, `rate::tests::rate_limiter_windows_and_loopback`.
- Local 3-node Mac cluster on 127.0.0.1:17101–17103 / HTTP 17104–17106 with a test CA, node cert (SAN 127.0.0.1), token, and audit logs:
  - CLI with token: health `tls: true, auth: true, audit: true`; no token → `error: unauthorized`; wrong token → `error: unauthorized`; plain client → no valid reply. `curl` without `--cacert` → curl (60) unable to get local issuer certificate; plain `http://` → failed.
  - `import` through the leader with TLS + token: 8,771 dishes / 1,003 ingredients / 7,932 links, `seq 89`; `https://127.0.0.1:17104/api/graph?limit=30` → 30 / 170 / 276; follower stats matched; `put-dish` through follower 17103 → forwarded to the leader, `seq 90`, `replicas 3`; `delete-dish` → `seq 91`; all three `dishes=8771 seq=91`; leader audit log had `put_dishes` writes, `put_dish`, and `delete_dish` lines.

### 20.2 Pi cluster

- Redeploy: the first run picked up the old ARM binary (the script rebuilds only when the binary is missing) and HTTPS health failed; `npm run db:build:pi` built a 3,654,472-byte static aarch64 binary with rustls (`cargo zigbuild`), then the redeploy succeeded: CA and node certs under `~/.foodienod/tls`, token at `~/.foodienod/token` (mode 600), `/home/infra/foodienod/tls/node{1,2,3}.crt|key`, `/home/infra/foodienod/token` (mode 600), `/home/infra/foodienod/audit.log`; all three units active; followers at `seq 91`; `index.html` meta = `https://100.65.202.98:7104,https://100.119.254.28:7104,https://100.68.167.38:7104`; `sw.js` v13.
- HTTPS with `--cacert ~/.foodienod/tls/ca.crt`: `/api/health` → `ok:true, security {tls:true, auth:true, audit:true}`; `/api/graph?limit=30` → 30 dishes / 170 ingredients / 276 links, `seq 91` on pi03, pi05, pi10; `/api/search?q=paella&limit=3` → 3 results. Without `--cacert`: curl (60). Plain `http://…:7104` → no HTTP response. LAN `https://192.168.1.153:7104` → no connection (firewall).
- TCP 7101 from Python `ssl` with the CA: no token → `{"error":"unauthorized","ok":false}`; wrong token → same; right token → health `ok:true, tls:true, auth:true, seq 91`; plain TCP gets a TLS alert (`0x15 0x03 0x03 …`).
- Writes with the CLI (`--tls-ca`, `--token-file`): `put-dish examples/dish-example.json --endpoint 100.65.202.98:7101` → `seq 92`, `replicas 3`; `stats` on pi05 → 8,772 dishes, `seq 92`; `delete-dish db-example-tomato-basil-pasta` → `seq 93`, `replicas 3`; delete without a token → `error: unauthorized`; all three nodes then `dishes=8771 seq=93`.
- Audit log on pi03 (`~/foodienod/audit.log`): `snapshot_served` (pi05 seq 91, pi10 seq 91), `auth_failed` (health, delete_dish), `write` put_dish seq 92, `write` delete_dish seq 93, `rate_limited` for `/api/health` and `/api/search?q=paella&limit=1`.
- Rate limit: 180 parallel `curl` calls to `https://100.65.202.98:7104/api/search?q=paella&limit=1` from this Mac → 120 × 200 and 60 × 429, one `rate_limited` audit line; after 10 s the next request returned 200. A first 135-request test used `/api/health`, which takes about 0.72 s per request on the Pi (`stats()` scans all rows), so it never crossed 120 in 10 s; the search route was used instead.

### 20.3 Browser

- Script `/tmp/sec-browser-check.mjs` (headless Chrome on port 9333, fresh profile, `--ignore-certificate-errors-spki-list` with the CA and pi03 leaf SPKIs because the Mac has no passwordless sudo to install the CA in the keychain), 1440 × 1000, cache ignored: meta = the three `https://…:7104` URLs; source note `Rust database · 30 dishes and 170 ingredients shown · search all 8,771 dishes and 1,003 ingredients`; 30 dish nodes, 170 ingredient nodes, 276 links; API requests `https://100.65.202.98:7104/api/graph?limit=30` and `/api/ingredients`; typed `paella` → `https://100.65.202.98:7104/api/search?q=paella&limit=8`, 6 results (first three: Paella, paella, Roast fennel and aubergine paella); console errors `[]`; service worker `sw.js`.
- Screenshot `/tmp/pi-browser.jpg` regenerated (not inspected).

### 20.4 Not checked

- Installing the cluster CA in this Mac's normal browser/keychain (needs the admin password; run `sudo security add-trusted-cert -d -r trustRoot -k /Library/Keychains/System.keychain ~/.foodienod/tls/ca.crt` once, then reload the page).
- The page from a phone or another tailnet device, where the CA is not trusted (the page falls back to the built-in sample until the CA is trusted or the warning is accepted per board).
- Tailscale `serve`/`cert` HTTPS (not enabled on this tailnet).
- Token or certificate rotation, CA key protection beyond file mode 600, audit-log rotation/tamper protection, per-user roles, and the remaining DB-08 items (automatic failover, 3+ failure domains, backup automation, load test, image CDN).

## 21. Effect UI web UI (P-043)

### 21.1 Static checks and build

- `npm run check`: `tsc --noEmit` 0 errors; `node --test tests/logic.test.js` 15/15 pass (323 ms). `npx tsc --noEmit --noUnusedLocals --noUnusedParameters` also 0 errors (unused import of `baseEngagement` in `App.ts` and `Html` type in `view.ts` removed).
- `npm run build` (Vite 8.4.6): 460 modules; `dist/assets/index-*.js` 325.67 kB (gzip 107.46 kB), `dist/assets/index-*.css` 46.83 kB (gzip 9.57 kB), `dist/index.html` 1.25 kB. The `closeBundle` step copies `assets/`, `manifest.webmanifest`, and `sw.js` into `dist/`, and the manifest link in `dist/index.html` is `./manifest.webmanifest`.
- `dist/` added to `.gitignore`; old `src/app.js` removed (no code or test imports it).

### 21.2 Headless Chrome (Chrome 159, CDP, 1440 × 1100, fresh tab)

- **Local Rust database** (`test-local.html`, meta `http://127.0.0.1:7104,7105,7106`): source note “Rust database · 30 dishes and 170 ingredients shown · search all 8,771 dishes and 1,003 ingredients”; 30 dish nodes, 170 ingredient nodes, 276 links; `/api/graph`, `/api/ingredients`, `/api/search`, `/api/match` requests seen. Pairing chips tomato + basil → Margherita Pizza (6 active edges, 270 dim); select in match panel → Selected dishes window; Show details → 5 steps; custom ingredient duplicate error; filter chips; zoom and Fit transform; Community tab and hash routing; feed note post and “Back this dish” 128 → 129; New tab; Local offers (4 cards, Riverside filter 2, save count 1); Share a recipe dialog (validation error, then new recipe appears in the New feed, hash `#community`, dialog closed); search `paella` → 6 results, click selects; `/` shortcut focuses the dish finder and does nothing while typing in an input.
- **Pointer and keyboard:** node drag moved `dish:avocado-toast` from `translate(627.2 567.5)` to `translate(717.2 617.5)` without selecting (click suppressed); plain node click selects (aria-pressed true); Selected dishes header drag sets `left: 260px; top: 60px`; ingredient node click; arrow keys move a focused node (+12 ×3); Enter toggles; pairing corn | chilli → “Charred Corn Ragu” with `/api/match?keys=corn%7Cchilli&limit=8`; tab ArrowRight → `#community`, focus `tab-community`; `history.back()` returns to Studio; Clear all hides the window.
- **Offline:** meta `http://127.0.0.1:7198,7199` → “Database offline · showing built-in sample”, 12 dish nodes / 46 ingredients / 83 links (the sample plus 1 local test recipe), 0 console errors.
- **Pi HTTPS (built `dist/index.html`, cluster CA):** meta lists the three `https://…:7104` Pi APIs; requests to `https://100.65.202.98:7104/api/graph?limit=30` and `/api/ingredients`; source note “Rust database · 30 dishes and 170 ingredients shown · search all 8,771 dishes and 1,003 ingredients”; 0 console errors. The run showed 31 dishes / 279 links because the shared Chrome profile still held the “Test Lemon Rice” local recipe from an earlier flow (`localStorage` on `127.0.0.1:4180`, not data from the database); `localStorage` was cleared afterwards.
- **Screenshots reviewed:** `/tmp/ui-shot-studio.jpg` (Selected dishes window with details, highlighted dish and 6 active ingredient nodes), `/tmp/ui-shot-community.jpg` (Popular/New feed, shares, chef highlights), `/tmp/ui-shot-local.jpg` (4 offer cards), `/tmp/ui-shot-dialog.jpg` (Share a recipe dialog with backdrop); earlier `/tmp/ui-step2.jpg`. All match the previous design.

### 21.3 Previously unchecked items, now tested (2026-12-26, Chrome 159 headless, built app from `dist/` on `http://127.0.0.1:4173/`)

- **Selected dishes panel arrow keys:** with one dish selected, focus on `#selected-dishes-handle`, ArrowRight → `left: 149px; top: 12px`, ArrowDown → `top: 28px`, Shift+ArrowRight → `left: 197px` (+48); Clear all hides the panel.
- **Dialog cancel:** Escape closes the open dialog (`open: false`) and removes the `dialog-open` class from `<html>`; the close button works. At that time a mouse click on the backdrop outside the form did not close the dialog (the old `src/app.js` also closed only on Escape or the close button). P-044 added backdrop-click close; see section 21.5.
- **Clipboard copy:** with clipboard permission granted, clicking the first Local offers code `PASTA2` set label “Copied”, class `is-copied`, live region “Code PASTA2 copied.” and the clipboard text read back as `PASTA2`. In a second fresh profile the same click failed (“Copy failed”, `is-copy-error`; headless Chrome has no window focus), and the button reset to “Copy” between 1.4 s and 2.0 s (the `ResetCopy` 1800 ms timer). Both the success and failure paths work; the headless failure is a browser focus limit, not an app error.
- **Phone width 390 × 844 with touch (mobile emulation):**
  - No horizontal overflow (`scrollWidth` 390 = `clientWidth`) on Graph idle, Graph with a selected dish, Graph with details open, Community, Local offers, and the open dialog. The dialog form fits (left 19, right 371 of 390).
  - Real touch events: tap the tomato + basil pairing chip → match panel “Best match Margherita Pizza”; tap the select button → Selected dishes window appears, `position: static`, left 16, right 374 (inside 390), count 1; tap “Show details” → recipe columns and 5 steps; tap the Community tab → `#community` selected.
  - Touch drag on a graph node: `ingredient:coriander` `translate(193.8 320)` → `translate(233.8 344)` (+40, +24), node stays unselected (`aria-pressed: false`), picks stay Tomato + Basil. Zero console errors.
- **Service-worker update from an old cache:** on a fresh profile, loaded the page, unregistered the worker, and seeded a `foodienod-shell-v13` cache with an old entry. After the next load and reload: caches = `['foodienod-shell-v14']`, v13 deleted, v14 holds the shell assets plus the runtime-cached page and hashed bundle. Then offline (`Network.emulateNetworkConditions offline`): reload still rendered the app from the cache with “Database offline · showing built-in sample”, 11 dishes, 46 ingredients, 0 console errors.
- **Fresh install:** copied `package.json` + `package-lock.json` to an empty directory in `/tmp`, `npm ci` exit 0 (one npm notice about `fsevents` install scripts), copied the repository without `node_modules`, `dist`, `.git`, `.data`, `.tools`, `database/target`; `npm run check` 15/15; `npm run build` passed and wrote `assets/`, `index.html`, `manifest.webmanifest`, `sw.js`. A first attempt failed only because the test copy left out `sw.js` (the copy step expects it); with `sw.js` present the build passed.
- **Other browsers:** Firefox is not installed on this Mac. Safari is installed, but `safaridriver --enable` asks for the admin password, so Safari was not automated. Brave is Chromium-based and was not tested separately.

### 21.4 Still not checked

- Firefox and Safari (reasons above), and Brave separately.
- A real phone or tablet, and Safari on iOS.
- Serving `dist/` from a Raspberry Pi board (OPS-08, Backlog).

### 21.5 Dialog backdrop close (P-044)

- `src/ui/sections.ts`: the Share a recipe dialog has `.on("click", Msg.SubmitDialogClosed())`; the form inside has `.on("click", () => undefined)` so form clicks stop at the form. Effect UI gives each click only to the innermost element with a handler (D-052).
- Headless Chrome 159, built app from `dist/` on `http://127.0.0.1:4173/`, 1440 × 1000: opened the dialog with the header button; real mouse clicks on `#submit-title`, `#submit-name`, the story textarea (`#submit-story`), and an empty part of `#submit-form` left `open: true`; backdrop clicks at (40, 500), (1400, 120), and (720, 985) closed it (`open: false`); Escape, the Cancel button, and `.dialog-close` closed it. 0 console errors.
- Phone 390 × 844 with touch: a touch inside the form kept `open: true`; a touch on the backdrop at (4, 833) (top element `submit-dialog`) closed it. 0 console errors.
- `npm run check` passes (`tsc --noEmit` 0 errors, 15/15 JS tests) and `npm run build` passes (325.73 kB JS, 107.47 kB gzip).

## 22. 3D dish models tab (P-045, 2026-12-27)

### 22.1 Checks run

- `npm run check`: `tsc --noEmit` 0 errors; `node --test tests/logic.test.js` **17/17 pass** (2 new tests: `layoutSpatialGraph places dishes inside ingredients in 3D and is deterministic`, `projectSpatialNode projects depth, scale, and screen points`). `SECTION_IDS` test updated to `['studio', '3d', 'community', 'local']` and `resolveSection('#3d')` returns `3d`.
- `npm run build`: passes; 340.91 kB JS (111.11 kB gzip), 52.41 kB CSS (10.47 kB gzip); `dist/` receives the copied `assets/`, `manifest.webmanifest`, and `sw.js` (`foodienod-shell-v15`).
- Headless Chrome (new headless mode), built page from `dist/` served by `vite preview` at `http://127.0.0.1:4173/#3d`, 1440 × 1100:
  - DOM: `tab-3d` has `aria-selected="true"` and `href="#3d"`; section `id="3d"` is the visible tab panel; 11 `data-spatial-node="dish"` plate models, 46 `data-spatial-node="ingredient"` spheres, 81 spatial edge paths; source note “Database offline · showing built-in sample” (the page tried the HTTPS Pi APIs and Chrome rejected the untrusted certificate in this run, so the built-in sample is expected).
  - Screenshot reviewed (`/tmp/foodienod-3d-final.png`): tab row shows Graph, 3D graph (active), Community, Local offers; intro, legend, source note, view pad (rotate/tilt and +/−/Fit) and the 3D cloud with plate models and spheres are visible.

### 22.2 Not checked

- Interactive browser behavior in the 3D tab: drag rotation, view pad buttons, node click and focus panel, keyboard focus/arrow rotation, zoom limits and focus dimming were not exercised in a browser run; they are covered by code review and typecheck only.
- The database-backed graph (30 dishes / 170 ingredients / 276 links) in the 3D tab was not shown in this run (HTTPS Pi API untrusted; local cluster not queried by this check).
- Phone/touch layout for the 3D tab (no horizontal overflow, touch drag, panel stacking), and Firefox/Safari/Brave.
- Pi boards: the online boards run only the database; nothing was posted to them and `dist/` is not served from a Pi (OPS-08 Backlog).

## 23. htmx server-rendered rewrite (P-046, 2026-12-27)

### 23.1 Checks run

- `npm run check`: `node --test tests/logic.test.js tests/state.test.js` — **28/28 pass**: 19 existing logic tests (including the 3D layout/projection and free-move tests) and 9 new state/render tests (initial state, pick/custom ingredient, pairing + dish toggle, matches + search results, post submit validation, hydrate filtering, online/offline graph load, 3D focus toggle, htmx fragment + page shell rendering).
- `npm run build`: passes; `dist/assets/main-tgNpmHuJ.js` 86.72 kB (26.14 kB gzip, htmx bundled); assets, manifest, and `sw.js` (`foodienod-shell-v18`) copied into `dist/`.
- Server: `node server/index.js` (with the Pi cluster running over Tailscale). `GET /` created a session and took about 1.1 s with the database; `server/api.js` loaded **30 dishes / 170 ingredients / 276 links** from the Pi HTTPS API (`loadGraphFromApi` 941 ms; meta total 8,771 / 1,003 / 7,932), `/api/search` and `/api/match` returned rows. With the Pi unreachable it falls back to the built-in sample (11 / 46 / 80) and shows “Database offline · showing built-in sample”.
- curl fragment checks with a session cookie: `/htmx/pick` changed the count pill; two picks gave the “Best match” panel; `GET /htmx/search?q=ramen` returned the results fragment; `GET /htmx/picker?f=tom` filtered chips to tomato; `/htmx/dish-toggle` showed the Selected dishes window.
- Headless Chrome (new headless, CDP, 1440 × 900) against `http://127.0.0.1:4173/` with the **Pi HTTPS database graph**:
  - Home: `window.htmx` object, 4 tabs, active Graph tab, 200 graph nodes (30 dishes / 170 ingredients), 276 edges, 200 3D nodes, source note “Rust database · 30 dishes and 170 ingredients shown · search all 8,771 dishes and 1,003 ingredients”. Screenshot reviewed at desktop.
  - Live search: typing “ramen” swapped `#search-results` with 3 database results and kept focus in `#dish-search`; Escape cleared the field and hid the results.
  - Picker filter: typing “tom” swapped `#ingredient-picker` to matching database ingredients (tomato, baby plum tomatoes, …) and kept focus.
  - Real-mouse chip clicks picked tomato and basil → “2 selected” and best match “Margherita Pizza” (from `/api/match`); selecting it showed the Selected dishes window (count 1, panel in `.graph-canvas`) and Show details showed 5 steps.
  - 2D node drag: `ingredient:tomato` transform moved from translate(920.8 385) to translate(992.8 421) for a 72 × 36 px drag.
  - 3D tab: active tab `tab-3d`, `#3d` visible, 200 nodes / 276 edges, viewBox `0 0 1425 738`, Selected dishes window moved into `.spatial-canvas`; view pad rotated yaw −32° → −14°; a node drag (`ingredient:mozzarella ball`) moved it from translate(655.2 352.8) to translate(65.5 635.2); clicking a dish model selected it (selected dishes count 2); clicking an ingredient sphere opened its panel (“Mozzarella Balls”, 1 linked dish).
  - Community: tab click activated `tab-community`; Like changed 128 → 129; posting with no dish showed “Choose a dish first.” and focused `#post-dish`; a valid note added a card at the top of New and saved to `localStorage`; a valid recipe form added “Lime Rice Test”, closed the dialog, switched to Community, and focused the new card; after reload the local recipe and note came back from `localStorage` (graph 201 nodes).
  - Local offers: area filter “Riverside” left 2 cards; Save offer set count 1 and “Saved”; Copy code with clipboard permission showed “Copied” and “Code PASTA2 copied.”, then reset to “Copy” after about 1.8 s.
  - Dialog: header button opened a modal `<dialog>` with focus on `#submit-name`; close button closed it. Screenshot reviewed.
  - Mobile 390 × 844 (CDP device metrics): `scrollWidth = 390`, `innerWidth = 390`, graph stage 390 × 591, screenshot reviewed; no horizontal overflow.
  - Console errors and exceptions: 0 in all runs.
- Offline sample run (before the Pi CA support was added and the server restarted): same flows passed against the built-in sample (11 dishes / 46 ingredients / 80 links; 57 nodes / 80 edges; only Margherita Pizza in search for “ramen” not applicable — the live search showed “Miso Ramen”). Screenshots `/tmp/foodienod-htmx-home.png`, `/tmp/foodienod-htmx-selected.png`, `/tmp/foodienod-htmx-3d.png`, `/tmp/foodienod-htmx-dialog.png`, `/tmp/foodienod-htmx-mobile.png` reviewed.

### 23.2 Not checked

- Firefox and Safari, a real phone or tablet, and touch on a device.
- A task-board post (no board connected; OPS-04 Blocked) and serving the page from a Raspberry Pi (OPS-08 Backlog).
- State persistence across a server restart (sessions are in memory; by design, A-077).
- Database writes from the page (unchanged: the Rust API stays read-only).

## 24. 3D graph spread and presentation (P-047, 2026-12-27)

### 24.1 Checks run

- `npm run check`: **28/28 pass**. The spatial layout test now checks dish shell radius ≤ 96.1 and ≥ 80 and ingredient shell radius ≥ 131; the scene fit test checks `fit.sx`/`fit.sy` > 0.6 because the closer camera makes the raw projection slightly larger than the view before fitting.
- `npm run build`: passes, `dist/assets/main-DxT6ZNkv.js` 87.14 kB (26.32 kB gzip), CSS copied to `dist/assets/`.
- Headless Chrome, Pi HTTPS database graph (30 dishes / 170 ingredients / 276 links), 1440 × 1100, `/#3d`:
  - Before: stage 1425 × 938, dish bounds 634 × 382 px (x 396–1030, y 438–820), average dish width 135 px, node overlaps 271, dish–dish 28, dish–ingredient 90, label–label 3, label–shape hits 71.
  - After: stage 1425 × 938, all-node bounds x 89–1337, y 250–1010, dish bounds 881 × 515 px (x 276–1157, y 376–891), average node width 52 px, average dish width 107 px, node overlaps 124, dish–dish 10, dish–ingredient 58, label–label 1, label–shape hits 44.
  - Screenshot reviewed (`/tmp/spatial-v2.png`): dishes spread across the stage, food emojis show on database dishes (Garides Saganaki, Spaghetti Bolognese, Bakewell tart, Kapsalon, etc.), depth fading on far spheres/edges, soft center backdrop.
- Mobile 390 × 844, `/#3d`: stage 375 × 648; bounds x 33–342, y 243–768; dish bounds 225 × 355 px; average node width 21 px, dish width 43 px; dish labels hidden until a dish is active or selected. Screenshot reviewed (`/tmp/spatial-mobile.png`): clean scene, no horizontal overflow.
- Full htmx flow check (`/tmp/htmxcheck.mjs`) still passes on the Pi HTTPS database graph: 3D tab active, 200 nodes / 276 edges, panel moved into `.spatial-canvas`, rotate, node drag, dish click selects, ingredient focus, plus all 2D/feed/offers/dialog flows. Console errors: 0.

### 24.2 Not checked

- Firefox and Safari, a real phone, touch rotation/zoom on a device, and the dimmed state screenshot after a new selection (the earlier dim leaves CSS unchanged except depth opacity).

## 25. Hover summary card for graph nodes (P-048, 2026-12-27)

### 25.1 Checks run

- `npm run check`: **29/29 pass** (new test `nodeSummaries describes every graph node for hover cards` checks the dish summary, ingredient usage text with “dishes”, dish names, hints, and the embedded `#node-summaries` script).
- `npm run build`: passes, `dist/assets/main-Cs7euYWB.js` 89.89 kB (27.06 kB gzip).
- Headless Chrome 1440 × 1000, Pi HTTPS database graph, real mouse moves (`Input.dispatchMouseEvent`), `http://127.0.0.1:4173/#studio`:
  - Hover over Margherita Pizza (`.gnode[data-node-id="dish:margherita-pizza"]`): `#node-tip` visible at x 512–812, y 248–443; text “🍕 | DISH | Margherita Pizza | Italian · Italy | 30 min · Easy · 6 ingredients · 5 steps | Blistered dough, bright tomato, and milky mozzarella. A few good ingredients, treated simply. | Click to select this dish”. Selected dishes window stayed hidden. Screenshot `/tmp/tip-dish.png` reviewed.
  - Move mouse away: card hidden.
  - Hover Tomato: “🍅 | INGREDIENT | Tomato | Used by 7 dishes in this view | Charred Corn Ragu, Crispy Halloumi Couscous, Margherita Pizza +4 more | Click to add to your picks”. Selection still empty.
  - 3D tab hover: dish Pad See Ew showed “🍜 | DISH | Pad See Ew | Thai | 12 ingredients · 4 steps | Chicken dish from Thai cuisine. Imported recipe record. | Click to select this dish”; ingredient Mozzarella Balls showed “INGREDIENT | Mozzarella Balls | Used by 1 dish in this view | Mediterranean Pasta Salad | Click to add to your picks”. Screenshot `/tmp/tip-3d.png` reviewed.
  - Keyboard focus on Miso Ramen (`.gnode` focused on the Graph tab): card visible with “🍜 | DISH | Miso Ramen | Japanese · Japan | 35 min · Medium · 8 ingredients · 5 steps | …”.
  - Console errors and exceptions: 0.
- Full htmx flow check (`/tmp/htmxcheck.mjs`) still passes on the Pi HTTPS database graph with 0 console errors.

### 25.2 Not checked

- Firefox and Safari, a real phone, and touch devices (touch is ignored on purpose; a tap still selects).
- Hover while a drag is in progress beyond the hide-on-drag code path (checked by code and pointerdown hide, not by a dedicated script).

## 26. 3D graph hover and magnification (P-049, 2026-12-27)

### 26.1 Checks run

- `npm run check`: **29/29 pass**. `npm run build`: passes, `dist/assets/main-C5d4qE4w.js` 91.29 kB (27.35 kB gzip).
- Cache headers: `GET /` returns `Cache-Control: no-store`; `GET /assets/main-C5d4qE4w.js` is served as before. A normal reload loads the current bundle; an open tab from before the build must be reloaded once.
- Headless Chrome 1440 × 1000, `http://127.0.0.1:4173/#3d` on the Pi HTTPS database graph, real mouse moves (`/tmp/magcheck.mjs`):
  - 25 dish and 124 ingredient nodes were visible for hover tests.
  - Hover Shakshuka: hovered node `dish:shakshuka`, node last child of `.spatial-nodes`, `.spatial-shape` computed transform `matrix(1.5, 0, 0, 1.5, 0, 0)`, node opacity 1, label `Shakshuka` last child of `.spatial-labels`, opacity 1, display inline, font-size 14px, label transform `translate(314.2 469.4)`; summary card visible with “Shakshuka · North African / Middle Eastern · Tunisia / Egypt · 25 min · Easy · 8 ingredients · 5 steps …”. Screenshot `/tmp/mag-dish.png` reviewed.
  - Move to an empty corner: no `.is-hovered` node or label, card hidden.
  - Hover Sugar (`ingredient:brown sugar`): same scale matrix, label `Sugar` visible at 14px, node and label last, summary card visible with “Used by 1 dish in this view · Teriyaki Chicken Casserole”. Screenshot `/tmp/mag-ing.png` reviewed.
  - Hover then drag the same node: node transform changed to `translate(142.0 397.6) scale(2.623)`; hover state cleared, card hidden.
  - Console errors and exceptions: 0.
- Full htmx flow check (`/tmp/htmxcheck.mjs`) passed on the Pi HTTPS database graph (200 nodes / 276 edges, picks and match, 2D drag, 3D rotate/drag/dish click, feed, offers, dialog) with 0 console errors.
- Prior checks in sections 23–25 still apply for the hover card on 2D nodes and keyboard focus.

### 26.2 Not checked

- Firefox and Safari, a real phone, and touch devices (touch is ignored on purpose; a tap still selects).
- Visual smoothness of the 0.14 s scale transition on a low-end device.

## 27. Double-click node selection and 3D click fix (P-050)

### 27.1 Checked

| Check | Result |
| --- | --- |
| Tests and build | `npm run check` 29/29 pass; `npm run build` pass (`assets/main-CrtmukHD.js`, 91.38 kB, gzip 27.37 kB) |
| Bundle served | `GET /` served `assets/main-CrtmukHD.js` after server restart |
| 2D single click | Real mouse click on `.gnode--dish` (`avocado-toast`): no selection, panel stays hidden; hover card hint says “Double-click to select this dish” |
| 2D double-click dish | Selected `avocado-toast`; Selected dishes panel opened |
| 2D double-click ingredient | Picked `Pasta` (`aria-pressed="true"` on the picker chip) |
| 3D hover magnify | Hovered `.spatial-node--dish` still gave `.spatial-shape` transform `matrix(1.5, 0, 0, 1.5, 0, 0)` and the summary card |
| 3D single click | Real mouse click on `.spatial-node--dish`: no selection change |
| 3D double-click dish | Added `themealdb-52774` to the selection |
| 3D double-click ingredient | On an unobstructed node (`mozzarella ball`): focus set to `{ kind: 'ingredient', id: 'mozzarella ball' }`; panel title “Mozzarella Balls” |
| Drag | Drag of a 3D node left the selection unchanged |
| Keyboard | Enter on a focused 3D dish toggled it out of the selection |
| Console | 0 errors during all checks |

Scripts: `/tmp/dblcheck.mjs` (single click, double-click 2D dish/ingredient, 3D dish, hover, drag, Enter) and `/tmp/dbling2.mjs` (unobstructed 3D ingredient double-click).

### 27.2 Not checked

- Firefox, Safari, a real phone, and touch double-tap.

## 28. Live car map component (P-051)

**Shared data:** `node components/map/shared/generate-roads.mjs` → 67 roads, 646 points, 163.0 km over downtown San Francisco, bounds west −122.439847, east −122.389836, south 37.762651, north 37.804254 (clipped away from the bay shoreline and Mission Bay). Contract: 1,000 cars, 20 Hz, seed 20261227, speed 6–15 m/s, scale `[0.5, 1, 2, 4]`, OpenFreeMap style `https://tiles.openfreemap.org/styles/liberty`.

**Board distribution:** pi03 wrote the web component and `#map` tab on branch `map/pi03-web`; pi10 wrote the iOS package on branch `map/pi10-ios`. Both boards committed but could not push (no HTTPS credential), so the Mac fetched each branch with `git bundle` over SSH. pi05 started the Android component, then stopped answering SSH/Tailscale during the run; the Mac implemented `components/map/mobile/android` from the shared contract.

**Web (Effect-TS 4.2.2 + htmx + MapLibre GL JS 6.23.1 + OpenFreeMap):**
- `npm install`; `npm run check` → 40/40 tests pass (31 existing + 9 map tests covering contract/roads, mulberry32, road picking, 1,000-car determinism, movement bounds over many ticks, respawn count, slow-frame clamp, speed bands, Effect runtime ticking/pause/stop, map state transitions, map tab shell render).
- `npm run build` → passes; emits `assets/maplibre-gl-worker-*.mjs`, `assets/maplibre-gl.css`, `assets/map.css`. Fixes made on Mac: point MapLibre at the Vite worker asset with `setWorkerUrl(workerUrl)`; restart the Node server after a build so its cached manifest entry matches the new bundle.
- Headless Chrome (real page `http://127.0.0.1:4173/#map`): tab active, panel visible, MapLibre canvas 852×601, OpenFreeMap tiles rendered, speed-colored car markers visible; `#map-canvas` telemetry ticks 83 → 102 → 121 over 2 s with the first car's latitude changing (37.791781 → 37.791654 → 37.791528); clicking Pause (htmx) set `data-paused="true"`, text “Paused”, tick stayed 121; Resume + 2×/4× changed speed and tick rate; selecting `car-0500` via the htmx form updated `data-selected` and the selected label; Follow set `data-follow="true"` and moved the camera to the blue selected car. 0 console errors and 0 failed resource loads. Screenshots reviewed: `/tmp/foodienod-map.png`, `/tmp/foodienod-map-follow.png`.

**Android (Arrow-KT 2.0.0 + MapLibre Android SDK 11.8.0 + Compose):**
- `./gradlew :map:testDebugUnitTest :map:assembleDebug` with JDK 27 and Android SDK 34 → BUILD SUCCESSFUL; 7/7 tests pass; `map/build/outputs/aar/map-debug.aar` built. Tests cover data loading, 1,000 ids, determinism, valid bounds, bounded movement, respawn count, slow-frame clamp, speed scaling, Arrow `Either` selection errors, and GeoJSON output.
- Not checked: running the Compose map on an emulator or phone (no emulator/device run).

**iOS (Bow 0.8.0 + MapLibre Native 6.31.0 + SwiftUI):**
- `xcodebuild -scheme FoodienodMap-Package -destination 'platform=iOS Simulator,id=…iPhone 15' test` → **TEST SUCCEEDED**, 12/12 tests pass, iOS Simulator target builds the core and the MapLibre UI. Fixes made on Mac: replaced `Bundle.module` default arguments with overloads; marked throwing `MLNShape(data:encoding:)` calls with `try?`; split road summary expectations after regeneration.
- `swift test` on macOS is not applicable because MapLibre's xcframework in the package has no macOS slice; use the iOS Simulator scheme or `swift build --target FoodienodMapCore`.
- Not checked: running the map UI in the iOS Simulator or on a device.

**Not checked:** real phone browsers, Firefox/Safari, 1,000-car frame rate on low-end devices, MapLibre tile availability in offline mode, touch gestures in the native UIs.

## 29. Graph flicker fix on node selection (P-052, 2026-12-27)

Section 28 is reserved for the live car map (P-051) merge record.

### 29.1 Checks run

- `npm run check`: **40/40 pass**. `npm run build`: passes, `dist/assets/main-urLGHwCE.js` 1,242.05 kB (328.27 kB gzip; the live car map with MapLibre is now part of the entry bundle). `GET /` served `assets/main-urLGHwCE.js` after a server restart.
- Headless Chrome 1440 × 1100, real mouse input (`Input.dispatchMouseEvent`, `clickCount` 1 then 2), frame sampling with `requestAnimationFrame`; script `/tmp/flicker.mjs`:
  - 3D (`#3d`), hover + double-click `dish:themealdb-52774`: 52 sampled frames around the gesture and swap. Blank frames (no SVG or 0 nodes): **0**. Frames without the hovered node ID: **0**. Frames without the 1.5× magnify (`matrix(1.5, 0, 0, 1.5, 0, 0)`): **0**. Selection applied (`themealdb-52774`), hover card visible after the swap.
  - 2D (`#studio`) after two zoom-ins (scale 1.488) and pan, double-click `dish:avocado-toast`: 51 sampled frames. Frames where `.graph-viewport` differed from the zoomed/panned transform: **0**. Selection applied; view transform after the swap unchanged (`translate(-348.0 -212.7) scale(1.488)`).
  - Console errors and exceptions: **0**.
- 3D tab to Graph tab (`/#3d` then `/#studio`) double-click check, script `/tmp/flicker3.mjs`: the studio load sent `/htmx/stage` for 1425 × 871, layout key stayed `1425x871|...`, and zoom 1.488 was kept before and after the double-click selection.
- `/tmp/flicker2.mjs` check on a fresh `#studio` load: all sampled frames kept the zoomed view; selection applied.

### 29.2 Not checked

- Firefox, Safari, a real phone, and touch double-tap.
- Visual smoothness on a low-end device (checked by frame sampling and DOM state, not by watching a video).

## 30. Double-click selection after a rebuild (P-053)

- **Manifest fix (`server/index.js`):** changed the manifest entry to a copied `main-ZZZTEST.js` while the server was running; `GET /` named `assets/main-ZZZTEST.js` at once and returned 200 for it; restored the manifest and `GET /` named the real bundle again. (`clientEntry()` no longer caches the entry in memory.)
- **`npm run check`: 40/40 pass.** `npm run build`: passes, `dist/assets/main-E3Osnw_7.js`; `GET /` served that file.
- **Headless Chrome 1440 × 1100, real mouse input; script `/tmp/diag6.mjs`:**
  - 2D (`#studio`): two plain clicks (`clickCount` 1 twice, so no browser `dblclick`) on `ingredient:avocado` → selected, one `/htmx/graph-node` POST; normal double-click on `ingredient:pasta` → selected; drag 30 × 20 px then one click → nothing selected; Enter on a focused node (`ingredient:beet`) → selected.
  - 3D (`#3d`): two plain clicks on `ingredient:mozzarella ball` → selected; normal double-click on `ingredient:sake` → selected; drag then one click → nothing selected; Enter on a focused node (`ingredient:lasagne sheet`) → selected.
  - Console exceptions: **0**.
- **Flicker frame check (`/tmp/flicker.mjs`):** still 0 blank 3D frames, 0 lost hover, 0 lost magnify, 0 changed 2D view frames; selection applied; 0 console errors.
- Not checked: Firefox, Safari, touch double-tap, a real trackpad.

## 31. 3D graph docs sync (P-054, 2026-12-27)

- Compared the 3D graph code (`src/client/main.js`, `server/render.js`, `src/state.js`) with `README.md`, `doc/README.md`, `doc/assumptions.md`, and `doc/decisions.md`; updated the 3D graph description and index counts.
- CSV count: 84 data rows before this change (Done 61, Backlog 21, Blocked 2); 85 rows after adding SPA-11.
- `npm run check`: 40/40 pass (no code changed).
- `git push origin main`: pushed; `main` matches `origin/main`.
- Not checked: nothing in the browser; this change touched docs only.

## 32. Current screenshots and 3D graph in the docs (P-055, 2026-12-27)

- Headless Chrome 1440 × 1000, `http://127.0.0.1:4173/` against the Pi HTTPS database through the Node server (`/tmp/docshots.mjs`, `/tmp/docshots2.mjs`):
  - `#studio`: source note “Rust database · 30 dishes and 170 ingredients shown · search all 8,771 dishes and 1,003 ingredients”; tabs Graph | 3D graph | Community | Local offers | Live map.
  - Recipe finder “paella”: 6 results from the Rust database (Paella `themealdb-53151`, paella, Roast fennel and aubergine paella, Arroz al horno, Arroz con gambas y calamar, Spanish seafood rice).
  - Select first result: Selected dishes window visible, count 1, title Paella. Show details: button changed to Hide details, ingredients and 10 method steps shown.
  - `#3d`: 3D graph tab active, 211 nodes, same source note, “Turn the dish cloud” panel; hovering Pad See Ew gave 1 `.is-hovered` node and the summary card “🍜 DISH Pad See Ew Thai 12 ingredients · 4 steps … Double-click to select this dish”.
  - Console errors: 0. Failed requests: 0.
  - Screenshots reviewed: `/tmp/doc-graph.jpg`, `/tmp/doc-search.jpg`, `/tmp/doc-selected2.jpg`, `/tmp/doc-3d-plain.jpg`, `/tmp/doc-3d-hover.jpg`; copied to `doc/screenshots/` as `graph-database.jpg`, `search-database.jpg`, `graph-selected-details.jpg`, `3d-graph.jpg`, `3d-graph-hover.jpg`.
- `npm run check`: 40/40 pass at the time of this docs change (no code changed). A later run failed the map test `one tick never moves a car more than one tick of distance` while unrelated `components/map` files were being changed by another worker; this docs change does not touch them.
- Not checked: Firefox, Safari, and mobile screenshots.

## 33. README screenshots (P-056, 2026-12-27)

- **Prompt:** “ngredient studio graph loaded from the Rust database” and “Recipe finder searching the Rust database” reported broken.
- **Running app:** headless Chrome 1440 × 1000 on `http://127.0.0.1:4173/` (current build): Graph tab had 200 nodes and 276 edges, source note “Rust database · 30 dishes and 170 ingredients shown · search all 8,771 dishes and 1,003 ingredients”; search “paella” returned 6 results (Paella `themealdb-53151` first); selecting Paella opened Selected dishes (count 1) and highlighted 1 dish node and 14 edges; 0 console errors and 0 failed requests.
- **README images:** all five files are valid JPEG 1440 × 1000. A GitHub page check in headless Chrome showed all five images with `naturalWidth` 1440 after loading. Repeated raw downloads returned intermittent 503 “Backend.max_conn reached” (for example `graph-database.jpg` 2 of 6 tries), which shows as broken images on a page load.
- **Change:** re-encoded `graph-database.jpg` (272 kB → 167 kB), `search-database.jpg` (269 kB → 164 kB), `graph-selected-details.jpg` (185 kB → 111 kB), `3d-graph.jpg` (215 kB → 129 kB), `3d-graph-hover.jpg` (210 kB → 126 kB) with `magick -strip -interlace Plane -sampling-factor 4:2:0 -quality 70`; viewed the images to confirm content and labels are intact. README image links now use the jsDelivr GitHub CDN URL (`https://cdn.jsdelivr.net/gh/wpoosanguansit/foodienod@main/doc/screenshots/...`): three requests per file all returned 200 image/jpeg with the right byte sizes (166541, 164386, 110599, 129378, 125889).
- **Not checked:** live GitHub rendering after the push in a normal browser; no code changed, so no test suite run.

## 34. Zoom controls and car-following driver popup (P-054 follow-up, 2026-12-27)

- **Prompts (2026-12-27):** zoom controls on the map; clicking a car must show driver details and self-reported destinations; the info should be a popup that follows the car and fades gradually when the car moves out of focus.
- **Web:** `npm run check` 43/43 pass; `npm run build` passes. The selected driver card is both a MapLibre popup above the car and the sidebar card at the top of the controls. The popup (`#map-car-popup` inside `.map-car-popup-wrap`) updates its anchor each 20 Hz frame, and the whole wrapper fades by edge distance (opacity 0 at 40 px from the map edge, 1 at 120 px). Headless Chrome and Brave on `http://127.0.0.1:4173/#map`: map clicks selected `car-0982` (Chrome, Ravi Garcia) and `car-0570` (Brave, Kenji Flores); the popup text matched the driver and destination; dragging the car toward the edge changed the wrapper opacity from 0.375 / 0.499 to 0; 0 console errors and 0 log errors. MapLibre +/− buttons remain at the top right.
- **Android (emulator Pixel_7_Pro_API_34):** floating + / − buttons at the top right; tapping Zoom in zoomed the map closer; tapping the map selected car-0268 and showed the popup "Jonas Bennett · ★ 4.85 · Black Audi Q4 · 2307 trips · No destination reported" above the car. The bottom card now has only car count / selected id and the Pause, speed and Follow buttons. Swiping the map moved the car to the top-left edge and the popup faded to a faint overlay. `./gradlew :map:testDebugUnitTest` 9/9 pass; `:sample:assembleDebug` passes.
- **iOS (Simulator iPhone 15, iOS 17):** floating + / − buttons at the top right (visible in the launch screenshot). A new Example UI test (`FoodienodMapExampleUITests.MapUITests.testTapCarSelectsCarAndShowsPopup`) launched the app, tapped map points until the selected car changed to `car-0340`, attached a screenshot and passed (1/1, 11.4 s); the screenshot shows the popup "Diego Martinez ★ 4.64 · Black Hyundai Ioniq · 176 trips · No destination reported" above the blue selected car. The popup is a subview of `MLNMapView` and is not exposed in the accessibility tree (the test checks selection instead). `FoodienodMap-Package` tests 14/14 pass; `generate.sh` + Example scheme test/build pass; `static-check.mjs` passes.
- **Auto-fade rules:** on all three platforms the popup is anchored in screen space above the selected car; opacity stays 1 in the central area and ramps linearly to 0 over the last 80 px before the map edge. Web and iOS also update the fade on map pan/zoom while paused; Android polls the projection every 50 ms.
- **Not checked:** iOS visual fade during a swipe (same edge-fade code as web/Android, not captured in the UI test), Firefox, real phones, head-on crossings at intersections.

## 35. Car popup toggles on a second click (P-057, 2026-12-27)

- **Prompts:** “click again to close the popup or it just fade away gradually”; “it should popup immdidately when click and fade out gradually. or disappear when click again or popup another when click on other cars.”
- **Web (headless Chrome and Brave, current build on `http://127.0.0.1:4173/#map`):** a click on a car opened the popup (`selected car-0495`, `mapPopup open`, 1 `.maplibregl-popup`, text “Nina Delgado ★ 4.78 Orange Hyundai Ioniq · 898 trips No destination reported”); a second click at the same point closed it (`selected car-0495`, `mapPopup closed`, 0 popups); a third click reopened it (`selected car-0495`, `mapPopup open`, 1 popup). Brave: opened `car-0105`, closed `car-0105`, reopened `car-0710` after the cars moved and the nearest car changed. 0 console errors. Screenshots: `/tmp/toggle-chrome-popup-open.png`, `/tmp/toggle-chrome-popup-closed.png`, `/tmp/toggle-brave-popup-open.png`, `/tmp/toggle-brave-popup-closed.png`. `npm run check` 43/43 pass; `npm run build` passes.
- **Android (emulator-5554, debug APK):** after launch the popup node `Driver popup` was present (1). A tap on the map center selected `car-0434` with 1 popup node; the same tap again left `car-0434` selected with 0 popup nodes; a third tap selected and opened a popup for `car-0736` (1 popup node). `:map:testDebugUnitTest` 9/9 pass; `:sample:assembleDebug` passes. Screenshot `/tmp/android-toggle-closed.png` (popup closed, car-0434 selected).
- **iOS (Simulator iPhone 15, iOS 17):** the Example UI test extended to tap the same point again and check the selected-car label's accessibility value: after selecting `car-0340` the second tap gave `popup closed`; the test passed 1/1 (12.2 s) and attached `driver-popup` and `driver-popup-closed` screenshots (`/tmp/foodienod-ios-uitest2.xcresult`). `static-check.mjs` passes.
- **Popup rules unchanged:** the popup is anchored in screen space above the selected car, appears at full opacity near the center, and fades linearly to 0 over the last 80 px before the map edge. Clicking the selected car again hides it; clicking another car shows that car's popup.
- **Not checked:** iOS visual fade during a pan while paused in this run (same code as section 34), Firefox, real phones.

## 36. Popup fades out in 5 seconds without another click (P-058, 2026-12-27)

- **Prompt:** “should fade out in 5 secs if nothing else is click”; parity request: “make sure the web and the ios apps exhibit the same behaviors as the android one”.
- **Web (headless Chrome and Brave, current build on `http://127.0.0.1:4173/#map`, simulation paused):** clicking a car near the map center selected `car-0957` and showed the popup at opacity 0.976 (Chrome) / 0.984 (Brave). Opacity was 0.779 / 0.775 after 1 s and 0.374 / 0.375 after 3 s; by 6 s the popup was closed (`mapPopup closed`, 0 `.maplibregl-popup`). Clicking the same car during the fade closed it at once (`mapPopup closed`, 0 popups, `car-0957` still selected). Clicking again reopened it at 0.977 / 0.982; at 2.5 s opacity was 0.476 / 0.477 and by 6 s it was closed again. Clicking the faded car opened it again at 0.981 / 0.982. 0 console errors. Screenshots: `/tmp/fade-chrome-auto-faded.png`, `/tmp/fade-brave-auto-faded.png`; earlier open/closed screenshots `/tmp/toggle2-chrome-popup-open.png`, `/tmp/toggle2-chrome-popup-closed.png`, `/tmp/toggle2-brave-popup-open.png`, `/tmp/toggle2-brave-popup-closed.png`. `npm run check` 43/43 pass; `npm run build` passes.
- **Android (emulator-5554, debug APK):** after launch the initial popup node was present, then gone after about 7 s idle with `car-0001` still selected. A tap at map center selected `car-0268`; `Driver popup` was present at about 2 s and gone by about 6 s with `car-0268` still selected. Another tap opened a popup for `car-0174`; the next tap closed it while keeping `car-0174` selected. `:map:testDebugUnitTest` 9/9 pass; `:sample:assembleDebug` passes.
- **iOS (Simulator iPhone 15, iOS 17):** the Example UI test extended to open a popup (`car-0340`), wait 6 s without a tap, assert the selected-car label's accessibility value changed to `popup closed` while the car stayed selected, and attach a screenshot. Test passed 1/1 (18.9 s, `/tmp/foodienod-ios-uitest4.xcresult`). Reviewed screenshots: `driver-popup` shows “Diego Martinez ★ 4.64 · Black Hyundai Ioniq · 176 trips · No destination reported” above the blue car; `driver-popup-auto-faded` shows the same blue car and `car-0340` in the bottom bar with no popup; `driver-popup-closed` shows no popup after the second tap. `static-check.mjs` passes.
- **Parity:** all three platforms use the same rules: tap a car = popup opens at once at full opacity near the center; opacity = smaller of edge fade and `1 - elapsed / 5000`; tap another car = new car and a fresh 5 s fade; tap the selected car during the fade = popup closes at once; tap the selected car after it fades = popup opens again; the timer runs while the simulation is paused.
- **Not checked:** iOS opacity values during the fade on screen (the UI test checks the popup visibility state and screenshots; the same `min(edge, auto)` formula is used), Firefox, real phones.

## 37. Simulators and browsers run; real roads, drivers, icons, spacing (P-054)

- **Prompts (2026-12-27):** run the map in simulators and browsers; click a car to see the driver and self-reported destination; cars ran into buildings, not only on roads; replace the dot with a car icon; avoid collisions.
- **Shared data:** `generate-roads.mjs` now builds `roads.json` from real OpenStreetMap streets (Overpass API): 613 roads, 4,914 points, 346.8 km. `generate-drivers.mjs` builds `drivers.json`: 1,000 profiles, 402 with a self-reported destination. Contract adds `minGapMeters: 7`. Files copied to Android and iOS resources.
- **Web:** `npm run check` 43/43 pass; `npm run build` passes. Headless Chrome and Brave on `http://127.0.0.1:4173/#map`: ticks advanced (77 → 113), Pause/Resume and 2× worked, selecting `car-0500` showed driver Diego Reyes, map clicks selected `car-0372` (Chrome) and `car-0570` (Brave) with their drivers, destination pin and label rendered (Japantown Peace Plaza), 0 console errors and 0 log errors after adding the `Noto Sans Regular` font to the destination label. Screenshots: `/tmp/chrome-run4-map.png`, `/tmp/brave-run4-map-click.png`.
- **Safari:** opened `http://127.0.0.1:4173/#map`; page URL and title confirmed with AppleScript. Runtime checks and screenshots were not possible: "Allow JavaScript from Apple Events" is off and screen capture is not permitted.
- **Android (emulator Pixel_7_Pro_API_34):** `./gradlew :map:testDebugUnitTest` 9/9 pass; `:sample:assembleDebug` passes; sample APK installed and started. Screenshot shows 1,000 car icons on real streets plus card "Maya Chen · ★ 4.57 · 1069 trips · Black Ford Escape · Heading to Japantown Peace Plaza". `adb shell input tap 720 1100` selected `car-0219` and showed "Hana Garcia · ★ 4.94 · Heading to Coit Tower". Screenshots: `/tmp/android-map3.png`, `/tmp/android-map-tap.png`.
- **iOS (Simulator iPhone 15, iOS 17):** `xcodebuild -scheme FoodienodMap-Package test` 14/14 pass; `Example/generate.sh` + `xcodebuild -scheme FoodienodMapExample build` passes; app installed and launched on the booted simulator. Screenshot shows car icons on real streets and card "Maya Chen ★ 4.57 · 1,069 trips · Black Ford Escape · Heading to Japantown Peace Plaza". Screenshot: `/tmp/ios-map3.png`.
- **Automated checks for the new rules:** web, Android and iOS tests cover minimum 7 m gap on the same road and direction, separate lanes for opposite directions, driver data, destination data and destination GeoJSON.
- **Not checked:** tapping the iOS simulator UI (no automated tap), Firefox, real phones, head-on collisions at street intersections (the gap rule covers cars on the same road and direction; crossing streets are not signal-controlled).

## 38. Proof check of Lean and documentation (P-059, 2026-12-27)

- **Prompt:** “please prove that everything is correct so far in both lean and documentation”.
- **Commands:** `npm run check:all` exit 0. JS `node --test` 43 tests, 43 pass, 0 fail. `lean proofs/Foodienod.lean` exit 0 on Lean 4.37.1 (arm64-apple-darwin24.6.0); no errors or warnings printed. `cargo test` 20 passed, 0 failed.
- **Lean popup proofs added:** before P-059 the Lean file covered only `src/logic.js` rules. It now also models the P-057/P-058 popup rules shared by web, Android, and iOS: `PopupState`, `PopupEvent`, `popupStep`, `popupFadeMs`, `edgeAlpha`, `autoAlpha`, `combinedAlpha`, and `popupVisible`, with 18 theorems. They prove: a click on another car selects it and opens its popup; a second click on the selected car closes the popup and keeps the selection; a click after the fade reopens it with a full-opacity popup and a new timer; an explicit programmatic selection opens the popup; a web sync for the same selected car keeps a closed popup closed; a closed popup is not visible; the auto fade starts at 5000/5000 and is 0 at 5 s, never above full, and never increases with time; the edge fade is at most 80/80; combined opacity is the smaller of the edge fade and the auto fade, is 0 after 5 s, and is full at open when the car is at least 120 px from the edge; and the popup is not visible once 5 s have passed since it opened. `proofs/README.md` maps each theorem to the code and to the browser, emulator, and UI checks; A-083 records that timers, frames, DOM, MapLibre placement, hit testing, and the car simulation are not in the Lean model.
- **Record audit:** requirements P 1–59 (59, no gaps), R 1–85 (85, no gaps); thinking log T 1–46 (46); decisions D 1–69 (69); assumptions A 1–83 (83); CSV 90 rows (Done 67, Backlog 21, Blocked 2); plan steps 1–93; verification sections 1–38 in ascending order with unique numbers (the map simulator run is now section 37; the earlier duplicate heading 31 is gone).
- **Fixes:** README `sw.js` v18 → v19 (3 places), `npm run check` description adds `tests/map-web.test.ts`, "85-row CSV" → "89-row CSV" with task ranges (now 90 data rows), assumptions A-082 → A-083, popup proof note; `doc/README.md` "sections 8–33" → "sections 8–38", P-051 web tests 40/40 → 43/43, P-046 40 → 43 tests and `sw.js` v18 → v19, A-082 → A-083, popup and proof status; `doc/task-plan.md` Done lane 64 → 67 (added MAP-06 to MAP-07 and SPA-14), total 87 → 90 rows; `components/map/shared/README.md` adds the popup toggle and 5-second fade rules; `components/map/README.md` points at sections 28 and 34–38. Earlier dated entries stay as written at their date.
- **Not checked:** Lean does not model Rust, browser DOM, CSS, timers, map placement, or the car simulation; those stay on Rust tests and browser/emulator/UI checks. Docs were re-read as text, not rendered on GitHub.

## 39. Broad Lean proofs for all pure rules (P-060, 2026-12-27)

- **Prompt:** “work more on the proofs in lean. prove all aspects and make sure they pass those proofs before commit”.
- **Commands:** `lean proofs/Foodienod.lean` exit 0 on Lean 4.37.1 (arm64-apple-darwin24.6.0) with no errors or warnings printed; `npm run check:all` exit 0: JS 43/43 pass, Lean exit 0, Rust `cargo test` 20 passed, 0 failed.
- **Proofs added:** `proofs/Foodienod.lean` grew from 26 to 126 theorems (100 added). New models and theorems: complete dish match filter and insertion sort (`findMatches`, `findSorted`, `OrderedByMissing`: soundness, completeness, matched key count, sorted order, starter pairing); sanitize with duplicate removal (`sanitizeStep`, `addUniqueEnd`: subset of stored and allowed ids, no duplicates, no growth, fold invariants); toggle (`toggle_mem_iff`, `toggle_removes_when_present`, `toggle_adds_when_absent`, `toggle_preserves_nodup`, `toggle_twice_mem_iff`); deduplicated keys (`dedupKeys`: membership, no duplicates, length); graph edges (`buildEdges`: no duplicate edges under valid dishes, every edge source and target registered, edge count equals key count); search tokens and blank query (`searchTokens`, `searchQuery`: every result holds all tokens, completeness, missing-token rejection, no growth, empty query returns no items); relevance score order (`matchBaseScore`, `relevanceScore`: base tiers 100/70/50/0, hit monotonicity, exact name at least as high as a name substring); ranking (`rankDishes`: positive scores only, descending score order, result count at most the limit, sumTarget branches); section hash fallback (`resolveSection`: known hash kept, unknown hash falls back to the first id, result is a known id); parsing (`parseSteps`, `parseIngredients`: no empty lines, clamped fields from input, no growth); title case length limit and length kept within 60 chars; pluralize one vs many; drag clamp bounds (`clampTo_bounds`); extra popup rules (`autoAlpha_positive_before_fade`, `autoAlpha_at_one_three_five_six_seconds`, `edgeAlpha_monotone`, `edgeAlpha_at_forty`, `edgeAlpha_saturates`, `combinedAlpha_le_max`, `combinedAlpha_monotone_edge`, `sync_other_selected_opens`, `popupVisible_iff`, `click_other_resets_timer`, `click_selected_open_hides_popup`). `proofs/README.md` maps each model and theorem to the code and tests, and lists the remaining JS-only and non-Lean areas. A-084 records the abstract-type assumptions.
- **Record audit:** P 1–60 (60, no gaps), R 1–86 (86, no gaps), T 1–47 (47), D 1–70 (70), A 1–84 (84), CSV 91 rows (Done 68, Backlog 21, Blocked 2), plan steps 1–94, verification sections 1–39.
- **Not checked:** Lean does not prove floating-point layout and 3D projection, regex and Unicode normalization, data invariants, the car simulation, DOM, timers, service worker, or fetch; those stay on the JS tests and browser/emulator/UI checks. No app code changed.

## 40. Complete Lean proofs for normalization, helpers, state, and car map rules (P-061, 2026-12-27)

- **Prompt:** “work more on the proofs in lean.  prove all aspects and make sure they pass those proofs before commit”.
- **Commands:** `lean proofs/Foodienod.lean` exit 0 on Lean 4.37.1 (arm64-apple-darwin24.6.0) with no errors or warnings printed; `npm run check:all` exit 0: JS 43/43 pass, Lean exit 0, Rust `cargo test` 20 passed, 0 failed.
- **Proofs added:** `proofs/Foodienod.lean` grew from 126 to 224 theorems (98 added). New models and theorems: ingredient normalization on `List Char` (`lowerChar`, `isSpaceC`, `isAllowedC`, `sanitizeChar`, `collapseSpaces`, `dropWhileC`, `trimTail`, `trimEnds`, `cleanChars`, `endsWith`, `aliases`, `lookupAlias`, `stripPlural`, `normalize`; length bounds `length_dropWhileC_le`, `length_trimTail_le`, `length_trimEnds_le`, `length_collapseSpaces_le`, `length_cleanChars_le`, `isAllowedC_sanitizeChar`; eleven concrete `normalize_*` examples matching the ASCII rules); display helpers (`truncateLabel_length_le`, `truncateLabel_short`, `escChar_length_ge`, `esc_length_ge`, five `esc_*` escape examples, `ariaBool_true`, `ariaBool_false`); state helpers (`picker_selected_present`, `picker_rest_present`, `picker_selected_and_rest_disjoint`, `picker_nodup`, `acceptable_recipe_has_name_country_story`, `acceptable_recipe_has_two_ingredients`, `acceptable_recipe_has_three_steps`, `submitPost_valid_caps_feed`, `submitPost_invalid_keeps_feed`, `feedTop4_length_le`, `dishKeys_nodup`, `dishKeys_mem`, `dishKeys_are_normalized_unique`, `no_match_under_two`); car speed bands (`speedBand_fast`, `speedBand_slow`, `speedBand_medium`, `speedBand_monotone`, `speedBand_band_cases`); car ids (`carId_roundtrip`, `carId_zero_out_of_range`, `carId_too_large_out_of_range`, `carIndex_valid`); tick movement and respawn (`advance_no_respawn`, `advance_forward_respawn`, `advance_backward_respawn`, `advance_respawn_count`, `advance_bounds`); dt clamp (`clamp01_bounds`, `clamp01_caps_high`, `clamp01_caps_low`, `clamp01_keeps_mid`); follow zoom and zoom commands (`followZoom_at_least_current`, `followZoom_at_least_min`, `requestZoom_zero`, `requestZoom_nonzero`, `cycleScale_index_lt`); map controls (`applyMapSelect_valid`, `applyMapSelect_invalid`, `applySpeed_allowed`, `applySpeed_rejected`, `applySpeed_idempotent`); one-road minimum gap (`min_gap_step`, `enforceDown_gapped_some`, `enforceDown_gapped`, `reflect_reflect`, `enforceDown_all_le`, `gapped_reflect_up`, `reflect_all_le`, `enforceDown_all_le_of_none`, `enforceUp_gapped`); weighted road picking (`pickIdx_eq_length_of_all_lt`, `pickIdx_sound`); and the time-aware popup rules (`autoAlpha_pos_iff`, `autoAlpha_eq_sub`, `autoAlpha_step`, `edgeAlpha_zero_of_le`, `edgeAlpha_full_of_ge`, `edgeAlpha_zero_iff`, `autoAlpha_zero_iff`, `combinedAlpha_zero_iff`, `combinedAlpha_antitone_elapsed`, `combinedAlpha_antitone_edge`, `popupVisible_time_iff`, `click_selected_visible_closes`, `click_selected_after_fade_reopens`, `popup_visible_at_open`, `click_selected_faded_reopens_full`, `click_close_then_reopen`, with `click_selected_open_closes` and `click_selected_open_hides_popup` now taking the visibility condition). `proofs/README.md` maps every model and theorem to the code and tests, and now lists the narrower remaining JS-only and non-Lean areas (road geometry and sampling, driver data, 1,000-car integration, floating-point layout/projection, Unicode/regex details, data invariants, HTML parsing/XSS beyond the five escapes, timers, DOM, Rust).
- **Record audit:** P 1–61 (61, no gaps), R 1–87 (87, no gaps), T 1–48 (48), D 1–71 (71), A 1–85 (85), CSV 92 rows (Done 69, Backlog 21, Blocked 2), plan steps 1–95, verification sections 1–40 in ascending order.
- **Not checked:** Lean does not prove floating-point layout and 3D projection, road geometry and sampling, driver data, 1,000-car integration, regex and Unicode details beyond the modelled characters, data invariants, HTML parsing, timers, DOM, or Rust; those stay on the JS/mobile tests and browser/emulator/UI checks. No app code changed.

## 41. Lean live-data proofs, proof-map check, and build gate (P-062, 2026-12-27)

- **Prompt:** “prove everything in lean and make it count.  stop the build if lean doesn't pass”.
- **Commands and results:**
  - `npm run proof` exit 0: `node scripts/lean-data.mjs` wrote `proofs/SeedData.lean` (11 dishes, 3 pairings); `lean proofs/SeedData.lean` exit 0; `lean proofs/Foodienod.lean` exit 0; no errors or warnings printed; `node scripts/check-proof-map.mjs` printed “Proof map OK: 252 theorems listed in proofs/README.md”.
  - `npm run check:all` exit 0: 43/43 JS tests pass, Lean exit 0 with no warnings (252 theorems: 246 in `Foodienod.lean`, 6 in `SeedData.lean`), Rust `cargo test` 20 passed, 0 failed.
  - `npm run build` exit 0: proof ran first, then Vite built `dist/` in 177 ms.
  - Build-gate check: a temporary `lean` on `PATH` that printed an error and exited 1 made `npm run build` exit 1 before Vite ran.
- **Proofs added:** `Foodienod.lean` grew from 224 to 246 theorems (22 added): full `cleanText` field model with 60-character clamp (`cleanTextField`, `cleanTextField_length_le`, `cleanTextField_length_le_input`, `cleanChars_length_le_60`, `normalize_length_le_60`, `mem_of_find?_eq_some`, `lookupAlias_length_le`, `stripPlural_length_le`, `cleanTextField_limit_example`, `cleanTextField_trim_after_limit`, `normalize_clamps_length`); graph node ids and theorems (`dishNodeIds`, `ingredientNodeIds`, `dishNodeIds_length`, `allKeys_mem_has_edge`, `ingredientNode_has_edge`, `dishNode_has_edge`, `buildEdges_nodes_registered`); layout branch and clamp (`compactLayout`, `compact_phone`, `compact_desktop`, `LayoutMode`, `layoutMode`, `layoutMode_empty`, `layoutMode_dense`, `layoutMode_force`, `layoutMode_cases`, `clampInset`, `clampInset_bounds`). `SeedData.lean` adds 6 theorems: `seed_dishes_at_least_ten`, `seed_dish_ids_unique`, `seed_dishes_complete`, `seed_dish_keys_unique`, `seed_dish_keys_present`, `every_starter_pairing_has_dish`. `proofs/README.md` maps all 252 theorems to the code and checks and lists the remaining JS-only and non-Lean areas.
- **Scripts:** `scripts/lean-data.mjs` regenerates the seed data file from `src/data.js` + `src/logic.js`; `scripts/check-proof-map.mjs` checks every theorem name and the stated count; `package.json` runs `proof` before `build` and makes `start`/`dev` call `build`.
- **Record audit:** P 1–62 (62, no gaps), R 1–88 (88, no gaps), T 1–49 (49), D 1–72 (72), A 1–86 (86), CSV 93 rows (Done 70, Backlog 21, Blocked 2), plan steps 1–96, verification sections 1–41 in ascending order.
- **Not checked:** No app or UI code changed, so browser, emulator, and iOS checks were not rerun. Lean still does not prove floating-point force/grid layout and 3D projection, road geometry and sampling, driver data, 1,000-car integration, regex/Unicode details beyond the modelled characters, DOM/CSS/events, timers, storage, service worker, fetch, or the Rust engine; those stay on the JS/mobile tests and browser/emulator/UI checks.

## 42. Corrected whitespace model, extra pure proofs, live map data, and stricter Lean gate (P-063, 2026-12-27)

- **Prompt:** “prove everything in lean and make it count.  stop the build if lean doesn't pass”.
- **Model gap fixed:** the old `collapseSpaces` model kept repeated spaces (`"  Maya   Lin  "` did not become `"Maya Lin"`). Replaced it with `collapseSpacesAux`, proved no leading space, no trailing space, no double space, and the concrete `cleanTextField_collapses_spaces` theorem. All previous normalization examples still pass.
- **Commands and results:**
  - `npm run proof` exit 0: `SeedData.lean` regenerated (11 dishes, 3 pairings); `node scripts/run-lean.mjs` printed “Lean OK: proofs/SeedData.lean (exit 0, no warnings)” and “Lean OK: proofs/Foodienod.lean (exit 0, no warnings)”; `node scripts/check-proof-map.mjs` printed “Proof map OK: 318 theorems listed in proofs/README.md, no proof escapes”.
  - `npm run check:all` exit 0: `node --test` 43 pass, 0 fail; Lean gate exit 0 with 318 theorems (292 in `Foodienod.lean`, 26 in `SeedData.lean`); Rust `cargo test` 20 passed, 0 failed.
  - `npm run build` exit 0: proof gate ran first, then Vite built `dist/` in 182 ms. Vite printed its usual large-chunk and htmx `eval` warnings; the Lean gate printed none.
  - Gate checks: `LEAN=/usr/bin/false npm run proof` exit 1 with “Lean failed” for both files; `LEAN=/usr/bin/false npm run build` exit 1 before Vite; a fake `lean` that printed “warning: declaration uses sorry” and exited 0 made `npm run proof` exit 1; a temporary copy with `theorem temp_escape : True := by sorry` made `check-proof-map.mjs` exit 1 with “forbidden proof escapes: proofs/Foodienod.lean: sorry”.
- **Proofs added:** `Foodienod.lean` grew from 246 to 292 theorems (46 added): `cleanText` whitespace/trim (17 theorems plus helper lemmas), `dishLabelLines` (2), `dishSearchSubtitle` (4), `recipeMetaText` (3), `normalizeLocalFeed` (3), `visibleFeed` top-4 (2), search merge (2), selected dishes (2), `submitPost` cap cases (2), recipe submit cap (2), map pause/follow toggles (4), and speed colors (3). `SeedData.lean` grew from 6 to 26 theorems (20 added): live contract constants/checks (10), driver ids/ratings/trips/destinations (7), and road counts/point counts (3). `proofs/README.md` maps all 318 theorems and lists the remaining JS-only and non-Lean scope.
- **Scripts:** added `scripts/run-lean.mjs` (fails on non-zero exit, error, warning, or `sorry`); extended `scripts/check-proof-map.mjs` to reject `sorry`, `admit`, `axiom`, `unsafe`, and `native_decide`; `package.json` `proof` now runs the generator, the Lean gate, and the map check; `build` still runs `proof` before `vite build`.
- **Record audit:** P 1–63 (63, no gaps), R 1–89 (89, no gaps), T 1–50 (50), D 1–73 (73, unique), A 1–87 (87), CSV 94 rows (Done 71, Backlog 21, Blocked 2; all 10 columns), plan steps 1–97, verification sections 1–42 in ascending order.
- **Not checked:** No app, server, or UI code changed, so browser, emulator, iOS, cluster, and screenshot checks were not rerun. Lean still does not prove floating-point force/grid layout and 3D projection, road coordinates and sampling, lane math, driver destination coordinates, 1,000-car integration, regex/Unicode details beyond the modelled characters, HTML parsing, timers, DOM/CSS/events, storage, service worker, fetch, or the Rust engine; those stay on the JS/mobile tests and browser/emulator/UI checks.

## 43. Proof roadmap for the remaining gaps (P-064, 2026-12-27)

- **Prompt:** “figure out ways to prove the rest”.
- **Deliverable:** `doc/proof-roadmap.md`; no proof or app code changed in this request. The roadmap lists five routes, a plan for each remaining item in `proofs/README.md`, a recommended order, and proof-hygiene notes.
- **Trial checks (temporary files, not committed):**
  - Generated normalization check from `src/data.js` + `src/logic.js`: 46 seed ingredient names (including starter pairing keys) compared with `Foodienod.normalize`; `by decide` exit 0 in about 2.2 s, `by native_decide` exit 0 in about 1.7 s.
  - Lean 4.37.1 core name check: `Char.toUpper`, `Char.isWhitespace`, `Char.isAlpha`, `String.toList`, `List.isPrefixOf`, `List.splitOn`, `String.splitOn`, `Float.sin`, `Float.cos`, `Float.sqrt` exist; `Char.isLetter` and `List.isInfix` do not.
  - Escape trial: a property “no `&` in `esc` output” is false because every entity starts with `&`; the roadmap states the entity-aware invariant (no raw `<`, `>`, `"`, `'`; every `&` starts one of the five entities).
  - Data script: `roads.json` 613 roads / 4,914 points / minimum 2 points per road; `drivers.json` 1,000 drivers, 402 destinations, ratings 4.5–5.0, trips 121–2,516; `catalog.json` 1,003 unique ingredients whose keys normalize to themselves, and all 46 seed keys are in the catalog.
  - `#print axioms` for a sample `decide` theorem printed “does not depend on any axioms”.
- **Commands and results:** `npm run check:all` exit 0 after the P-063 workspace changes: 43/43 JS tests, Lean gate exit 0 with no warnings (318 theorems: 292 in `Foodienod.lean`, 26 in `SeedData.lean`), Rust `cargo test` 20 passed, 0 failed.
- **Record audit:** P 1–64 (64, no gaps), R 1–90 (90, no gaps), T 1–51 (51), D 1–74 (74), A 1–88 (88), CSV 95 rows (Done 72, Backlog 21, Blocked 2; all 10 columns), plan steps 1–98, verification sections 1–43 in ascending order.
- **Not checked:** No app, server, or UI code changed, so browser, emulator, iOS, cluster, and screenshot checks were not rerun. Lean still does not prove the remaining items listed in section 42 and in `proofs/README.md`; the roadmap lists ways to close them.

## 44. Next roadmap proofs and generated catalog/map data (P-065, 2026-12-28)

- **Prompt:** “try to prove the remaining gaps” and “and commit the changes”.
- **Proofs added:** `Foodienod.lean` grew from 292 to 338 theorems (46 added): prefix/infix substring search and `searchInfix` filter (10), entity-aware `esc` no-raw and `&`-entity invariant (7), ranking tie-break comparator and insertion-sort order (7), node labels/emoji/theme fallbacks and unique node ids (12), fitted-spread span and affine coordinate bounds (5), `mulberry32` range and determinism (3), weighted picker first-hit bound (1), and adjacent-increasing totals (1). `SeedData.lean` grew from 26 to 35 theorems (9 added): cumulative road count/last/strict-increase, road and destination coordinate bounds, catalog count, catalog self-normalization, 46 canonical seed keys in catalog, and seed name/label normalization agreement with JS. Total 373 theorems.
- **Scripts:** `scripts/lean-data.mjs` now also reads `data/catalog/catalog.json` and the road/driver coordinates, emits `SeedData.lean` with `import Foodienod`, and still regenerates from live files. `scripts/run-lean.mjs` compiles `Foodienod.lean` first into a temporary olean directory, then compiles `SeedData.lean` with `LEAN_PATH`, keeping the warning/error/sorry gate.
- **Commands and results:**
  - `npm run check:all` exit 0: `node --test` 43 pass, 0 fail; Lean gate printed “Lean OK: proofs/Foodienod.lean (exit 0, no warnings)” and “Lean OK: proofs/SeedData.lean (exit 0, no warnings)”; proof map printed “Proof map OK: 373 theorems listed in proofs/README.md, no proof escapes”; Rust `cargo test` 20 passed, 0 failed.
  - `npm run build` exit 0: proof gate ran first (373 theorems), then Vite built `dist/` in 169 ms. Vite printed its usual large-chunk and htmx `eval` warnings; the Lean gate printed none.
  - `npm run proof` exit 0 during the work: generator wrote `SeedData.lean`, both Lean files compiled with no warnings, and the proof map check passed with no `sorry`, `admit`, `axiom`, `unsafe`, or `native_decide`.
- **Record audit:** P 1–65 (65, no gaps), R 1–91 (91, no gaps), T 1–52 (52), D 1–75 (75), A 1–89 (89), CSV 96 rows (Done 73, Backlog 21, Blocked 2), plan steps 1–99, verification sections 1–44.
- **Not checked:** No app, server, UI, or database code changed, so browser, emulator, iOS, cluster, and screenshot checks were not rerun. Lean still does not prove exact floating-point force/grid layout and 3D projection, exact road geometry/sampling/lane math, the 1,000-car integration, full Unicode/regex parity, `guessDishEmoji`, HTML parsing, DOM/CSS/timers/storage/service worker/fetch, or the Rust engine; those stay on the JS/mobile/browser/Rust checks (A-089).

## 45. USA map and location boards component (P-066, 2026-12-28)

- **Environment:** macOS (darwin), Node v26.15.1, Lean 4.37.1, JDK 27, Gradle wrapper 9.9.4, Android SDK platform 34, Xcode 27.3 with Swift 6.4.4, iPhone 15 Simulator (booted, iOS runtime from the earlier map work), headless Google Chrome 159 with SwiftShader WebGL2, Tailscale SSH to pi03, pi05, pi10 (Node v26.15.1).
- **Scope built:** `components/usa-map/` shared contract/data; Lean `proofs/UsaMap.lean` (51 theorems) and generated `proofs/UsaSeedData.lean` (20 theorems); web modules (`rules.ts`, `zk.ts`, `freenet.ts`, `geo-runtime.ts`, `map-view.ts`), relay (`server/usa-store.js`), `/api/usa/freenet/*`, `/api/usa/media`, `/htmx/usa-*`, `#usa` tab and CSS; Android `usamap` library + sample; iOS `FoodienodUsaMap` package; Pi check script and integration guide. Commits: `613c53b`, `1d9c750`, `236817c` (pushed to `origin main`).
- **Running `npm run proof`:** exit 0. `Lean OK: proofs/Foodienod.lean`, `SeedData.lean`, `UsaMap.lean`, `UsaSeedData.lean` (each exit 0, no warnings); `Proof map OK: 444 theorems listed in proofs/README.md, no proof escapes` (373 existing + 71 USA).
- **Running `npm run check`:** exit 0, 59/59 JS tests pass. The 16 new tests in `tests/usa-map-web.test.ts` cover shared data/contract vs Lean seeds, default view (location/fallback), drill thresholds, the 150 m boundary, cell id stability and separation, state/city/place lookup and search, draft validation, the 200-post cap, merge commutativity/idempotency/newest-wins, `cleanPost` (public and sealed, extra keys dropped), ZK seal/open with media, the relay store (boards and media bytes), state transitions, htmx section/controls render, and safe public/sealed post HTML (double-escape bug caught and fixed: `usaPostHtml` escaped text twice).
- **Running `npm run build`:** exit 0. Proof gate then Vite built `dist/` in about 170 ms; Vite printed its usual large-chunk and htmx `eval` warnings.
- **Relay smoke check (local server on 127.0.0.1:4199):** `GET /` contains the `usa` tab, `#usa` panel, and `usa-canvas`; `POST /htmx/usa-location` for San Francisco returns `data-board="b:-81613:25183"`, `data-can-post="true"`, and "You can post here"; a public note posts and appears; `GET /api/usa/freenet/b:-81613:25183` and its percent-encoded form both return 200; a post from a different location is accepted only for that location's own board (the board is always derived from the reported cell, so there is no cross-board post path). Fix made: the relay route now decodes the board-id segment (`decodeURIComponent`) because clients percent-encode `b:...`.
- **Headless Chrome flow (`node scripts/usa-map-cdp-check.mjs http://127.0.0.1:4199`):** all checks passed with zero console errors at 1440 × 1000 with geolocation set to 37.7749, -122.4194. Checks: MapLibre canvas present (SwiftShader WebGL2; without WebGL2 the wrapper records `data-usa-error` and the rest of the page works), default view starts at the user's location, data counts 18/51/80, board `b:-81613:25183`, posting enabled, search "Tartine" drills to the address and breadcrumb with the pin placed at the restaurant, a public note posts and renders, a sealed note does not show plaintext in the panel and opens with the passphrase, the relay keeps both posts. Bugs found and fixed while doing this: concurrent `/htmx/usa-drill` and `/htmx/usa-location` swaps could drop one response (fixed by `queueUsaRequest` and by not sending a drill report when the location report sets the breadcrumb), and the headless browser needed `--use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist` for WebGL2.
- **Android:** `./gradlew :usamap:testDebugUnitTest` 13/13 pass (shared data/contract, default view, zoom drill levels, 150 m boundary, cell ids, state/city/place lookup and search, draft validation, 200-post cap and board separation, merge laws, `cleanPost`, ZK seal/open including a web-sealed vector and media, envelope validation). `./gradlew :sample:assembleDebug` succeeds (debug APK 52.6 MB). First compile errors fixed on the Mac: `Long.isFinite` (not in Kotlin) and a stray `arrow.core.raise.raise` import. Test expectation fixes: 6 CA places, and merge output order.
- **iOS:** `xcodebuild -scheme FoodienodUsaMap-Package -destination 'generic/platform=iOS Simulator' -derivedDataPath /tmp/usa-ios-dd build` → BUILD SUCCEEDED with no warnings in the component files. `xcodebuild … -destination 'platform=iOS Simulator,id=D97D83D2-…' test` → TEST SUCCEEDED, 14/14 core tests pass (all core cases above plus relay-response JSON parsing and the web-sealed vector opening on iOS). Fixes made on the Mac: removed `Bundle.module` default argument (overload `load()` / `load(bundle:)`), replaced Bow `flatMap`/`map` on `Either` with `fold` (HKT inference errors), added public inits to `PlaceSearchResult`/`InitialView`/`PostValidation`, moved SwiftUI row text building out of the ViewBuilder closure, and kept UI files guarded with `#if os(iOS)`. `swift test` on macOS is not applicable because MapLibre's xcframework has no macOS slice.
- **Pi boards (Tailscale SSH, commit `236817c`):** `node scripts/usa-map-pi-check.mjs --role …` → pi03 web 103/0 and proofs 50/0; pi05 android 97/0 (after `git fetch origin main && git checkout --detach origin/main`, because its clone was on `map/pi05-android`; the branch was kept); pi10 ios 83/0. Total 333 checks, 0 failures. Details in `doc/usa-map-pi-boards.md`.
- **Record audit:** P 1–66 (66), R 1–92 (92), T 1–53 (53), D 1–76 (76), A 1–90 (90), CSV 104 rows (Done 81, Backlog 21, Blocked 2), plan steps 1–107, verification sections 1–45. `doc/usa-map-plan.md` statuses updated; `components/usa-map/README.md` written as the integration guide.
- **Not checked at P-066 time:** live Freenet node transport/contract bridge (not implemented; relay local mirror only), Android and iOS SwiftUI/Compose screens not launched on an emulator/device (compiled only; later run in emulators, see section 46 follow-up), browser media upload (snapshot/video) through the UI not exercised in the headless flow (covered by unit tests for limits/ZK/relay media store), Safari/Firefox, real device GPS, screenshot review of the `#usa` layout (later viewed on web and both emulators), and moderation/abuse paths.

## 46. USA map OpenFreeMap Bright style switch (P-067, 2026-12-28)

- **Environment:** macOS (darwin), Node v26.15.1, Lean 4.37.1, Rust toolchain on the Mac.
- **Scope changed:** `components/usa-map/shared/contract.json`, the Android main assets and test-resource copies, and the iOS resource copy now set `provider.styleUrl` to `https://tiles.openfreemap.org/styles/bright` (was `.../liberty`). Tests and checks updated: `tests/usa-map-web.test.ts`, `UsaRulesTest.kt`, `UsaMapCoreTests.swift`, `components/usa-map/mobile/ios/scripts/static-check.mjs`, and `scripts/usa-map-pi-check.mjs`. Docs updated: `components/usa-map/README.md` and the Android and iOS READMEs now describe the Bright style and list `liberty`, `positron`, `dark`, and `fiord`. No Lean, app logic, or UI code changed; the car map keeps its own contract.
- **Running `npm run check:all`:** exit 0. 59/59 JS tests pass (including the 16 USA web tests), the Lean gate passes with 444 theorems and no warnings or proof escapes, and 20/20 Rust tests pass.
- **Running `npm run build`:** exit 0. The proof gate passed and Vite built `dist/` with its usual large-chunk and htmx `eval` warnings only.
- **Text check:** no file under `components/usa-map/`, `scripts/usa-map-*`, or `tests/usa-map-*` mentions the Liberty style URL as its style value; the only Liberty mentions are the README lists of other OpenFreeMap styles. All four contract copies contain the Bright URL.
- **Running `node scripts/usa-map-pi-check.mjs --role web` (on the Mac):** exit 0, 103 passed, 0 failed.
- **Not checked at P-067 time:** the map style was not viewed in a browser or on an Android or iOS device/emulator, and the Android Gradle tests, iOS Xcode tests, and Pi board checks were not rerun because only the style URL string changed in data and test expectations. A visual check of the Bright basemap is the next step when the `#usa` tab is opened.
- **Follow-up browser and emulator verification (2026-12-28, same day):**
  - Web: `npm run check` 59/59 pass, `npm run proof` 444 theorems with no warnings or escapes, `npm run build` exit 0. `node scripts/usa-map-cdp-check.mjs http://127.0.0.1:4199` exit 0, zero console errors. The script now counts existing `.usa-post--zk` cards before waiting for the new sealed card, because the local mirror board already held sealed posts and the old wait matched an old card. A `#usa` screenshot shows the Bright layers (18th St/Guerrero St, POI icons for Tartine Bakery, Delfina, Pay and Save Grocery, Fayes), the breadcrumb, and the board panel.
  - Android (`Pixel_7_Pro_API_34` AVD, headless, `adb emu geo fix -122.4194 37.7749`): `./gradlew :usamap:testDebugUnitTest` 13/13 pass; `:sample:assembleDebug` succeeds. The sample shows the Bright map at San Francisco, breadcrumb “USA › California › San Francisco”, board `b:-81613:25183`, “You are 69 m from this board's center. You can post here.”, and 11 posts from the relay. Fixes made from the run: `requestFreshLocation` now asks the enabled GPS and network providers once and keeps the first fix (the old code asked only the network provider, which stays silent on the emulator); the sample manifest sets `android:usesCleartextTraffic="true"` so it can reach the local HTTP relay at `10.0.2.2:4173` (the library manifest does not).
  - iOS (iPhone 15 Simulator, iOS 17.0): `xcodebuild … test` 14/14 pass. A new host app in `components/usa-map/mobile/ios/Sample/` (xcodegen) built and ran with the Bright map full screen at San Francisco, breadcrumb “USA › California › San Francisco”, board `b:-81613:25183`, the 69 m notice, and 11 relay posts with public and sealed cards. Host plist lessons: `xcodegen` overwrites `App/Info.plist` from `info.properties`, so `UILaunchScreen` and `NSLocationWhenInUseUsageDescription` must be listed there (without the first the app ran letterboxed; without the second the location prompt cannot be shown); the sample allows arbitrary loads for local HTTP only.
  - Local checks after these changes: `node scripts/usa-map-pi-check.mjs` 276 passed, 0 failed; `node components/usa-map/mobile/ios/scripts/static-check.mjs` all static checks passed.
  - Not checked after this follow-up: posting and sealed-post opening through the mobile UIs (only board viewing was exercised on the emulators), the mobile media picker, real device GPS, tablet and other screen sizes, and Pi board reruns for these commits (local checks passed).

- **Record audit:** P 1–67 (67), R 1–93 (93), T 1–54 (54), D 1–77 (77), A 1–90 (90), CSV 105 rows (Done 82, Backlog 21, Blocked 2), plan steps 1–108, verification sections 1–46.

## 47. USA map full-screen layout, floating board panel, sample boards, and posting guide (P-068)

- **Date:** 2026-12-28 (macOS, Node 26.15.1, Lean 4.37.1, JDK 27, Xcode 27.3).
- **Web:** `npm run check` 60/60 pass (17 USA web tests: sample boards pinned at their cell, relay seeds, sample panel guide, posting board unchanged). `npm run build` exit 0 (Lean gate 444 theorems). `node scripts/usa-map-cdp-check.mjs http://127.0.0.1:4173` exit 0 with zero console errors: the map canvas fills the window width and is taller than 500 px, the board panel is positioned over the map, six sample boards and six chips are present, the sample board panel shows the guide (`adb emu geo fix -122.42475 37.76175`) and its 3 seeded posts, the map highlight is `b:-81617:25174`, the posting board stays at the current-location cell, Back to my board clears the sample panel and highlight, and public and sealed posts still work. Screenshots reviewed: full-screen Bright map under the header and tabs with the floating panel on the right and the sample chips; the Tartine Bakery sample board with its guide.
- **Android:** `./gradlew :usamap:testDebugUnitTest :sample:assembleDebug` pass (14/14 tests). On `Pixel_7_Pro_API_34` (`adb emu geo fix -122.4194 37.7749`): the map fills the screen with a floating top bar and a collapsed “Your location board · 15 posts” panel (“Show board”). Tapping Show board and the “Tartine Bakery” chip opened the sample panel: “Tartine Bakery board · 3 posts”, the address and board `b:-81617:25174`, the guide with the emulator command, and the 1536 m distance notice; the camera moved to the board. Screenshots reviewed.
- **iOS:** `xcodebuild … test` on the iPhone 15 Simulator 15/15 pass; the Sample build succeeded. The sample ran full screen with a floating top bar, zoom buttons, and the collapsed “Your location board · 15 posts” panel. Launched with `USA_SAMPLE_BOARD=sb-tartine`, the panel showed “Tartine Bakery board · 3 posts”, the chips, the guide with the Simulator command, and “Back to my board”/“Show on map”; screenshots reviewed. The Simulator window app is not installed in this session, so the app could not be tapped on iOS; the chip and map taps were not exercised there (the same controller calls are covered by the core tests).
- **Checks:** `node scripts/usa-map-pi-check.mjs` 336 passed, 0 failed; `node components/usa-map/mobile/ios/scripts/static-check.mjs` all static checks passed.
- **Not checked:** tapping a sample board pin directly on the mobile maps (opened through the panel chips or launch environment instead), posting and sealed-post opening through the mobile UIs, media upload, live Freenet transport, and Pi board reruns for this commit.
- **Record audit:** P 1–68 (68), R 1–94 (94), T 1–55 (55), D 1–78 (78), A 1–90 (90), CSV 106 rows (Done 83, Backlog 21, Blocked 2), plan steps 1–109, verification sections 1–47.

## 48. Full-viewport USA map, message-board pins with counts, clusters, and quick messages (P-069)

- **Date:** 2026-12-28 (macOS, Node 26.15.1, Lean 4.37.1, JDK 27, Xcode 27.3).
- **Web:** `npm run check` 61/61 pass (18 USA web tests: new test for `recentMessageBadge`, cluster constants, seven board pins with counts, and the quick Leave a message form). `npm run build` exit 0 (Lean gate 444 theorems). `node scripts/usa-map-cdp-check.mjs http://127.0.0.1:4173` exit 0 with zero console errors at 1440 × 913: the `#usa` section covers the whole viewport, the map fills it, a floating brand/tab bar sits over the map, the board panel floats on the right, the map has 7 message-board pins with counts `own:15,sb-tartine:3,sb-katz:2,...`, clicking the Tartine message-board pin at the center of the map opened its board in the panel, zooming out to the minimum zoom showed one cluster with 4 single pins, and the quick Leave a message box posted a public note to the current-location board; public and sealed posts still work. Screenshots reviewed: full-screen map with amber own-board pin (badge 18) and the quick message box, Tartine sample pin (badge 3) with the sample panel, and the zoomed-out map with a “3 boards” cluster.
- **Android:** `./gradlew :usamap:testDebugUnitTest :sample:assembleDebug` pass (15/15 tests). On `Pixel_7_Pro_API_34` (`adb emu geo fix -122.4194 37.7749`): the map fills the screen and the amber own-board pin shows the message-board icon with badge `18`; tapping the pin opened the panel (“Hide board”) with “Your location board”, the quick “Leave a message on this board…” box and Send, and the posts. Typing a message and tapping Send added it to the board: the panel showed “Message added to your board.” and 19 posts, the pin badge changed to 19, and the relay board `b:-81613:25183` had 19 posts. Screenshots reviewed.
- **iOS:** `xcodebuild … test` on the iPhone 15 Simulator 16/16 pass; the Sample build succeeded. On the Simulator the map fills the screen with the amber message-board pin (badge 19, the post from Android) and the collapsed “Your location board · 19 posts” panel; launched with `USA_SAMPLE_BOARD=sb-tartine`, the panel showed “Tartine Bakery board · 3 posts”, the chips, and the updated guide with the Leave a message / Send steps. Screenshots reviewed. The Simulator window app is not installed in this session, so iOS pin taps and the iOS quick Send were not exercised there (the same controller calls are covered by the core tests).
- **Checks:** `node scripts/usa-map-pi-check.mjs` 371 passed, 0 failed; `node components/usa-map/mobile/ios/scripts/static-check.mjs` all static checks passed.
- **Not checked:** tapping a cluster or a sample-board pin directly on the mobile maps (Android own-board pin tap was checked; clusters were checked on web), posting and sealed-post opening through the iOS UI, media upload, live Freenet transport, tablet and other screen sizes, and Pi board reruns for this commit.
- **Record audit:** P 1–69 (69), R 1–95 (95), T 1–56 (56), D 1–79 (79), A 1–90 (90), CSV 107 rows (Done 84, Backlog 21, Blocked 2), plan steps 1–110, verification sections 1–48.

## 49. Personal mailboxes with micro-payment subscriptions and owner-only encrypted messages (P-070)

- **Date:** 2026-12-28 (macOS, Node 26.15.1, Lean 4.37.1, JDK 27, Xcode 27.3).
- **Web:** `npm run check` 65/65 pass (22 USA web tests: new tests for mailbox price/caps/renewal/expiry rules, the relay mailbox store with demo wallet charges and 150 m gating, ECDH + HKDF + AES-GCM owner-only sealing (other keys cannot open, plaintext not in the envelope), and the Board | Mailboxes tab render with tile scoping). `npm run build` exit 0 (Lean gate 444 theorems). `node scripts/usa-map-cdp-check.mjs http://127.0.0.1:4173` exit 0 with zero console errors: on the San Francisco tile the Mailboxes tab listed and created `CDP box …`, the demo wallet went to `$0.049`, the owner opened it, sent an encrypted note, saw it decrypted (and the envelope held no plaintext), was marked Yours, renewed (expiry moved forward, wallet `$0.048`), and after clearing the local identity the same message showed "Encrypted for the owner. Only the owner can open it." (no plaintext leak). Screenshots were not taken for P-070 web; the browser flow is covered by the DOM assertions above. Image, video, and 403 outside-150 m paths are covered by the web store/crypto tests, not by the browser flow.
- **Android:** `./gradlew :usamap:testDebugUnitTest :sample:assembleDebug` pass (17/17 tests, XML count 17). The new sample APK installed and launched on `Pixel_7_Pro_API_34`; the mailbox tab flow was not tapped through on the emulator in this pass (same state and relay calls are covered by the unit tests and the web CDP flow).
- **iOS:** `xcodebuild test -scheme FoodienodUsaMap-Package` on the iPhone 15 Simulator (iOS 17.0) passed 18/18; `xcodebuild -project Sample/UsaSample.xcodeproj -scheme UsaSample -destination 'generic/platform=iOS Simulator'` built, installed, and launched on the booted iPhone 15 Simulator. The mailbox tab and composer were not tapped on the Simulator: this Xcode has no `Simulator.app`; `DeviceHub.app` (`com.apple.dt.Devices`) is the installed device GUI and was opened as a visible process earlier, and desktop screen capture is unavailable, so the P-070 iOS UI is built but not visually verified.
- **Checks:** `node scripts/usa-map-pi-check.mjs` 526 passed, 0 failed (web 208, android 179, ios 166, proofs 60; includes new mailbox contract, file, token, and test-name checks); `node components/usa-map/mobile/ios/scripts/static-check.mjs` all static checks passed.
- **Pi boards (commit `43ea00f`, Tailscale SSH as `infra@<board>`):** pi03 web 208/0 and proofs 60/0; pi05 android 179/0 (fetched and detached at `origin/main`); pi10 ios 166/0; total 613 passed, 0 failed. `doc/usa-map-pi-boards.md` records the commands and results.
- **Not checked:** tapping the mailbox tabs, create/renew buttons, and composer on Android and iOS; iOS video playback; image/video upload through any UI (tested in the store/crypto tests); a real payment provider (relay demo wallet only); live Freenet transport.
- **Record audit:** P 1–70 (70), R 1–96 (96), T 1–57 (57), D 1–80 (80), A 1–90 (90), CSV 108 rows (Done 85, Backlog 21, Blocked 2), plan steps 1–111, verification sections 1–49.

## 50. Real payment provider behind a switchable provider layer (P-071)

- **Date:** 2026-12-28 (macOS, Node 26.15.1, Xcode 27.3).
- **Web:** `npm run check` 69/69 pass (26 USA web tests: 4 new tests for provider registry switching with `USA_PAYMENT_PROVIDER`/`STRIPE_SECRET_KEY`, demo top-up, Stripe Checkout session creation + paid status lookup + valid/tampered/stale/unsigned webhook events with a fake fetch, and wallet crediting that stays at $0 until paid, ignores pending payments, credits each payment id once, and accepts a zero-trial store). `npm run build` exit 0 (Lean gate 444 theorems). `node scripts/usa-map-cdp-check.mjs http://127.0.0.1:4173` exit 0 with zero console errors: in demo mode the wallet read `$0.049` after create, `$0.048` after renew, showed `Demo mode — no real charge`, offered `Add $5.00`, and after the click read `$5.048`; the owner decrypt and non-owner lock checks also passed.
- **Stripe path:** covered by unit tests with a fake fetch (request URL, bearer key, form fields `mode=payment`, `unit_amount=500`, metadata, success URL placeholder; paid session lookup; webhook signature accept/reject) — no live Stripe account keys were available, so a real card payment, hosted checkout page, and live webhook delivery were not run.
- **Android:** `./gradlew :usamap:testDebugUnitTest` pass (17/17, XML count 17) and `./gradlew :sample:assembleDebug` BUILD SUCCESSFUL; the Add buttons and browser checkout return were not tapped on the emulator.
- **iOS:** `xcodebuild -scheme FoodienodUsaMap-Package -destination 'platform=iOS Simulator,id=D97D83D2-EAE5-4602-A446-15EEE6C0A8E3' test` passed 18/18 (the name-only `iPhone 15` destination did not resolve on this machine; the booted iPhone 15 UDID worked), and the Sample build (`xcodebuild -project Sample/UsaSample.xcodeproj -scheme UsaSample -destination 'generic/platform=iOS Simulator' -derivedDataPath /tmp/usa-ios-sample-p071 build`) reported BUILD SUCCEEDED; the Add buttons and browser checkout return were not tapped on the Simulator.
- **Checks:** `node scripts/usa-map-pi-check.mjs` 584 passed, 0 failed (web 250, android 187, ios 174, proofs 60; includes the payment provider files and tokens); `node components/usa-map/mobile/ios/scripts/static-check.mjs` all static checks passed.
- **Pi boards (commit `941aa6c`, Tailscale SSH as `infra@<board>`):** pi03 web 250/0 and proofs 60/0; pi05 android 187/0 (fetched and detached at `origin/main`); pi10 ios 174/0; total 671 passed, 0 failed. `doc/usa-map-pi-boards.md` records the commands and results.
- **Not checked:** live Stripe card payment, hosted checkout redirect, and live webhook delivery (need a Stripe account and a public HTTPS URL); tapping the Add buttons and returning from browser checkout on Android and iOS; any real-money transaction.
- **Record audit:** P 1–71 (71), R 1–97 (97), T 1–58 (58), D 1–81 (81), A 1–90 (90), CSV 109 rows (Done 86, Backlog 21, Blocked 2), plan steps 1–112, verification sections 1–50.

## 51. Circle USDC payment provider, real checkout flow, and Sample boards chip removal (P-072)

- **Date:** 2026-12-29 (macOS, Node 26.15.1).
- **Prompt:** "i still don't see how the real payment really is working when you say it is working. take out the sample board section. and make the payment flow really works." Then: "try to use/integrate circle's usdc payment" and "distribute the work to pi boards always".
- **Circle integration:** Circle Managed Payments Stablecoin Payins over `POST /v1/paymentIntents` (`type: "transient"`, fixed USD amount, `settlementCurrency: "USD"`, `paymentMethods: [{ type: "blockchain", chain }]`, default `BASE`, one-hour `expiresOn`), `GET /v1/paymentIntents/<id>` for status, and ECDSA_SHA_256 webhook verification against Circle's public key endpoint, following the current Circle docs (`receive-stablecoin-payins`, `create-payment-intent`, `verify-webhook-signatures`, `mint-payment-intents`). No endpoint is invented. The local checkout page `/pay/circle/<id>` shows the exact USDC amount (`$5.00` style), chain warning, one-time deposit address, expiry, polling every 5 seconds, and a return link (`?usa_paid=<id>#usa`). Wallet credit happens only when Circle reports the full pack amount, once per payment; underpaid, expired, failed, and cancelled intents do not credit. Provider selection is configuration only; default order is Circle (`CIRCLE_API_KEY`) → Stripe (`STRIPE_SECRET_KEY`) → demo.
- **Web:** `npm run check` exit 0, 70/70 tests pass (27 USA web tests). The Circle test covers intent request URL/bearer key/body (amount, currency, chain, expiry), pending/paid/underpaid/expired status mapping, v2 signed webhook accept/reject, and checkout HTML (exact `$5.00`, chain warning, deposit address, return link). Sample-removal tests assert no `data-usa-view-board` and no `Sample boards`. `npm run build` exit 0 (Lean gate 444 theorems; Vite built `dist/`).
- **CDP flow:** `node scripts/usa-map-cdp-check.mjs http://127.0.0.1:4173` exit 0 with zero console errors. It reported "the sample-board chip section is removed" and "the panel has no Sample boards heading", kept six sample boards on the map, opened a sample board through the map/pin path and showed its guide and seeded posts, and in demo mode credited `Add $5.00` to `$5.048` with "Demo mode — no real charge".
- **Checks:** `node scripts/usa-map-pi-check.mjs --role all` 608 passed, 0 failed (web, android, ios, proofs; includes Circle provider/tokens, checkout routes/tokens, and sample-section absence on all three platforms).
- **Circle live path:** not run. No `CIRCLE_API_KEY` or `.env` was present in the environment and no Circle sandbox account was created, so a real sandbox payment intent, a USDC transfer, the Circle status response, and webhook delivery were not exercised. The unauthenticated Circle API returns 401 `Invalid credentials.` Circle mechanics are covered only by unit tests with a fake fetch; this is not a claim that a live USDC payment succeeded.
- **Android:** `./gradlew :usamap:testDebugUnitTest :sample:assembleDebug` BUILD SUCCESSFUL in 16s; unit test XML reports 17 tests, 0 failures; the debug sample APK built. The chip section is gone from `UsaMap.kt`; the rest of the UI was not tapped on an emulator in this step.
- **iOS:** `xcodebuild -scheme FoodienodUsaMap-Package -destination 'platform=iOS Simulator,id=D97D83D2-EAE5-4602-A446-15EEE6C0A8E3' test` passed 18/18; `xcodebuild -project Sample/UsaSample.xcodeproj -scheme UsaSample -destination 'generic/platform=iOS Simulator' -derivedDataPath /tmp/usa-ios-sample-p072 build` reported BUILD SUCCEEDED; `node scripts/static-check.mjs` passed all checks. The chip section is gone from `UsaMapView.swift`; the app was not launched for a tap check in this step.
- **Pi boards (commit `496872d`, Tailscale SSH as `infra@<board>`):** pi03 web 272/0 and proofs 60/0; pi05 android 188/0 (fetched and detached at `origin/main`); pi10 ios 175/0; total 695 passed, 0 failed. `doc/usa-map-pi-boards.md` records the commands and results.
- **Not checked:** live Circle sandbox payment and webhook delivery (no key); opening `/pay/circle/<id>` in a real mobile browser and returning to the app; a live USDC transfer.
- **Record audit:** P 1–72 (72), R 1–98 (98), T 1–59 (59), D 1–82 (82), A 1–90 (90), CSV 110 rows (Done 87, Backlog 21, Blocked 2), plan steps 1–113, verification sections 1–51.

## 52. Local end-to-end Circle USDC check with a made-up test key (P-073)

- **Date:** 2026-12-29 (macOS, Node 26.15.1).
- **Prompt:** "can you test this locally first? just make up with test api key"
- **Setup:** `node scripts/usa-map-circle-local-check.mjs` starts a local mock Circle API on `127.0.0.1` with a made-up key `TEST_API_KEY:local-check` and runs the real relay (`server/index.js`) on port 4187 with `CIRCLE_API_KEY=TEST_API_KEY:local-check`, `CIRCLE_API_BASE=<mock>`, `CIRCLE_CHAIN=BASE`, `USA_PUBLIC_URL=http://127.0.0.1:4187`, and a temp `USA_DATA_DIR`. No real Circle API is used by the flow and no USDC moves. The mock implements `POST /v1/paymentIntents` (201, intent with a one-time `0x…` address), `GET /v1/paymentIntents/<id>`, and `GET /v2/notifications/publicKey/<keyId>` (generated P-256 key for `local-key-1`), and rejects any other bearer token with 401.
- **Result:** `node scripts/usa-map-circle-local-check.mjs` exit 0, 48 passed, 0 failed. Verified through the real relay routes: Circle is selected automatically and the wallet starts at $0; top-up sends one `POST /v1/paymentIntents` with `Authorization: Bearer TEST_API_KEY:local-check`, `X-Request-Id`, `type: "transient"`, `amount 5.00 USD`, `settlementCurrency: "USD"`, `paymentMethods: [{ type: "blockchain", chain: "BASE" }]`, one-hour `expiresOn`, and an idempotency key; the top-up returns the local `http://127.0.0.1:4187/pay/circle/<id>` URL and the stored address; the checkout page shows `$5.00 USDC`, the address, `USDC on BASE only`, and the status poller, with no demo label; a pending intent leaves the balance at $0; when the mock reports `complete` with `amountPaid 5.00`, status becomes `paid`, the wallet is credited 5.00 once, a second sync credits 0, and the checkout page shows the confirmed text and the `?usa_paid=<id>#usa` return link; an underpaid intent (`complete`, `amountPaid 9.99` on a 10.00 pack) becomes `failed` with `underpaid: true` and does not credit; an expired intent becomes `failed` and does not credit; a webhook with a bad signature returns 400 and does not credit (checked in the temp store file); a correctly signed `mint.paymentIntents` webhook credits 10.00 and a repeat delivery credits 0; a signed `mint.payments` webhook credits 5.00; an unknown payment webhook is acknowledged without credit; the final balance is 20.00; the mock's public-key endpoint was fetched by the relay.
- **Real Circle:** a direct request to `https://api-sandbox.circle.com/v1/paymentIntents` with the made-up key returned HTTP 401. So a made-up key cannot create a real Circle intent; the pass above proves the relay, checkout, status, and webhook path against a stand-in Circle API, not a real USDC transfer.
- **Checks:** `npm run check` 70/70 pass; `node scripts/usa-map-pi-check.mjs --role all` 608 passed, 0 failed. Pi boards on commit `22d36be`: pi03 web 272/0 and proofs 60/0, pi05 android 188/0, pi10 ios 175/0 (695 passed, 0 failed). Re-run on `4479b5c`: the same 695/0. `doc/usa-map-pi-boards.md` records the commands and results.
- **Local web view:** the relay on port 4173 had been started before `496872d`, so it served the old `server/render.js` with the Sample boards chips and no `/pay/circle/<id>` route. After `npx vite build` and a relay restart, `/` has no sample-chip markup, `/htmx/usa-tab` returns the Board/Mailboxes panel, and `/pay/circle/does-not-exist` returns the `Payment not found` page instead of a generic 404.
- **Fixes found by the check:** `server/index.js` now sets `underpaid` on failed checkouts when Circle reports less than the required amount (the checkout page then shows the too-low message), and accepts `USA_DATA_DIR` for an isolated data folder.
- **Not checked:** a real Circle sandbox intent, a real testnet USDC transfer, real Circle webhook delivery, and the real Circle status payload (the mock follows the documented shapes and the unit tests' shapes).
- **Record audit:** P 1–73 (73), R 1–99 (99), T 1–60 (60), D 1–83 (83), A 1–90 (90), CSV 111 rows (Done 88, Backlog 21, Blocked 2), plan steps 1–114, verification sections 1–52.

## 53. No free mailbox credit, unique mailbox names, keys export/import, and temporary howto (P-074)

- **Date:** 2026-12-29 (macOS, Node 26.15.1).
- **Prompt:** "i still can create a mailbox without paying anything", then "it is so broken. user can create duplicated mailbox names.", then "have a real demo payment accounts and have a temporary howto explaining how to create and pay for the mailbox. either create a pub and private keys for user to keep for the mailbox or ask the user to upload their pub key to use."
- **Cause:** Demo mode opened every wallet with `contract.mailbox.trialMicros` (50000 micros, $0.05), enough for 50 free mailboxes, and `create` did not check for an existing name on the board. The local `.data/usa-map/freenet/mailboxes.json` held old trial-funded wallets and duplicate names ("watt" ×2, "test" ×3).
- **Fix:**
  - `trialMicros` is now `0` in `components/usa-map/shared/contract.json` and the Android and iOS contract copies; `server/index.js` always starts wallets at 0; the server and contract tests and the Android and iOS rule tests expect 0.
  - `mailboxNameTaken` in `components/usa-map/web/rules.ts` and the `create` path in `server/usa-mailboxes.js` reject a name that already exists on the same board, ignoring case and extra spaces, before charging.
  - `server/render.js` adds "Your mailbox keys" (public key, Download keys, Upload key file, paste-a-public-key input) and a "How to create and pay for a mailbox" details block to the Mailboxes tab; `src/client/main.js` adds key download (`foodienod-mailbox-key.json`), key-file upload, pasted public-key use, and a note for messages that need the private key on another device. `doc/mailbox-howto.md` is the temporary howto.
- **Checks:** `npm run check` 70/70 pass; `node scripts/usa-map-pi-check.mjs --role all` 608 passed, 0 failed; `npx vite build` exit 0; `node components/usa-map/mobile/ios/scripts/static-check.mjs` all static checks passed. `scripts/usa-map-cdp-check.mjs` now tops up before creating, checks the $0 opening wallet, the unfunded refusal, the shown public key and howto, and allows the one expected 400.
- **Fresh relay run (port 4189, temp `USA_DATA_DIR`, demo provider):** new wallet balance 0 with label "Demo mode — no real charge"; create with no funds returned `400` "Not enough wallet balance. A mailbox costs $0.001 for 30 days. Add funds to your wallet to continue."; demo top-up of 5,000,000 micros returned paid with balance 5,000,000; create "Box A" succeeded and charged 1,000 micros (balance 4,999,000); duplicate "  BOX   a " was rejected with "This tile already has a mailbox named “BOX a”. Choose another name." and the balance stayed 4,999,000.
- **Local relay:** restarted on port 4173 with the new code after `npx vite build`. The old `.data/usa-map/freenet/mailboxes.json` (trial balances and duplicate names) was copied to `.data/usa-map/freenet/mailboxes.before-p074.json.bak` and removed so old state does not hide the fix. A session on the restarted relay with location in San Francisco returned 200 for the Mailboxes tab with `data-usa-mailbox-export`, `data-usa-mailbox-import`, `data-usa-mailbox-pubkey`, `data-usa-mailbox-pubkey-input`, `data-usa-mailbox-use-pubkey`, and "How to create and pay for a mailbox" in the HTML.
- **Headless Chrome (CDP) flow on port 4173:** `node scripts/usa-map-cdp-check.mjs http://127.0.0.1:4173` passed with zero console errors after its wallet expectations were updated for the zero opening balance and its one expected 400 (the deliberate unfunded-create check) was allowed. It saw a new demo wallet at `$0`, the unfunded create refused with `Not enough wallet balance`, the first demo top-up to `$5`, create charging to `$4.999`, the generated public key shown in the mailboxes tab, the temporary howto shown, renew charging to `$4.998`, the second top-up to `$9.998`, and the owner/stranger message checks.
- **Not checked:** clicking Download keys, Upload key file, or Use public key in a real browser (the buttons are in the rendered HTML and wired in the built JS, but no click was run); a real paid top-up (no Stripe test-mode or Circle sandbox key, and no service in the catalog provides one automatically); Android/iOS Gradle and Xcode test runs (their rule tests and contract copies were edited, and only the Pi check script and iOS static checks were run here).
- **Record audit:** P 1–74 (74), R 1–101 (101), T 1–61 (61), D 1–84 (84), A 1–90 (90), CSV 112 rows (Done 89, Backlog 21, Blocked 2), plan steps 1–115, verification sections 1–53.

## 54. $0.01 mailbox price, visible pay step, password-manager key saving, and Pi task split (P-075)

- **Date:** 2026-12-29 (macOS, Node 26.15.1).
- **Checks:** `npm run check` 70/70 pass; `node scripts/usa-map-pi-check.mjs --role all` 619 passed, 0 failed (includes the $0.01 contract price and the new web/Android/iOS tokens); `npx vite build` exit 0; iOS static checks passed; `./gradlew :usamap:testDebugUnitTest` BUILD SUCCESSFUL (unit tests pass with the new Credential Manager dependency); `xcodebuild -scheme FoodienodUsaMap-Package -destination 'platform=iOS Simulator,id=D97D83D2-EAE5-4602-A446-15EEE6C0A8E3' test` passed 18/18 with the Security framework code. The relay on port 4173 was restarted with the new build.
- **Headless Chrome (CDP) flow on port 4173:** `node scripts/usa-map-cdp-check.mjs http://127.0.0.1:4173` passed with zero console errors. It saw the new wallet at `$0`, the unfunded create refused with `Not enough wallet balance`, the "Pay for your mailbox · $0.01 / 30 days" step before `Create & pay $0.01`, the "Save key to Apple Passwords / Google Password Manager" button, the first demo top-up to `$5`, create charging `$0.01` to `$4.99`, the owner message encrypt/decrypt and Yours badge, renew charging `$0.01` to `$4.98`, the second top-up to `$9.98`, and the stranger lock check.
- **Pi boards (commit `f02d78c`, Tailscale SSH as `infra@<board>`):** pi03 web 276/0 and proofs 60/0; pi05 android 193/0 (fetched and detached at `origin/main`); pi10 ios 177/0; total 706 passed, 0 failed. `doc/usa-map-pi-boards.md` records the split and results.
- **Not checked:** clicking Save key to Passwords in a real browser (the button is rendered and wired; the Credential Management API prompt and the key-file fallback path were not observed); the Android `CreatePasswordRequest` dialog on an emulator (the module compiles and unit tests pass); the iOS Keychain save on a simulator (the package compiles and tests pass); a real paid top-up (still no Stripe test-mode or Circle sandbox key).
- **Record audit:** P 1–75 (75), R 1–104 (104), T 1–62 (62), D 1–85 (85), A 1–90 (90), CSV 113 rows (Done 90, Backlog 21, Blocked 2), plan steps 1–116, verification sections 1–54.

## 55. No fake wallet top-ups without a payment provider key (P-076)

- **Date:** 2026-12-29 (macOS, Node 26.15.1).
- **Checks:** `npm run check` 71/71 pass (includes the new unconfigured-provider test); `node scripts/usa-map-pi-check.mjs --role all` 629 passed, 0 failed; `npx vite build` exit 0.
- **Relay with no keys (port 4190, temp data folder, no `.env`):** the wallet reported `funding.provider = "unconfigured"`, `topUpOptions: []`, and `balanceMicros: 0`; `POST /api/usa/mailboxes/wallet/topup` returned `ok: false` with the refusal naming `STRIPE_SECRET_KEY`, `CIRCLE_API_KEY`, and `USA_PAYMENT_PROVIDER=demo`; the wallet balance stayed $0.
- **Demo CDP flow (port 4173, `USA_PAYMENT_PROVIDER=demo`, temp data folder):** `node scripts/usa-map-cdp-check.mjs http://127.0.0.1:4173` passed with zero console errors. It saw the Add $5.00 button, the "Demo mode — no real charge" label, and the create/pay/encrypt/renew flow at $0.01.
- **Pi boards (commit `676f6f2`, Tailscale SSH as `infra@<board>`):** pi03 web 286/0 and proofs 60/0; pi05 android 193/0 (fetched and detached at `origin/main`); pi10 ios 177/0; total 716 passed, 0 failed. `doc/usa-map-pi-boards.md` records the run.
- **Not checked:** a real Stripe card top-up (no Stripe test or live key is available here); the "Real payment is not active" note was only checked through the relay API response and unit tests, not viewed in a browser; the Stripe return path stays covered by the unit test with a mocked Stripe API.
- **Record audit:** P 1–76 (76), R 1–106 (106), T 1–63 (63), D 1–86 (86), A 1–91 (91), CSV 114 rows (Done 91, Backlog 21, Blocked 2), plan steps 1–117, verification sections 1–55.
