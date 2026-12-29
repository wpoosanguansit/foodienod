# Step-by-Step Execution Plan and Board Status

This is the execution plan for Foodienod. It separates what is done in the prototype from what is needed for the real online service. Task IDs match `doc/board-tasks.csv`.

## Board distribution status

**Status: BLOCKED for external distribution. Ready to import.**

What was checked on 2026-12-25 (rechecked after P-032 and P-033):

- Task-board CLIs: `linear`, `trello`, `notion`, `asana`, `clickup`, and `jira` are not installed on this machine. No task-board service listens on a local port.
- `gh` is installed at `/opt/homebrew/bin/gh` and is logged in as `wpoosanguansit`. The token has `gist`, `read:org`, and `repo` scopes only; `gh project list` fails with “missing required scopes [read:project]”. No GitHub Project board is connected to this session.
- Rex is online with three terminal sessions: `amber-marsh`, `dusty-reef`, and `Tutor` (this session). They are terminal workspaces, not task boards. Rex actions are tutor/system actions. Nothing was posted into them, so unrelated work was not changed.
- No task-board tool is exposed in this Freebuff session.
- A task board is not a compute host: it cannot run the Rust database. Local `npm run db:up` remains the run path; remote hosting is OPS-05 (Backlog) and needs a real compute host, TLS, volumes, and auth.

What is ready instead:

- **`doc/board-tasks.csv`** has 53 data rows with columns `id, title, lane, priority, owner_role, estimate, depends_on, acceptance, status, source_prompt`. Import it into GitHub Projects, Linear, Trello, Jira, Asana, ClickUp, or another board that supports CSV. Rows REC-01 to REC-04 come from the P-024 submission spec; rows DB-01 to DB-09 come from the P-025 to P-029 database work; rows API-01 to API-04 come from the P-031 database graph integration; API-05 comes from the P-034 recipe search continuation; UX-07 comes from the P-035 mouse-click fix; UX-08 comes from the P-036 full-ingredient graph and picker; OPS-04 tracks board distribution and OPS-05 tracks remote database hosting (P-032, P-033).
- Lanes used: **Done**, **Blocked**, **Backlog**, **Ready**, **In Progress**, **Review**. Current rows use Done, Blocked, and Backlog.
- To finish R20, R42, and R48, connect or authenticate a board and either import the CSV or paste the rows from this plan. The missing information is which board(s), the team/project ID, and a token with `project` scope for GitHub Projects.

## Phases

### Phase 0 — Understand and record (Done)

| Step | Task | Owner role | Output | Status |
| --- | --- | --- | --- | --- |
| 1 | Capture P-001 to P-033 verbatim and extract requirements | Product / documentation | `doc/requirements.md` | Done |
| 2 | Log decisions in prompt order | Product / engineering | `doc/thinking-log.md`, `doc/decisions.md` | Done |
| 3 | Make every assumption explicit | Product / engineering | `doc/assumptions.md` | Done |

### Phase 1 — Foundation (Done)

| Step | Task | Owner role | Output | Status |
| --- | --- | --- | --- | --- |
| 4 | Create project scaffold, package scripts, favicon, `.gitignore` | Frontend | `package.json`, `assets/favicon.svg` | Done |
| 5 | Build seed data: 11 recipes with country, origin, story; community feed; local offers; chef highlights | Recipe / content | `src/ingredients.js`, `src/dishes.js`, `src/community.js` | Done |
| 6 | Build pure helpers for matching, search, toggling, sanitizing, text limits, parsing | Frontend / rules | `src/logic.js` | Done |

### Phase 2 — Proofs and tests (Done for the pure rule layer)

| Step | Task | Owner role | Output | Status |
| --- | --- | --- | --- | --- |
| 7 | Model core rules in Lean 4 and prove invariants | Formal methods | `proofs/Foodienod.lean` | Done |
| 8 | Write unit tests for every exported helper in `src/logic.js` | QA / engineering | `tests/logic.test.js` (15 tests) | Done |
| 9 | Document proof coverage and limits | Formal methods / docs | `proofs/README.md`, `doc/assumptions.md` | Done |

### Phase 3 — Experience build (Done)

| Step | Task | Owner role | Output | Status |
| --- | --- | --- | --- | --- |
| 10 | Build compact front bar, recipe finder, tabs, white page, and responsive visual system | Design / frontend | `index.html`, `assets/styles.css`, `assets/sections.css` | Done |
| 11 | Build graph-first studio: floating full-width graph on the white page (11 dishes, 46 ingredients, 80 links), selectable graph nodes, chips, custom input, 2+ picks with no cap, pan/zoom with a map-style + / − / Fit pad, Popular now start, dish panel, alternatives, “Show on the graph” | Frontend | `#studio`, `src/app.js` | Done |
| 12 | Build shared recipe dialog with ingredients, steps, origin, story | Frontend / content | `#recipe-dialog` | Done |
| 13 | Build search with keyboard support and shared recipe opening | Frontend | `#dish-search`, `src/app.js` | Done |
| 14 | Build Popular/New feed, composer, likes, chef backing, chef highlights | Frontend / community | `#community`, `src/app.js` | Done |
| 15 | Build local offers with area filter, save, copy code | Frontend / partnerships | `#local`, `src/app.js` | Done |
| 16 | Build local recipe submission with country, origin, story, ingredients, steps | Frontend / content | `#submit-dialog`, `src/app.js` | Done |
| 17 | Add PWA manifest, icons, service worker, mobile layout | Mobile / frontend | `manifest.webmanifest`, `sw.js`, `assets/icon-*.png` | Done |
| 17a | Make graph nodes draggable with pointer/touch and arrow keys; keep labels and edges attached; preserve pan, zoom, and click behaviour (UX-06) | Frontend | `src/app.js`, `assets/styles.css`, `index.html`, `sw.js` v7 | Done |

### Phase 4 — Verification (Done for this prototype)

