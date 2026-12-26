# Decisions

Durable design choices for Foodienod. Each decision links to the thinking entry that explains it.

| ID | Decision | Reason | Link |
| --- | --- | --- | --- |
| D-001 | Foodienod is a three-sided service: foodie community, chef test kitchen, and local restaurant offers, with the ingredient graph as the main feature. | Comes from P-002, P-003, and P-006. | T-002, T-003, T-004 |
| D-002 | Build a static single-page app with plain HTML, CSS, and ES modules. No runtime dependencies and no build step. | Fastest way to make the features testable in a browser; easy to hand over. | T-001, T-002 |
| D-003 | Use one responsive codebase and deliver mobile as an installable PWA (manifest, icons, service worker, safe-area viewport). | Smallest credible answer to “web and mobile apps” before a native stack is chosen. | T-005 |
| D-004 | The ingredient studio accepts 2 or 3 picks, selected from featured chips or typed as custom ingredients. Every pick must be present in the matched dish. **(Upper limit of 3 superseded by D-018; minimum 2 and the all-picks rule remain.)** | Keeps the graph small, honest, and focused. | T-003, T-010 |
| D-005 | Draw graph edges in SVG and place ingredient and dish nodes as HTML elements. Compute node positions from the stage size in `drawGraph()`. **(Superseded by D-017: nodes, edges, and labels are now SVG in one graph stage.)** | No heavy graph library; readable nodes; responsive without fragile CSS hacks. | T-003, T-010 |
| D-006 | Use one shared recipe `<dialog>` for graph dishes, search results, feed dish buttons, and chef highlight links. | One recipe view with ingredients, numbered steps, origin, story, and chef detail. | T-003 |
| D-007 | Put dish search in the hero. Match names, cuisines, countries, origins, stories, tags, and ingredient labels. | Search is a primary path, not a secondary utility. | T-003 |
| D-008 | Put the recipe and community data in separate ES modules under `src/` and re-export them from `src/data.js`. | Keeps the data readable and app code smaller. | T-003, T-004 |
| D-009 | Store prototype state in versioned `localStorage` keys: local recipes, local feed posts, feed support (likes/backs), and saved offers. | No server yet; version suffixes allow later migration. | T-004, T-005 |
| D-010 | Community feed has Popular and New tabs. Feed items are foodie notes and chef test dishes; each dish button opens the recipe. | Satisfies P-006 and keeps chef involvement visible. | T-004 |
| D-011 | Local offers use fictional areas, an area filter, save toggles, copy-code buttons, and “Demo offer” labels. | Satisfies P-006 safely without implying real discounts. | T-004 |
| D-012 | Recipe submission is a local-only form that requires name, country, story, at least 2 ingredients, and at least 3 steps, then adds the recipe to search, graph matching, the dish list, and the New feed. | Gives P-008 a complete loop instead of a dead form. | T-005 |
| D-013 | Chef of the week and Chef of the month are data-driven cards in the Community section, each linking to the chef’s dish. | Satisfies P-009 cleanly; automatic scheduling can replace the static data later. | T-004 |
| D-014 | Verify in layers: Lean 4 proofs for the pure rule model, `node:test` for every exported pure helper, and headless Chrome for DOM, flows, screenshots, overflow, and console errors. | Honest coverage for P-010; avoids claiming formal proof of UI code. | T-006 |
| D-015 | Record assumptions and requirements as append-only, numbered logs; never rewrite earlier entries. | Makes the history reviewable and satisfies P-001. | T-001 |
| D-016 | Board posting and GitHub push are reported as blocked rather than worked around with guessed destinations. | No board integration exists and GitHub is not authenticated. | T-007, T-008 |
| D-017 | Build the graph from all sample dishes and all ingredients they use (11 dishes, 46 ingredients, 80 links), set in a full-width studio stage at 86vh on desktop and 70vh on mobile. Use a deterministic force layout in `layoutFlavourGraph`, SVG nodes/edges/labels, click-to-select ingredients, click-to-open dishes, drag pan, zoom, fit, and a legend. | P-013 asks for a real graph that fills most of the page and carries sample data. SVG plus a small deterministic layout avoids a graph library and rebuilds when data or size changes. | T-010 |
| D-018 | Require at least 2 ingredients for a match and remove the upper limit. Every pick must still be in the dish. Ingredient graph nodes, chips, and custom input all toggle the same selection. | P-014 asks for “2 or more” ingredients to reach the dish and replaces the 2–3 cap from P-003. | T-010 |
| D-019 | Make the Graph tab the default front page with a compact title and search bar; ingredient chips sit below the graph. Put Community and Local offers in tab panels switched by hash links (`#studio`, `#community`, `#local`). Start the graph with the top 3 dishes by votes at display time (feed likes and chef backs plus the local user’s like/back), listed under “Popular right now” and highlighted on the graph. | P-016 asks for the graph as the main thing, tabs to other sections, and a start with what is popular at display time. | T-012 |
| D-020 | Use a white page for the full document height with no box around the graph: remove the dark studio card, make the graph stage full viewport width and transparent (no background, border, radius, or shadow), and draw nodes, edges, and labels directly on the page in light-theme colours. Use a fluid container (1160–1400 px), `dvh` graph heights, safe-area padding, `100dvh` body, and a short-landscape layout. | P-017 to P-020 ask for a white full-page background, a display that adapts to the user’s screen, and a graph that floats on the page itself instead of sitting in a boxed well. | T-013 |
| D-021 | Float a map-style control over the graph at its top-right: a vertical + / − / Fit pad plus an Actions dropdown built from one `GRAPH_MENU_ACTIONS` list (Search dishes, Fit graph, Clear picks, Open community feed), with `role="menu"` and keyboard support. **(Actions dropdown removed by D-023; the + / − / Fit pad remains.)** | P-021 asks for map-style zoom and an extensible dropdown such as search. | T-014 |
| D-022 | Add a “Show on the graph” button to the recipe dialog. It closes the dialog, opens the Graph tab, selects all ingredients of that dish, sets the dish as the preferred/best match, focuses its node, and announces the selection. Driven by the tested `dishIngredientKeys` helper. | P-022 asks for a button on the recipe popup that goes to the graph with that recipe selected. | T-014 |
| D-023 | Remove the Actions dropdown button, its menu, data list, handlers, and styles. Keep only the map-style + / − / Fit pad, as static markup over the graph. Search stays in the recipe finder and on the `/` shortcut. | P-023 asks to remove the action button; leaving hidden menu code would be dead code and an accessibility risk. | T-015 |
| D-024 | User pictures and database submissions are specified in `doc/recipe-submission-spec.md`: Postgres tables, object-storage uploads with presigned URLs, a worker that strips EXIF/GPS and makes 320/640/1280/2048 WebP variants, a small JSON API, a review lifecycle, and graph/search/feed side effects on publish. Nothing is implemented; Render is one candidate host for the API and managed Postgres, and no provider is connected. | P-024 asks for the specs, not the build. | T-016 |
| D-025 | Build the database on a custom Rust B-tree (`database/src/btree.rs`), not an external SQL engine. Store graph nodes, both edge directions, steps, aliases, and search terms as prefixed keys in one ordered tree. Point operations are O(log n); adjacency, match, and prefix search are O(log n + k) and never scan all dishes. PostgreSQL/CockroachDB were considered early and dropped (no `pg`, no downloaded engine). | P-025 asks for O(log n) graph operations; P-027 asks for a custom data structure in Rust and to build the database with it. An indexed ordered keyspace makes every query path explicit and testable. | T-017 |
| D-026 | Persist the tree with an fsynced write-ahead log (`wal.log`) and an atomically renamed `snapshot.json`; replay the snapshot and complete WAL batches on open; snapshot every 1000 batches and truncate the WAL. | P-025 asks for a persistent database. WAL + snapshot gives crash recovery with no external service and is small enough to audit. | T-017 |
| D-027 | Run one leader and two followers over TCP JSON lines. Followers hold full copies, serve local reads, forward writes, and sync from a leader snapshot on start. The leader replicates a planned batch to both followers and commits locally only after 2-of-3 quorum; gaps/conflicts get a snapshot repair. Single leader, manual promotion, loopback only. | P-025 asks for high redundancy and distribution. Quorum replication on three persistent nodes is real redundancy that can be failure-tested locally; automatic election and multi-zone hardening are explicitly left to DB-08. | T-017 |
| D-028 | Fetch a real catalog from TheMealDB (790 meals with recipes and pictures) and Wikidata (7,970 dishes, 4,083 pictures, metadata) and merge the 11 seed dishes. Keep source, license, source URL, and per-source metadata on every record; leave missing origin/story as “Not stated by source”. Store real picture URLs for dishes and ingredients instead of hotlink-free placeholders. | P-025, P-028, and P-029 ask for many real ingredients, dishes, recipes, metadata, and pictures. Open official endpoints give the largest honest snapshot within the build; limitations are counted in the catalog metadata. | T-017 |
| D-029 | Document database operation in `doc/database-guide.md`: keyspace, complexity, WAL/snapshot, cluster model, quick start, import, queries, writes, backups, restore, manual promotion, follower rebuild, security notes, and the scale plan for more web sources and images. | P-025 asks how to operate the database; P-026 asks for the breakdown; P-028 asks to think big. | T-017 |
| D-030 | Add Phase 6 and board rows DB-01 to DB-09 for the database work; mark the six built steps Done and leave large-source connectors, production hardening, and image audit in Backlog. CSV row count grows from 34 to 43. | P-026 asks to distribute work and document steps; the existing board CSV pattern keeps tasks import-ready. External board posting stays blocked. | T-017 |
| D-031 | Make graph nodes draggable in the SVG graph: pointer/touch drag moves one node in layout coordinates (screen delta divided by zoom scale), clamps it inside the stage, and updates its label and connected edges; a drag over 5 px suppresses the click so it does not select a dish/ingredient. Empty-space drag still pans. A focused node also moves with arrow keys (12 units, Shift ×3). Node positions are session-only; Fit resets the view, not node positions. | P-030 asks to make the node moveable. Moving layout nodes directly keeps edges, labels, and the existing highlight states correct without a new layout engine. | T-018 |
| D-032 | Add a read-only HTTP JSON API inside each Rust node with `--http-listen` (cluster: leader 7104, followers 7105 and 7106). Routes: `/api/health`, `/api/graph?limit=N`, `/api/dish?id=`, `/api/ingredient?key=`. Loopback origins only; no writes, auth, or TLS. The browser tries 7104 → 7105 → 7106. | Browsers cannot speak the raw TCP JSON-lines protocol; reading from any node gives follower failover for graph reads; no extra crate or proxy process is needed. | T-019 |
| D-033 | Add an ordered `R source dish` index keyed by dish source. `/api/graph` defaults to 16 dishes (all 11 seeds then TheMealDB recipes), builds nodes/edges from the `E d` edge index and `I` ingredient rows, and returns full dish rows plus catalog totals. The graph page uses the returned nodes/edges, merges local recipes, shows visible counts plus total catalog counts, and falls back to the built-in sample when the API is offline. At P-031, search, feed, highlights, offers, and submissions stayed on seed/local data; P-034 moved search to the database (D-036, D-037). | P-031 asks to start using the database; 8,771 dishes cannot fit one force layout, and a small real slice proves the live path while the count note stays honest. | T-019 |
| D-034 | Fix `BTree::remove` to check key existence before rebalancing so deleting a missing key never changes the tree; add a regression test. Reimporting the catalog is the way to fill a new index on existing data. | Reimport revealed a panic in `remove_min` after repeated missing-key deletes; the old tree code assumed the key existed. The fix keeps delete idempotent and the tree valid. | T-019 |
| D-035 | Board distribution remains blocked: no running task board, no board CLI, and `gh` lacks `project` scope. A task board is not a hosting platform; the local Rust cluster stays the run path, and remote database hosting is Backlog OPS-05. New work is tracked in CSV rows API-01 to API-04, OPS-04, and OPS-05 (50 rows at P-032; 51 after API-05 in P-034). | P-032 asks to distribute to running boards; P-033 asks whether boards can host/run the database. Neither is possible without a connected board or compute host; recording the blocked state and tasks is the honest path. | T-020 |
| D-036 | Add read-only `GET /api/search?q=QUERY&limit=N` to each Rust node's HTTP API. It uses the existing `T` prefix index, clamps `limit` to 1–20 (default 8), returns scored full dish rows, and returns an empty list for an empty query. No new index and no write route; loopback CORS only. Add the 15th Rust test. | The prefix index and ranking already exist in the store; returning full dish rows lets the browser open a recipe without a second request. | T-021 |
| D-037 | When the database is online, the recipe finder queries `/api/search` (8 rows), merges local recipes first, and shows up to 6 results. It opens seed and TheMealDB recipes, shows no-recipe notes for Wikidata rows, and falls back to local search when offline or the request fails. “Show on the graph” on a searched recipe adds that dish and its ingredients to the graph on demand. Cache moves to `foodienod-shell-v9`. Feed, highlights, offers, votes, and submissions stay local. | P-034 “please continue” was scoped to the next database read path. This reaches all 8,771 dishes without loading them all into the page, and keeps the graph readable. | T-021 |

