# Foodienod Database Guide — Rust B-tree Graph Store and Replicated Cluster

- **Status:** Built and verified on 2026-12-25 (P-025 to P-029); browser graph read API added in P-031; recipe search API added in P-034.
- **Code:** `database/` (Rust crate `foodienod-db`), `scripts/fetch-catalog.mjs`, `scripts/db-cluster.sh`.
- **Catalog:** `data/catalog/catalog.json`.
- **Related records:** requirements R37–R45, R47, R50 and R52, assumptions A-037–A-045 and A-048–A-057, decisions D-025–D-030 and D-032–D-039, thinking log T-017, T-019, T-021 and T-023, tasks DB-01 to DB-09, API-01 to API-05 and UX-08 in `doc/board-tasks.csv`.

This guide explains the data structure, the on-disk format, the cluster model, the real data snapshot, and every command needed to run the database.

> **Scope note.** “Every meal and dish ever created on the web” is not a finite list that can be fully collected. There is no complete public index of every recipe page, many pages are private or blocked, and text and pictures carry different licenses. This build takes a large real snapshot (8,771 dishes, 1,003 ingredients) and adds a connector and scale plan for growing it. It does not claim to be exhaustive. See section 8.

---

## 1. What is in the snapshot

Snapshot fetched on 2026-12-25 by `npm run catalog:fetch`. Source file: `data/catalog/catalog.json` (about 14 MB).

| Measure | Count | Notes |
| --- | --- | --- |
| Dishes | **8,771** | 790 TheMealDB meals, 7,970 Wikidata dishes, 11 Foodienod seed dishes |
| Dishes with real pictures | **4,873** | 790 TheMealDB meal pictures plus 4,083 Wikimedia Commons pictures via Wikidata |
| Dishes with an ingredient list and graph links | **801** | 790 TheMealDB meals + 11 seed dishes |
| Ingredient catalog rows | **1,003** | Normalized keys; 992 TheMealDB list rows + seed/dishes extras |
| Ingredients with real pictures | **986** | TheMealDB ingredient image URLs |
| Recipe ingredient links | **7,932** | Each link has both an ingredient → dish and a dish → ingredient edge |
| Recipe steps | **5,447** | Free-text instruction lines |
| Search index terms | **221,227** | `term → dish` rows in the ordered index |
| Spelling aliases | **1,024** | Alias → canonical ingredient key |

**What is complete and what is missing**

- **TheMealDB** gives a full recipe: name, area, category, tags, ingredients with measures, steps, picture, source URL, and YouTube link. Country/story/origin are uneven in the source; where they are missing, the catalog says “Not stated by source” instead of inventing them.
- **Wikidata** gives dish identity (QID), English label, country, a short description, and a Commons picture when one exists. It does **not** give an ingredient list or steps. These 7,970 dish rows are searchable and have metadata and pictures, but they are not connected to the ingredient graph until a recipe is added. This is why 8,771 dishes exist but only 801 have graph edges.
- **Seed dishes** are fictional demo content and keep their existing origin/story text.
- Pictures are stored as **source URLs** in the catalog and database. Files are not copied into the repository. Before commercial use, review each source's terms and image license.

Attribution for the fetched data: `Recipe data and imagery: TheMealDB (https://themealdb.com/)`; dish identity and pictures also from Wikidata (`https://www.wikidata.org/`) and Wikimedia Commons. TheMealDB's free key `1` is for development and educational use; check its terms before a public release.

---

## 2. Quick start

Requirements: Rust and Cargo (tested with Rust 1.100.1), Node 20+ for the catalog script, a POSIX shell. No external database server is needed.

```bash
# 1. Build the Rust database binary and run its unit tests.
npm run db:build
npm run db:test

# 2. Start three persistent nodes: one leader and two followers.
npm run db:up

# 3. Load the catalog through the leader. Every batch is replicated.
npm run db:import -- --endpoint 127.0.0.1:7101

# 4. Check all three copies.
npm run db:status

# 5. Check the read API that feeds the graph.
curl 'http://127.0.0.1:7104/api/graph?limit=16'

# 6. Stop the cluster. Data stays on disk.
npm run db:down
```

The three nodes listen only on loopback: `127.0.0.1:7101` (leader), `127.0.0.1:7102` and `127.0.0.1:7103` (followers). Each also serves a read-only HTTP API on `127.0.0.1:7104`, `7105`, and `7106`. Data lives in `.data/cluster/node1`, `node2`, and `node3`. Each directory holds `wal.log` and, after the first snapshot, `snapshot.json`. A fresh node can recover from the WAL alone.

If the shell that runs `npm run db:up` closes child processes, start it as a kept-alive background job. Do not run `db:down` while an import is running.

---

## 3. Data structure

### 3.1 Custom B-tree

`database/src/btree.rs` is a B-tree written for this project. It uses string keys and string values, minimum degree 8 by default, and at most 15 keys per node. Every node except the root keeps at least 7 keys after a delete. Split, borrow, and merge use the standard B-tree rules.

- **Point operations** (`get`, insert, remove) follow one root-to-leaf path: **O(log n)**.
- **Ordered range and prefix scans** find the first key in O(log n), then walk k adjacent keys: **O(log n + k)**.
- The test `tree_stays_shallow_and_comparisons_are_logarithmic` inserts 20,000 keys in a degree-8 tree, asserts height ≤ 6, and asserts every sampled lookup uses at most four comparisons per level.
- The tree is an in-memory index. Persistence comes from the WAL and snapshot layer in `database/src/store.rs`; a production shard uses one process and one tree per shard (section 8).

The `B-tree` is not a generic key-value cache. Graph edges, recipe lines, step order, ingredient aliases, and search terms are all keys in this one ordered tree.

### 3.2 Keyspace layout

Keys are strings joined with the ASCII unit separator `\x1f` (shown as `|` below for readability).

| Key pattern | Value | Why it exists |
| --- | --- | --- |
| `I|ingredient_key` | Ingredient JSON (`key`, `name`, `description`, `type`, `imageUrl`, `source`, `aliases`) | Ingredient node |
| `A|alias_key` | Canonical ingredient key | Spelling lookup and plurals |
| `D|dish_id` | Full Dish JSON including story, country, origin, picture, tags, metadata | Dish node and document row |
| `M|dish_id` | Metadata JSON (same object as `dish.metadata`) | Separate metadata lookup |
| `E|i|ingredient_key|dish_id` | Dish summary (`id`, `name`, `country`, `cuisine`, `emoji`) | Forward adjacency: ingredient → dishes using it |
| `E|d|dish_id|position|ingredient_key` | Ingredient line (`key`, `label`, `amount`) | Reverse adjacency: a dish's ingredients in recipe order |
| `S|dish_id|position` | Step text | Ordered procedure index |
| `T|term|dish_id` | Weight (1, 3, 4, or 8) | Prefix search index |
| `R|source|dish_id` | Dish id | Dishes by source (`seed`, `themealdb`, `user`) for the graph view without scanning all dishes |

