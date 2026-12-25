# Foodienod Documentation

This folder is the home for the project records. Read in this order:

1. **`requirements.md`** — every prompt in order (P-001 to P-015), the requirements taken from each, status, and coverage gaps.
2. **`thinking-log.md`** — sequential design notes (T-001 to T-011): options, choices, reasons, and what changed when new prompts arrived.
3. **`assumptions.md`** — explicit assumptions A-001 to A-026, including the exact scope of the Lean proofs and mobile support.
4. **`decisions.md`** — durable decisions D-001 to D-018, architecture, storage keys, graph rule, and responsive breakpoints.
5. **`task-plan.md`** — step-by-step execution plan, board lanes, task ownership, dependencies, and the board-distribution status.
6. **`board-tasks.csv`** — import-ready task rows for a task board.
7. **`verification.md`** — commands run, results seen, screenshots reviewed, and what remains unverified.
8. **`screenshots/`** — desktop full page, mobile full page, full sample graph, selected-ingredient graph, mobile graph, and recipe dialog.

## Current snapshot

- **Project:** Foodienod, an early web and mobile-ready (PWA) prototype for foodies, chefs, and kitchens.
- **Main feature:** a large sample graph of 11 dishes and 46 ingredients (80 links) fills most of the studio. Pick 2 or more ingredients on the graph, from chips, or by custom input; the graph highlights the dish that uses every pick. Click a dish or a search result to see the full recipe and steps. Drag to pan; zoom buttons magnify the network.
- **Other sections:** Popular/New community feed, Chef of the week/month cards, and local demo offers with area filter, save, and copy code.
- **Run:** `npm start`, then open `http://127.0.0.1:4173/`.
- **Checks:** `npm run check` and `npm run proof`.
- **Status of P-011 (boards):** plan and CSV done; distribution blocked because no task board is connected. See `task-plan.md`.
- **Status of P-012 (GitHub push):** done in P-015. Public repo https://github.com/wpoosanguansit/foodienod; `main` pushed and tracks `origin/main`. See `verification.md`.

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
