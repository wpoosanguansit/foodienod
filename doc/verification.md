# Verification Record

- **Date:** 2026-12-25
- **Environment:** macOS (darwin), Node v26.15.1, npm 11.21.3, Python 3.14.6, Lean 4.37.1, headless Google Chrome 159, Chrome DevTools Protocol for device emulation and scripted interaction.
- **Local server:** `npm start` → `python3 -m http.server 4173 --bind 127.0.0.1` → HTTP 200 at `http://127.0.0.1:4173/`.

## 1. Automated checks

### Syntax and unit tests — `npm run check`

Result: **exit 0; 9 tests, 9 pass, 0 fail.**

```text
✔ toggleId adds and removes an id without changing the input
✔ sanitizeIds keeps only known, unique ids
✔ text helpers trim, limit, and capitalize safely
✔ normalizeIngredient handles plurals, aliases, and punctuation
✔ findDishMatches requires all picks and a 2 or 3 pick selection
✔ every starter pairing has at least one real dish
✔ searchDishes finds names, countries, and ingredients
✔ recipe line parsing keeps labels, amounts, and steps
✔ seed recipes carry complete detail for every dish
```

All six `src/*.js` files also pass `node --check`.

### Lean proofs — `npm run proof`

Result: **exit 0, no warnings.**

Command: `lean proofs/Foodienod.lean` (Lean 4.37.1, no Mathlib).

The file checks these declarations:

- `match_has_valid_size` and `match_uses_every_pick`
- `four_picks_do_not_match`
- `sanitize_members_are_original_and_allowed` and `sanitize_does_not_grow`
- `clamp_respects_limit`
- `toggle_grows_by_at_most_one`
- `search_results_satisfy_filter`

See `proofs/README.md` for how each theorem maps to `src/logic.js` and where the formal model stops.

### PWA files and service-worker registration

- `node --check sw.js` → exit 0.
- `manifest.webmanifest` parsed as JSON: name “Foodienod”, icons `assets/icon-192.png` (192×192), `assets/icon-512.png` (512×512), and `assets/favicon.svg` (any).
- In headless Chrome at `http://127.0.0.1:4173/`, `navigator.serviceWorker.ready` resolved with active worker `http://127.0.0.1:4173/sw.js`, scope `http://127.0.0.1:4173/`, and cache `foodienod-shell-v1`.

## 2. Browser render check

Headless Chrome `--dump-dom` after module execution showed:

| Check | Observed |
| --- | --- |
| Feed cards on initial Popular tab | 4 |
| Chef highlight cards | 2 |
| Local offer cards | 4 |
| Empty graph state present initially | Yes (`.graph-empty`) |
| Initial feed page errors | None from page code |

Browser process logs on macOS contained only headless display-link/task-policy noise, not page exceptions.

## 3. Scripted interaction smoke (Chrome DevTools Protocol)

Fresh state was cleared first. The scripted run used real DOM clicks and form submits. Results:

| Flow | Observed |
| --- | --- |
| Initial studio state | Empty graph prompt shown |
| Pick Tomato + Basil | Match title “Margherita Pizza”; 3 SVG paths (2 dish curves + 1 pairing line) |
| Click graph dish | Recipe dialog opens; title “Margherita Pizza”; 5 steps; origin “Italy · Naples, Campania” |
| Add Mozzarella as third pick | Match remains “Margherita Pizza” |
| Select three incompatible picks, then use “Peach + miso” pairing | No-match state shows pairing buttons; pairing result is “Miso Peach Sorbet” |
| Remove Peach, add custom “Lime” with Miso selected | “Miso Peach Sorbet” (custom ingredient matches the recipe) |
| Add Tomato as third pick | Count “3 / 3”; 10 unselected featured chips disabled |
| Search “shakshuka” | First result “Shakshuka”; opens recipe with 5 steps |
| Post tasting note as Sam for Miso Ramen | New tab active; new card first; dish “Miso Ramen”; no form error |
| Click support on new note | Count 0 → 1; button active |
| Submit recipe “Lemon Orzo” (Greece, Crete, story, 3 ingredients, 3 steps) | Dialog closes; no form error; New feed first dish “Lemon Orzo”; recipe appears in tasting-note select |
| Search “Lemon Orzo” | First result “Lemon Orzo”; recipe dialog shows origin “Greece · Crete” and the submitted story |
| Filter offers to Riverside | 2 offer cards |
| Save first Riverside offer | Saved count 0 → 1; pressed state true |
| Reload page | Saved count still 1; Lemon Orzo still in dish select; New feed first dish still Lemon Orzo; second card support count still 1 and active |
| Page console errors during run | 0 |