`E|i|...` and `E|d|...` are two indexes of the same graph edge. That doubles edge storage but makes both directions an ordered range scan. `R|...` is a small source index; `GET /api/graph` uses it to pick 11 seeds and 5 TheMealDB recipes in O(log n + k) instead of scanning 8,771 dish rows. A dish's picture is in `D` as `imageUrl`; an ingredient's picture is in `I` as `imageUrl`.

### 3.3 Dish and metadata fields

Every dish row stores: `id`, `slug`, `name`, `cuisine`, `meal`, `category`, `emoji`, `country`, `origin`, `description`, `story`, `ingredients` (name, label, amount), `steps`, `tags`, `time`, `difficulty`, `servings`, `imageUrl`, `source`, `sourceId`, `sourceUrl`, `license`, and `metadata`.

Each source adds its own `metadata` object. Examples:

- TheMealDB: `idMeal`, `area`, `countryField`, `category`, `tags`, `youtube`, `image`, `externalSource`, `dateModified`, `creativeCommonsConfirmed`, `imageSource`, `alternateName`, `apiRecordUrl`.
- Wikidata: `qid`, `wikidataUrl`, `description`, `country`, `image`, `imageSource`, note about missing recipe text.
- Seed dishes: `tip`, `chef`, `theme`, `emoji`, `fictionalDemo`.

### 3.4 Ingredient matching

Ingredient keys use the same normalization as the browser: lowercase, punctuation removed, simple plurals folded, and a few aliases (`tomatoes → tomato`, `chilies → chilli`, `noodles → ramen`, `miso paste → miso`). A pick must resolve to a canonical key through `A|...` or fall back to its normalized form.

`match_dishes(keys, limit)`:

1. Normalize and resolve at least 2 distinct keys. Fewer than 2 returns an empty list.
2. Verify each key exists as an ingredient key; otherwise return empty.
3. Range-scan `E|i|key|` for each key. The scan returns all dishes using that ingredient, already sorted by dish id.
4. Intersect the sets smallest-first; each result uses every pick. If any set is empty, return empty.
5. For each candidate, range-scan `E|d|dish|` to count total ingredients and compute missing count, then point-read `D|dish`.
6. Sort by missing count, then name, then id; limit the output.

### 3.5 Prefix search

`search(query, limit)` splits the query into normalized tokens. For each token it range-scans `T|token` up to the next prefix, collecting `dish_id → best weight`. A dish must appear for every token. Scores add the best weight per token (name 8; tags, country, cuisine, origin, ingredient labels 4; meal/category 3; description/story 1). Results sort by score, then name, then id.

### 3.6 Complexity table

`n` is the number of keys in one node's tree; `k` is the number of returned rows; `d` is an ingredient's degree or a dish's ingredient count; `t` is the number of query tokens.

| Operation | Time | Space | Notes |
| --- | --- | --- | --- |
| `get_ingredient`, `get_dish`, `get_metadata` | **O(log n)** | O(1) extra | One or two B-tree point reads and one JSON parse |
| Insert / update / delete a key | **O(log n)** | O(1) amortized | B-tree split/merge; plan and WAL add O(changed keys) |
| Put one dish with `r` ingredients and `s` steps | **O((r + s + terms) log n)** | O(r + s + terms) | Each index row is one ordered insert/delete |
| Dish ingredients in recipe order (`neighbors --kind dish`) | **O(log n + d)** | O(d) | Range scan on `E|d|...` |
| Dishes using one ingredient (`neighbors`) | **O(log n + k)** | O(k) | Range scan on `E|i|...`; summary is in the edge value |
| Match 2+ ingredients | **O(p · log n + Σ degree + c · log n + m)** | O(Σ degree + m) | `p` picks, `c` candidates, `m` matches. Each adjacency and candidate check is an index range or point read; there is no full-table scan. |
| Prefix search | **O(t · log n + Σ matching terms + m log n)** | O(matches) | Each token is one range scan; top candidates are point-read |
| Dishes by source (`R|source|...`) | **O(log n + k)** | O(k) | Range scan on `R|...`; used by `/api/graph` to pick seed and TheMealDB dishes |
| HTTP graph slice (`/api/graph?limit=16`) | **O(log n + k + d)** | O(k + d) | 16 dishes, each dish's `E d` ingredient lines, ingredient point reads; no full-catalog scan. Health adds `stats` O(n). |
| HTTP search (`/api/search?q=&limit=8`) | **O(t · log n + Σ matching terms + k log n)** | O(k) | Prefix index scans for each token, then one point read per result dish (at most k); no full-catalog scan. |
| Full graph export / `stats` | **O(n)** | O(n) | Deliberate bulk operation for counts and snapshots |

**On “every operation O(log n)”:** point operations are O(log n). Any operation that returns k rows cannot be faster than O(k) because it must write k answers. The honest bound is **O(log n + k)** for scans and searches, and the matching bound is output-sensitive. No query in this database scans all dishes or all ingredients. The only O(n) operations are explicit bulk export, snapshot, and `stats`.

---

## 4. Persistence and crash recovery

Each node writes to two files in its data directory:

1. **`wal.log`** — one JSON line per committed batch: `{"seq": 89, "id": "89-…", "ops": [{"Put": {"key": "...", "value": "..."}}, {"Delete": {"key": "..."}}]}`. Every batch is appended and `fsync`ed before it is applied to the B-tree.
2. **`snapshot.json`** — `{"seq": 89, "last_batch_id": "…", "entries": [[key, value], …]}`. It is written to `snapshot.json.tmp`, fsynced, renamed over the old snapshot, and the directory is fsynced. After a successful snapshot, the WAL is truncated and the WAL file is reopened.

A snapshot is written after every `--snapshot-every` batches (default 1000) and on `snapshot_to_disk`. A crash after the WAL append and before the tree update replays cleanly because the WAL is the source of truth. A crash during snapshot writing leaves the old snapshot and WAL intact. A partial trailing WAL line is ignored and truncated on open. A WAL gap stops startup with an explicit error instead of silently skipping writes.

**Recovery procedure:** restart the node with the same `--data-dir`. No manual step is needed. If the WAL is damaged, do not delete it; restore the data directory from a backup or resync a follower from the leader.

---

## 5. Replication, redundancy, and failure model

### 5.1 Three-node cluster

`scripts/db-cluster.sh` starts:

