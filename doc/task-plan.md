# Step-by-Step Execution Plan and Board Status

This is the execution plan for Foodienod. It separates what is done in the prototype from what is needed for the real online service. Task IDs match `doc/board-tasks.csv`.

## Board distribution status

**Status: BLOCKED for external distribution. Ready to import.**

What was checked on 2026-12-25:

- Task-board CLIs: `linear`, `trello`, `notion`, `asana`, `clickup`, and `jira` were not installed on this machine.
- `gh` is installed at `/opt/homebrew/bin/gh`. At first `gh` was not logged in. In P-015 the user logged in and the repository `https://github.com/wpoosanguansit/foodienod` was pushed. No task board was named or connected yet, so tasks are still not distributed.
- Rex is online with three terminal sessions: `amber-marsh`, `dusty-reef`, and `Tutor` (this session). They are terminal workspaces, not task boards. Nothing was posted into them, so unrelated work was not changed.
- No task-board tool is exposed in this Freebuff session.

What is ready instead:

- **`doc/board-tasks.csv`** has 44 data rows with columns `id, title, lane, priority, owner_role, estimate, depends_on, acceptance, status, source_prompt`. Import it into GitHub Projects, Linear, Trello, Jira, Asana, ClickUp, or another board that supports CSV. Rows REC-01 to REC-04 come from the P-024 submission spec (`doc/recipe-submission-spec.md`); rows DB-01 to DB-09 come from the P-025 to P-029 database work (`doc/database-guide.md`).
- Lanes used: **Done**, **Blocked**, **Backlog**, **Ready**, **In Progress**, **Review**. Current rows use Done, Blocked, and Backlog.
- To finish R20 and R42, connect or authenticate a board and either import the CSV or paste the rows from this plan. The only missing information is which board(s) and the team/project ID.

## Phases

### Phase 0 — Understand and record (Done)

| Step | Task | Owner role | Output | Status |
| --- | --- | --- | --- | --- |
| 1 | Capture P-001 to P-030 verbatim and extract requirements | Product / documentation | `doc/requirements.md` | Done |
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
| 8 | Write unit tests for every exported helper in `src/logic.js` | QA / engineering | `tests/logic.test.js` (14 tests) | Done |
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

## Board task distribution by role

| Lane | Tasks |
| --- | --- |
| Done (24) | FDN-01, DOM-01, DOM-02, PRF-01, UX-01, UX-02, UX-03, UX-04, UX-05, UX-06, SOC-01, SOC-02, LOC-01, SUB-01, MOB-01, VER-01, VER-02, OPS-02, DB-01, DB-02, DB-03, DB-04, DB-05, DB-06 |
| Blocked (1) | OPS-01 (board import) |
| Backlog (19) | PLT-01, PLT-02, MOD-01, GRA-01, GRA-02, CHEF-01, CHEF-02, OFF-01, MOB-02, QA-01, SEC-01, OPS-03, REC-01, REC-02, REC-03, REC-04, DB-07, DB-08, DB-09 |

Total: 44 data rows in `doc/board-tasks.csv`.

Suggested owners:

- **Tech lead / backend:** PLT-01, PLT-02, OPS-03; API wiring of the browser prototype to the Rust database.
- **Database / distributed systems engineer:** DB-01, DB-02, DB-03, DB-08.
- **Data / recipe lead:** DB-04, DB-07, seed content review, GRA-01, GRA-02.
- **Technical writer / documentation:** DB-06, README and sequential logs.
- **Frontend / design:** UX follow-ups, web and PWA items, accessory states.
- **Mobile lead:** MOB-02.
- **Chef / restaurant product owner:** CHEF-01, CHEF-02, OFF-01.
- **Trust, safety, and legal:** MOD-01, SEC-01, DB-09, image license review.
- **QA / DevOps:** QA-01, DB-05, accessibility and device testing.
- **Formal methods:** PRF-01 follow-up for B-tree invariants and backend rules.

## How to import the CSV

1. Connect or log in to the chosen board tool.
2. Import `doc/board-tasks.csv` with the header row enabled.
3. Map `lane` to the board status field, `owner_role` to an owner/label, and `priority` to priority.
4. Set WIP limits: Backlog unlimited, Ready 6, In Progress 3, Review 3.
5. Move OPS-01 out of Blocked once a board is connected. OPS-02 (GitHub push) is already done.
6. Keep `Done` tasks closed; open new rows for work not listed here.
