# Proofs and Verification Map

`Foodienod.lean` is a Lean 4 model (Lean 4.37.1, no Mathlib) of the pure rules
in `src/logic.js` and of the car popup toggle and fade rules shared by the web,
Android, and iOS maps. Run it with:

```bash
npm run proof
# or
lean proofs/Foodienod.lean
```

## What is proved

| JS helper / rule | Lean model | Lean theorem(s) | JS test(s) / check(s) |
| --- | --- | --- | --- |
| `findDishMatches` | `ValidSelection` (`2 ≤ n`), `AllPicksUsed`, `DishMatches` | `match_has_valid_size`, `match_uses_every_pick`, `four_picks_can_match` | “findDishMatches requires at least 2 picks and uses every pick”; starter pairing test |
| `sanitizeIds` | `sanitize allowed xs = xs.filter (x ∈ allowed)` | `sanitize_members_are_original_and_allowed`, `sanitize_does_not_grow` | “sanitizeIds keeps only known, unique ids” |
| `cleanText` (length limit) | `clamp n xs = xs.take n` | `clamp_respects_limit` | “text helpers trim, limit, and capitalize safely” |
| `toggleId` | `toggle id xs` | `toggle_grows_by_at_most_one` | “toggleId adds and removes an id without changing the input” |
| `searchDishes` (filter soundness) | `search keep xs = xs.filter keep` | `search_results_satisfy_filter` | “searchDishes finds names, countries, and ingredients” |
| Car popup toggle (P-057) | `PopupState`, `PopupEvent`, `popupStep` | `click_other_opens`, `click_same_car_keeps_selection`, `click_selected_open_closes`, `click_selected_closed_reopens`, `programmatic_selection_opens`, `sync_same_selected_keeps_state`, `closed_popup_not_visible` | Browser checks on web and Android, iOS UI test (verification sections 35–36) |
| Car popup fade (P-058) | `popupFadeMs`, `edgeAlpha`, `autoAlpha`, `combinedAlpha`, `popupVisible` | `autoAlpha_at_open`, `autoAlpha_zero_after_fade`, `autoAlpha_le_max`, `autoAlpha_antitone`, `edgeAlpha_le_max`, `combinedAlpha_le_auto`, `combinedAlpha_le_edge`, `combinedAlpha_zero_after_fade`, `combinedAlpha_full_at_open`, `reopened_popup_is_full_at_click`, `popup_hides_after_five_seconds` | Opacity readings in Chrome and Brave (section 36); no JS unit test for the popup state machine |

The popup model matches the rules in `components/map/web/map-view.ts`,
`components/map/mobile/android/.../CarMapController.kt`, and
`components/map/mobile/ios/.../FoodienodMapController.swift`: a click on another
car selects it and opens its popup; a second click on the selected car closes
the popup and keeps the selection; a click after the fade reopens it with a new
timer; an explicit programmatic selection opens the popup; a web state sync for
the same car keeps a closed popup closed. Opacity is the smaller of the edge
fade and the auto fade (`1 - elapsed / 5000`), and the popup is not visible
once 5 seconds have passed since it opened. The model uses natural numbers
scaled by 5000 for the auto fade and by 80 for the edge fade, so it proves the
ordering and end points, not floating-point rounding.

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
- Car map simulation: road picking, 1,000-car determinism, movement bounds, 7 m spacing, lanes, respawn, speed bands, drivers, and the Effect runtime (`tests/map-web.test.ts`); the Lean popup model does not cover the map simulation, timers, or rendering.

## What is not covered by Lean at all

- DOM rendering, CSS, responsive layout, and accessibility behaviour.
- Timers and animation frames (`requestAnimationFrame`, the Android 50 ms loop, the iOS 20 Hz `Timer`), MapLibre popup placement, mouse/touch hit testing, and floating-point opacity.
- Event handlers, dialogs, focus management, clipboard, localStorage, service worker, and fetch.
- Rendering safety (`escapeHtml`) and XSS resistance beyond code inspection.

Those parts are checked by the headless Chrome/Brave runs, the Android emulator
run, the iOS UI test, and the screenshots in `doc/verification.md`. The scope
choice is recorded as assumptions A-014, A-015, and A-083 in
`doc/assumptions.md`.