| Node | Role | TCP listen | HTTP read API | Data directory | Notes |
| --- | --- | --- | --- | --- | --- |
| node1 | leader | 127.0.0.1:7101 | 127.0.0.1:7104 | `.data/cluster/node1` | Plans writes, sends batches to both followers, commits after quorum |
| node2 | follower | 127.0.0.1:7102 | 127.0.0.1:7105 | `.data/cluster/node2` | Full copy; serves reads; forwards writes to the leader; syncs from leader on start |
| node3 | follower | 127.0.0.1:7103 | 127.0.0.1:7106 | `.data/cluster/node3` | Same as node2 |

Cluster size 3, write quorum **2 of 3**. A write is committed on the leader only after at least one follower acknowledges it; normally both followers acknowledge.

**Write flow:**

1. A write request reaches the leader (directly or forwarded by a follower).
2. The leader takes its write lock, reads current state, and builds a list of `Put`/`Delete` operations without changing the tree.
3. The leader creates batch `seq = current + 1` with a unique batch id and sends `_append` to every follower.
4. A follower at `seq − 1` fsyncs the batch to its WAL, applies it, fsyncs any due snapshot, and replies `acked`.
5. If the leader gets the required follower acknowledgements, it appends and fsyncs the batch locally, applies it, and replies with `replicas` and any follower errors.
6. If a follower is behind (`gap`) or holds a conflicting uncommitted batch at the same sequence (`seq conflict`), the leader installs its full snapshot on that follower and retries the batch.
7. If quorum is not reached, the leader does **not** commit and returns an error. A later successful write repairs any follower that had accepted the uncommitted batch.

**Reads** go to any node and read that node's local copy. A follower serves reads while the leader is down.

### 5.2 Tested failure behaviour

Run on 2026-12-25 against the full 8,771-dish catalog; see `doc/verification.md` for raw output.

| Scenario | Result seen |
| --- | --- |
| All 3 nodes up, write | `replicas: 3`, both followers acknowledge, `seq` and `lastBatchId` equal on all nodes |
| node3 down, write | Succeeds with `replicas: 2`; node3 error recorded; node2 and leader have the new dish |
| node3 restarted | Pulls snapshot from leader, catches up, serves the missing dish and later writes |
| node2 and node3 down, write | Fails with “quorum not reached: need 1 follower ack(s), got 0”; leader does not contain the dish |
| Both followers restarted after failed write | Sync from leader; neither has the failed dish |
| Leader down, read on follower | Recipe read succeeds from node2 |
| Leader down, write through follower | Fails with “forward to leader failed”; no write is committed |
| Leader restarted | Returns to service; all three nodes show the same counts, `seq 92`, and the same `lastBatchId` |

After the P-031 index work, the test cluster was rebuilt cleanly and the catalog was imported again at `seq 89`. A put through the leader and delete through a follower returned `replicas: 3` and left all three nodes at `seq 91` with the same `lastBatchId`; removing a missing key returns `not found` without changing the tree. See `doc/verification.md` section 10.

### 5.3 What is guaranteed and what is not

**Guaranteed in this build**

- Three full copies on disk when all nodes are healthy.
- A majority write rule: one follower plus the leader is enough to commit and survive one node failure.
- A failed quorum write is not committed on the leader and is not visible after followers recover.
- Reads work while the leader is down; a restarted follower catches up from the leader.

**Not built (production gaps)**

- **No automatic leader election.** The leader is fixed by configuration. Promote manually as in section 7.8.
- **All three nodes are on one machine.** This protects against one process or data-directory failure, not a host, disk, or site failure. Production needs three or more failure domains (zones or hosts).
- **TLS and token auth are optional build-in flags.** A node started with `--tls-cert --tls-key --tls-ca --token-file --audit-log` (as `scripts/pi-deploy.sh` does) serves TLS on both ports, requires the token on every TCP command, writes an audit log, and rate-limits peers (section 7). The local loopback cluster script starts without them for development; do not expose plain ports 7101–7103 to the internet.
- **Follower reads are local reads.** A restarted follower may be briefly behind until its startup sync finishes.
- **Memory-resident tree.** The B-tree lives in process memory and is 29 MB of snapshot for 8,771 dishes. Very large shards need more RAM or a disk-backed B-tree (section 8).
- **No automated backups.** Use the manual backup steps in section 7.7.

---

## 6. Operations

All commands use `database/target/release/foodienod-db` after `npm run db:build`. Add `--endpoint 127.0.0.1:7101` to target the leader, `7102` or `7103` to read from a follower, or omit it (default is the leader).

### 6.1 Refresh the open catalog

```bash
npm run catalog:fetch
```

This calls TheMealDB's official endpoints (ingredient list plus 26 letter searches) and the Wikidata SPARQL endpoint. It writes `data/catalog/catalog.json`. The script deduplicates by source id, normalizes ingredient keys, fills picture URLs, and merges the 11 seed dishes. A failed source reports an error and exits non-zero. Re-running replaces the snapshot file; it does not change a running database until you import again.

### 6.2 Start, inspect, stop

```bash
npm run db:up        # build if needed, start leader and two followers with HTTP read APIs
npm run db:status    # health, counts, seq, lastBatchId from all three nodes
npm run db:logs      # last 20 log lines per node
npm run db:down      # stop all nodes; data stays
curl 'http://127.0.0.1:7104/api/graph?limit=16'   # read-side graph payload
```

In a non-interactive environment, run `npm run db:up` as a long-lived background job. Startup waits up to 60 seconds per follower because a follower may replay its WAL and pull a 29 MB snapshot before it listens.

The local cluster script starts nodes with plain TCP/HTTP on loopback and no token (development default). A secured node started with `--tls-cert --tls-key --tls-ca --token-file --audit-log` serves TLS on both ports and requires the token on TCP; see section 7.

### 6.3 Load or refresh data

```bash
# Through the leader: replicated in chunks of 100 dishes. Works while the cluster is up.
npm run db:import -- --endpoint 127.0.0.1:7101

# Offline into one data directory: no replication. Use before first start of a node,
# or as a fast local restore. 1000+ batches still snapshot safely.
database/target/release/foodienod-db import --catalog data/catalog/catalog.json --data-dir .data/cluster/node1

# Load only the first 50 dishes for a quick test.
database/target/release/foodienod-db import --catalog data/catalog/catalog.json --data-dir .data/smoke --max-dishes 50
```

Re-importing the same catalog is an upsert: old edges, steps, and search terms for each dish are removed before the new rows are written. The import is not one all-or-nothing transaction across the whole catalog. If it fails halfway, rerun it; rows are keyed by stable ids.

### 6.4 Read commands

```bash
DB=database/target/release/foodienod-db

$DB health
$DB stats
$DB get-ingredient tomato
$DB get-dish margherita-pizza
$DB metadata charred-corn-ragu
$DB neighbors tomato --limit 10
$DB neighbors charred-corn-ragu --kind dish
$DB match tomato basil --limit 5
$DB match tomato basil mozzarella --limit 5
$DB search "miso soup" --limit 5
$DB search "pizza" --limit 5 --endpoint 127.0.0.1:7102
```