## Architecture at a glance

```text
index.html                 page shell, dialogs, static copy
assets/
  favicon.svg              brand mark
  icon-192.png, icon-512.png  PWA icons
  styles.css               base, header, tabs, front bar, studio, floating graph, match panel
  sections.css             community, highlights, offers, dialogs, footer
src/
  ingredients.js           featured chips and starter pairings
  dishes.js                seed recipes with origin/story + chef highlights
  community.js             seed feed items + local offers
  data.js                  single import point for data
  logic.js                 pure helpers, graph build + force layout, section hash map, popular ranking (tested; core rules modelled in Lean)
  ui/                      Effect UI app (TypeScript): main.ts, App.ts (model commands + update),
                           model.ts (Schema Model + Msg), data.ts, derive.ts, api.ts, view.ts, sections.ts
vite.config.ts             Vite build: base ./, dist/ output, copies assets/manifest/sw.js into dist
index.html                 built page shell (loads src/ui/main.ts in dev, hashed bundle in dist)
dist/                      generated build output (gitignored)
manifest.webmanifest       installable PWA metadata
sw.js                      app-shell cache
proofs/
  Foodienod.lean           Lean 4 model proofs
  README.md                proof-to-code map and limits
tests/
  logic.test.js            node:test unit tests for pure helpers
doc/                       project records (incl. recipe-submission-spec.md for P-024, database-guide.md for P-025–P-029)
database/                  Rust crate `foodienod-db`:
  src/btree.rs             custom B-tree, ordered range/prefix scans, comparison counter, tests
  src/store.rs             graph keyspace, matching, search, metadata, WAL, snapshots, tests
  src/server.rs            TCP JSON-lines leader/follower server, quorum writes, sync/repair
  src/main.rs              CLI: serve, import, snapshot, put/delete, queries
scripts/
  fetch-catalog.mjs        TheMealDB + Wikidata + seed snapshot builder
  db-cluster.sh            local 3-node cluster manager
data/catalog/catalog.json  committed open catalog snapshot (8,771 dishes, 1,003 ingredients)
examples/dish-example.json safe sample record for put-dish/delete-dish
```

