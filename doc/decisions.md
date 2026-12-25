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

## Architecture at a glance

```text
index.html                 page shell, dialogs, static copy
assets/
  favicon.svg              brand mark
  icon-192.png, icon-512.png  PWA icons
  styles.css               base, header, hero, studio, graph, match panel
  sections.css             community, highlights, offers, dialogs, footer
src/
  ingredients.js           featured chips and starter pairings
  dishes.js                seed recipes with origin/story + chef highlights
  community.js             seed feed items + local offers
  data.js                  single import point for data
  logic.js                 pure helpers, graph build + force layout (tested; core rules modelled in Lean)
  app.js                   state, storage, graph rendering, events, PWA registration
manifest.webmanifest       installable PWA metadata
sw.js                      app-shell cache
proofs/
  Foodienod.lean           Lean 4 model proofs
  README.md                proof-to-code map and limits
tests/
  logic.test.js            node:test unit tests for pure helpers
doc/                       project records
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
7. Before picks, the full sample graph is visible. With picks, selected ingredients and the best dish (plus its ingredient links) are highlighted and the rest dim. If there is no dish, only the selected/candidate ingredients and related dishes stay bright and the panel offers starter pairings.
8. The graph supports click and keyboard selection of ingredients, click on dishes to open the recipe dialog, drag to pan, zoom buttons, and Fit to reset. Compact screens hide labels except for selected ingredients and the best dish.

## Mobile layout choices

- Breakpoints: hero and studio become single-column at ≤ 1000 px; feed layout at ≤ 1020 px (composer moves above the feed); local filters wrap; offer cards flow with `auto-fit`; the recipe method stacks under ingredients at ≤ 700 px.
- The mobile header wraps navigation onto its own row at ≤ 520 px.
- Touch targets use full-width pills and buttons where practical. Carousel and hover-only controls are avoided.
- The graph stage is the main studio block: `clamp(580px, 86vh, 940px)` on desktop, `clamp(520px, 78vh, 780px)` at ≤ 1000 px, and `clamp(460px, 70vh, 640px)` at ≤ 640 px. The match panel moves below the graph so the graph can use the full studio width.