| Step | Task | Owner role | Output | Status |
| --- | --- | --- | --- | --- |
| 18 | Run syntax checks and 14 unit tests | QA | `npm run check` | Done |
| 19 | Run Lean proof check | Formal methods | `npm run proof` | Done |
| 20 | Run headless browser smoke: graph, dialog, search, note, recipe submit, offers, persistence, overflow, console errors | QA | `doc/verification.md` | Done |
| 21 | Capture and review desktop/mobile/graph/dialog screenshots | Design / QA | `doc/screenshots/` | Done |
| 22 | Commit on `main` (baseline, graph update, PWA update, P-016 to P-024 update) | Engineering | `git log` | Done |
| 23 | Push to GitHub | Engineering | Remote push | Done — https://github.com/wpoosanguansit/foodienod |
| 24 | Distribute tasks to online boards | Project management | Board cards | **Blocked** — no board connected |

### Phase 5 — Production online service (Next)

These are in the Backlog lane of `doc/board-tasks.csv`.

| Step | Task | Owner role | Depends on | Acceptance |
| --- | --- | --- | --- | --- |
| 25 | Choose backend, database, auth, and hosting; provision services | Tech lead | None | Architecture decision record + staging environment |
| 26 | Build API, accounts, and shared storage for recipes, feed, support, offers | Backend | Step 25 | Two devices see the same data; API tests pass |
| 27 | Move local recipes, notes, likes, backs, and saved offers to the server | Backend / frontend | Step 26 | Reload and cross-device checks pass; localStorage migration path |
| 28 | Add moderation, reporting, rate limits, and privacy/data deletion | Trust & safety / backend | Step 26 | Abuse flow and deletion request tested |
| 29 | Expand ingredient ontology: aliases, allergens, dietary tags | Domain / recipe lead | None | Matching tests for aliases and allergens |
| 30 | Verified chef profiles, authoring studio, and feedback workflow | Product / backend | Step 26 | Chef can draft, test, collect feedback, publish |
| 31 | Restaurant accounts, real offer rules, expiry, redemption, fraud checks | Backend / payments | Step 26 | Offer lifecycle and redemption tested end to end |
| 32 | Schedule chef highlights automatically | Backend / editorial | Step 26 | Weekly/monthly rotation with preview |
| 33 | Native mobile packaging decision and build if needed | Mobile lead | Step 17, Step 26 | Store-ready build or documented decision to stay PWA |
| 34 | Accessibility audit and device/browser matrix | QA | Step 17 | WCAG checklist, iOS/Android/Safari/Firefox results |
| 35 | CI/CD, deployment, monitoring, and GitHub remote workflow | DevOps | Step 22 | Pushing to `main` runs checks and deploys staging |
| 36 | Automate proof coverage as backend rules grow | Formal methods / backend | Step 26 | New rules have Lean model proofs or documented test coverage |
| 37 | Implement the P-024 submission spec: schema, image upload pipeline, submission API, 3-step wizard with pictures, moderation, migration (REC-01 to REC-04) | Backend / frontend | Step 25 | `doc/recipe-submission-spec.md` acceptance AC-S1 to AC-S10 pass |

### Phase 6 — Custom Rust graph database and world catalog (P-025 to P-029)

| Step | Task | Owner role | Depends on | Acceptance | Status |
| --- | --- | --- | --- | --- | --- |
| 38 | Design the custom Rust B-tree keyspace for dishes, ingredients, edges, steps, aliases, and search terms (DB-01) | Database engineer / formal methods | None | Key layout, O(log n) point operations, O(log n + k) scans, and tests documented | Done |
| 39 | Implement the B-tree with split, borrow, merge, range scans, and comparison tests (DB-01) | Database engineer | Step 38 | `cargo test` covers ordering, removals, height, and lookup comparison bounds | Done |
| 40 | Implement WAL, snapshots, recovery, metadata, matching, prefix search, and graph neighbours on the B-tree (DB-02) | Database engineer | Step 39 | Store tests pass; reload from disk keeps all data; invalid dishes rejected | Done |
| 41 | Implement the TCP leader/follower server, quorum writes, follower sync, snapshot repair, and CLI (DB-03) | Distributed systems engineer | Step 40 | Three nodes commit with quorum 2 of 3; follower loss, failed quorum, and leader restart tested | Done |
| 42 | Fetch the open catalog from TheMealDB, Wikidata, and seeds with metadata and picture URLs (DB-04) | Data / recipe lead | None | `data/catalog/catalog.json` holds 8,771 dishes, 1,003 ingredients, 4,873 dish pictures, 986 ingredient pictures | Done |
| 43 | Build the local cluster script, import the full catalog, and run failure and recovery checks (DB-05) | DevOps / QA | Step 41, Step 42 | All nodes show equal counts and `seq 92`; failure table in `doc/verification.md` passes | Done |
| 44 | Document the database operations guide, work breakdown, and sequential records (DB-06) | Technical writer / engineering | Step 43 | `doc/database-guide.md`, requirements P-025–P-029, assumptions A-037–A-046, decisions D-025–D-030, thinking T-017 updated | Done |
| 45 | Add large-source connectors (Recipe1M+, RecipeNLG, Food.com, schema.org crawl), canonical dedupe, and shard plan (DB-07) | Data engineering | Step 40, Step 42 | New sources ingest in chunks with a dedupe report; no unlicensed crawling | Backlog |
| 46 | Production hardening: TLS/auth, 3+ failure domains, automatic failover, backups, load test, image CDN (DB-08) | SRE / security | Step 41, Step 43 | Multi-zone cluster survives one zone loss; restore drill and load test recorded | Backlog |
| 47 | Audit every picture URL and image license; build an image rights manifest (DB-09) | Trust & safety / data | Step 42 | Every image URL has verified status, source, license, and fallback | Backlog |

### Phase 7 — Use the Rust database for the browser (P-031 to P-036)