Responses are JSON. `match` returns `dish` summary, `selectedCount`, `missingCount`, and `totalIngredients`. Mismatched aliases and plurals work: `Tomatoes` resolves to `tomato`.

On a secured node (the Pi deploy), add `--tls-ca ~/foodienod/tls/ca.crt --token-file ~/foodienod/token` (or env `FOODIENOD_TLS_CA` / `FOODIENOD_TOKEN`) to every command, for example from this Mac: `$DB stats --endpoint 100.65.202.98:7101 --tls-ca ~/.foodienod/tls/ca.crt --token-file ~/.foodienod/token`.

### 6.5 Add or update a dish

Put a dish JSON file in the same shape as `data/catalog/catalog.json` or `examples/dish-example.json`, then:

```bash
$DB put-dish examples/dish-example.json --endpoint 127.0.0.1:7101
$DB get-dish db-example-tomato-basil-pasta --endpoint 127.0.0.1:7103
$DB match tomato basil pasta --endpoint 127.0.0.1:7101
$DB delete-dish db-example-tomato-basil-pasta --endpoint 127.0.0.1:7101
```

Rules enforced by `validate_dish`:

- `id`: 1–120 ASCII letters, digits, `-`, `_`, `.`, or `:`.
- `name`: required, at most 160 characters.
- For normal recipes (`source` not `wikidata`/`external`): at least 2 ingredient lines and at least 1 step. Each ingredient must have a non-empty name/label, and keys must be unique in the dish.
- External catalog rows (`source: "wikidata"` or `"external"`) may have no ingredients and no steps. They are searchable and keep metadata and pictures, but they have no graph links.
- A new ingredient key creates a minimal `I` record (`source` copied from the dish). Use `put_ingredients` through the catalog import if you have descriptions and pictures for new ingredients.

An update replaces the whole dish. The command returns `seq`, `ops`, `replicas`, and any follower errors. On a secured node add `--tls-ca` and `--token-file` as in 6.4; without the token the node returns `error: unauthorized`.

### 6.6 Snapshot, backup, and restore

**Backup one node (safe procedure):**

1. Stop the node, or take the backup from a stopped follower.
2. Copy the whole data directory, for example `cp -R .data/cluster/node2 .data/backups/node2-2026-12-25`.
3. Restart the node.

**Force a snapshot offline:**

```bash
npm run db:down
database/target/release/foodienod-db snapshot --data-dir .data/cluster/node1
npm run db:up
```

Do **not** run `snapshot` on a live node's data directory. The running process holds newer state in memory and will overwrite the directory with its snapshot later. `snapshot` reads the data directory and writes `snapshot.json`; it refuses nothing, so stopping the node first is an operator rule.

**Restore a leader:** stop the cluster, replace `.data/cluster/node1` with the backup directory, start it as leader, then start followers; they sync from the restored leader. A backup can be older than the latest committed writes; check the `seq` in `stats` on each node before promoting or restoring.

### 6.7 Logs

`npm run db:logs` shows the last lines of `.data/cluster/logs/node1.log`, `node2.log`, and `node3.log`. Startup lines include the data directory, quorum, sync sequence, and listen address. Connection or replication errors are printed to the same logs.

**Audit log:** a node started with `--audit-log FILE` appends one JSON line per event: `write` (`ok`, `op`, `seq`, `ops`, `replicas`, `peer`, or `error`), `auth_failed`, `snapshot_served`, `snapshot_installed`, and `rate_limited` (one line per IP per 10 s window). On the Pi deploy the file is `~/foodienod/audit.log`; read it with `ssh infra@… 'tail -20 ~/foodienod/audit.log'`. It has no automatic rotation; rotate or truncate it by hand and keep a copy if needed.

### 6.8 Manual leader promotion

There is no automatic election. To promote a follower after a leader failure:

1. Check the surviving nodes' `seq` and `lastBatchId` with `health` or `stats` before stopping anything. Pick a node with the highest committed `seq`.
2. Stop all nodes (`npm run db:down`).
3. Start the chosen data directory as leader on `127.0.0.1:7101`, listing the other two addresses as followers. For example, to promote node2's data:

   ```bash
   database/target/release/foodienod-db serve --role leader \
     --listen 127.0.0.1:7101 --data-dir .data/cluster/node2 \
     --followers 127.0.0.1:7102,127.0.0.1:7103 --cluster-size 3 --snapshot-every 1000
   ```

4. Start the other two data directories as followers with `--leader 127.0.0.1:7101` on ports `7102` and `7103`. They sync from the new leader.
5. Check `npm run db:status` and confirm equal counts and `seq`.

The `db-cluster.sh` script assumes node1 is the leader. After a manual promote with different data directories, either keep using the explicit commands or swap the data directories so node1 holds the promoted copy.

### 6.9 Rebuild a follower

Stop the follower, delete its data directory, and start it again with the same `--leader`. It pulls a fresh snapshot before it starts listening. Do not delete a data directory without a verified backup or another healthy copy.

### 6.10 Read-only HTTP API for the browser graph and recipe search

The TCP protocol on 7101–7103 is JSON lines and is used by the CLI and cluster peers. Browsers cannot speak raw TCP, so each node also starts a small HTTP listener when `--http-listen ADDR` is passed (the cluster script uses 7104, 7105, and 7106). It reads the node's local copy, so followers serve graph reads when the leader is down, and the browser tries the three ports in order.

Routes (all `GET`; no write route):

| Route | Result |
| --- | --- |
| `/api/health` | `{ ok, service, stats }` with the database counts |
| `/api/graph?limit=30` | `{ ok, graph: { nodes, edges }, dishes, ingredients, meta }`; numeric `limit` is clamped to 1–30, default 16; `limit=all` or `limit=0` returns the full link graph (801 dishes, 1,003 ingredients, 7,932 links) |
| `/api/ingredients` | `{ ok, count, ingredients: [{ key, name, description, imageUrl }] }` for all 1,003 ingredients (picker) |
| `/api/match?keys=garlic%7Conion&limit=8` | `{ ok, keys, results: [{ dish, selectedCount, missingCount, missing }] }`; every pick must be used; `limit` clamped to 1–20, default 8; full dish rows so the match panel can show the recipe |
| `/api/search?q=QUERY&limit=8` | `{ ok, query, limit, results: [{ dish, score }] }`; `limit` is clamped to 1–20, default 8; empty `q` returns `results: []`; uses the `T` prefix index and returns full dish rows |
| `/api/dish?id=DISH_ID` | Full `Dish` record or 404 |
| `/api/ingredient?key=KEY` | `Ingredient` record or 404 |

