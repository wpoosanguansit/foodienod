# Foodienod Documentation

This folder is the home for the project records. Read in this order:

1. **`requirements.md`** — every prompt in order (P-001 to P-024), the requirements taken from each, status, and coverage gaps.
2. **`thinking-log.md`** — sequential design notes (T-001 to T-016): options, choices, reasons, and what changed when new prompts arrived.
3. **`assumptions.md`** — explicit assumptions A-001 to A-036, including the exact scope of the Lean proofs and mobile support.
4. **`decisions.md`** — durable decisions D-001 to D-024, architecture, storage keys, graph rule, and responsive breakpoints.
5. **`recipe-submission-spec.md`** — specs for how users provide pictures, recipes, and procedures to add to the database (P-024; spec only, not built).
6. **`task-plan.md`** — step-by-step execution plan, board lanes, task ownership, dependencies, and the board-distribution status.
7. **`board-tasks.csv`** — import-ready task rows for a task board (34 rows).
8. **`verification.md`** — commands run, results seen, screenshots reviewed, and what remains unverified.
9. **`screenshots/`** — desktop and mobile full pages, the graph-first front view, the floating graph with its map pad, a selected-ingredient state, the “Show on the graph” result, the recipe dialog, and tab panels.

## Current snapshot

- **Project:** Foodienod, an early web and mobile-ready (PWA) prototype for foodies, chefs, and kitchens.
- **Main feature:** the Graph tab is the front page on a white full-page background. A full sample graph of 11 dishes and 46 ingredients (80 links) floats directly on the page at full viewport width, with a floating map-style + / − / Fit pad. When the graph opens with no picks, the top 3 dishes by votes at display time are highlighted and listed under “Popular right now”. Pick 2 or more ingredients on the graph, from chips, or by custom input; the graph highlights the dish that uses every pick. Click a dish or a search result to see the full recipe, steps, and the “Show on the graph” button.
- **Other tabs:** Community (Popular/New feed, composer, likes, chef backing, Chef of the week/month cards) and Local offers (area filter, save, copy code). Both are hash-routed (`#community`, `#local`).
- **Run:** `npm start`, then open `http://127.0.0.1:4173/`.
- **Checks:** `npm run check` (14 unit tests) and `npm run proof` (Lean exit 0).
- **Status of P-011 (boards):** plan and CSV done (34 rows); distribution blocked because no task board is connected. See `task-plan.md`.
- **Status of P-012 (GitHub push):** done in P-015 and kept current; public repo https://github.com/wpoosanguansit/foodienod; `main` pushed and tracks `origin/main`. See `verification.md`.
- **Status of P-021 (actions dropdown):** the map-style zoom pad remains; the Actions dropdown was removed again by P-023. See `requirements.md` R33 and R35.
- **Status of P-024 (pictures and database submission):** specification written in `recipe-submission-spec.md`; no backend or upload pipeline is built yet.

## Documentation conventions

- **Prompts and requirements:** `P-001`, `P-002`, … in prompt order. Requirements are `R1`, `R2`, … in the order they were extracted. Append new prompts at the end of `requirements.md`; never edit an earlier prompt quote.
- **Thinking log:** `T-001`, `T-002`, … in order. Add a new entry when a new prompt changes or extends the plan. It records options, choice, and reasons; it is a design log, not a private chain-of-thought transcript.
- **Assumptions:** `A-001`, `A-002`, …. When an assumption changes, add a new numbered entry or log the supersession in the thinking log.
- **Decisions:** `D-001`, `D-002`, ….
- **Verification:** link each check result to the requirement or decision it supports.

### Checklist for the next prompt

1. Append the exact prompt to `requirements.md` as the next `P-xxx`.
2. Add new requirements `Rxx` with status and acceptance criteria.
3. Add a `T-xxx` entry to `thinking-log.md` if the plan or scope changes.
4. Add or update assumptions and decisions.
5. Implement the smallest change that satisfies the prompt.
6. Run `npm run check` and `npm run proof`; run the browser smoke if UI changed.
7. Update `verification.md` with what you saw and what you could not check.
8. Commit, and push to GitHub (`git push`; `origin` is configured).
