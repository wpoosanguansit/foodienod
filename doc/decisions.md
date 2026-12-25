# Decisions

Durable design choices for Foodienod. Each decision links to the thinking entry that explains it.

| ID | Decision | Reason | Link |
| --- | --- | --- | --- |
| D-001 | Foodienod is a three-sided service: foodie community, chef test kitchen, and local restaurant offers, with the ingredient graph as the main feature. | Comes from P-002, P-003, and P-006. | T-002, T-003, T-004 |
| D-002 | Build a static single-page app with plain HTML, CSS, and ES modules. No runtime dependencies and no build step. | Fastest way to make the features testable in a browser; easy to hand over. | T-001, T-002 |
| D-003 | Use one responsive codebase and deliver mobile as an installable PWA (manifest, icons, service worker, safe-area viewport). | Smallest credible answer to “web and mobile apps” before a native stack is chosen. | T-005 |
| D-004 | The ingredient studio accepts 2 or 3 picks, selected from featured chips or typed as custom ingredients. Every pick must be present in the matched dish. | Keeps the graph small, honest, and focused. | T-003 |
| D-005 | Draw graph edges in SVG and place ingredient and dish nodes as HTML elements. Compute node positions from the stage size in `drawGraph()`. | No heavy graph library; readable nodes; responsive without fragile CSS hacks. | T-003 |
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
  logic.js                 pure helpers (tested + modelled in Lean)
  app.js                   state, storage, rendering, events, PWA registration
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

1. Selected picks are stored as `{ key, name, emoji }` objects. Max 3.
2. `findDishMatches(dishes, keys)` normalizes and de-duplicates keys, returns `[]` unless there are 2 or 3 picks, and returns only dishes whose ingredient list contains every pick.
3. Matches are sorted by the number of missing ingredients (fewer first), then by name.
4. `getMatchState()` puts a preferred alternative first when it still matches; the rest become “Also matches”.
5. `renderGraph()` places the SVG edge layer and HTML nodes. `drawGraph()` chooses a horizontal two-column layout at stage width ≥ 560 px and a top-row/vertical layout below that.
6. If there is no dish, the graph shows a “No dish yet” node and only the ingredient pairing lines; the side panel offers starter pairings.

## Mobile layout choices

- Breakpoints: hero and studio become single-column at ≤ 1000 px; feed layout at ≤ 1020 px (composer moves above the feed); local filters wrap; offer cards flow with `auto-fit`; the recipe method stacks under ingredients at ≤ 700 px.
- The mobile header wraps navigation onto its own row at ≤ 520 px.
- Touch targets use full-width pills and buttons where practical. Carousel and hover-only controls are avoided.
- The graph stage has a 340 px minimum height, raised to 370 px at ≤ 640 px.