| Step | Task | Owner role | Depends on | Acceptance | Status |
| --- | --- | --- | --- | --- | --- |
| 48 | Add the read-only HTTP API and the ordered `R` source index; fix missing-key B-tree delete (API-01, API-03) | Database engineer | Step 40 | `/api/graph`, `/api/health`, `/api/dish`, `/api/ingredient`; loopback CORS; 14 Rust tests; delete of a missing key leaves the tree unchanged | Done |
| 49 | Wire the Graph tab and graph recipe dialog to the database API with local-recipe merge and offline fallback (API-02) | Frontend | Step 48 | Graph shows 16 dishes / 78 ingredients / 119 links and totals 8,771 / 1,003; DB dish recipe, Show on the graph, pairing, drag, mobile, cache v8 pass | Done |
| 50 | Rebuild and reimport the cluster with the new index; verify replicated put/delete and follower HTTP reads (API-03) | QA / DevOps | Step 48 | Fresh import 8,771 dishes at `seq 89`; put/delete `replicas 3`, all nodes `seq 91`; follower APIs return graph data | Done |
| 51 | Document and verify the database graph integration (API-04) | Technical writer / QA | Step 49, Step 50 | P-031 to P-033, T-019/T-020, A-048–A-051, D-032–D-035, guide section 6.10, verification section 10, screenshot, commit/push | Done |
| 52 | Find and post new work to any running task board (OPS-04) | Project management | Step 24 | Board tool/service available and API/DB tasks posted; if none, record the check and keep CSV ready | **Blocked** — no board running/connected; `gh` lacks `project` scope |
| 53 | Host and run the database on a remote compute host with persistent storage, TLS, and auth (OPS-05) | Platform / SRE | Step 46, Step 52 | Chosen host; database containers/processes running with persistent volumes and HTTPS API; task board is not used as the host | Backlog |
| 54 | Add read-only `GET /api/search` using the `T` prefix index and return scored full dish rows (API-05) | Database engineer | Step 40, Step 48 | Empty query gives no results; `limit` clamps to 1–20 (default 8); 15 Rust tests pass; follower search APIs answer | Done |
| 55 | Wire the recipe finder to `/api/search`, merge local recipes, add no-recipe notes for Wikidata rows, and add a searched recipe to the graph on “Show on the graph” (API-05) | Frontend | Step 54 | Finder returns up to 6 database/local results; Paella opens with 14 ingredients and 10 steps and joins the graph as best match; Wikidata opens with notes; Enter, mobile, cache v9 pass | Done |
| 56 | Document and verify the database search continuation (API-05) | Technical writer / QA | Step 55 | P-034, R50, T-021, A-052 to A-054, D-036 to D-037, verification section 11, search screenshot; CSV 51 rows; commit and push | Done |
| 57 | Fix mouse clicks on graph nodes: capture the pointer only after the drag threshold, not on node press (UX-07) | Frontend | Step 16, Step 48 | Real mouse clicks select/deselect an ingredient and open a dish recipe; drag, pan, tabs, and search clicks pass; zero console errors; verification section 12 | Done |
| 58 | Serve the full link graph: add `limit=all` to `/api/graph`, list all 1,003 ingredients and 801 linked dishes, add dense layout, all-ingredient picker with filter, and verify both use cases (UX-08) | Database engineer / frontend | Step 48, Step 55 | Payload 801 dishes / 1,003 ingredients / 7,932 links; page shows 1,804 nodes and 1,003 chips; filter and real clicks pass; mobile no overflow; 16 Rust / 15 JS tests; verification section 13; commit and push | Done |
| 59 | Start from a 30-dish popular view, reach all dishes and ingredients from there, replace the recipe popup with the Selected dishes window (multi-select, show/hide details), and zoom into a clicked dish (UX-09) | Frontend / database engineer | Step 48, Step 55 | `/api/graph?limit=30` (30 dishes / 170 ingredients / 276 links), `/api/ingredients` (1,003), `/api/match`; selected window with Show/Hide details; dish click zooms to scale 2.2 (later replaced by highlight in step 60); mobile no overflow; 17 Rust / 15 JS tests; verification section 14; commit and push | Done |
| 60 | Highlight selected dishes and their ingredients in place (no zoom on selection) and verify selected dish nodes drag with a real mouse (UX-10) | Frontend | Step 59 | Viewport stays `translate(0.0 0.0) scale(1.000)` on select; 193 dim / 7 active nodes for one dish; 70 × 45 drag moves selected dish with label and edges; phone no overflow; zero console errors; verification section 15 | Done |
| 61 | Answer the Raspberry Pi boards question, allow private LAN HTTP origins in the read API CORS, write Pi deployment steps, and record the ARM64 build and board-access gaps (OPS-06) | Database engineer / SRE | Step 46, Step 52 | Answer recorded; CORS echoes LAN and `.local` origins and rejects public origins; Rust 17/17; guide section 6.11; OPS-06 Backlog; ARM64 cross-build and Pi deployment not done (no linker / no board access); verification section 16 | In progress |
| 62 | Make the Selected dishes window movable by its header (pointer drag, clamps, arrow keys) and verify at desktop and phone widths (UX-11) | Frontend | Step 60 | Drag 320 × 140 moves window 140 / 12 → 460 / 152; over-drag clamps at 1052 / 639; keyboard moves 16 px; details expansion re-clamps inside canvas; Clear all and reopen keep position; phone static/no overflow; zero console errors; verification section 17 | Done |
| 63 | Build the ARM64 static binary (`db:build:pi`), write `scripts/pi-deploy.sh` for one or three Pi boards, test the Pi start/import/read flags on one Mac, and deploy the 3-node cluster to the online Pi boards over Tailscale (OPS-06, P-041) | Database engineer / SRE | Step 61 | Binary `ELF 64-bit ARM aarch64, statically linked`, 1.7 MB; 3-node bind-any run: 8,771 / 1,003 / 7,932, seq 89 on all nodes, graph 30 / 170 / 276 and search 3 results on each API; deployed on `pi03` (leader), `pi05`, `pi10` as user `infra` with `--tailnet`: active and enabled `foodienod-db-node` units, 8,771 / 1,003 / 7,932 and seq 89 on all three nodes, each API graph 30 / 170 / 276 and search 3, CORS echoes LAN origin; `index.html` points at the three Pi API URLs, `sw.js` v12; live checks: browser page from the Pi APIs (30 / 170 / 276, search 6 results), leader stop with follower reads and browser fallback to pi05, 2-of-3 writes with pi10 down (seq 89 to 91), pi10 re-sync, reboot auto-start on all three; verification sections 18 and 19 | Done |
| 64 | Secure the database cluster: TLS on the TCP and HTTP ports, per-node certificates from a cluster CA, TCP token auth, audit log, per-IP rate limits, HTTPS page meta, and CA trust steps; distribute DB-10, DB-11, OPS-07 and document (P-042) | Database engineer / SRE / security | Step 63 | Rust 20/20; TLS + token round trip tested; local 3-node cluster over HTTPS with write/delete and audit lines; Pi cluster redeployed: HTTPS health `security {tls, auth, audit}` true on all three, no-token and wrong-token TCP → `unauthorized`, plain HTTP/TCP refused, writes `seq 92 → 93` with `replicas 3`, audit log `snapshot_served` / `auth_failed` / `write` / `rate_limited`, 180 rapid search requests = 120 × 200 + 60 × 429; browser page over HTTPS 30 / 170 / 276 and `paella` 6 results, zero console errors; `index.html` HTTPS URLs, `sw.js` v13; verification section 20; DB-10, DB-11, OPS-07 Done; DB-08 Backlog for remaining hardening | Done |
| 65 | Port the whole web UI to Effect 4.2.2 + Effect UI (`effect/ui`), add the Vite + TypeScript build, remove the old `src/app.js`, bump `sw.js` to v14, verify in headless Chrome, and distribute UX-12 to UX-14 Done + OPS-08 Backlog (P-043) | Frontend / QA / technical writer | Step 56, Step 64 | `src/ui/*` (model, App commands/update, derive, data, api, view, sections); `tsc --noEmit` 0 errors; 15/15 JS tests; `vite build` → `dist/` with assets + manifest + sw.js; headless Chrome zero console errors over local DB, offline sample, and Pi HTTPS; screenshots reviewed; README and records updated; verification section 21 | Done |
| 66 | Check the items left open after P-043, close the Share a recipe dialog on a backdrop click, and commit the Effect UI code and docs (P-044) | Frontend / QA | Step 65 | Panel arrow keys +16/+48; copy success and failure paths; phone 390 × 844 touch checks; service-worker update from v13 and offline reload from cache; fresh `npm ci` + check + build; backdrop click closes the dialog while form clicks keep it open; `npm run check` and build pass; verification sections 21.3 to 21.5; UX-15 Done; CSV 65 rows | Done |