CORS allows loopback web origins (`http://127.0.0.1:*`, `http://localhost:*`, `http://[::1]:*`) and private LAN HTTP origins (`http://10.x`, `http://172.16–31.x`, `http://192.168.x`, `*.local`; any port). Public origins are rejected. Responses send `Cache-Control: no-store`. Failures return JSON `{ "ok": false, "error": "..." }` with a 4xx/5xx status.

`/api/graph` selects all 11 seed dishes first and then TheMealDB recipes up to `limit`, using the `R source dish` index. It reads each dish's ingredient lines through `E d` and ingredient labels from `I`. The payload for the current catalog at `limit=30` is 30 dishes, 170 ingredients, and 276 links (200 nodes); at `limit=16` it is 16 dishes, 78 ingredients, 119 links (94 nodes); `limit=all` is the full link graph. The browser's `.graph-source` note shows visible counts and the full database totals (`8,771` dishes, `1,003` ingredients). Since P-037 the browser asks for `limit=30`, fills the chip picker from `/api/ingredients`, and matches picks against the full database through `/api/match`.

`/api/match` calls `store.match_dishes` (same rule as the CLI `match` command: every picked ingredient must be used) and then point-reads each dish row to add `missing` ingredient lines. Picks are joined with `|` in `keys`; an empty `keys` returns no results.

`/api/search` uses the existing `T term dish` prefix index (section 3.5) and then point-reads each result dish, so the browser receives scored full dish rows in one request. A query like `paella` returns TheMealDB recipes with ingredients/steps and Wikidata rows with metadata only; the browser shows up to 6 results and adds a searched recipe to the graph when the user chooses “Show on the graph”. The response stays O(log n + k) for k returned rows and never scans all dishes.

The API is read-only. On a node started with `--tls-cert`/`--tls-key` it is served over HTTPS with the node certificate; a node without the flags serves plain HTTP on loopback for development. It is read-only public catalog data, so it does not ask for the TCP token. Each non-loopback IP is limited to 120 requests per 10 s (429 Too Many Requests; the first hit per window is audited), and CORS still allows only loopback and private LAN HTTP origins. `/api/health` includes `security: { tls, auth, audit }`. Do not expose it to the internet without the rest of DB-08.

### 6.11 Running on Raspberry Pi boards

A Raspberry Pi board is a Linux computer, so it can run the database. A task board cannot. The Rust binary is self-contained (serde only) and stores everything in `wal.log` and `snapshot.json`; storage is about 30 MB per node for the current catalog.

1. **Boards and OS:** one to three Raspberry Pi boards on the same LAN with 64-bit Raspberry Pi OS (aarch64) and enough disk for the data plus WAL (1 GB free is ample). A 3-board cluster (one leader, two followers) keeps the 2-of-3 write quorum; a single board runs as a one-node cluster.
2. **Build an ARM64 binary:** `npm run db:build:pi` builds `database/target/aarch64-unknown-linux-musl/release/foodienod-db` (about 3.7 MB, statically linked) with `cargo zigbuild` (rustls/ring needs the C/asm build through zig; install `cargo-zigbuild` and `zig`). The link still uses the Rust `rust-lld`. On a Pi with Rust, `cargo build --release --manifest-path database/Cargo.toml` also works.
3. **Start each node** (example IPs: leader `192.168.1.11`, followers `192.168.1.12` and `192.168.1.13`):
   ```bash
   # leader
   ./foodienod-db serve --role leader --listen 0.0.0.0:7101 --data-dir ~/foodienod-data/node1 \
     --followers 192.168.1.12:7101,192.168.1.13:7101 --cluster-size 3 --snapshot-every 1000 \
     --http-listen 0.0.0.0:7104
   # follower on each other Pi
   ./foodienod-db serve --role follower --listen 0.0.0.0:7101 --data-dir ~/foodienod-data/node2 \
     --leader 192.168.1.11:7101 --snapshot-every 1000 --http-listen 0.0.0.0:7104
   ```
   The script `scripts/db-cluster.sh` is for one machine (loopback, three data directories, ports 7101–7106); on Pi boards start one node per board with the commands above, or run the script unchanged on a single Pi. For a single board, start the leader with `--cluster-size 1` and no `--followers`. These commands are the plain development form. The one-command deploy on Raspberry Pi boards adds TLS, token auth, an audit log, and rate limits.
4. **Import once through the leader:** `./foodienod-db import --catalog catalog.json --endpoint 192.168.1.11:7101`. Followers sync from the leader on start.
5. **Point the page at the Pi boards:** edit `<meta name="foodienod-db-api" content="http://192.168.1.11:7104,http://192.168.1.12:7104,http://192.168.1.13:7104">` in `index.html`, build the page (`npm run build`), and serve `dist/` from any machine on the LAN (`npm start` on `127.0.0.1:4173`, or `python3 -m http.server 4173 --bind 0.0.0.0 --directory dist`). The page tries the URLs in order. A page served from `127.0.0.1` or a private LAN HTTP origin is allowed by CORS; public origins are not.
6. **Firewall:** open TCP 7104 (read API) and 7101 (cluster) only on the private network. Do not forward these ports from the internet. The node has TLS, token auth, an audit log, and rate limits built in (section 7); internet hosting with TLS and accounts is OPS-05. If the board firewall drops LAN input (for example it allows only `tailscale0`), use `--tailnet` and Tailscale IPs for the cluster and API URLs.
7. **Backups:** stop a node or copy `snapshot.json` after `./foodienod-db snapshot --data-dir ~/foodienod-data/node1`.

**One-command deploy (SSH):** `scripts/pi-deploy.sh` does steps 2–6 for you and adds security. It builds the ARM64 binary if missing, makes one cluster CA (`~/.foodienod/tls/ca.crt`; `--state-dir` changes the folder) and one node certificate per board (signed by the CA; SAN = board IP, 127.0.0.1, localhost, Tailscale DNS name), makes a random auth token (`~/.foodienod/token`, mode 600), copies the CA cert, node cert/key, and token to each board (`~/foodienod/tls/`, `~/foodienod/token`, mode 600), copies the binary and catalog, starts the leader and then the followers with `--tls-cert --tls-key --tls-ca --token-file --audit-log`, imports the catalog once through the leader with the token, waits for each follower to reach the leader's sequence, and checks `/api/graph?limit=30` and `/api/search` over HTTPS with the CA on every board API. The CA key and the token never go into the repository. Re-running the script renews the 365-day node certificates and reuses the CA and token; to rotate the token, delete `~/.foodienod/token` and re-run.

