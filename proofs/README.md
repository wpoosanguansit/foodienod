# Proofs and Verification Map

`Foodienod.lean` is a Lean 4 model (Lean 4.37.1, no Mathlib) of the pure rules
in `src/logic.js`, `src/state.js`, `src/view-helpers.js`, the shared car map
contract and simulation rules, and the car popup toggle and fade rules shared
by the web, Android, and iOS maps. Run it with:

```bash
npm run proof
# or
lean proofs/Foodienod.lean
```

The file has 224 theorems and compiles with no errors or warnings.

## What is proved

| JS helper / rule | Lean model | Lean theorem(s) | JS test(s) / check(s) |
| --- | --- | --- | --- |
| `findDishMatches` | `Dish`, `MatchEntry`, `dishMatches`, `findMatches`, `insertEntry`, `sortEntries`, `findSorted`, `OrderedByMissing` | `match_has_valid_size`, `match_uses_every_pick`, `four_picks_can_match`, `no_match_under_two`, `findMatches_too_few`, `findMatches_entry_in_dishes`, `findMatches_valid`, `findMatches_has_valid_size`, `findMatches_uses_every_pick`, `findMatches_matched_length`, `findMatches_complete`, `insertEntry_mem`, `insertEntry_ordered`, `sortEntries_ordered`, `sortEntries_mem`, `findSorted_ordered`, `findSorted_mem`, `findSorted_valid`, `findSorted_complete`, `starter_pairing_finds_dish` | “findDishMatches requires at least 2 picks and uses every pick”, starter pairing test |
| `sanitizeIds` | `addUniqueEnd`, `sanitizeStep`, `sanitize` | `addUniqueEnd_mem`, `addUniqueEnd_nodup`, `addUniqueEnd_length_le`, `filter_nodup`, `map_nodup`, `sanitize_foldl_aux`, `sanitize_members_are_original_and_allowed`, `sanitize_nodup`, `sanitize_subset_allowed`, `sanitize_foldl_length_le`, `sanitize_does_not_grow` | “sanitizeIds keeps only known, unique ids” |
| `normalizeIngredient` | `lowerChar`, `isSpaceC`, `isAllowedC`, `sanitizeChar`, `collapseSpaces`, `dropWhileC`, `trimTail`, `trimEnds`, `cleanChars`, `endsWith`, `aliases`, `lookupAlias`, `stripPlural`, `normalize` | `length_dropWhileC_le`, `length_trimTail_le`, `length_trimEnds_le`, `length_collapseSpaces_le`, `length_cleanChars_le`, `isAllowedC_sanitizeChar`, `normalize_tomatoes`, `normalize_black_beans`, `normalize_ramen_noodles`, `normalize_peaches_punctuation`, `normalize_couscous`, `normalize_empty`, `normalize_chillies`, `normalize_ies_plural`, `normalize_keeps_ss`, `normalize_keeps_us`, `normalize_basil` | “normalizeIngredient lowercases, trims, maps aliases, and strips plurals” |
| `cleanText` (length limit) | `clamp n xs = xs.take n` | `clamp_respects_limit` | “text helpers trim, limit, and capitalize safely” |
| `titleCase` | `titleCaseChars` (take 60, upper-case each character) | `titleCaseChars_limit`, `titleCaseChars_keeps_length` | “text helpers trim, limit, and capitalize safely” |
| `truncateLabel` | `truncateLabel`, `trimTail` | `truncateLabel_length_le`, `truncateLabel_short` | “text helpers trim, limit, and capitalize safely” |
| `escapeHtml` (`esc`) | `escChar`, `esc` | `escChar_length_ge`, `esc_length_ge`, `esc_lt`, `esc_gt`, `esc_amp`, `esc_dquote`, `esc_squote` | “text helpers trim, limit, and capitalize safely” |
| `ariaBool` | `ariaBool` | `ariaBool_true`, `ariaBool_false` | "text helpers trim, limit, and capitalize safely" |
| `pluralize` | `pluralizeText` | `pluralize_one`, `pluralize_many` | “text helpers trim, limit, and capitalize safely” |
| `toggleId` | `toggle id xs` | `toggle_grows_by_at_most_one`, `toggle_removes_when_present`, `toggle_adds_when_absent`, `toggle_mem_iff`, `toggle_preserves_nodup`, `toggle_twice_mem_iff` | “toggleId adds and removes an id without changing the input” |
| `dishIngredientKeys` deduplication | `dedupKeys`, `dishKeys` | `foldl_addUniqueEnd_mem`, `dedupKeys_mem`, `foldl_addUniqueEnd_nodup`, `dedupKeys_nodup`, `foldl_addUniqueEnd_length_le`, `dedupKeys_length_le`, `dishKeys_nodup`, `dishKeys_mem`, `dishKeys_are_normalized_unique` | “dishIngredientKeys returns normalized unique keys for a dish” |
| `buildFlavourGraph` edges | `buildEdges`, `ValidDishes`, `allKeys`, `countKeys` | `buildEdges_dish_mem`, `buildEdges_nodup`, `buildEdges_source_mem`, `buildEdges_target_mem`, `buildEdges_endpoints_registered`, `buildEdges_length` | “buildFlavourGraph links every sample dish and ingredient” |
| `searchDishes` filter | `search`, `tokenMatch`, `searchTokens`, `searchQuery` | `search_results_satisfy_filter`, `search_does_not_grow`, `search_keeps_nodup`, `searchTokens_tokens_present`, `searchTokens_complete`, `searchTokens_rejects_missing_token`, `searchTokens_empty_tokens`, `searchTokens_does_not_grow`, `searchQuery_empty_tokens`, `searchQuery_tokens_present`, `searchQuery_does_not_grow` | “searchDishes finds names, countries, and ingredients” |
| `searchDishes` score order | `matchBaseScore`, `relevanceScore` | `matchBaseScore_exact`, `matchBaseScore_pref`, `matchBaseScore_contains`, `matchBaseScore_none`, `matchBaseScore_le_hundred`, `matchBaseScore_ordered`, `relevanceScore_hits_monotone`, `relevanceScore_exact_at_least_other` | “searchDishes finds names, countries, and ingredients” |
| `rankPopularDishes` | `FeedItem`, `itemScore`, `sumTarget`, `RankedDish`, `insertRanked`, `sortRanked`, `keepPositive`, `rankDishes`, `Descending` | `itemScore_supported`, `itemScore_unsupported`, `sumTarget_empty`, `sumTarget_same`, `sumTarget_other`, `insertRanked_mem`, `insertRanked_descending`, `sortRanked_descending`, `sortRanked_mem`, `keepPositive_mem`, `mem_take`, `take_pairwise`, `rankDishes_descending`, `rankDishes_positive`, `rankDishes_length_le` | “rankPopularDishes ranks by current feed activity and local support” |
| `resolveSection` | `resolveSection` | `resolveSection_known`, `resolveSection_fallback`, `resolveSection_member` | “resolveSection maps hashes to a known section and falls back to the graph” |
| `parseStepLines` | `parseSteps` | `parseSteps_no_empty_line`, `parseSteps_from_input`, `parseSteps_does_not_grow` | “recipe line parsing keeps labels, amounts, and steps” |
| `parseIngredientLines` | `ParsedIngredient`, `parseIngredients` | `parseIngredients_nonempty`, `parseIngredients_does_not_grow`, `parseIngredients_fields_from_input` | “recipe line parsing keeps labels, amounts, and steps” |
| `moveSpatialNode` edge clamp | `clampTo` | `clampTo_bounds` | “moveSpatialNode moves a node freely and stops at the view edge” |
| Picker order (`state.js`) | `pickerAll` | `picker_selected_present`, `picker_rest_present`, `picker_selected_and_rest_disjoint`, `picker_nodup` | Picker tests in `tests/state.test.js` |
| Recipe validation | `RecipeDraft`, `AcceptableRecipe` | `acceptable_recipe_has_name_country_story`, `acceptable_recipe_has_two_ingredients`, `acceptable_recipe_has_three_steps` | “recipe submission validates” tests |
| Local feed rules | `submitPost`, `feedTop4` | `submitPost_valid_caps_feed`, `submitPost_invalid_keeps_feed`, `feedTop4_length_le` | “community feed keeps local posts” and “local feed shows up to four items” tests |
| Car speed bands | `SpeedBand`, `bandRank`, `speedBand` | `speedBand_fast`, `speedBand_slow`, `speedBand_medium`, `speedBand_monotone`, `speedBand_band_cases` | Map simulation tests (`tests/map-web.test.ts`, Android, iOS) |
| Car id parsing | `carIndex?`, `carNumber` | `carId_roundtrip`, `carId_zero_out_of_range`, `carId_too_large_out_of_range`, `carIndex_valid` | Map selection tests |
| Car movement and respawn | `advance` | `advance_no_respawn`, `advance_forward_respawn`, `advance_backward_respawn`, `advance_respawn_count`, `advance_bounds` | Map simulation movement and respawn tests |
| Simulation dt clamp | `clamp01` | `clamp01_bounds`, `clamp01_caps_high`, `clamp01_caps_low`, `clamp01_keeps_mid` | Map tick and pause tests |
| Follow zoom and zoom buttons | `followZoom`, `ZoomCommand`, `requestZoom`, `cycleScale` | `followZoom_at_least_current`, `followZoom_at_least_min`, `requestZoom_zero`, `requestZoom_nonzero`, `cycleScale_index_lt` | Zoom button and follow-control tests |
| Map controls | `applyMapSelect`, `applySpeed` | `applyMapSelect_valid`, `applyMapSelect_invalid`, `applySpeed_allowed`, `applySpeed_rejected`, `applySpeed_idempotent` | Map control tests |
| Minimum gap on one road | `Gapped`, `enforceDown`, `GappedUp`, `reflect`, `enforceUp` | `min_gap_step`, `enforceDown_gapped_some`, `enforceDown_gapped`, `reflect_reflect`, `enforceDown_all_le`, `gapped_reflect_up`, `reflect_all_le`, `enforceDown_all_le_of_none`, `enforceUp_gapped` | 7 m spacing and opposite-lane tests |
| Weighted road picking | `pickIdx` | `pickIdx_eq_length_of_all_lt`, `pickIdx_sound` | Road choice tests |
| Car popup toggle (P-057) | `PopupState`, `PopupEvent`, `popupStep` | `click_other_opens`, `click_same_car_keeps_selection`, `click_selected_visible_closes`, `click_selected_open_closes`, `click_selected_closed_reopens`, `click_selected_after_fade_reopens`, `programmatic_selection_opens`, `sync_same_selected_keeps_state`, `sync_other_selected_opens`, `closed_popup_not_visible`, `click_other_resets_timer`, `click_selected_open_hides_popup`, `popup_visible_at_open`, `click_close_then_reopen` | Browser checks on web and Android, iOS UI test (verification sections 35–36) |
| Car popup fade (P-058) | `popupFadeMs`, `edgeAlpha`, `autoAlpha`, `combinedAlpha`, `popupVisible` | `autoAlpha_at_open`, `autoAlpha_zero_after_fade`, `autoAlpha_pos_iff`, `autoAlpha_eq_sub`, `autoAlpha_step`, `autoAlpha_le_max`, `autoAlpha_antitone`, `autoAlpha_positive_before_fade`, `autoAlpha_at_one_three_five_six_seconds`, `edgeAlpha_le_max`, `edgeAlpha_monotone`, `edgeAlpha_antitone`, `edgeAlpha_zero_of_le`, `edgeAlpha_full_of_ge`, `edgeAlpha_zero_iff`, `edgeAlpha_at_forty`, `edgeAlpha_saturates`, `combinedAlpha_le_auto`, `combinedAlpha_le_edge`, `combinedAlpha_le_max`, `combinedAlpha_zero_after_fade`, `combinedAlpha_full_at_open`, `combinedAlpha_zero_iff`, `combinedAlpha_monotone_edge`, `combinedAlpha_antitone_elapsed`, `combinedAlpha_antitone_edge`, `reopened_popup_is_full_at_click`, `popup_hides_after_five_seconds`, `popupVisible_iff`, `popupVisible_time_iff`, `click_selected_faded_reopens_full` | Opacity readings in Chrome and Brave (section 36); no JS unit test for the popup state machine |