## State keys

| Key | Shape | Written by |
| --- | --- | --- |
| `foodienod:local-recipes:v1` | Array of normalized recipe objects | Recipe submission dialog |
| `foodienod:local-feed:v1` | Array of local note/recipe feed items | Tasting-note composer, recipe submission |
| `foodienod:feed-support:v1` | Array of feed item ids | Like / Back this dish buttons |
| `foodienod:saved-offers:v1` | Array of offer ids | Save offer buttons |

## Graph algorithm

1. Selected picks are stored as `{ key, name, emoji }` objects. A selection needs at least 2 picks; there is no upper limit (D-018).
2. `findDishMatches(dishes, keys)` normalizes and de-duplicates keys, returns `[]` for fewer than 2 picks, and returns only dishes whose ingredient list contains every pick.
3. Matches are sorted by the number of missing ingredients (fewer first), then by name.
4. `getMatchState()` puts a preferred alternative first when it still matches; the rest become “Also matches”.
5. `buildFlavourGraph(dishes, catalog)` creates one node per dish, one node per ingredient used by at least one dish, and one edge per dish-ingredient use. Local recipes join the same graph.
6. `layoutFlavourGraph(graph, width, height)` runs a deterministic force simulation (repulsion, edge attraction, collision gap, gravity) and spreads the result to fill the stage. `renderGraph()` draws SVG edges, nodes, and a separate top label layer; it caches layout by stage size and graph shape so selection clicks do not move nodes.
7. With no picks, `renderMatchPanel()` and `renderGraph()` ask `getPopularNow()` for the top 3 dishes at that moment. `rankPopularDishes(dishes, feedItems, supportIds, 3)` adds likes (foodie notes) or chef backs (chef tests) per dish plus one for a local like/back, drops zero scores, and sorts by score then name. Those dishes and their links get a gold popular highlight and the panel lists them with vote counts.
8. With picks, the popular highlight clears; selected ingredients and the best dish (plus its ingredient links) are highlighted and the rest dim. If there is no dish, only the selected/candidate ingredients and related dishes stay bright and the panel offers starter pairings.
9. The graph supports click and keyboard selection of ingredients, click on dishes to open the recipe dialog, drag to pan, a floating map-style + / − / Fit pad, and compact screens that hide labels except for selected ingredients, the best dish, and popular dishes.