```bash
# three boards: first is the leader, next two are followers
scripts/pi-deploy.sh --meta pi@192.168.1.11 pi@192.168.1.12 pi@192.168.1.13
# one board
scripts/pi-deploy.sh pi@raspberrypi.local
# with a specific SSH key
scripts/pi-deploy.sh --identity ~/.ssh/id_ed25519 pi@board1 pi@board2 pi@board3
```

The script needs a non-interactive SSH key login (add your public key to `~/.ssh/authorized_keys` on each board). Each board must report `aarch64` from `uname -m`. With passwordless sudo it installs a `foodienod-db-node` systemd service that restarts on boot; without sudo it starts the node with `nohup` and a PID file (start it again after a reboot). The install folder is `~/foodienod` (`--dir` changes it). `--meta` sets the `foodienod-db-api` meta tag in `index.html` to the board APIs and bumps the service worker cache version so the page reloads. `--port`, `--http-port`, `--no-import`, and `--build` change the defaults. Use stable LAN addresses (DHCP reservation) for the boards. `--tailnet` uses each target's host name or IP (for example a Tailscale IP) as the cluster and API address instead of reading the board's LAN IP; use it when the board firewall allows only the Tailscale interface:

```bash
# boards behind a firewall that allows only tailscale0 (Tailscale IPs or names)
scripts/pi-deploy.sh --identity ~/.ssh/id_ed25519 --tailnet --meta infra@100.65.202.98 infra@100.119.254.28 infra@100.68.167.38
```

**Deployed on this LAN (2026-12-26, P-041 + P-042):** three online Pi boards over Tailscale — leader `pi03` (`100.65.202.98`), followers `pi05` (`100.119.254.28`) and `pi10` (`100.68.167.38`), user `infra`, key `~/.ssh/id_ecdsa`. The boards run Arch Linux ARM (aarch64) and their `infra_filter` nftables firewall drops LAN input except SSH, so the deploy used `--tailnet` and the Tailscale IPs. `index.html` lists `https://100.65.202.98:7104,https://100.119.254.28:7104,https://100.68.167.38:7104` and `sw.js` is v13. All three nodes hold 8,771 dishes, 1,003 ingredients, 7,932 links and `seq 93` (after the P-042 test write and delete). The `foodienod-db-node` services run with TLS (`~/foodienod/tls/node{1,2,3}.crt|key`, cluster CA `ca.crt`), token file `~/foodienod/token`, and audit log `~/foodienod/audit.log`. Trust the cluster CA once on the device that opens the page:

```bash
sudo security add-trusted-cert -d -r trustRoot -k /Library/Keychains/System.keychain ~/.foodienod/tls/ca.crt
```

or open `https://<board-ip>:7104/api/health` in the browser and accept the warning for that board. Commands on a secured node need the token and CA, for example `ssh infra@100.65.202.98 '~/foodienod/foodienod-db stats --endpoint 127.0.0.1:7101 --token-file ~/foodienod/token --tls-ca ~/foodienod/tls/ca.crt'`; from this Mac: `database/target/release/foodienod-db stats --endpoint 100.65.202.98:7101 --token-file ~/.foodienod/token --tls-ca ~/.foodienod/tls/ca.crt` or `curl --cacert ~/.foodienod/tls/ca.crt https://100.65.202.98:7104/api/health`. Tailscale `serve`/`cert` HTTPS is not enabled on this tailnet, so the cluster uses its own CA. Verification sections 18–20.

---

## 7. Security notes

**What the node enforces now (DB-08, P-042):**

- **TLS:** with `--tls-cert`, `--tls-key`, and `--tls-ca`, the TCP port and the HTTP read API accept TLS only. The cluster CA and node certificates come from the deploy script; clients verify the node with the CA (`--tls-ca` or `curl --cacert`). Without the flags (local development on loopback) the node serves plain TCP/HTTP.
- **Token auth:** with `--token-file FILE` (or `FOODIENOD_TOKEN` on the CLI), every TCP command must carry the matching `token` field: reads, writes, follower forward, `_append`, `_sync`, and `_install_snapshot`. A missing or wrong token returns `unauthorized` and writes an `auth_failed` audit line; the compare is constant-time. The CLI sends the token from `--token-file` or `FOODIENOD_TOKEN`; a follower forwards the caller's request with the node's token.
- **Read API:** read-only public catalog data. It uses TLS (when configured), CORS for loopback and private LAN HTTP origins only, and a per-IP rate limit of 120 requests per 10 s (429 Too Many Requests). It does not ask for the token: a token in the static page is not a secret.
- **TCP rate limit:** 300 requests per 10 s per non-loopback IP; loopback peers (CLI, import, local scripts) are exempt.
- **Audit log:** `--audit-log FILE` appends JSON lines for `write` (`ok`, `op`, `seq`, `ops`, `replicas`, `peer`, `error`), `auth_failed`, `snapshot_served`, `snapshot_installed`, and one `rate_limited` per IP per 10 s window. The file is a plain file owned by the install user, not tamper-proof.
- **Where secrets live:** on the deploy machine `~/.foodienod/tls/ca.key` (mode 600, never committed), `~/.foodienod/tls/ca.crt`, `~/.foodienod/tls/node{1,2,3}.key|crt`, and `~/.foodienod/token` (mode 600). On each board `~/foodienod/tls/ca.crt`, `~/foodienod/tls/nodeN.{crt,key}`, and `~/foodienod/token` (mode 600). The test keys under `database/tests/fixtures/` are for 127.0.0.1 unit tests only and are never deployed.
- **Rotation:** node certificates last 365 days and are renewed by re-running `scripts/pi-deploy.sh`; the CA lasts 10 years. Delete `~/.foodienod/token` and redeploy to rotate the token. Replace `~/.foodienod/tls` and redeploy (and re-trust the CA on devices) to rotate the CA.

**Still open (rest of DB-08):**

- The app has no user accounts or roles: one shared token can do every TCP command. `put_dish` accepts a caller-supplied `source`, including the external bypass for empty ingredient lists. Do not expose writes to untrusted users without an API layer that enforces roles and the P-024 submission rules.
- No automatic leader election, 3+ failure domains, backup automation, load test, image CDN, audit-log rotation/tamper protection, or token/certificate automation beyond the deploy script. Keep the ports on the private network and do not forward them from the internet.
- Tailscale `serve`/`cert` HTTPS is not enabled on this tailnet; the cluster uses its own CA, so each device that opens the page must trust it once (A-068).
- Image URLs are data, not verified files. The server never downloads them. A browser fetching them contacts TheMealDB or Wikimedia Commons directly and may send a referrer and IP address. A production service should mirror approved images to its own storage/CDN.
- Catalog text is untrusted third-party text. Escape it before rendering in HTML. This database stores and returns JSON only.
- Backups contain the full catalog and are not encrypted. Protect the `.data/` directory.