The popup model matches the rules in `components/map/web/map-view.ts`,
`components/map/mobile/android/.../CarMapController.kt`, and
`components/map/mobile/ios/.../FoodienodMapController.swift`: a click on another
car selects it and opens its popup; a click on the selected car closes the
popup only while the popup is visible at the click time and keeps the
selection; a click after the fade reopens it with a new timer, even if the open
flag was still set; an explicit programmatic selection opens the popup; a web
state sync for the same car keeps a closed popup closed. Opacity is the smaller
of the edge fade and the auto fade (`1 - elapsed / 5000`), and the popup is not
visible once 5 seconds have passed since it opened. The model uses natural
numbers scaled by 5000 for the auto fade and by 80 for the edge fade, so it
proves the ordering and end points, not floating-point rounding.

The matching model treats normalized keys and dish ids as natural numbers, and
proves the filter, matched count, completeness, uniqueness of edges, and
sorted-by-missing order. The sanitize model keeps input order, drops ids that
are not allowed, drops duplicates, and never grows the input. The sanitize
model matches the JS rule `typeof id === 'string' && allowed.has(id)` because
the type of the id is fixed by the Lean type.

The normalization model works on `List Char`: it lowercases ASCII letters,
turns disallowed characters into spaces, collapses spaces, trims both ends,
looks up aliases, and applies the `ies` and `s` plural rules. The concrete
examples `normalize_*` match the ASCII cases in `tests/logic.test.js`. The
`truncateLabel` model takes at most `maxLen` characters and appends `…` when it
cuts, with the trailing trim on the prefix. The `esc` model expands the five
special characters and never shortens the text.

