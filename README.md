# Foodienod

**Where foodies, chefs, and kitchens meet.** Foodienod is a web and mobile-ready prototype plus a custom Rust graph database for a world food catalog. The browser app turns 2 or more ingredients into a dish and connects foodies, chefs, and local kitchens. The Rust database stores ingredients, dishes, recipes, metadata, and real picture URLs with indexed O(log n) graph operations, WAL persistence, and a three-node quorum-replicated cluster.

![Ingredient studio graph loaded from the Rust database](doc/screenshots/graph-database.jpg)

![Recipe finder searching the Rust database](doc/screenshots/search-database.jpg)

![Selected dishes window with recipe details over the graph](doc/screenshots/graph-selected-details.jpg)

## What is in this version

### Browser app (PWA)

- **Graph-first front page:** the Graph tab is the default view on a white full-page background. It starts with 30 dishes and their 170 ingredients (276 links) from the running Rust database, so the graph stays readable (force layout). From there you can reach all 8,771 dishes through the dish finder and all 1,003 ingredients through the picker and graph. The source note reads “Rust database · 30 dishes and 170 ingredients shown · search all 8,771 dishes and 1,003 ingredients”. If the database is offline it falls back to the built-in sample and says so. Tabs: **Graph**, **Community**, and **Local offers** (`#studio`, `#community`, `#local`).
- **Popular now at display time:** when the graph opens with no picks, the top 3 dishes by current feed likes and chef backs are highlighted in gold and listed under “Popular right now”.
- **Ingredient studio:** click ingredient nodes, pick chips, or add your own. Pick 2 or more ingredients; the graph highlights the best dish that uses every pick (matched across the full database through `/api/match`) and lists what else it needs. Drag any node to move it (its label and edges follow), or drag empty space to pan; arrow keys move a focused node. A floating **+ / − / Fit** pad zooms and resets.
- **Selected dishes window, no popup:** click a dish node, a finder result, a feed card, a highlight, a popular item, or a match result to add or remove it from your selection. The selected dish and its ingredients highlight in place while the rest of the graph dims; the view is not zoomed. Selected dish nodes can be dragged like any other node. The **Selected dishes** window overlays the graph (below it on phones) with each dish’s **Show details** / **Hide details** recipe, **Remove**, and **Clear all**; drag the window by its header (or arrow keys on the focused header) to move it out of the way.
- **Recipe finder on the database:** type a dish name or ingredient; the finder asks the running Rust database (`/api/search`), merges local recipes, and shows up to 6 matches across all 8,771 dishes. Seed and TheMealDB results add the recipe to the Selected dishes window (and to the graph if it is not among the 30 start dishes); Wikidata rows show a clear “no ingredient list / no cooking steps” note.
- **Finder, feed, offers, recipe sharing, chef highlights, installable PWA:** described in `doc/requirements.md` P-003 to P-037. The 30 start dishes, recipes in the Selected dishes window, finder results, and full-database matches come from the database; the Community feed, highlights, local offers, voting, and local recipe submissions still use built-in data and `localStorage`.

### Rust graph database (P-025 to P-034)

