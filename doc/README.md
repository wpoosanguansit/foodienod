# Foodienod Documentation

This folder is the home for the project records. Read in this order:

1. **`requirements.md`** — every prompt in order (P-001 to P-036), the requirements taken from each, status, and coverage gaps (R1–R52).
2. **`thinking-log.md`** — sequential design notes (T-001 to T-023): options, choices, reasons, and what changed when new prompts arrived. T-017 records the switch from a managed-SQL idea to the custom Rust engine; T-018 covers node dragging; T-019 covers the database-backed graph; T-020 covers boards and hosting; T-021 covers database-backed recipe search; T-022 covers the mouse-click fix for graph nodes; T-023 covers the full ingredient graph and picker.
3. **`assumptions.md`** — explicit assumptions A-001 to A-057, including the O(log n + k) scan bound, cluster limits, graph slice and full graph, HTTP read API, picture URL policy, node-position scope, search scope, pointer capture, dense layout, and proof scope.
4. **`decisions.md`** — durable decisions D-001 to D-039, architecture, storage keys, graph rule, HTTP search, graph pointer handling, full graph data and layout, and responsive breakpoints.
5. **`database-guide.md`** — the Rust B-tree graph database: keyspace, complexity, WAL/snapshots, three-node quorum cluster, HTTP read API (graph + search), operation commands, backup/restore, promotion, security, scale plan, and the step breakdown (P-025 to P-036).
6. **`recipe-submission-spec.md`** — future specs for how users provide pictures, recipes, and procedures to the database (P-024; spec only, not built).
7. **`task-plan.md`** — step-by-step execution plan, Phase 6 database work, Phase 7 database graph, search, and full-graph wiring plus the mouse-click fix, board lanes, task ownership, dependencies, and board-distribution status.
8. **`board-tasks.csv`** — import-ready task rows for a task board (53 data rows, including DB-01 to DB-09, UX-06, UX-07, UX-08, API-01 to API-05, OPS-04, and OPS-05).
9. **`verification.md`** — commands run, results seen, screenshots reviewed, cluster failure runs, database graph and search browser checks, real-mouse graph click check, full ingredient graph check, and what remains unverified.
10. **`screenshots/`** — desktop and mobile full pages, the graph-first front view, the floating graph with its map pad, a selected-ingredient state, the “Show on the graph” result, the recipe dialog, and tab panels.

## Current snapshot

- **Project:** Foodienod, an early web and mobile-ready (PWA) prototype for foodies, chefs, and kitchens, plus a custom Rust graph database for a world food catalog.
- **Browser app:** the Graph tab is the front page on a white full-page background. It loads the full link graph from the Rust database read API: all 1,003 ingredients, all 801 dishes that have recipes, and 7,932 links (dense layout, zoom up to 6×; catalog total 8,771 dishes). The chip picker lists all 1,003 ingredients in a scroll box with a filter input, plus selected picks first. If the database is offline it falls back to the built-in sample and says so. Drag any node to move it; labels and connected edges follow. When the graph opens with no picks, the top 3 dishes by votes at display time are highlighted and listed under “Popular right now”. Pick 2 or more ingredients on the graph, from chips, or by custom input; the graph highlights the dish that uses every pick, and the match panel shows what else the dish needs. The recipe finder searches all 8,771 database dishes plus local recipes via `/api/search`, shows up to 6 results, opens seed/TheMealDB recipes or Wikidata rows with no-recipe notes, and “Show on the graph” adds a found recipe to the graph. Other tabs: Community and Local offers, still using seed data and `localStorage`.
- **Rust database:** custom B-tree (`database/src/btree.rs`), graph keyspace, WAL + snapshots, and a TCP leader/follower cluster with quorum 2 of 3. Snapshot holds **8,771 dishes** (790 TheMealDB, 7,970 Wikidata, 11 seed), **1,003 ingredients**, **7,932 links**, **5,447 steps**, and **221,227 search terms**. **4,873 dishes** and **986 ingredients** have real picture URLs.
- **Run web + database:** `npm run db:up` (keep running; read APIs 7104–7106), load catalog once with `npm run db:import -- --endpoint 127.0.0.1:7101`, then `npm start` and open `http://127.0.0.1:4173/`. Full commands in `database-guide.md`.
- **Checks:** `npm run check` (15 JS unit tests), `npm run proof` (Lean exit 0), `npm run db:test` (16 Rust tests), or `npm run check:all`.
- **Status of P-011 / P-026 / P-032 (boards):** plan and CSV done (53 rows); no board service is running or connected, and `gh` lacks `project` scope, so posting is blocked (OPS-01, OPS-04). A task board cannot host or run the database (P-033); remote hosting is OPS-05 Backlog. See `task-plan.md` and sections 8, 10, 11, 12, and 13 of `verification.md`.
- **Status of P-012 (GitHub push):** done and kept current; public repo https://github.com/wpoosanguansit/foodienod; `main` pushed and tracks `origin/main`.
- **Status of P-024 (pictures and database submission):** spec written in `recipe-submission-spec.md`; upload pipeline and moderation API are not built. The Rust database stores catalog metadata and picture URLs and now feeds the graph view and recipe finder, but the browser submission form is still local.
- **Known limits:** “every dish on the web” is not exhaustive or claimed; Wikidata rows lack recipe text and stay out of the link graph (no ingredient edges); image URLs are hotlinked and not all verified; only the graph view and recipe finder read the database; the three-node cluster runs on one host, fixed leader, loopback only, no TLS/auth or auto-failover; Rust engine is tested, not Lean-proved.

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