## Page and tab layout

- One tab bar under the header: Graph (`#studio`, default), Community (`#community`), and Local offers (`#local`). `showSection()` toggles the three panels, `aria-selected`, and roving `tabIndex`, pushes the hash, and scrolls to the panel top; `popstate` and `hashchange` resync from the URL. `resolveSection()` in `src/logic.js` maps unknown hashes to the graph.
- The front bar holds the compact headline and the recipe finder. The graph frame sits directly below the studio header at full viewport width. The chips, custom input, and match panel return to the normal container below the graph.
- Page background is `#ffffff` for the full document height; cards use near-white cream with hairline borders.

## Mobile layout choices

- Container: `min(clamp(1160px, 80vw, 1400px), calc(100% - 2 * gutter))` with safe-area padding on `body`; grows to 1400 px on wide screens.
- Breakpoints: front bar and studio header stack at ≤ 1000 px; feed layout at ≤ 1020 px (composer moves above the feed); local filters wrap; offer cards flow with `auto-fit`; the recipe method stacks under ingredients at ≤ 700 px. Tabs tighten at ≤ 640 px and fit 320 px phones.
- Touch targets use full-width pills and buttons where practical. Carousel and hover-only controls are avoided.
- The graph stage is full viewport width and floats on the white page: `clamp(580px, 86dvh, 940px)` on desktop, `clamp(520px, 78dvh, 780px)` at ≤ 1000 px, and `clamp(460px, 70dvh, 640px)` at ≤ 640 px (with `vh` fallbacks). On screens ≤ 560 px tall in landscape the header becomes static, the lede and quick searches hide, the front bar returns to two columns, and the stage uses `clamp(340px, 76dvh, 560px)`. The match panel moves below the graph so the graph can use the full page width.