- **Custom B-tree in Rust:** `database/src/btree.rs` is written for this project. Point reads, inserts, updates, and deletes are O(log n); ordered adjacency, match, and prefix search are O(log n + k) for k returned rows and never scan the whole catalog.
- **Graph keyspace:** ingredient nodes, dish records, both edge directions, ordered recipe steps, aliases, dish metadata, and prefix-search terms are typed keys in one ordered tree.
- **Persistence:** every write batch is appended to `wal.log` and fsynced, then applied. Snapshots are written to a temp file, fsynced, renamed, and the WAL is truncated. Reload replays snapshot plus complete WAL batches.
- **Three-node replicated cluster:** one leader and two followers, each with its own data directory and full copy. A write commits only after a 2-of-3 quorum. Followers serve reads, forward writes, sync from the leader on start, and get snapshot repair if they fall behind.
- **World catalog snapshot:** **8,771 dishes** and **1,003 ingredients** — 790 TheMealDB meals with full recipes, 7,970 Wikidata dishes with country/description, and 11 seed dishes. **4,873 dishes** and **986 ingredients** carry real picture URLs (TheMealDB and Wikimedia Commons). **7,932** graph links, **5,447** steps, **221,227** search terms.
- **Read-only HTTP API:** each node serves JSON over HTTP (`7104` leader, `7105` and `7106` followers; loopback by default, or bind `0.0.0.0` on a LAN or Raspberry Pi board). `GET /api/graph?limit=30` returns the 30-dish start view (170 ingredients, 276 links; numeric `limit` 1–30, default 16); `?limit=all` returns the full link graph (1,003 ingredients, 801 linked dishes, 7,932 links). `GET /api/ingredients` lists all 1,003 ingredients; `GET /api/match?keys=garlic|onion&limit=8` runs the 2+ match over the full database and returns full dish rows with missing ingredients (`limit` 1–20). `GET /api/search?q=paella&limit=8` searches all 8,771 dishes through the prefix index (`limit` 1–20). `/api/health`, `/api/dish`, and `/api/ingredient` are also available. CORS allows loopback and private LAN HTTP origins (10/8, 172.16/12, 192.168/16, `.local`) only. Writes stay on the TCP CLI/cluster protocol.
- **Security (P-042, DB-10/DB-11):** a node started with `--tls-cert --tls-key --tls-ca --token-file --audit-log` serves TLS on both the TCP port and the HTTP read API, requires the cluster token on every TCP command (reads, writes, forward, replication, snapshot sync), writes an append-only JSON-lines audit log (writes, `auth_failed`, snapshots, rate limits), and limits non-loopback peers to 120 HTTP requests per 10 s (429) and 300 TCP requests per 10 s. The HTTP read API stays read-only public catalog data, so it has TLS + CORS + rate limit but no token. `scripts/pi-deploy.sh` makes the cluster CA (`~/.foodienod/tls`), one node certificate per board, and the token (`~/.foodienod/token`, mode 600); none of these are in the repository.
- **Honest limits:** “every dish on the web” is not a finite list; this is a real snapshot plus a connector and sharding plan. Wikidata rows have no recipe text, so only 801 dishes have graph edges. Pictures are hotlinked source URLs, not copied files. The local cluster runs on one host and has no automatic leader election; the Pi cluster has TLS, token auth, an audit log, and rate limits, but no per-user roles or automatic failover yet.

The full database guide, keyspace, complexity table, operational commands, backup and recovery steps, and scale plan are in [`doc/database-guide.md`](doc/database-guide.md).

## Run the web app with the database graph

Requirements: Node.js 20.19+ for Vite 8 (tested on Node 26), Rust/Cargo for the database, and a modern browser. The web UI is written with Effect 4.2.2 (`effect/ui`), TypeScript, and Vite. Run `npm install` once after a clone. Keep the database cluster running while you use the page.

```bash
# 1. Build and start the local three-node database cluster.
npm run db:build
npm run db:up        # leader 7101, followers 7102/7103; read APIs 7104/7105/7106

# 2. Load the catalog once if this is a fresh data directory.
npm run db:import -- --endpoint 127.0.0.1:7101

# 3. Build the Effect UI and serve it in another terminal.
npm start            # vite build, then preview on http://127.0.0.1:4173/
```

Web UI scripts: `npm run dev` (Vite dev server), `npm run build` (writes `dist/`), `npm run preview` (serves the last build on `127.0.0.1:4173`), `npm start` (build + preview), `npm run check` (`tsc --noEmit` + JS unit tests). The built page is in `dist/` (gitignored); any static file server can serve it because all paths are relative.

The graph should say “Rust database · 30 dishes and 170 ingredients shown · search all 8,771 dishes and 1,003 ingredients”. In this workspace the cluster is left running in the background; `npm run db:down` stops it and keeps the data. If the cluster is stopped, reload and the page shows “Database offline · showing built-in sample”.

**Deployed on Raspberry Pi boards:** the database cluster runs on three Raspberry Pi boards over Tailscale: leader `pi03` (`100.65.202.98`), followers `pi05` (`100.119.254.28`) and `pi10` (`100.68.167.38`). Each board runs the `foodienod-db-node` systemd service (user `infra`, key `~/.ssh/id_ecdsa`). All three nodes hold 8,771 dishes, 1,003 ingredients, 7,932 links and `seq 93` (after the P-042 test write and delete); each HTTPS read API returns the 30-dish start graph and search. The nodes run with TLS (cluster CA + per-node certificates), a token on every TCP command, and an audit log (`~/foodienod/audit.log`). `index.html` lists the three HTTPS Pi APIs in `foodienod-db-api` and `sw.js` is `foodienod-shell-v14`. Serve the built page on the Mac with `npm start` (`http://127.0.0.1:4173/`; to open it from another device, use `python3 -m http.server 4173 --bind 0.0.0.0 --directory dist` or `npx vite preview --host 0.0.0.0 --port 4173 --strictPort`). Reload the page once, and trust the cluster CA once on this Mac: `sudo security add-trusted-cert -d -r trustRoot -k /Library/Keychains/System.keychain ~/.foodienod/tls/ca.crt` (or open `https://<board-ip>:7104/api/health` and accept the warning for that board). The board firewall allows only SSH and Tailscale, so the API URLs are Tailscale IPs; the Mac still serves the page on port 4173.