### Phase 8 — 3D dish models tab (P-045)

| Step | Task | Owner role | Depends on | Acceptance | Status |
| --- | --- | --- | --- | --- | --- |
| 67 | Design the 3D dish/ingredient layout (inner dish shell, outer ingredient shell) and pinhole projection (yaw, pitch, zoom, depth), and add JS unit tests (SPA-01) | Frontend / formal methods | Step 65 | `layoutSpatialGraph` is deterministic and places every dish on the inner shell and every ingredient on the outer shell; `projectSpatialNode` scales nearer nodes larger and handles yaw, zoom, and empty input; 17/17 JS tests pass | Done |
| 68 | Add the 3D graph tab on the main page: dish plate models, ingredient spheres, depth-sorted links, drag and view-pad rotation, zoom/Fit, dish and ingredient focus panel, styles, and service worker v15 (SPA-02) | Frontend | Step 67 | Tab “3D graph” (`#3d`) sits between Graph and Community; tab hash, keyboard, and reload work; dish model focus shows its ingredients and steps; ingredient focus shows its dishes; view pad rotates, tilts, zooms, and resets; `tsc --noEmit` 0 errors; `vite build` passes | Done |
| 69 | Verify the 3D tab (headless Chrome DOM and screenshot), record P-045, T-032, D-053/D-054, A-075/A-076, section 22, README updates, and the SPA-01 to SPA-03 board rows; record the Pi board distribution check (SPA-03) | QA / technical writer | Step 68 | Built page at `#3d` shows the 3D tab active with 11 dish models / 46 ingredient spheres / 81 links from the offline sample and the source note; screenshot reviewed; not-checked list recorded; CSV 68 data rows; no task board connected, online Pi boards run only the database so nothing posted (A-076) | Done |

### Phase 9 — htmx server-rendered rewrite (P-046)