## Graph pointer handling (D-038)

- Graph node drags must not capture the pointer on `pointerdown`. A real mouse click ends its `pointerup` and `click` on the capture element; capturing the graph stage at node press sent the click to the stage and broke node selection and dish opening (P-035). Capture the stage only in `pointermove` after the 5 px drag threshold. Empty-space pan may capture on press because the press target is already the stage. Browser checks for clickable graph controls must use real pointer events, not programmatic `element.click()`.

## Full graph data and layout (D-039)

- `GET /api/graph` accepts `limit=all` or `limit=0` to return the full link graph: every ingredient record (1,003) and every dish that has ingredient links (801), with all 7,932 links. A numeric `limit` keeps the capped slice (1–24, default 16). Dishes without ingredient links stay out of the graph because they have no edges (A-056).
- `layoutFlavourGraph` keeps the force layout up to 320 nodes and switches to a deterministic ellipse layout above that: ingredients spread by golden angle, each dish starts beside its first ingredient, then 64 grid-based separation passes. The layout canvas grows with the node count and becomes the SVG view box; the dense graph allows zoom up to 6× and shows labels only for active, selected, best, and popular nodes (A-057).
- The picker lists all ingredients from the catalogue and the database (selected picks first) in a scroll box with its own filter input; filtering re-renders only the picker, not the graph. The 2+ “every pick must be used” matching rule stays unchanged.

## Popular start graph and dish selection window (D-040, D-041)