The car map models use natural numbers, integers, and lists: speed bands have
the expected thresholds and are monotone; car ids round-trip and reject `0` or
ids above the count; one tick moves by `dir * speed * dt` and wraps at the
road end with a respawn flag whose next distance is inside the next road;
`clamp01` keeps a value in `[0, 1]`; follow zoom is at least 152 and at least
the current zoom; a zero zoom delta does not change the command; map selection
accepts only in-range car ids; the speed scale is applied only when it is in
the allow-list; minimum 7 m gaps hold forward and backward on one road; and
the weighted road picker returns a valid index or the end of the cumulative
list.

## What is tested in JS but not proved in Lean

These helpers have concrete unit tests in `tests/logic.test.js` but are not
fully modelled in Lean:

- `normalizeIngredient`: the regex whitespace and Unicode handling and the
  exact 60-character `cleanText` step before punctuation cleanup are tested in
  JS; the Lean model covers ASCII case, allowed characters, space collapse and
  trim, aliases, and plural branches.
- `searchDishes`: the exact substring matching and ranking score formula are
  modelled as abstract booleans and hit counts; the string search itself is
  tested in JS.
- `parseIngredientLines` and `parseStepLines`: text splitting on new lines and
  `|`, and whitespace trim and collapse, are abstracted to clamped lists and
  non-empty filters.
