# Foodienod

**Where foodies, chefs, and kitchens meet.** Foodienod is an early web and mobile-ready prototype that turns 2 or more ingredients into a dish, opens full recipes with clear steps, and connects foodies, chefs, and local kitchens.

![Ingredient studio graph](doc/screenshots/studio-graph.jpg)

## What is in this version

- **Graph-first front page:** the Graph tab is the default view on a white full-page background. The sample graph of all 11 dishes, 46 ingredients, and 80 links floats directly on the page at full viewport width, with tabs for **Graph**, **Community**, and **Local offers** (`#studio`, `#community`, `#local`).
- **Popular now at display time:** when the graph opens with no picks, the top 3 dishes by current feed likes and chef backs (plus this browser’s own like/back) are highlighted in gold and listed under “Popular right now”.
- **Ingredient studio:** click ingredient nodes, pick chips below the graph, or add your own. Pick 2 or more ingredients; the graph highlights the dish that uses every pick. Click a dish node to open its recipe. Drag to pan; a floating map-style **+ / − / Fit** pad zooms and resets.
- **Show on the graph:** every recipe dialog has a “Show on the graph →” button that closes the popup, opens the Graph tab, selects all of that dish’s ingredients, makes it the best match, and focuses it.
- **Recipe dialog:** ingredients with amounts, numbered steps, chef’s note, country, origin, and story.
- **Recipe finder:** search by dish, cuisine, country, origin, story, tag, or ingredient. Keyboard: `/` focuses search, Enter opens the first result, ArrowDown moves through results, Escape closes.
- **Community feed:** Popular and New tabs, likes, “Back this dish” for chef tests, a tasting-note composer tied to real recipes, and Chef of the week/month cards.
- **Share a recipe:** submit a dish with country, origin, story, ingredients, and steps. It is saved in this browser and joins the New feed, search, the dish list, and graph matching. The spec for server-backed recipes with pictures is in [`doc/recipe-submission-spec.md`](doc/recipe-submission-spec.md).
- **Local kitchens and offers:** filter by fictional area, save offers, and copy promo codes. Every offer is marked “Demo offer”.
- **Installable PWA:** responsive layout from 320 px phones to 1920 px desktops (including short landscape phones), manifest, icons, service worker, safe-area viewport. No build step and no runtime dependencies.

## Run it

Requirements: Python 3 for the built-in static server; a modern browser. Node 20+ is only needed for checks.

```bash
npm start
# open http://127.0.0.1:4173/
```

There is no install step. Any static file server works. PWA install requires HTTPS or `localhost`; the local server binds to `127.0.0.1` only. If an older cached page is shown, reload once so the service worker moves to `foodienod-shell-v6`.

## Checks

```bash
npm run check   # node --check on src/*.js + 14 node:test unit tests
npm run proof   # Lean 4 model proofs (proofs/Foodienod.lean)
```

Latest results are recorded in `doc/verification.md`: 14/14 tests pass, Lean exits 0, and the headless Chrome runs pass with no page console errors and no horizontal overflow from 320 px to 1920 px, including 844 × 390 landscape.

## Project structure

```text
index.html                 page shell, tabs, graph controls pad, recipe dialog, submit dialog
assets/
  styles.css               base, header, tabs, front bar, studio, floating graph, map pad, match panel
  sections.css             community, highlights, offers, dialogs, footer
  favicon.svg, icon-192.png, icon-512.png
src/
  data.js                  re-export point for data
  ingredients.js           featured chips + starter pairings
  dishes.js                11 seed recipes with country/origin/story + chef highlights
  community.js             feed seeds + local offers
  logic.js                 pure helpers + graph build/layout + section map + popular ranking (tested; core rules modelled in Lean)
  app.js                   state, storage, rendering, events, PWA registration
manifest.webmanifest       PWA metadata
sw.js                      app-shell cache (v6)
tests/logic.test.js        unit tests
proofs/Foodienod.lean      Lean 4 proofs for the pure rule model
proofs/README.md           proof-to-code map and limits
doc/                       requirements, thinking log, assumptions, decisions, plan, verification, submission spec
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

- No accounts, backend, real multi-user sync, photo uploads, payments, moderation, or real offer redemption yet. User-submitted pictures and database recipes are specified in [`doc/recipe-submission-spec.md`](doc/recipe-submission-spec.md) but not built.
- Mobile is delivered as a responsive installable PWA, not a native store app.
- “Lean proofs for all code” is handled in layers: Lean proofs for the pure rule model, JS unit tests for every exported pure helper (including graph building and layout), and headless browser checks for UI integration. DOM/CSS/browser APIs and the force layout are not formally proved in Lean. See `doc/assumptions.md` (A-014, A-015, A-025) and `proofs/README.md`.
- The code is on GitHub at https://github.com/wpoosanguansit/foodienod (public, branch `main`). External board distribution is still blocked because no task-board integration is connected. See `doc/verification.md` and `doc/task-plan.md`.

## Documentation

Start at [`doc/README.md`](doc/README.md). The records are sequential:

- [`doc/requirements.md`](doc/requirements.md) — prompts P-001 to P-024, requirements R1–R36, status, and gaps.
- [`doc/thinking-log.md`](doc/thinking-log.md) — thinking/decision log T-001 to T-016.
- [`doc/assumptions.md`](doc/assumptions.md) — explicit assumptions A-001 to A-036.
- [`doc/decisions.md`](doc/decisions.md) — durable decisions D-001 to D-024 and architecture.
- [`doc/recipe-submission-spec.md`](doc/recipe-submission-spec.md) — specs for user pictures, recipes, and procedures in the database (P-024).
- [`doc/task-plan.md`](doc/task-plan.md) — step-by-step execution plan, owners, board status.
- [`doc/board-tasks.csv`](doc/board-tasks.csv) — import-ready board tasks (34 rows).
- [`doc/verification.md`](doc/verification.md) — checks, screenshots, and unverified items.