To rebuild and redeploy:

```bash
npm run db:build:pi
scripts/pi-deploy.sh --identity ~/.ssh/id_ecdsa --tailnet --meta \
  infra@100.65.202.98 infra@100.119.254.28 infra@100.68.167.38
```

The boards run Arch Linux ARM (aarch64) with key-only SSH, passwordless sudo, and an `infra_filter` firewall that drops LAN input except SSH. `--tailnet` uses each target host as the cluster and API address. Other boards: `scripts/pi-deploy.sh --meta pi@192.168.1.11 pi@192.168.1.12 pi@192.168.1.13` (leader + 2 followers) or one board `scripts/pi-deploy.sh pi@raspberrypi.local`. Step list and flags: [`doc/database-guide.md`](doc/database-guide.md) section 6.11.

`npm run db:build:pi` uses `cargo zigbuild` (rustls/ring), so `cargo-zigbuild` and `zig` must be on the PATH. The deploy makes `~/.foodienod/tls` (cluster CA and node certificates) and `~/.foodienod/token` (mode 600, outside the repo) on the first run, reuses them later, and prints the CA trust command. Commands on a secured node need the token and CA, for example `database/target/release/foodienod-db stats --endpoint 100.65.202.98:7101 --token-file ~/.foodienod/token --tls-ca ~/.foodienod/tls/ca.crt` or `curl --cacert ~/.foodienod/tls/ca.crt https://100.65.202.98:7104/api/health`.

The page is a Vite build (`npm run build` → `dist/`); `dist/` is not committed, so run `npm install` and `npm run build` after a clone. If an older cached page is shown, reload once so the service worker moves to `foodienod-shell-v14` (it caches the shell and assets only; the hashed bundle is cached at runtime).

## Run the database

Requirements: Rust and Cargo (tested with 1.100.1), Node 20+ for the catalog script, a POSIX shell. No external database server is used.

```bash
npm run db:test     # 20 Rust unit tests: B-tree, WAL, snapshots, graph queries, HTTP API, TLS/token/audit/rate limit
npm run db:build    # release binary database/target/release/foodienod-db
npm run db:build:pi # static ARM64 binary for Raspberry Pi boards (needs cargo-zigbuild + zig)
npm run db:up       # start leader 127.0.0.1:7101, followers 7102/7103, HTTP APIs 7104-7106
npm run db:import -- --endpoint 127.0.0.1:7101   # load 8,771 dishes through the leader
npm run db:status   # health, counts, seq, and lastBatchId from all nodes
npm run db:down     # stop the cluster; data stays in .data/cluster/
curl 'http://127.0.0.1:7104/api/graph?limit=30'   # 30-dish start view (use ?limit=all for the full link graph)
curl 'http://127.0.0.1:7104/api/ingredients'      # all 1,003 ingredients for the picker
curl 'http://127.0.0.1:7104/api/match?keys=garlic%7Conion&limit=8'   # full-database dish match
curl 'http://127.0.0.1:7104/api/search?q=paella&limit=6'   # database recipe search
# Secured Pi cluster (TLS + token): CA in ~/.foodienod/tls/ca.crt, token in ~/.foodienod/token
curl --cacert ~/.foodienod/tls/ca.crt https://100.65.202.98:7104/api/health                    # security {tls, auth, audit}
database/target/release/foodienod-db stats --endpoint 100.65.202.98:7101 --tls-ca ~/.foodienod/tls/ca.crt --token-file ~/.foodienod/token
ssh infra@100.65.202.98 'tail -20 ~/foodienod/audit.log'                                       # audit log on a board
# Raspberry Pi: npm run db:build:pi builds the ARM64 binary; scripts/pi-deploy.sh deploys to the boards; see database-guide section 6.11
```

Quick queries:

```bash
DB=database/target/release/foodienod-db
$DB match tomato basil --limit 5 --endpoint 127.0.0.1:7102
$DB search "pizza" --limit 5 --endpoint 127.0.0.1:7103
$DB neighbors charred-corn-ragu --kind dish --endpoint 127.0.0.1:7101
$DB metadata wikidata-q152088 --endpoint 127.0.0.1:7101
$DB put-dish examples/dish-example.json --endpoint 127.0.0.1:7101
$DB delete-dish db-example-tomato-basil-pasta --endpoint 127.0.0.1:7101
```