- **D-040 (start graph):** The browser starts from `GET /api/graph?limit=30`: 11 seed dishes, 19 TheMealDB dishes, 170 ingredients, 276 links (force layout, ≤320 nodes). A numeric `limit` clamps to 1–30; `limit=all` keeps the P-036 full link graph. The rest of the catalog is reached on demand: `/api/search` for all 8,771 dishes, `/api/ingredients` for the 1,003-chip picker, `/api/match` for full-database 2+ matching, and selecting a searched or matched dish adds it to the graph (A-058, A-059).
- **D-041 (selection window and zoom):** No recipe popup. `data-select-dish` toggles a dish in `state.selectedDishIds`; the `#selected-dishes` aside shows the selected dishes with Show/Hide details (`expandedDishIds`), Remove, and Clear all. `#selected-dishes` is an absolute overlay at the top left of the graph canvas on wide screens and a static card below the graph at ≤760 px. A click on a dish node selects it and animates the graph view to centre that dish (2.2× desktop, 1.8× compact, max 2.8×; 68% width target when the panel is open; instant under reduced motion); Fit resets. The active match panel shows “Selected — in your window” for a dish already selected.


## Highlight-in-place selection and Raspberry Pi path (D-042, D-043)

- **D-042 (highlight, no zoom):** Selecting a dish never changes the graph view. The selected dishes and their linked ingredients stay bright (`is-active`), their edges are highlighted, and all other nodes, labels, and edges dim (`is-dim`); removing the last selected dish restores popular highlighting. Selected dish nodes are movable with the normal drag (and arrow keys). Zoom-to-dish camera moves are not used; the **+ / − / Fit** pad stays the only zoom control. This supersedes the zoom-on-click part of D-041.
- **D-043 (Raspberry Pi boards):** “Boards” in P-039 means Raspberry Pi single-board computers. Each Pi can run one database node with `foodienod-db serve --listen 0.0.0.0:7101 --http-listen 0.0.0.0:7104` and Pi IPs for leader/followers; import once via the leader; point the page’s `foodienod-db-api` meta tag at the Pi API URLs. Read API CORS allows loopback and private LAN HTTP origins only (10/8, 172.16/12, 192.168/16, `*.local`). The API stays read-only, plain HTTP, no auth; public hosting still needs DB-08. Deployment is OPS-06 (Backlog until board access and an ARM64 binary exist); steps are in `doc/database-guide.md` section 6.11.


## Movable Selected dishes window (D-044)

- **D-044:** The `#selected-dishes` window over the graph is dragged by its header (`#selected-dishes-handle`) on wide screens: pointer events with capture on the header, 3 px move threshold, buttons inside the header excluded. Position lives in page memory (`selectedDishesPosition`), is written as inline `left`/`top` on the absolutely positioned panel relative to `.graph-canvas`, and is clamped to the canvas with 8 px padding on drag, on content re-render (details expand/collapse), and on window resize. The header is focusable; arrow keys move the window 16 px (Shift 48). At ≤ 760 px the panel is static in flow below the graph and drag is off. The position is not persisted across reloads (A-064).

## Raspberry Pi deployment (D-045)

- **D-045 (Pi deploy):** The ARM64 binary is a static `aarch64-unknown-linux-musl` build linked with Rust's bundled `rust-lld` (`npm run db:build:pi`). `scripts/pi-deploy.sh` is the single deploy path for one or three boards: SSH key login only, one node per board under `~/foodienod`, leader first, catalog imported once through the leader, systemd service `foodienod-db-node` when passwordless sudo exists and `nohup` with a PID file otherwise, `--meta` for the page tag and cache bump. Ports 7101 and 7104 stay on the private network; no TLS or auth (DB-08). Board addresses must be stable.
- **D-046 (Pi deploy on the tailnet):** The online boards run Arch Linux ARM with an `infra_filter` nftables firewall that accepts only SSH and `tailscale0`. The cluster therefore uses Tailscale IPs (`--tailnet` in `scripts/pi-deploy.sh`) for node addresses and page API URLs; LAN addresses still work where the firewall allows them. The binary is copied to `foodienod-db.new` and moved into place so a running systemd service does not block the copy. The three online boards (`pi03` leader, `pi05` and `pi10` followers) run the 3-node cluster with quorum 2 of 3; offline boards are not used until they come online and the deploy is re-run.

## Database security (P-042)

