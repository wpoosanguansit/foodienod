# Foodienod Documentation

This folder is the home for the project records. Read in this order:

1. **`requirements.md`** — every prompt in order (P-001 to P-044), the requirements taken from each, status, and coverage gaps (R1–R60).
2. **`thinking-log.md`** — sequential design notes (T-001 to T-023): options, choices, reasons, and what changed when new prompts arrived. T-017 records the switch from a managed-SQL idea to the custom Rust engine; T-018 covers node dragging; T-019 covers the database-backed graph; T-020 covers boards and hosting; T-021 covers database-backed recipe search; T-022 covers the mouse-click fix for graph nodes; T-023 covers the full ingredient graph and picker; T-024 covers the 30-dish start graph, Selected dishes window, and dish zoom (zoom later replaced by highlight in T-025); T-025 covers highlight-in-place selection and movable selected dishes; T-026 covers the Raspberry Pi boards answer and LAN CORS; T-027 covers the movable Selected dishes window; T-028 covers the ARM64 binary and Pi deploy; T-029 covers database security (TLS, token, audit log, rate limits); T-030 covers the Effect UI port; T-031 covers backdrop-click close.
3. **`assumptions.md`** — explicit assumptions A-001 to A-074, including the O(log n + k) scan bound, cluster limits, graph slice and full graph, HTTP read API, picture URL policy, node-position scope, search scope, pointer capture, dense layout, start graph, selection window, remote match, highlight, Pi boards, LAN origins, cluster CA and token locations, CA trust, read-only API without token, rate limits, Effect UI package and build scope, and proof scope.
4. **`decisions.md`** — durable decisions D-001 to D-052, architecture, storage keys, graph rule, HTTP search, graph pointer handling, full graph data and layout, start graph, selection window and dish zoom, highlight-in-place, movable Selected dishes window, Raspberry Pi path, responsive breakpoints, database security (TLS, token, audit, rate limits, CA trust), the Effect UI port, Vite build, P-043 distribution, and dialog backdrop close.
5. **`database-guide.md`** — the Rust B-tree graph database: keyspace, complexity, WAL/snapshots, three-node quorum cluster, HTTP read API (graph + search), operation commands, TLS/token/audit/rate-limit security (section 7), backup/restore, promotion, scale plan, and the step breakdown (P-025 to P-042).
6. **`recipe-submission-spec.md`** — future specs for how users provide pictures, recipes, and procedures to the database (P-024; spec only, not built).
7. **`task-plan.md`** — step-by-step execution plan, Phase 6 database work, Phase 7 database graph, search, and full-graph wiring plus the mouse-click fix, board lanes, task ownership, dependencies, and board-distribution status.
8. **`board-tasks.csv`** — import-ready task rows for a task board (65 data rows, including DB-01 to DB-11, UX-06 to UX-15, API-01 to API-05, OPS-04 to OPS-08, SEC-01).
9. **`verification.md`** — commands run, results seen, screenshots reviewed, cluster failure runs, database graph and search browser checks, real-mouse graph click check, full ingredient graph check, the Selected dishes window check, highlight-in-place and movable selected dish check, movable Selected dishes window check, Pi boards / LAN CORS check, and what remains unverified.
10. **`screenshots/`** — desktop and mobile full pages, the graph-first front view, the floating graph with its map pad, a selected-ingredient state, the Selected dishes window with details, highlight-in-place selection, and the moved window, and tab panels.

## Current snapshot

