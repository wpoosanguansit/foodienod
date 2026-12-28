# Proofs and Verification Map

`Foodienod.lean` is a Lean 4 model (Lean 4.37.1, no Mathlib) of the pure rules
in `src/logic.js`, of the graph edges, search, ranking, hashing, parsing, and
clamping helpers, and of the car popup toggle and fade rules shared by the web,
Android, and iOS maps. Run it with:

```bash
npm run proof
# or
lean proofs/Foodienod.lean
```

The file has 126 theorems and compiles with no errors or warnings.

## What is proved

| JS helper / rule | Lean model | Lean theorem(s) | JS test(s) / check(s) |
| --- | --- | --- | --- |
| `findDishMatches` | `Dish`, `MatchEntry`, `dishMatches`, `findMatches`, `insertEntry`, `sortEntries`, `findSorted`, `OrderedByMissing` | `match_has_valid_size`, `match_uses_every_pick`, `four_picks_can_match`, `findMatches_too_few`, `findMatches_entry_in_dishes`, `findMatches_valid`, `findMatches_has_valid_size`, `findMatches_uses_every_pick`, `findMatches_matched_length`, `findMatches_complete`, `insertEntry_mem`, `insertEntry_ordered`, `sortEntries_ordered`, `sortEntries_mem`, `findSorted_ordered`, `findSorted_mem`, `findSorted_valid`, `findSorted_complete`, `starter_pairing_finds_dish` | “findDishMatches requires at least 2 picks and uses every pick”, starter pairing test |
| `sanitizeIds` | `addUniqueEnd`, `sanitizeStep`, `sanitize` | `addUniqueEnd_mem`, `addUniqueEnd_nodup`, `addUniqueEnd_length_le`, `filter_nodup`, `map_nodup`, `sanitize_foldl_aux`, `sanitize_members_are_original_and_allowed`, `sanitize_nodup`, `sanitize_subset_allowed`, `sanitize_foldl_length_le`, `sanitize_does_not_grow` | “sanitizeIds keeps only known, unique ids” |
| `cleanText` (length limit) | `clamp n xs = xs.take n` | `clamp_respects_limit` | “text helpers trim, limit, and capitalize safely” |
| `titleCase` | `titleCaseChars` (take 60, upper-case each character) | `titleCaseChars_limit`, `titleCaseChars_keeps_length` | “text helpers trim, limit, and capitalize safely” |
| `pluralize` | `pluralizeText` | `pluralize_one`, `pluralize_many` | “text helpers trim, limit, and capitalize safely” |
| `toggleId` | `toggle id xs` | `toggle_grows_by_at_most_one`, `toggle_removes_when_present`, `toggle_adds_when_absent`, `toggle_mem_iff`, `toggle_preserves_nodup`, `toggle_twice_mem_iff` | “toggleId adds and removes an id without changing the input” |
| `dishIngredientKeys` deduplication | `dedupKeys` | `foldl_addUniqueEnd_mem`, `dedupKeys_mem`, `foldl_addUniqueEnd_nodup`, `dedupKeys_nodup`, `foldl_addUniqueEnd_length_le`, `dedupKeys_length_le` | “dishIngredientKeys returns normalized unique keys for a dish” |
| `buildFlavourGraph` edges | `buildEdges`, `ValidDishes`, `allKeys`, `countKeys` | `buildEdges_dish_mem`, `buildEdges_nodup`, `buildEdges_source_mem`, `buildEdges_target_mem`, `buildEdges_endpoints_registered`, `buildEdges_length` | “buildFlavourGraph links every sample dish and ingredient” |
| `searchDishes` filter | `search`, `tokenMatch`, `searchTokens`, `searchQuery` | `search_results_satisfy_filter`, `search_does_not_grow`, `search_keeps_nodup`, `searchTokens_tokens_present`, `searchTokens_complete`, `searchTokens_rejects_missing_token`, `searchTokens_empty_tokens`, `searchTokens_does_not_grow`, `searchQuery_empty_tokens`, `searchQuery_tokens_present`, `searchQuery_does_not_grow` | “searchDishes finds names, countries, and ingredients” |
| `searchDishes` score order | `matchBaseScore`, `relevanceScore` | `matchBaseScore_exact`, `matchBaseScore_pref`, `matchBaseScore_contains`, `matchBaseScore_none`, `matchBaseScore_le_hundred`, `matchBaseScore_ordered`, `relevanceScore_hits_monotone`, `relevanceScore_exact_at_least_other` | “searchDishes finds names, countries, and ingredients” |
| `rankPopularDishes` | `FeedItem`, `itemScore`, `sumTarget`, `RankedDish`, `insertRanked`, `sortRanked`, `keepPositive`, `rankDishes`, `Descending` | `itemScore_supported`, `itemScore_unsupported`, `sumTarget_empty`, `sumTarget_same`, `sumTarget_other`, `insertRanked_mem`, `insertRanked_descending`, `sortRanked_descending`, `sortRanked_mem`, `keepPositive_mem`, `mem_take`, `take_pairwise`, `rankDishes_descending`, `rankDishes_positive`, `rankDishes_length_le` | “rankPopularDishes ranks by current feed activity and local support” |
| `resolveSection` | `resolveSection` | `resolveSection_known`, `resolveSection_fallback`, `resolveSection_member` | “resolveSection maps hashes to a known section and falls back to the graph” |
| `parseStepLines` | `parseSteps` | `parseSteps_no_empty_line`, `parseSteps_from_input`, `parseSteps_does_not_grow` | “recipe line parsing keeps labels, amounts, and steps” |
| `parseIngredientLines` | `ParsedIngredient`, `parseIngredients` | `parseIngredients_nonempty`, `parseIngredients_does_not_grow`, `parseIngredients_fields_from_input` | “recipe line parsing keeps labels, amounts, and steps” |
| `moveSpatialNode` edge clamp | `clampTo` | `clampTo_bounds` | “moveSpatialNode moves a node freely and stops at the view edge” |
| Car popup toggle (P-057) | `PopupState`, `PopupEvent`, `popupStep` | `click_other_opens`, `click_same_car_keeps_selection`, `click_selected_open_closes`, `click_selected_closed_reopens`, `programmatic_selection_opens`, `sync_same_selected_keeps_state`, `sync_other_selected_opens`, `closed_popup_not_visible`, `click_other_resets_timer`, `click_selected_open_hides_popup` | Browser checks on web and Android, iOS UI test (verification sections 35–36) |
| Car popup fade (P-058) | `popupFadeMs`, `edgeAlpha`, `autoAlpha`, `combinedAlpha`, `popupVisible` | `autoAlpha_at_open`, `autoAlpha_zero_after_fade`, `autoAlpha_le_max`, `autoAlpha_antitone`, `autoAlpha_positive_before_fade`, `autoAlpha_at_one_three_five_six_seconds`, `edgeAlpha_le_max`, `edgeAlpha_monotone`, `edgeAlpha_at_forty`, `edgeAlpha_saturates`, `combinedAlpha_le_auto`, `combinedAlpha_le_edge`, `combinedAlpha_le_max`, `combinedAlpha_zero_after_fade`, `combinedAlpha_full_at_open`, `combinedAlpha_monotone_edge`, `reopened_popup_is_full_at_click`, `popup_hides_after_five_seconds`, `popupVisible_iff` | Opacity readings in Chrome and Brave (section 36); no JS unit test for the popup state machine |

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