## 4. Layout and visual review

Measured in headless Chrome with device metrics override:

| Viewport | `innerWidth` | `scrollWidth` | Horizontal overflow |
| --- | --- | --- | --- |
| Desktop 1440 × 1000 | 1440 | 1440 | None |
| Mobile 390 × 844 (mobile mode, DPR 2) | 390 | 390 | None |

Screenshots reviewed after capture:

- `doc/screenshots/desktop-full.jpg` — full page at 1440 px, 4257 px tall.
- `doc/screenshots/mobile-full.jpg` — full page at 390 CSS px, 7657 CSS px tall.
- `doc/screenshots/studio-graph.jpg` — Tomato + Basil selected: ingredient chips, SVG graph, dish node, and match panel with alternative match.
- `doc/screenshots/recipe-dialog.jpg` — Margherita Pizza dialog: origin, tags, ingredient amounts, chef’s note, numbered method, story, close controls.
- A mobile recipe dialog viewport and a mobile selected-graph view were also inspected during the same run; the graph stacks ingredients across the top and places the dish node below, and the dialog keeps its close button inside the hero.

Visual findings: clean, consistent, readable at both widths; no clipped content; no overlapping controls. A harmless artifact during review: a first mobile crop looked cut off because the PNG was 780 raw pixels wide at DPR 2 and was cropped at 390 raw pixels. Downscaling the full image to 390 CSS pixels showed the complete layout, matching the `scrollWidth` measurement.

## 5. Documentation checks

- `doc/requirements.md` has P-001 to P-012 in order with verbatim prompt quotes and R1–R21 mapped to status and evidence.
- `doc/thinking-log.md` has T-001 to T-009 in order.
- `doc/assumptions.md` has A-001 to A-024.
- `doc/decisions.md` has D-001 to D-016.
- `doc/task-plan.md` and `doc/board-tasks.csv` contain the plan and 27 task rows.
- `README.md` and `doc/README.md` point to the docs and run commands.

## 6. Not verified / blocked

| Item | Status | Reason / next step |
| --- | --- | --- |
| GitHub push | **Blocked** | `gh auth status` reports no login; `GH_TOKEN`/`GITHUB_TOKEN` are absent; no remote exists. Local Git commit created. Next: `gh auth login`, add the correct `origin` URL, then `git push -u origin main`. |
| Task-board distribution | **Blocked** | No board CLI or board tool was available; Rex sessions are terminal workspaces and were left unchanged. Import `doc/board-tasks.csv` once a board is connected. |
| PWA install and offline mode on a physical phone | Not checked | Service worker registration and caching were verified on localhost. The actual install prompt, standalone launch, and offline reload on physical iOS/Android devices were not exercised. |
| Safari, Firefox, and older browsers | Not checked | Only headless Chrome was tested. |
| Screen-reader and formal WCAG audit | Not checked | Best-effort semantics, labels, focus handling, and live regions are present. |
| Real multi-user sync | Not applicable yet | No backend. All notes, recipes, support, and saves stay in one browser profile. |
| Real offers or promotions | Not applicable yet | Offers are fictional and labelled “Demo offer”. |
| Clipboard success in every context | Partly checked by code path, not end-to-end | Headless run did not assert clipboard contents; the UI falls back to “Copy failed” with instructions to copy by hand. |
| Lean proofs for DOM/UI code | Not claimed | Lean covers the pure rule model only. See assumptions A-014 and A-015. |

## 7. Local Git state

- The project was initialised as a Git repository on branch `main` and committed locally.
- Final commit hash: run `git log -1 --oneline` in the project root.
- Remote: not configured.
