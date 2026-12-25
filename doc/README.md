# Foodienod Documentation

This folder is the home for the project records. Read in this order:

1. **`requirements.md`** — every prompt in order (P-001 to P-030), the requirements taken from each, status, and coverage gaps (R1–R46).
2. **`thinking-log.md`** — sequential design notes (T-001 to T-018): options, choices, reasons, and what changed when new prompts arrived. T-017 records the switch from a managed-SQL idea to the custom Rust engine; T-018 covers node dragging.
3. **`assumptions.md`** — explicit assumptions A-001 to A-047, including the O(log n + k) scan bound, cluster limits, picture URL policy, node-position scope, and proof scope.
4. **`decisions.md`** — durable decisions D-001 to D-031, architecture, storage keys, graph rule, and responsive breakpoints.
5. **`database-guide.md`** — the Rust B-tree graph database: keyspace, complexity, WAL/snapshots, three-node quorum cluster, operation commands, backup/restore, promotion, security, scale plan, and the step breakdown (P-025 to P-029).
6. **`recipe-submission-spec.md`** — future specs for how users provide pictures, recipes, and procedures to the database (P-024; spec only, not built).
7. **`task-plan.md`** — step-by-step execution plan, Phase 6 database work, board lanes, task ownership, dependencies, and board-distribution status.
8. **`board-tasks.csv`** — import-ready task rows for a task board (44 data rows, including DB-01 to DB-09 and UX-06).
9. **`verification.md`** — commands run, results seen, screenshots reviewed, cluster failure runs, and what remains unverified.
10. **`screenshots/`** — desktop and mobile full pages, the graph-first front view, the floating graph with its map pad, a selected-ingredient state, the “Show on the graph” result, the recipe dialog, and tab panels.

## Current snapshot

- **Project:** Foodienod, an early web and mobile-ready (PWA) prototype for foodies, chefs, and kitchens, plus a custom Rust graph database for a world food catalog.
- **Browser app:** the Graph tab is the front page on a white full-page background. A sample graph of 11 dishes and 46 ingredients (80 links) floats directly on the page at full viewport width, with a floating map-style + / − / Fit pad. Drag any node to move it; labels and connected edges follow. When the graph opens with no picks, the top 3 dishes by votes at display time are highlighted and listed under “Popular right now”. Pick 2 or more ingredients on the graph, from chips, or by custom input; the graph highlights the dish that uses every pick. Click a dish or a search result to see the recipe, steps, and “Show on the graph”. Other tabs: Community and Local offers. The page still uses seed data and `localStorage`.
- **Rust database:** custom B-tree (`database/src/btree.rs`), graph keyspace, WAL + snapshots, and a TCP leader/follower cluster with quorum 2 of 3. Snapshot holds **8,771 dishes** (790 TheMealDB, 7,970 Wikidata, 11 seed), **1,003 ingredients**, **7,932 links**, **5,447 steps**, and **221,227 search terms**. **4,873 dishes** and **986 ingredients** have real picture URLs.
- **Run web:** `npm start`, then open `http://127.0.0.1:4173/`.
- **Run database:** `npm run db:build`, `npm run db:up`, `npm run db:import -- --endpoint 127.0.0.1:7101`, `npm run db:status`, `npm run db:down`. Full commands in `database-guide.md`.
- **Checks:** `npm run check` (14 JS unit tests), `npm run proof` (Lean exit 0), `npm run db:test` (11 Rust tests), or `npm run check:all`.
- **Status of P-011 / P-026 (boards):** plan and CSV done (44 rows); distribution blocked because no task board is connected. See `task-plan.md` and section 8 of `verification.md`.
- **Status of P-012 (GitHub push):** done and kept current; public repo https://github.com/wpoosanguansit/foodienod; `main` pushed and tracks `origin/main`.
- **Status of P-024 (pictures and database submission):** spec written in `recipe-submission-spec.md`; upload pipeline and moderation API are not built. The Rust database stores catalog metadata and picture URLs and is not yet wired to the browser submission form.
- **Known limits:** “every dish on the web” is not exhaustive or claimed; Wikidata rows lack recipe text; image URLs are hotlinked and not all verified; the three-node cluster runs on one host, fixed leader, loopback only, no TLS/auth or auto-failover; Rust engine is tested, not Lean-proved.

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