| Step | Task | Owner role | Depends on | Acceptance | Status |
| --- | --- | --- | --- | --- | --- |
| 70 | Build the Node htmx server and shared state: `server/index.js` (sessions, static files, `/htmx/` actions and fragments), `server/render.js` (all sections, graph SVG, Selected dishes window, dialog, 3D data), `src/state.js` (data helpers + transitions + 9 tests), `server/api.js` (Rust read APIs with Pi CA trust and failover) (HTM-01) | Backend / frontend | Step 69 | `GET /` renders the htmx shell; pick, custom ingredient, pairing, graph/spatial node, dish toggle/details/clear, search submit/suggestion/close, feed tab/support/post, area/offer save, copy result/reset, submit open/close/recipe, hydrate, stage, live search and picker fragments return HTML; 28/28 JS tests; Pi HTTPS graph 30/170/276 | Done |
| 71 | Replace the Effect UI client with `src/client/main.js`: htmx config (unsent form text, focus, stage), tabs/hash, 2D graph pan/zoom and node drag, 3D render/rotate/free drag, Selected dishes window drag, dialog, copy code, keyboard; remove `src/ui`, `tsconfig.json`, `effect`/`typescript`; `sw.js` v18 (HTM-02) | Frontend | Step 70 | Live search and picker swaps keep focus; picks give the best match; selected dishes/details, 2D and 3D drags, 3D focus panel, feed support/post, offer filter/save/copy, recipe dialog, mobile 390 × 844 without overflow; zero console errors; bundle 86.72 kB (26.14 kB gzip) | Done |
| 72 | Verify the htmx rewrite in headless Chrome against the Pi HTTPS database graph and the offline sample (desktop and phone), review screenshots, and record the results (HTM-03) | QA | Step 71 | Built page shows Rust database 30/170/276 and offline 11/46/80; all checked flows pass; verification section 23; screenshots reviewed | Done |
| 73 | Update README and records (P-046, T-033, D-055/D-056, A-077/A-078, verification section 23), add HTM-01 to HTM-03 to the CSV, and record the Pi board distribution check (HTM-03) | Technical writer | Step 72 | README covers htmx server, scripts, structure, limits; CSV 71 data rows; online Pi boards run only the database and no task board is connected, so nothing was posted (A-078) | Done |
| 74 | Spread out the 3D graph and improve its presentation: wider dish/ingredient shells, smaller plate and sphere models, stronger camera depth, depth opacity, alternating dish labels, mobile label rule, soft backdrop, food emoji fallback (SPA-04) | Frontend / design | Step 71 | Dish bounds grow from 634 × 382 to 881 × 515 px; node overlaps 271 → 124; dish–dish overlaps 28 → 10; labels hidden on mobile until active; 28/28 tests pass; build passes; screenshots reviewed; full flow check 0 console errors | Done |
| 75 | Add a hover summary card for graph and 3D nodes: embedded node summaries, floating card on hover and keyboard focus, hide on leave/drag/scroll/swap, tests (UX-16) | Frontend / design | Step 74 | 2D and 3D dish/ingredient hovers show the right summary; nothing is selected by hover; keyboard focus shows the card; 29/29 tests pass; build passes; 0 console errors | Done |
| 76 | Magnify 3D nodes on hover: wrap shapes in `.spatial-shape`, scale 1.5×, raise node and label to the front, show bold 14 px labels for dishes and ingredients, ignore hover during drag, clear on leave/focus out/tab change/swap (SPA-05) | Frontend / design | Step 75 | Hovered 3D dish/ingredient scales to matrix 1.5, node and label move to the front, label visible at 14 px, summary card visible; leave and drag clear the state; 0 console errors | Done |
| 77 | Verify 3D hover and full htmx flow in headless Chrome, review screenshots, check cache headers, record P-049/T-036/D-059 and section 26, commit the pending work (SPA-06) | QA / technical writer | Step 76 | 29/29 tests pass; build passes; `GET /` is `Cache-Control: no-store`; hover and full flow checks pass with 0 console errors; docs updated; commit made | Done |
| 78 | Restore node selection: stop reordering a 3D node on focus from a pointer press (this cancelled the browser click), and make double-click select a node in both graphs while single click only focuses or hovers (SPA-07) | Frontend / design | Step 77 | Single click selects nothing; double-click selects a 2D or 3D dish and adds or focuses a 2D or 3D ingredient; drag and Enter-key behavior still work; hover magnify still works; 0 console errors | Done |
| 79 | Verify double-click selection with real mouse input in headless Chrome, update hover hints, help text, and records (P-050/T-037/D-060, section 27) (SPA-08) | QA / technical writer | Step 78 | 29/29 tests pass; build passes (`main-CrtmukHD.js`); real-mouse checks pass for 2D/3D dish and ingredient selection, drag, and Enter; 0 console errors | Done |

## Board task distribution by role

| Lane | Tasks |
| --- | --- |
| Done (71) | FDN-01, DOM-01, DOM-02, PRF-01, UX-01, UX-02, UX-03, UX-04, UX-05, UX-06, UX-07, UX-08, UX-09, UX-10, UX-11, UX-12, UX-13, UX-14, UX-15, SPA-01, SPA-02, SPA-03, SPA-04, SPA-05, SPA-06, SPA-07, SPA-08, SPA-09, SPA-10, SPA-11, SPA-12, SPA-13, SPA-14, SPA-15, SPA-16, SPA-17, SPA-18, MAP-01, MAP-02, MAP-03, MAP-04, MAP-05, MAP-06, MAP-07, UX-16, HTM-01, HTM-02, HTM-03, SOC-01, SOC-02, LOC-01, SUB-01, MOB-01, VER-01, VER-02, OPS-02, OPS-06, OPS-07, DB-01, DB-02, DB-03, DB-04, DB-05, DB-06, DB-10, DB-11, API-01, API-02, API-03, API-04, API-05 |
| Blocked (2) | OPS-01 (board import), OPS-04 (post new work to a running board) |
| Backlog (21) | PLT-01, PLT-02, MOD-01, GRA-01, GRA-02, CHEF-01, CHEF-02, OFF-01, MOB-02, QA-01, SEC-01, OPS-03, OPS-05, OPS-08, REC-01, REC-02, REC-03, REC-04, DB-07, DB-08 (remaining hardening), DB-09 |

Total: 94 data rows in `doc/board-tasks.csv`.

Suggested owners:

- **Tech lead / backend:** PLT-01, PLT-02, OPS-03, OPS-05, OPS-08; API wiring of the rest of the browser prototype (feed, submissions) to the Rust database (search done in API-05).
- **Database / distributed systems engineer:** DB-01, DB-02, DB-03, DB-08, DB-10, DB-11, API-01, API-03.
- **Data / recipe lead:** DB-04, DB-07, seed content review, GRA-01, GRA-02.
- **Technical writer / documentation:** DB-06, API-04, README and sequential logs.
- **Frontend / design:** UX-12 to UX-15 (Effect UI port, Vite build, verification, backdrop close), SPA-01 to SPA-04 (3D dish models tab, tests, and spacing pass), UX-16 (node hover card), SPA-05 and SPA-06 (3D hover magnify and verification/commit), SPA-07 and SPA-08 (double-click node selection fix and verification), SPA-09 and SPA-10 (flicker fix and click-pair selection), SPA-11 (3D graph docs sync), SPA-12 (current screenshots and 3D graph in the docs), SPA-13 (README screenshots on CDN), HTM-01 to HTM-03 (htmx server, client, verification), MAP-06 and MAP-07 (car popup toggle and 5-second fade), UX follow-ups, web and PWA items, accessory states.
- **Mobile lead:** MOB-02.
- **Chef / restaurant product owner:** CHEF-01, CHEF-02, OFF-01.
- **Trust, safety, and legal:** MOD-01, SEC-01, DB-09, image license review.
- **QA / DevOps:** QA-01, DB-05, OPS-07, accessibility and device testing.
- **Formal methods:** PRF-01 follow-up for B-tree invariants and backend rules.

