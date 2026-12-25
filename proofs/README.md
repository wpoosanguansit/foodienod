# Proofs and Verification Map

`Foodienod.lean` is a Lean 4 model (Lean 4.37.1, no Mathlib) of the pure rules in `src/logic.js`. Run it with:

```bash
npm run proof
# or
lean proofs/Foodienod.lean
```

## What is proved

| JS helper / rule | Lean model | Lean theorem(s) | JS test(s) |
| --- | --- | --- | --- |
| `findDishMatches` | `ValidSelection` (`2 ≤ n`), `AllPicksUsed`, `DishMatches` | `match_has_valid_size`, `match_uses_every_pick`, `four_picks_can_match` | “findDishMatches requires at least 2 picks and uses every pick”; starter pairing test |
| `sanitizeIds` | `sanitize allowed xs = xs.filter (x ∈ allowed)` | `sanitize_members_are_original_and_allowed`, `sanitize_does_not_grow` | “sanitizeIds keeps only known, unique ids” |
| `cleanText` (length limit) | `clamp n xs = xs.take n` | `clamp_respects_limit` | “text helpers trim, limit, and capitalize safely” |
| `toggleId` | `toggle id xs` | `toggle_grows_by_at_most_one` | “toggleId adds and removes an id without changing the input” |
| `searchDishes` (filter soundness) | `search keep xs = xs.filter keep` | `search_results_satisfy_filter` | “searchDishes finds names, countries, and ingredients” |

## What is tested in JS but not proved in Lean

These helpers have concrete unit tests in `tests/logic.test.js` but are not modelled in Lean:

- `normalizeIngredient`: Unicode, punctuation, aliases, and simple plural rules.
- `searchDishes`: ranking scores and tie-breaks.
- `parseIngredientLines` and `parseStepLines`: text splitting and trimming.
- `titleCase`, `pluralize`: display formatting.
- `buildFlavourGraph`: node and edge construction from dishes and ingredients.
- `layoutFlavourGraph`: deterministic force layout, bounds, and compact mode. The layout algorithm itself is not proved in Lean (assumption A-025).
- `resolveSection`: maps a URL hash to a known section id and falls back to the graph; tested in JS only (display helper).
- `rankPopularDishes`: adds feed likes/backs per dish plus local support, drops zero scores, sorts by score then name, and takes the top N; tested in JS only (display ordering at the moment of render, assumption A-029).
- `dishIngredientKeys`: returns the normalized, unique ingredient keys of a dish (used by “Show on the graph”, P-022); tested in JS only.
- Data invariants: every starter pairing matches a real dish; every seed recipe has country, origin, story, at least 2 ingredients, and at least 3 steps.

## What is not covered by Lean at all

- DOM rendering, CSS, responsive layout, and accessibility behaviour.
- Event handlers, dialogs, focus management, clipboard, localStorage, service worker, and fetch.
- Rendering safety (`escapeHtml`) and XSS resistance beyond code inspection.

Those parts are checked by the headless Chrome smoke run and screenshots in `doc/verification.md`. The scope choice is recorded as assumptions A-014 and A-015 in `doc/assumptions.md`.