Refresh the open catalog with `npm run catalog:fetch`. It calls TheMealDB and Wikidata and writes `data/catalog/catalog.json`. See `doc/database-guide.md` for backup, restore, manual leader promotion, follower rebuild, security notes, and the plan for more sources and pictures.

## Checks

```bash
npm run check       # tsc --noEmit (Effect UI TypeScript) + 15 node:test unit tests
npm run proof       # Lean 4 model proofs (proofs/Foodienod.lean)
npm run db:test     # 20 Rust unit tests for the custom B-tree, store, HTTP API, and security modules
npm run check:all   # all three above
```

Latest results are recorded in `doc/verification.md`: 15/15 JS tests, Lean exit 0, 20/20 Rust tests, the database cluster run with failure and recovery checks, the database security checks (TLS, token, audit log, rate limits; section 20), the database-backed graph, recipe search, real-mouse graph click, and Selected dishes window browser checks, and the Effect UI port (section 21).

## Project structure

```text
index.html                 page shell, tabs, graph controls pad, Selected dishes window, submit dialog
assets/                    styles.css, sections.css, favicon, icons
src/
  data.js                  re-export point for seed data
  ingredients.js           featured chips + starter pairings
  dishes.js                11 seed recipes with country/origin/story + chef highlights
  community.js             feed seeds + local offers
  logic.js                 pure helpers + graph build/layout + section map + popular ranking
  ui/                      Effect UI app (TypeScript): main.ts, App.ts, model.ts, derive.ts,
                           data.ts, api.ts, view.ts, sections.ts
vite.config.ts             Vite build (base ./, dist/ output, copies assets/manifest/sw.js)
tsconfig.json              TypeScript config for src/ui and vite.config.ts
dist/                      generated build output (gitignored)
database/                  Rust crate `foodienod-db`
  Cargo.toml, Cargo.lock
  src/btree.rs             custom B-tree, ordered scans, comparison counter, tests
  src/store.rs             graph keyspace, matching, search, metadata, WAL, snapshots, tests
  src/server.rs            TCP leader/follower server, quorum writes, sync/repair, token auth, audit hooks
  src/tls.rs               TLS server/client helpers (rustls + ring) for the cluster CA and node certs
  src/audit.rs             append-only JSON-lines audit log
  src/rate.rs              per-IP fixed-window rate limiter (HTTP 120 / 10 s, TCP 300 / 10 s)
  src/http.rs              read-only HTTPS/HTTP JSON API, CORS, rate limit for graph, ingredients, match, search
  src/main.rs              CLI: serve, --http-listen, TLS/token/audit flags, import, snapshot, put/delete, queries
  tests/fixtures/          test-only CA and 127.0.0.1 node cert/key for the Rust TLS tests (never deployed)
scripts/
  fetch-catalog.mjs        TheMealDB + Wikidata + seed snapshot builder
  db-cluster.sh            local 3-node cluster manager
  pi-deploy.sh             one-command deploy to Raspberry Pi boards over SSH
data/catalog/catalog.json  committed open catalog snapshot
examples/dish-example.json safe sample record for put-dish/delete-dish
manifest.webmanifest       PWA metadata
sw.js                      app-shell cache (v14; shell + assets only)
tests/logic.test.js        JS unit tests
proofs/                    Lean 4 proofs and proof-to-code map
doc/                       requirements, thinking log, assumptions, decisions,
                           database-guide, task plan, verification, submission spec, screenshots
```

## Data and storage

**Browser:** all seed people, chefs, kitchens, dishes, stories, and offers are fictional. Browser state uses versioned `localStorage` keys: `foodienod:local-recipes:v1`, `foodienod:local-feed:v1`, `foodienod:feed-support:v1`, `foodienod:saved-offers:v1`.

**Database:** `.data/cluster/node{1,2,3}/` holds `wal.log` and, after a snapshot, `snapshot.json`; logs are in `.data/cluster/logs/`. The catalog combines real open data with fictional seed dishes. Source, license, source URL, and per-source metadata are kept on every record. Missing origin/story fields say “Not stated by source”.

## Limits