The matching model treats normalized keys and dish ids as natural numbers, and
proves the filter, matched count, completeness, uniqueness of edges, and
sorted-by-missing order. The sanitize model keeps input order, drops ids that
are not allowed, drops duplicates, and never grows the input. The sanitize
model matches the JS rule `typeof id === 'string' && allowed.has(id)` because
the type of the id is fixed by the Lean type.

## What is tested in JS but not proved in Lean

These helpers have concrete unit tests in `tests/logic.test.js` but are not modelled in Lean:

- `normalizeIngredient`: Unicode, punctuation, aliases, and simple plural rules (the Lean model starts from already-normalized keys).
- `searchDishes`: the exact substring matching and ranking score formula are modelled as abstract booleans and hit counts; the string search itself is tested in JS.
- `parseIngredientLines` and `parseStepLines`: text splitting on new lines and `|`, and whitespace trim and collapse, are abstracted to clamped lists and non-empty filters.
- `titleCase`: Unicode casing and word boundaries are simplified to `Char.toUpper` over a clamped list.
- `buildFlavourGraph`: node fields, labels, emoji choice, and catalog lookup are not modelled; only the edge list uniqueness and endpoints are proved.
- `layoutFlavourGraph`: deterministic force layout, bounds, and compact mode. The layout algorithm itself is not proved in Lean (assumption A-025).
- `rankPopularDishes`: the tie-break by dish name and id is tested in JS; the Lean model proves positive scores, descending order, and the limit.
- Data invariants: every starter pairing matches a real dish; every seed recipe has country, origin, story, at least 2 ingredients, and at least 3 steps.
- Car map simulation: road picking, 1,000-car determinism, movement bounds, 7 m spacing, lanes, respawn, speed bands, drivers, and the Effect runtime (`tests/map-web.test.ts`); the Lean popup model does not cover the map simulation, timers, or rendering.
- 3D projection and drag: `projectSpatialNode`, `projectSpatialScene`, and `moveSpatialNode` use floating-point trigonometry; only the drag bound (`clampTo_bounds`) is proved.

## What is not covered by Lean at all

- DOM rendering, CSS, responsive layout, and accessibility behaviour.
- Timers and animation frames (`requestAnimationFrame`, the Android 50 ms loop, the iOS 20 Hz `Timer`), MapLibre popup placement, mouse/touch hit testing, and floating-point opacity.
- Event handlers, dialogs, focus management, clipboard, localStorage, service worker, and fetch.
- Rendering safety (`escapeHtml`) and XSS resistance beyond code inspection.

Those parts are checked by the headless Chrome/Brave runs, the Android emulator
run, the iOS UI test, and the screenshots in `doc/verification.md`. The scope
choice is recorded as assumptions A-014, A-015, A-083, and A-084 in
`doc/assumptions.md`.