---

## 8. Thinking big: toward every dish and recipe on the web

The current snapshot is a real first tranche, not the end state. The target architecture for the request “every meal and dish ever created on the web” has four parts.

### 8.1 More sources, one canonical recipe format

Connectors are small scripts that convert a source record into the existing `Dish` JSON and call the same `put_dishes` path. Candidate sources, in order of value:

| Source | Rough size | What it adds | Gaps before ingest |
| --- | --- | --- | --- |
| TheMealDB (done) | 790 meals | Full recipes, steps, 790 dish pictures, 986 ingredient pictures | Small; uneven origin/story |
| Wikidata (done) | 7,970 dishes, 4,083 pictures | Dish identity, country, description, Commons pictures | No ingredients or steps |
| Recipe1M+ (MIT) | About 1M recipes with images | Large recipe and photo corpus | Research license; multi-GB images; not a simple public API |
| RecipeNLG | About 2.2M recipes | Large ingredient and instruction corpus | No reliable pictures; dataset license review; dedupe |
| Food.com / Kaggle recipe corpus | About 230k recipes | Ingredients, steps, tags, nutrition | Kaggle terms; user-generated noise; images not included |
| schema.org `Recipe` on the open web | Unbounded | Every site that publishes structured recipes | Crawl politeness, robots.txt, copyright, duplicates, spam; never crawl sites that forbid it |
| Open Food Facts | Millions of packaged products | Ingredient and product pictures | Products, not prepared dishes; different schema |

An honest estimate: there is no complete list, and a crawl of “every recipe page on the web” would be a continuously running, legally reviewed crawler with a paywall and robots policy, not a one-time import.

### 8.2 Pipeline shape

1. **Fetch** one source at a time with polite rate limits, retries, and a raw snapshot file in `data/raw/` (not committed for large sources).
2. **Normalize** into `Dish` with stable id (`source-<sourceId>`), source URL, license/terms, and raw metadata. Set missing fields to “Not stated” rather than guessing.
3. **Deduplicate** with a canonical key (source URL, schema.org `url`, or normalized name + country + ingredient set). Keep source copies and one canonical dish id.
4. **Link ingredients** through `normalize_key` and the alias table. Unknown keys are allowed as minimal ingredient rows and can be reviewed later.
5. **Ingest in chunks** through the leader so every batch replicates. For millions of rows, import offline into a shard's first node, then start its followers and sync.
6. **Store pictures separately** in production: download approved images, strip metadata, make sizes, put them in object storage + CDN, and store the object key in `imageUrl`. Keep source attribution and license status per image.

### 8.3 Sharding and capacity

One node keeps one B-tree in memory. Measured on this build: 8,771 dishes, 1,003 ingredients, 7,932 edges, and 221,227 search terms make a 29 MB snapshot and use 300k keys. As a rough planning figure, each linked dish adds about 25–30 keys. A million linked recipes would be about 30 million keys and several GB per full copy; that does not fit comfortably in one process.

For large scale:

- Shard by dish id range or by a hash of dish id. Each shard is its own three-node cluster with its own B-tree. The graph matcher asks every shard for candidates and merges the top results (scatter-gather). An ingredient's adjacency can also be partitioned by ingredient key.
- Keep a small routing table for dish id → shard and ingredient key → shards.
- For 100M+ rows, move the B-tree pages to disk with a page cache (B+ tree leaves as pages) or keep the same key layout on a log-structured merge store, while preserving the prefix ranges. The query contract and O(log n + k) bounds stay the same.
- Use an object store + CDN for pictures, not URL hotlinks.

### 8.4 Images at scale

Current: 4,873 dish pictures and 986 ingredient pictures are real source URLs in the database. TheMealDB's ingredient picture pattern and Commons `Special:FilePath?width=800` URLs returned HTTP 200 in spot checks. They are not all individually verified and are not copied.

Production target: a rights register per image (source, author, license, permission, taken-down date), a download-and-derive worker (WebP sizes, EXIF/GPS strip, malware scan), object storage, CDN, and a manifest. Dishes without a picture get a neutral placeholder, never a fake photo.

---

## 9. File map and build breakdown

| Path | Purpose |
| --- | --- |
| `database/Cargo.toml`, `Cargo.lock` | Rust crate, serde and serde_json only |
| `database/src/btree.rs` | Custom B-tree, ordered range/prefix scans, comparison counter, unit tests |
| `database/src/store.rs` | Keyspace, `R` source index, JSON types, graph queries, WAL, snapshots, recovery, tests |
| `database/src/server.rs` | TCP JSON-lines server, leader/follower replication, quorum writes, sync/repair |
| `database/src/http.rs` | Read-only HTTP JSON API and CORS (loopback + private LAN origins) for the browser graph, ingredients, match, and search |
| `database/src/main.rs` | CLI: serve, `--http-listen`, import, snapshot, put/delete, queries |
| `scripts/fetch-catalog.mjs` | TheMealDB + Wikidata + seed snapshot builder |
| `scripts/db-cluster.sh` | Local three-node cluster manager |
| `data/catalog/catalog.json` | Committed catalog snapshot |
| `examples/dish-example.json` | Safe test dish for write/delete operations |
| `.data/` | Runtime data, logs, backups (git-ignored) |

The work was split into the steps below. Board rows are in `doc/board-tasks.csv` (DB-01 to DB-09 and API-01 to API-04); `doc/task-plan.md` holds the full phase plan.