- **Project:** Foodienod, an early web and mobile-ready (PWA) prototype for foodies, chefs, and kitchens, plus a custom Rust graph database for a world food catalog.
- **Browser app:** built with Effect 4.2.2 (`effect/ui`) + Vite + TypeScript (`src/ui/*`, `npm start` builds and serves `dist/` on `127.0.0.1:4173`). The Graph tab is the front page on a white full-page background. It starts with 30 dishes and 170 ingredients (276 links) from the Rust database read API, in a readable force layout. All 8,771 dishes are reachable through the dish finder (`/api/search`) and all 1,003 ingredients through the picker (`/api/ingredients`) and graph; selecting a searched or matched dish adds it to the graph. There is no recipe popup: selecting any dish (graph node, finder result, feed card, highlight, popular item, match result) adds it to the Selected dishes window, which overlays the graph on wide screens and sits below it on phones; Show details / Hide details opens the recipe inside it; drag the window by its header to move it. Selecting a dish highlights it and its ingredients in place while the rest of the graph dims; the view is not zoomed. Drag any node to move it (selected dishes too); labels and connected edges follow. When the graph opens with no picks, the top 3 dishes by votes at display time are highlighted and listed under “Popular right now”. Pick 2 or more ingredients on the graph, from chips, or by custom input; matching runs across the full database via `/api/match`, and the match panel shows what else the dish needs. If the database is offline the page falls back to the built-in sample and says so. Other tabs: Community and Local offers, still using seed data and `localStorage`.
- **Rust database:** custom B-tree (`database/src/btree.rs`), graph keyspace, WAL + snapshots, and a TCP leader/follower cluster with quorum 2 of 3. Snapshot holds **8,771 dishes** (790 TheMealDB, 7,970 Wikidata, 11 seed), **1,003 ingredients**, **7,932 links**, **5,447 steps**, and **221,227 search terms**. **4,873 dishes** and **986 ingredients** have real picture URLs.
- **Run web + database:** `npm run db:up` (keep running; read APIs 7104–7106), load catalog once with `npm run db:import -- --endpoint 127.0.0.1:7101`, then `npm start` and open `http://127.0.0.1:4173/`. Full commands in `database-guide.md`.
- **Checks:** `npm run check` (`tsc --noEmit` + 15 JS unit tests), `npm run proof` (Lean exit 0), `npm run db:test` (20 Rust tests; includes LAN origin and TLS/token/audit/rate-limit checks), or `npm run check:all`. `npm run build` must pass for the page.
- **Status of P-011 / P-026 / P-032 / P-043 (boards):** plan and CSV done (64 rows); no board service is running or connected, and `gh` lacks `project` scope, so posting is blocked (OPS-01, OPS-04). A task board cannot host or run the database (P-033); remote hosting is OPS-05 Backlog. See `task-plan.md` and sections 8–21 of `verification.md`. Raspberry Pi boards run the database cluster (OPS-06 and OPS-07 Done): three boards over Tailscale with TLS, token auth, audit log, and rate limits; page meta uses the HTTPS board URLs; steps are in `database-guide.md` section 6.11.
- **Status of P-012 (GitHub push):** done and kept current; public repo https://github.com/wpoosanguansit/foodienod; `main` pushed and tracks `origin/main`.
- **Status of P-024 (pictures and database submission):** spec written in `recipe-submission-spec.md`; upload pipeline and moderation API are not built. The Rust database stores catalog metadata and picture URLs and now feeds the graph view and recipe finder, but the browser submission form is still local.
- **Known limits:** “every dish on the web” is not exhaustive or claimed; Wikidata rows lack recipe text and stay out of the link graph (no ingredient edges); image URLs are hotlinked and not all verified; only the graph view and recipe finder read the database; the local cluster is loopback with a fixed leader and no TLS/auth, while the Pi cluster has TLS, token auth, audit log, and rate limits but no per-user roles or auto-failover; Rust engine is tested, not Lean-proved.

## Documentation conventions

- **Prompts and requirements:** `P-001`, `P-002`, … in prompt order. Requirements are `R1`, `R2`, … in the order they were extracted. Append new prompts at the end of `requirements.md`; never edit an earlier prompt quote.
- **Thinking log:** `T-001`, `T-002`, … in order. Add a new entry when a new prompt changes or extends the plan. It records options, choice, and reasons; it is a design log, not a private chain-of-thought transcript.
- **Assumptions:** `A-001`, `A-002`, …. When an assumption changes, add a new numbered entry or log the supersession in the thinking log.
- **Decisions:** `D-001`, `D-002`, ….
- **Breakdown and distribution:** every substantial request gets numbered steps, owner roles, outputs, and board rows. Phase 6 and DB-01–DB-09 are the database example.
- **Verification:** link each check result to the requirement or decision it supports.

### Checklist for the next prompt

1. Append the exact prompt to `requirements.md` as the next `P-xxx`.
2. Add new requirements `Rxx` with status and acceptance criteria.
3. Add a `T-xxx` entry to `thinking-log.md` if the plan or scope changes.
4. Add or update assumptions and decisions.
5. Break the work into numbered steps, assign owner roles, and add board rows to `task-plan.md` and `board-tasks.csv`.
6. Implement the smallest change that satisfies the prompt.
7. Run the checks the change needs (`npm run check`, `npm run proof`, `npm run db:test`; browser smoke if UI changed; cluster run if replication changed).
8. Update `verification.md` with what you saw and what you could not check.
9. Commit, and push to GitHub (`git push`; `origin` is configured).