- **Not every dish on the web.** The snapshot has 8,771 dishes and 1,003 ingredients. Wikidata has no recipe text for its 7,970 dishes, so they are searchable dish rows but do not join the ingredient graph until a recipe is added. More connectors, dedupe, and sharding are planned (DB-07).
- **Pictures are URLs.** 4,873 dishes and 986 ingredients have real source URLs; not all URLs were checked one by one, images are not copied, and licenses differ per picture. A full audit is DB-09.
- **Local cluster, not production.** Three processes on one machine with three copies and quorum writes; no automatic leader election, multi-zone deployment, or load test yet (DB-08). Keep the ports on loopback. The Pi cluster adds TLS, token auth, an audit log, and rate limits (P-042); the local loopback cluster stays plain for development.
- **Only the graph view and recipe finder are wired to the database.** The Graph tab starts from 30 dishes and 170 ingredients (`/api/graph?limit=30`), the picker lists all 1,003 ingredients (`/api/ingredients`), the selected dishes window and match panel use database dish rows (full-database matching through `/api/match`), and the recipe finder searches all 8,771 dishes (`/api/search`). Dishes without ingredient links (7,970 Wikidata rows) are searchable but not graph nodes; selected searched or matched dishes join the graph on demand. The Community feed, highlights, local offers, voting, and recipe submissions still use the built-in data and `localStorage`; they do not read or write the database yet.
- **Raspberry Pi cluster, not internet hosting.** Task boards track work but cannot host or run the database (P-033). The database now runs on three Raspberry Pi boards (`pi03` leader, `pi05` and `pi10` followers) over Tailscale: the enabled `foodienod-db-node` service on each, 8,771 dishes / 1,003 ingredients / 7,932 links and `seq 93` on every node (OPS-06 and OPS-07 Done, P-041 and P-042). The nodes use TLS with a self-made cluster CA, a token on TCP, an audit log, and rate limits. The page's API list uses the HTTPS Tailscale URLs because the board firewall allows only SSH and Tailscale. Each device that opens the page must trust the cluster CA once (or accept the warning per board). Not checked: page on a phone or another tailnet device; the CA trust command was not run on this Mac (the test browser used Chrome's SPKI allowlist). Internet hosting is Backlog task OPS-05 and the rest of DB-08.
- **No accounts, photo uploads, payments, moderation, or real offer redemption yet.** User pictures and server-backed submissions remain a spec in `doc/recipe-submission-spec.md`.
- **Proof coverage is layered.** Lean 4 covers the pure selection/search/toggle rules; 15 JS tests cover browser helpers; `tsc --noEmit` typechecks the Effect UI; 20 Rust tests and cluster runs cover the database and its security layer; headless browser checks cover the UI. The Rust engine and browser DOM/CSS are not formally proved in Lean (A-014, A-025, A-046).
- **Task boards are not connected.** No task-board service is running; no board CLI is installed; `gh` is logged in but the token lacks `project` scope. The plan and 65-row CSV are ready (UX-12 to UX-15 and OPS-08 added for P-043 and P-044); posting is blocked (OPS-01, OPS-04).

## Documentation

Start at [`doc/README.md`](doc/README.md). The records are sequential:

- [`doc/requirements.md`](doc/requirements.md) — prompts P-001 to P-044, requirements R1–R60, status, and gaps.
- [`doc/thinking-log.md`](doc/thinking-log.md) — design log T-001 to T-029, including why PostgreSQL and CockroachDB were dropped, how the graph moved onto the Rust database, recipe search, the mouse-click fix for graph nodes, the full ingredient graph, the 30-dish start graph with the Selected dishes window, highlight-in-place selection, the movable Selected dishes window, the Raspberry Pi boards answer, the database security work (T-029), the Effect UI port (T-030), and backdrop-click close (T-031).
- [`doc/assumptions.md`](doc/assumptions.md) — explicit assumptions A-001 to A-074.
- [`doc/decisions.md`](doc/decisions.md) — durable decisions D-001 to D-052 and architecture.
- [`doc/database-guide.md`](doc/database-guide.md) — keyspace, complexity, WAL/snapshots, replication, HTTP read API (graph + search), TLS/token/audit/rate-limit security, operation commands, backup/restore, scale plan.
- [`doc/recipe-submission-spec.md`](doc/recipe-submission-spec.md) — future specs for user pictures, recipes, and procedures.
- [`doc/task-plan.md`](doc/task-plan.md) — step-by-step plan, Phase 6 database work, owners, board lanes.
- [`doc/board-tasks.csv`](doc/board-tasks.csv) — import-ready board tasks (65 data rows, including DB-01 to DB-11, UX-06 to UX-15, API-01 to API-05, OPS-04 to OPS-08, SEC-01).
- [`doc/verification.md`](doc/verification.md) — checks, screenshots, cluster failure runs, and unverified items.

The code is on GitHub at https://github.com/wpoosanguansit/foodienod (public, branch `main`).
