# Foodienod

**Where foodies, chefs, and kitchens meet.** Foodienod is an early web and mobile-ready prototype that turns 2 or more ingredients into a dish, opens full recipes with clear steps, and connects foodies, chefs, and local kitchens.

![Ingredient studio graph](doc/screenshots/studio-graph.jpg)

## What is in this version

- **Ingredient studio (main feature):** explore a large sample graph of all 11 dishes and 46 ingredients joined by 80 links. Click ingredient nodes on the graph, pick featured chips, or add your own. Pick 2 or more ingredients; the graph highlights the dish that uses every pick. Click a dish node to open its recipe. Pan by dragging and use the zoom buttons to inspect the network. No match? The panel offers starter pairings.
- **Recipe dialog:** click the graph dish, a feed dish button, a chef highlight, or a search result to see ingredients with amounts, numbered steps, chef’s note, country, origin, and story.
- **Recipe finder:** search in the hero by dish, cuisine, country, origin, story, tag, or ingredient. Keyboard: `/` focuses search, Enter opens the first result, ArrowDown moves through results, Escape closes.
- **Community feed:** Popular and New tabs, likes, “Back this dish” for chef tests, and a tasting-note composer tied to real recipes. Local notes appear at the top of New.
- **Share a recipe:** submit a dish with country, origin, story, ingredients, and steps. It is saved in this browser and joins the New feed, search, the dish list, and graph matching.
- **Chef highlights:** Chef of the week and Chef of the month cards, each linking to the chef’s dish.
- **Local kitchens and offers:** filter by fictional area, save offers, and copy promo codes. Every offer is marked “Demo offer”.
- **Installable PWA:** responsive mobile layout, manifest, icons, service worker, safe-area viewport. No build step and no runtime dependencies.

## Run it

Requirements: Python 3 for the built-in static server; a modern browser. Node 20+ is only needed for checks.

```bash
npm start
# open http://127.0.0.1:4173/
```

There is no install step. Any static file server works. PWA install requires HTTPS or `localhost`; the local server binds to `127.0.0.1` only.

## Checks

```bash
npm run check   # node --check on src/*.js + 11 node:test unit tests
npm run proof   # Lean 4 model proofs (proofs/Foodienod.lean)
```

Latest results are recorded in `doc/verification.md`: 11/11 tests pass, Lean exits 0, and the headless Chrome run passes with no page console errors or horizontal overflow at 1440 px and 390 px.

## Project structure

```text
index.html                 page shell, recipe dialog, submit dialog
assets/
  styles.css               base, header, hero, studio, graph, match panel
  sections.css             community, highlights, offers, dialogs, footer
  favicon.svg, icon-192.png, icon-512.png
src/
  data.js                  re-export point for data
  ingredients.js           featured chips + starter pairings
  dishes.js                11 seed recipes with country/origin/story + chef highlights
  community.js             feed seeds + local offers
  logic.js                 pure helpers + graph build/layout (tested; core rules modelled in Lean)
  app.js                   state, storage, rendering, events, PWA registration
manifest.webmanifest       PWA metadata
sw.js                      app-shell cache
tests/logic.test.js        unit tests
proofs/Foodienod.lean      Lean 4 proofs for the pure rule model
proofs/README.md           proof-to-code map and limits
doc/                       requirements, thinking log, assumptions, decisions, plan, verification
```

## Data and storage

All seed people, chefs, kitchens, dishes, stories, and offers are **fictional**. Nothing is sent to a server. Browser state uses versioned `localStorage` keys:

| Key | Contents |
| --- | --- |
| `foodienod:local-recipes:v1` | Recipes submitted through “Share a recipe” |
| `foodienod:local-feed:v1` | Local tasting notes and new-recipe posts |
| `foodienod:feed-support:v1` | Feed items liked or backed |
| `foodienod:saved-offers:v1` | Saved demo offers |

If storage is unavailable, the app still works in memory for the session.

## Limits

- No accounts, backend, real multi-user sync, payments, moderation, or real offer redemption yet.
- Mobile is delivered as a responsive installable PWA, not a native store app.
- “Lean proofs for all code” is handled in layers: Lean proofs for the pure rule model, JS unit tests for every exported pure helper (including graph building and layout), and headless browser checks for UI integration. DOM/CSS/browser APIs and the force layout are not formally proved in Lean. See `doc/assumptions.md` (A-014, A-015, A-025) and `proofs/README.md`.
- The code is on GitHub at https://github.com/wpoosanguansit/foodienod (public, branch `main`). External board distribution is still blocked because no task-board integration is connected. See `doc/verification.md` and `doc/task-plan.md`.

## Documentation

Start at [`doc/README.md`](doc/README.md). The records are sequential:

- [`doc/requirements.md`](doc/requirements.md) — prompts P-001 to P-015, requirements R1–R25, status, and gaps.
- [`doc/thinking-log.md`](doc/thinking-log.md) — thinking/decision log T-001 to T-011.
- [`doc/assumptions.md`](doc/assumptions.md) — explicit assumptions A-001 to A-026.
- [`doc/decisions.md`](doc/decisions.md) — durable decisions D-001 to D-018 and architecture.
- [`doc/task-plan.md`](doc/task-plan.md) — step-by-step execution plan, owners, board status.
- [`doc/board-tasks.csv`](doc/board-tasks.csv) — import-ready board tasks.
- [`doc/verification.md`](doc/verification.md) — checks, screenshots, and unverified items.