- **D-047 (TLS, token, audit, rate limits):** TLS is inside the Rust node (rustls + ring) on both the TCP port (7101) and the HTTP read API (7104), using one self-made cluster CA and one node certificate per board (SAN: board IP, 127.0.0.1, localhost, Tailscale DNS name). The CA key stays on the deploy machine (`~/.foodienod/tls`, mode 600, outside the repository); node certs are 365-day and renewed by re-running the deploy script. Every deploy also makes a random 64-hex auth token (`~/.foodienod/token`). The node requires the token on every TCP command (writes, reads, follower forward, replication, snapshot sync; constant-time compare) when `--token-file` is set. The HTTP read API is public read-only catalog data, so it uses TLS + CORS + a per-IP rate limit (120 requests per 10 s → 429) and no token; a token in the page source would not be a secret. TCP is limited to 300 requests per 10 s per IP; loopback is exempt. Writes, failed auth, snapshot transfers, and the first rate-limit hit per window go to an append-only JSON-lines audit log (`--audit-log`). Tailscale `serve`/`cert` HTTPS was tested first (`tailscale cert` → “account does not support getting TLS certs”; `tailscale serve` → “Serve is not enabled on your tailnet”), so the cluster uses its own CA; devices that open the page must trust that CA once (Chrome SPKI allowlist was used for the test, or the printed `security add-trusted-cert` command). The page tries HTTPS API URLs from `foodienod-db-api`.
- **D-048 (security work distribution):** The work is split into DB-10 (TLS), DB-11 (token, audit, rate limits), and OPS-07 (Pi deploy, HTTPS meta, cache bump), all Done with evidence in `doc/board-tasks.csv`/`doc/task-plan.md` step 64. DB-08 stays Backlog for what is still missing (automatic failover, 3+ failure domains, backup automation, load test, image CDN; CA/token rotation). No task board is connected (OPS-04 Blocked), so the rows stay in the CSV and plan only.

## Effect UI web UI (P-043)

- **D-049 (Effect + Effect UI):** The web UI is one Effect UI component (`Html.component`) built with Effect 4.2.2 `effect/ui` (`effect/ui/html`, `effect/ui/kit`; not the unrelated npm package `effect-ui`). State is a Schema `Model` with a `Msg` tagged enum; `update` is pure and returns model changes and Commands; all side effects (API graph/matches/search, clipboard, focus, panel drag measure, click-suppress timer) are Effect Commands; hash routing is a custom Subscription; `/` uses `HtmlSubscription.shortcuts`. Views are split into `view.ts` (studio) and `sections.ts` (Community, Local offers, footer, dialog). Seed data and pure rules stay in `src/data.js` and `src/logic.js`, so `node --test` and the Lean model keep covering them. Assumption A-071 records that Effect UI is a public-preview API; A-072 records the JS seed data boundary.
- **D-050 (Vite + TypeScript build):** The page is built with Vite and typechecked with `tsc --noEmit`. `npm run dev` starts the dev server; `npm run build` writes `dist/`; `npm run preview` and `npm start` build and serve `dist/` on `127.0.0.1:4173`. `vite.config.ts` uses `base: "./"` and, in `closeBundle`, copies `assets/`, `manifest.webmanifest`, and `sw.js` from the repo root into `dist/` and resets the manifest link to `./manifest.webmanifest` (so the manifest's relative icon paths work, and `scripts/pi-deploy.sh` paths to root `index.html`/`sw.js` keep working). `dist/` is gitignored. `sw.js` moves to `foodienod-shell-v14` and caches only the shell and assets; the hashed JS/CSS bundle is cached at runtime by the fetch handler. The legacy `src/app.js` is removed.
- **D-051 (P-043 work distribution):** New board rows UX-12 (Effect UI port), UX-13 (Vite build, service worker v14, remove old UI), and UX-14 (verification + records) are Done; OPS-08 (serve built `dist/` from a Pi board over HTTPS) is Backlog. “Pi boards” in the prompt is read as the usual plan + board CSV distribution (A-073); the page is still served from the Mac, and the Pi boards still run only the database. No task board is connected (OPS-04 Blocked), so the rows are in `doc/board-tasks.csv` and `doc/task-plan.md` step 65 only.
- **D-052 (dialog backdrop close):** The Share a recipe `<dialog>` in `src/ui/sections.ts` closes on a click on its backdrop. The dialog gets `.on("click", Msg.SubmitDialogClosed())`, and the form inside gets a no-op click handler (`.on("click", () => undefined)`). The Effect UI host sends each click only to the innermost element with a handler for that event type, so clicks inside the form stop at the form and never reach the dialog handler, while a click on the dialog element itself (the backdrop) closes it. Escape (`cancel`), the X button, and Cancel keep their handlers. This adds a behaviour the old `src/app.js` did not have (P-044).