| Step | Task | Owner role | Output | Status |
| --- | --- | --- | --- | --- |
| 1 | Choose custom on-disk index and persistence model | Database engineer / formal methods | B-tree keyspace plan, WAL + snapshot design | Done (DB-01) |
| 2 | Implement and test the B-tree | Database engineer | `database/src/btree.rs`, height/comparison tests | Done (DB-01) |
| 3 | Implement graph keyspace, matching, prefix search, metadata, WAL and snapshots | Database engineer | `database/src/store.rs` (17 Rust tests across all modules after P-037) | Done (DB-02) |
| 4 | Implement leader/follower server and quorum replication | Distributed systems engineer | `database/src/server.rs`, CLI | Done (DB-03) |
| 5 | Fetch open catalog from TheMealDB and Wikidata with pictures and metadata | Data / recipe lead | `scripts/fetch-catalog.mjs`, `data/catalog/catalog.json` | Done (DB-04) |
| 6 | Build cluster script, import full catalog, test node loss and recovery | DevOps / QA | `scripts/db-cluster.sh`, verification record | Done (DB-05) |
| 7 | Write operations guide and sequential records | Technical writer / engineering | This guide, requirements, assumptions, decisions, plan | Done (DB-06) |
| 8 | Add more large-source connectors and deduplication | Data engineering | Connectors for Recipe1M+, RecipeNLG, Food.com, sitemaps; dedupe report | Backlog (DB-07) |
| 9 | Production hardening (remaining): 3+ failure domains, auto-failover, backups, load test, image CDN (TLS, token auth, audit log, and rate limits done in step 22) | SRE / security | Hardened deployment, restore drill, load test | Backlog (DB-08; DB-10, DB-11 Done) |
| 10 | Audit all picture URLs and image licenses | Trust & safety / data | Image manifest with verified URL/license status | Backlog (DB-09) |
| 11 | Add read-only HTTP API and `R` source index, fix missing-key delete | Database engineer | `database/src/http.rs`, `store.rs`, `btree.rs`; 14 Rust tests at P-031 | Done (API-01, API-03) |
| 12 | Wire Graph tab and graph recipe dialog to the database with fallback | Frontend | `src/app.js`, `index.html`, `sw.js` v8 at P-031 | Done (API-02) |
| 13 | Reimport catalog, verify browser graph and replicated put/delete | QA / DevOps | `doc/verification.md` section 10 | Done (API-03) |
| 14 | Update guide, requirements, assumptions, decisions, plan, CSV, README | Technical writer | This section and records; 50 CSV rows at P-031 | Done (API-04) |
| 15 | Add read-only `/api/search` route over the `T` prefix index with full dish rows and scored results | Database engineer | `database/src/http.rs`; 15th Rust test; limit 1–20, default 8 | Done (API-05) |
| 16 | Wire recipe finder to `/api/search`, add no-recipe notes, and add searched recipes to the graph on demand | Frontend | `src/app.js`, `assets/sections.css`, `sw.js` v9; local recipe merge; offline fallback | Done (API-05) |
| 17 | Verify and document database search | QA / technical writer | `doc/verification.md` section 11; screenshot `search-database.jpg`; CSV 51 rows | Done (API-05) |
| 18 | Add `/api/ingredients` and `/api/match`, cap `/api/graph` at 30 dishes, and verify the 30-dish start view with the Selected dishes window (P-037) | Database engineer / frontend | `database/src/http.rs`; 17th Rust test; `doc/verification.md` section 14; CSV 54 rows | Done (UX-09) |
| 19 | Replace zoom-on-select with highlight-in-place and verify selected dish drag (P-038) | Frontend | `src/app.js`, `index.html`; verification section 15 | Done (UX-10) |
| 20 | Answer the Raspberry Pi boards question, allow private LAN origins in CORS, write the Pi steps (P-039) | Database engineer / SRE | `database/src/http.rs`; guide section 6.11; verification section 16; OPS-06 Backlog | Partial (CORS + guide done; ARM64 build and Pi deployment open) |
| 21 | Build the ARM64 static binary, write `scripts/pi-deploy.sh`, and deploy the cluster to the three online Pi boards over Tailscale (P-041) | Database engineer / SRE | `package.json` (`db:build:pi`); `scripts/pi-deploy.sh`; `index.html` meta; `sw.js` v12; guide section 6.11; verification section 18; OPS-06 | Done (3 Pi boards: leader pi03, followers pi05/pi10; 8,771 / 1,003 / 7,932, seq 89 on all nodes; each API 30 / 170 / 276; meta + cache bump) |
| 22 | Secure the cluster: TLS on TCP and HTTP with a cluster CA, TCP token auth, audit log, per-IP rate limits, HTTPS page meta, and CA trust steps (P-042) | Database engineer / SRE / security | `database/src/tls.rs`, `audit.rs`, `rate.rs`, `server.rs`, `http.rs`, `main.rs`; `scripts/pi-deploy.sh`; `index.html` meta; `sw.js` v13; guide sections 6.7, 6.10, 6.11, 7; verification section 20; DB-10, DB-11, OPS-07 | Done (20 Rust tests; 3 Pi boards at seq 93 over HTTPS + token; audit log; 120 × 200 + 60 × 429; browser over HTTPS) |
| 23 | Port the web UI to Effect 4.2.2 + Effect UI (`effect/ui`) with a Vite + TypeScript build, remove `src/app.js`, bump `sw.js` to v14, and distribute UX-12 to UX-14 Done + OPS-08 Backlog (P-043) | Frontend / QA / technical writer | `src/ui/*`, `vite.config.ts`, `tsconfig.json`, `package.json` scripts, `index.html`, `sw.js` v14; verification section 21; 64 CSV rows | Done (tsc 0 errors + 15 JS tests; Chrome flows over local DB, offline sample, Pi HTTPS; screenshots reviewed) |

---

## 10. Verification summary

Full commands and outputs are in `doc/verification.md` (sections 8 and 10). Short version:

- `cargo test --manifest-path database/Cargo.toml`: **20 passed, 0 failed** at P-042, including B-tree height/comparison bounds, missing-key removal, WAL replay, snapshots, updates, deletes, matching, search, metadata, `R` index, HTTP graph/search payload tests, TLS + token + audit round trip, audit file, and rate limiter.
- `npm run db:build`: release binary built.
- Fresh cluster import after the `R` index change: 8,771 dishes and 1,003 ingredients imported through the leader in 89 batches (`seq 89`); all three nodes reported identical counts and batch ids. A put/delete test through leader/follower then returned `replicas: 3` and left all nodes at `seq 91`.
- Read API: `/api/graph?limit=16` on ports 7104–7106 returned 16 dishes, 78 ingredients, 119 links, 94 nodes, and totals 8,771 / 1,003; follower APIs served the same slice.
- Browser: Graph tab displayed the database slice; TheMealDB dish recipe, “Show on the graph”, pairing, drag, mobile width, cache v8, and zero console errors passed at P-031. At P-034, database search returned 6 paella results and the API resource; Wikidata opened with no-recipe notes; Paella opened and joined the graph on demand; Enter opened Miso Ramen; mobile search width, cache v9, and zero console errors passed (section 11).
- Earlier failure tests (follower down, two followers down, follower recovery, leader down reads/writes, leader restart) are in section 5.2; they were run before the `R` index change and not all repeated in P-031.
- Picture URL spot checks: TheMealDB ingredient picture URLs returned HTTP 200 and a Commons `Special:FilePath?width=800` picture returned HTTP 200. Not every one of the 5,859 image URLs was individually checked.

- P-042 security: Pi cluster over TLS + token (all three APIs HTTPS, token required on TCP, audit log written, rate limit 120 × 200 + 60 × 429), page loaded over HTTPS with 30 / 170 / 276 and 6 search results; details in `doc/verification.md` section 20.

**Not checked:** multi-zone deployment, automatic failover, backup automation, load at millions of rows, every source image URL, legal review of image licenses, CA trust in the system keychain, token/CA rotation, and remote hosting of the database (OPS-05).