## How to import the CSV

1. Connect or log in to the chosen board tool.
2. Import `doc/board-tasks.csv` with the header row enabled.
3. Map `lane` to the board status field, `owner_role` to an owner/label, and `priority` to priority.
4. Set WIP limits: Backlog unlimited, Ready 6, In Progress 3, Review 3.
5. Move OPS-01 out of Blocked once a board is connected. OPS-02 (GitHub push) is already done.
6. Keep `Done` tasks closed; open new rows for work not listed here.

## Phase 13 — Live car map component (P-051)

| # | Step | Owner | Output | Status |
| --- | --- | --- | --- | --- |
| 80 | Create `components/map` structure, shared contract (1,000 cars, 20 Hz, OpenFreeMap style), San Francisco road network, and distribution plan | Technical lead / frontend | `components/map/shared/*`, `doc/map-plan.md` | Done |
| 81 | Web live car map: Effect-TS simulation, MapLibre + OpenFreeMap view, htmx controls, page tab integration, tests and build | pi03 (web worker) + Mac | `components/map/web/*`, Foodienod `#map` tab, `tests/map-web.test.ts` | Done |
| 82 | Android live car map: Gradle library, Arrow-KT simulation core, MapLibre Compose view, unit tests | pi05 started; Mac finished after pi05 became unreachable | `components/map/mobile/android/*` | Done |
| 83 | iOS live car map: Swift package, Bow simulation core, MapLibre Native SwiftUI view, tests | pi10 (iOS worker) + Mac | `components/map/mobile/ios/*` | Done |
| 84 | Merge board branches, run web build/tests and headless browser check, build and test Android and iOS cores on Mac, fix integration issues | Mac (Buffy) | merged `components/map`, verification | Done |
| 85 | Update README, records, verification section 28, and commit | Technical writer | docs and final commit | Done |
| 86 | Prevent graph flicker on node selection: afterSwap init, keep hover and focus on the node, no hover clear on press, keep pan/zoom, fit stage on tab switch | Buffy | `src/client/main.js` | Done |
| 87 | Restore double-click selection: fresh Vite manifest per page load, click-pair selection instead of `dblclick`, 5 px 3D node drag threshold, 3D keyboard focus restore | Buffy | `server/index.js`, `src/client/main.js` | Done |
| 88 | Update docs to match the current 3D graph: hover magnify and card, double-click click-pair selection, drag and focus behavior, no-flash swap; refresh index counts and push (P-054, SPA-11) | Technical writer | `README.md`, `doc/*`, `git push` | Done |
| 89 | Replace the old README screenshots with current captures, add 3D graph screenshots and a 3D graph section to the docs, verify the flows, and push (P-055, SPA-12) | Technical writer / QA | `README.md`, `doc/screenshots/*`, `doc/*`, `git push` | Done |
| 90 | Make the README screenshots display reliably: re-encode the five JPEGs smaller and use jsDelivr CDN URLs, verify the Graph tab and recipe finder flows, and push (P-056, SPA-13) | Technical writer / QA | `README.md`, `doc/screenshots/*`, `doc/*`, `git push` | Done |
| 91 | Toggle the car popup on a second click, open it at once on a new car, keep the gradual edge fade; verify web, Android, and iOS; update docs and push (P-057, MAP-06) | Buffy / QA | `components/map/*`, `doc/*`, `git push` | Done |
| 92 | Add the 5-second popup auto fade with click reset on web, Android, and iOS so all three behave the same; verify and update docs; push (P-058, MAP-07) | Buffy / QA | `components/map/*`, `doc/*`, `git push` | Done |
| 93 | Prove the current state: run `npm run check:all`, audit record counts against the files, fix stale doc numbers and the duplicate verification heading, and extend the Lean proofs to the car popup toggle and 5-second fade rules (P-059, SPA-14) | Technical writer / QA | `proofs/Foodienod.lean`, `proofs/README.md`, `README.md`, `doc/*`, `git push` | 43/43 JS, Lean exit 0 no warnings (18 popup theorems), 20/20 Rust; counts match (P-059, R85, T-046, D-069, A-083, 90 CSV rows); docs corrected and pushed | Done |
| 94 | Extend the Lean proofs to every pure rule (matching sort, sanitize dedupe, toggle membership, dedup keys, graph edges, search tokens and score order, ranking, section hash, parsing, title case, pluralize, drag clamp, extra popup rules), update the proof map, and verify all checks pass (P-060, SPA-15) | Technical writer / QA | `proofs/Foodienod.lean`, `proofs/README.md`, `doc/*`, `git push` | 126 theorems (100 added), Lean exit 0 no warnings; 43/43 JS, 20/20 Rust; records match (P-060, R86, T-047, D-070, A-084, 91 CSV rows) | Done |
| 95 | Complete the Lean proofs for normalization, display helpers, state helpers, and car map rules (speed bands, car ids, movement and respawn, dt clamp, zoom, selection, speed whitelist, minimum gap both directions, weighted road picking), make popup clicks time-aware, update the proof map, and verify all checks pass (P-061, SPA-16) | Technical writer / QA | `proofs/Foodienod.lean`, `proofs/README.md`, `doc/*`, `git commit` | 224 theorems (98 added), Lean exit 0 no warnings; 43/43 JS, 20/20 Rust; records match (P-061, R87, T-048, D-071, A-085, 92 CSV rows) | Done |
| 96 | Prove the live seed-data invariants and remaining pure rules in Lean (60-character normalization clamp and length bound, graph node registration, layout branch and clamp bounds), add the proof-map check, gate the build on Lean, and verify (P-062, SPA-17) | Technical writer / QA | `proofs/Foodienod.lean`, `proofs/SeedData.lean`, `scripts/lean-data.mjs`, `scripts/check-proof-map.mjs`, `package.json`, `doc/*`, `git push` | 252 theorems (28 added: 22 in Foodienod.lean, 6 in SeedData.lean); npm run proof exit 0 no warnings; 43/43 JS, 20/20 Rust; npm run build stops on lean failure; records match (P-062, R88, T-049, D-072, A-086, 93 CSV rows) | Done |
| 97 | Fix the `cleanText` whitespace model, prove the remaining pure display/state/map helpers and live contract/driver/road data, make the Lean gate fail on warnings and proof escapes, update the proof map, and verify (P-063, SPA-18) | Technical writer / QA | `proofs/Foodienod.lean`, `proofs/SeedData.lean`, `scripts/lean-data.mjs`, `scripts/run-lean.mjs`, `scripts/check-proof-map.mjs`, `package.json`, `doc/*`, `git push` | 318 theorems (66 added: 46 in Foodienod.lean, 20 in SeedData.lean); npm run proof exit 0 no warnings or proof escapes; 43/43 JS, 20/20 Rust; npm run build stops on Lean error or warning; records match (P-063, R89, T-050, D-073, A-087, 94 CSV rows) | Done |
| 98 | Write `doc/proof-roadmap.md`: ways to prove or verify every remaining Lean gap after P-063, with trial findings, recommended order, hygiene rules, and records (P-064, SPA-19) | Technical writer / Formal methods | `doc/proof-roadmap.md`, `proofs/README.md`, `doc/*`, `git push` | Roadmap covers every gap in `proofs/README.md`; trial facts checked on Lean 4.37.1; `npm run check:all` exit 0 (43/43 JS, 318 Lean theorems, 20/20 Rust); records match (P-064, R90, T-051, D-074, A-088, 95 CSV rows) | Done |
| 99 | Prove the next roadmap batch: entity-aware escape, substring search, tie-break order, node fields and uniqueness, fitted-spread bounds, PRNG, weighted first-hit, and generated seed/catalog/map data; update the proof map, records, and commit (P-065, SPA-20) | Technical writer / Formal methods | `proofs/Foodienod.lean`, `proofs/SeedData.lean`, `scripts/lean-data.mjs`, `scripts/run-lean.mjs`, `proofs/README.md`, `doc/*`, `git commit` | 373 theorems (55 added: 46 in Foodienod.lean, 9 in SeedData.lean); npm run proof exit 0 with no warnings or proof escapes; 43/43 JS, 20/20 Rust; npm run build exit 0; records match (P-065, R91, T-052, D-075, A-089, 96 CSV rows) | Done |
| 100 | Plan the USA map component, write the shared contract/regions/places data, and add Lean proofs (`UsaMap.lean` 51 + generated `UsaSeedData.lean` 20) with the proof gate (P-066, USA-01) | Buffy / Formal methods | `components/usa-map/shared/*`, `proofs/UsaMap.lean`, `proofs/UsaSeedData.lean`, `scripts/*`, `doc/usa-map-plan.md`, `git commit` | 444 theorems (71 USA) in `npm run proof` with no warnings or escapes; data copies parity checked; commit `613c53b` pushed | Done |
| 101 | Build the web rules, zero-knowledge sealing, Freenet relay adapter, relay store, and `/api/usa/*` + `/htmx/usa-*` server routes (P-066, USA-02) | Buffy / Backend | `components/usa-map/web/*`, `server/usa-store.js`, `server/index.js`, `server/render.js`, `src/state.js`, `src/logic.js` | Shared rules and htmx fragments wired; relay media store and board merge in place | Done |
| 102 | Build the web MapLibre USA map view, drill-down, restaurant pins, board panel, composer, `#usa` tab, and CSS (P-066, USA-03) | Buffy / Frontend | `components/usa-map/web/map-view.ts`, `src/client/main.js`, `assets/usa-map.css`, `index.html` | Map starts at current location or USA fallback; search/pin drilling and public/sealed posting work; htmx swaps queued | Done |
| 103 | Add web tests and a headless Chrome flow, fix bugs found, build, and push the web stage (P-066, USA-04) | Buffy / QA | `tests/usa-map-web.test.ts`, `scripts/usa-map-cdp-check.mjs`, `git commit` | `npm run check` 59/59, `npm run proof` 444, `npm run build` exit 0, CDP flow passed with zero console errors; commit `1d9c750` pushed | Done |
| 104 | Build the Android Arrow-KT core, JVM unit tests, MapLibre Compose UI, and sample app (P-066, USA-05) | Buffy + pi05 checks / Mobile | `components/usa-map/mobile/android/*` | `:usamap:testDebugUnitTest` 13/13; `:sample:assembleDebug` builds; Pi android check 97/0 | Done |
| 105 | Build the iOS Bow core, Simulator tests, MapLibre SwiftUI UI, and static checks (P-066, USA-06) | Buffy + pi10 checks / Mobile | `components/usa-map/mobile/ios/*` | iOS Simulator tests 14/14; generic Simulator build succeeds; Pi ios check 83/0 | Done |
| 106 | Write the plain-Node Pi check script, distribute checks to pi03/pi05/pi10, and record results (P-066, USA-07) | Buffy / QA | `scripts/usa-map-pi-check.mjs`, `doc/usa-map-pi-boards.md` | pi03 web 103/0 and proofs 50/0; pi05 android 97/0; pi10 ios 83/0 on commit `236817c` | Done |
| 107 | Write the integration guide for any project, update records/counts, and push the docs/mobile stage (P-066, USA-08) | Buffy / Technical writer | `components/usa-map/README.md`, `components/usa-map/mobile/*/README.md`, `doc/*`, `README.md`, `doc/board-tasks.csv`, `git commit` | Guide covers web, Android, iOS, ZK format, Freenet bridge steps, verification, limits; records match (P-066, R92, T-053, D-076, A-090, 104 CSV rows, steps 1–107, section 45); pushed | Done |
| 108 | Switch the USA map contract and its Android/iOS copies to the OpenFreeMap Bright style, update tests, static checks, Pi checks, and READMEs, add the missing T-053 entry, update records, and push (P-067, USA-09) | Technical writer / QA | `components/usa-map/*`, `scripts/usa-map-pi-check.mjs`, `tests/usa-map-web.test.ts`, `doc/*`, `README.md`, `git commit`, `git push` | All four contract copies use `https://tiles.openfreemap.org/styles/bright`; no USA map file mentions Liberty; `npm run check:all` exit 0 (59/59 JS, 444 Lean theorems, 20/20 Rust); `npm run build` exit 0; records match (P-067, R93, T-053, T-054, D-077, 105 CSV rows, steps 1–108, section 46); pushed | Done |
| 109 | Make the USA map full screen with a floating board panel, add six clickable sample boards from shared data, and add a posting guide on web, Android, and iOS; update tests, checks, READMEs, and records, and push (P-068, USA-10) | Buffy / Frontend + Mobile | `components/usa-map/shared/boards.json`, `web/*`, `server/*`, `src/*`, `assets/usa-map.css`, `mobile/android/*`, `mobile/ios/*`, `scripts/*`, `tests/usa-map-web.test.ts`, `doc/*`, `README.md`, `git commit`, `git push` | `npm run check` 60/60; Android 14/14 and iOS 15/15 tests; CDP flow passed; emulator and Simulator screenshots reviewed; Pi check 336/0; records match (P-068, R94, T-055, D-078, 106 CSV rows, steps 1–109, section 47); pushed | Done |
| 110 | Make the USA map cover the whole viewport on web, draw boards as message-board icon pins with recent-message count badges and clustering, open the board panel on pin tap or click, add a one-box Leave a message quick post with More options, and update tests, checks, READMEs, and records, then push (P-069, USA-11) | Buffy / Frontend + Mobile | `components/usa-map/web/rules.ts`, `web/map-view.ts`, `server/*`, `src/*`, `assets/usa-map.css`, `mobile/android/*`, `mobile/ios/*`, `scripts/*`, `tests/usa-map-web.test.ts`, `doc/*`, `README.md`, `git commit`, `git push` | `npm run check` 61/61; Android 15/15 and iOS 16/16 tests; CDP flow passed (full viewport, 7 counted pins, pin click, cluster, quick post); Android pin tap and quick Send verified on the emulator; iOS Simulator screenshots reviewed; Pi check 371/0; records match (P-069, R95, T-056, D-079, 107 CSV rows, steps 1–110, section 48); pushed | Done |
| 111 | Add personal mailboxes at each board tile with paid micro-payment subscriptions, a Mailboxes tab on the panel, and owner-only encrypted text/image/video messages on web, Android, and iOS; update tests, checks, READMEs, and records, push, and rerun the Pi board checks (P-070, USA-12) | Buffy / Frontend + Mobile + QA | `components/usa-map/shared/contract.json`, `web/*`, `server/*`, `src/*`, `assets/usa-map.css`, `mobile/android/*`, `mobile/ios/*`, `scripts/*`, `tests/usa-map-web.test.ts`, `doc/*`, `README.md`, `git commit`, `git push` | `npm run check` 65/65; Android 17/17 and iOS 18/18 tests; CDP flow passed (create/pay, owner decrypt, renew, non-owner locked); Pi check 526/0; records match (P-070, R96, T-057, D-080, 108 CSV rows, steps 1–111, section 49) | Done |
| 112 | Add a switchable payment provider layer with Stripe Checkout as the first real provider, wallet top-ups credited only on verified payment, and Add-funds UI on web, Android, and iOS; update tests, checks, READMEs, and records, push, and rerun the Pi board checks (P-071, USA-13) | Buffy / Backend + Frontend + Mobile + QA | `server/payments/*`, `server/usa-mailboxes.js`, `server/index.js`, `server/render.js`, `src/client/main.js`, `assets/usa-map.css`, `components/usa-map/mobile/android/*`, `components/usa-map/mobile/ios/*`, `scripts/*`, `tests/usa-map-web.test.ts`, `doc/*`, `README.md`, `git commit`, `git push` | `npm run check` 69/69 (26 USA web tests); Android 17/17 and iOS 18/18 tests; CDP flow passed (top-up button, demo credit, zero console errors); Pi check 584/0 locally; Stripe path tested with fake fetch and signed webhooks; records match (P-071, R97, T-058, D-081, 109 CSV rows, steps 1–112, section 50) | Done |
| 113 | Add Circle USDC (Stablecoin Payins) as a real payment provider with a local /pay/circle checkout page, server-side confirmation, verified webhooks, wallet credit once, and a return flow; remove the Sample boards chip section on web, Android, and iOS; update tests/checks/READMEs/records and distribute to Pi boards (P-072, USA-14) | Buffy + Pi boards / Backend + Frontend + Mobile | `server/payments/circle.js`, `server/payments/index.js`, `server/index.js`, `server/render.js`, `src/client/main.js`, `assets/usa-map.css`, Android `UsaMap.kt`, iOS `UsaMapView.swift`, `.env.example`, `tests/usa-map-web.test.ts`, `scripts/*`, `doc/*`, `README.md`, `git commit`, `git push` | `npm run check` 70/70 (27 USA web tests); CDP flow passed with zero sample chips/heading; Circle intents/status/webhooks/checkout HTML tested with fake fetch; Pi check 608/0 locally; live Circle not run (no API key); records match (P-072, R98, T-059, D-082, 110 CSV rows, steps 1–113, section 51) | Done |
| 114 | Run a local end-to-end Circle USDC check with a made-up test key against a mock Circle API, fix the underpaid flag and add an isolated data-folder override, record the result, and distribute to Pi boards (P-073, USA-15) | Buffy + Pi boards / Backend + QA | `scripts/usa-map-circle-local-check.mjs`, `server/index.js`, `doc/*`, `README.md`, `components/usa-map/README.md`, `git commit`, `git push` | `node scripts/usa-map-circle-local-check.mjs` 48/0; `npm run check` 70/70; Pi check 608/0 locally; real Circle sandbox returns 401 for the made-up key, so no real USDC transfer is verified; records match (P-073, R99, T-060, D-083, 111 CSV rows, steps 1–114, section 52) | Done |