- `titleCase`: Unicode casing and word boundaries are simplified to
  `Char.toUpper` over a clamped list.
- `truncateLabel` and `escapeHtml`: the length limit, trailing trim, ellipsis,
  and the five character escapes are modelled; HTML parsing and full XSS
  resistance are not.
- `buildFlavourGraph`: node fields, labels, emoji choice, and catalog lookup
  are not modelled; only the edge list uniqueness and endpoints are proved.
- `layoutFlavourGraph`: deterministic force layout, bounds, and compact mode.
  The layout algorithm itself is not proved in Lean (assumption A-025).
- `rankPopularDishes`: the tie-break by dish name and id is tested in JS; the
  Lean model proves positive scores, descending order, and the limit.
- Data invariants: every starter pairing matches a real dish; every seed
  recipe has country, origin, story, at least 2 ingredients, and at least 3
  steps. The Lean `AcceptableRecipe` predicate covers the shape, not the seed
  data itself.
- Car map simulation: road geometry and the weighted road table, lanes,
  drivers, destination data, the 1,000-car deterministic integration, map
  projection to screen space, and the Effect/Arrow-KT/Bow runtimes are tested
  in `tests/map-web.test.ts` and the mobile tests; the Lean model covers the
  pure rules listed above.
- 3D projection and drag: `projectSpatialNode`, `projectSpatialScene`, and
  `moveSpatialNode` use floating-point trigonometry; only the drag bound
  (`clampTo_bounds`) is proved.

## What is not covered by Lean at all

- DOM rendering, CSS, responsive layout, and accessibility behaviour.
- Timers and animation frames (`requestAnimationFrame`, the Android 50 ms loop, the iOS 20 Hz `Timer`), MapLibre popup placement, mouse/touch hit testing, and floating-point opacity.
- Event handlers, dialogs, focus management, clipboard, localStorage, service worker, and fetch.
- Rendering safety beyond escaping the five characters (`&`, `<`, `>`, `"`, `'`), and full XSS resistance.
- The Rust database implementation; it is covered by `cargo test` and cluster runs, not Lean.

Those parts are checked by the headless Chrome/Brave runs, the Android emulator
run, the iOS UI test, and the screenshots in `doc/verification.md`. The scope
choice is recorded as assumptions A-014, A-015, A-083, A-084, and A-085 in
`doc/assumptions.md`.
