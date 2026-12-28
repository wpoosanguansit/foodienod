# Proofs and Verification Map

`Foodienod.lean` is a Lean 4 model (Lean 4.37.1, no Mathlib) of the pure rules
in `src/logic.js`, `src/state.js`, `src/view-helpers.js`, the shared car map
contract and simulation rules, the layout branch and clamp, and the car popup
toggle and fade rules shared by the web, Android, and iOS maps. `SeedData.lean`
is generated from the live seed data in `src/` and the live map contract, driver,
and road data by `scripts/lean-data.mjs`; it proves the seed recipe, starter
pairing, contract, driver, and road invariants. `UsaMap.lean` is the pure-rule
model for the USA map and location boards in `components/usa-map/`; `UsaSeedData.lean`
is generated from the shared USA contract, state, city, and place data by
`scripts/lean-usa-data.mjs`. Run the proofs with:

```bash
npm run proof
# or
node scripts/lean-data.mjs
node scripts/lean-usa-data.mjs
node scripts/run-lean.mjs
node scripts/check-proof-map.mjs
```

The proofs have 444 theorems (338 in `Foodienod.lean`, 35 in `SeedData.lean`,
51 in `UsaMap.lean`, and 20 in `UsaSeedData.lean`) and compile with no errors or
warnings. `scripts/run-lean.mjs` runs Lean on `Foodienod.lean`, `SeedData.lean`
(which imports it), `UsaMap.lean`, and `UsaSeedData.lean` (which imports
`UsaMap.lean`), and fails on a non-zero Lean exit, an error, a warning, or `sorry`;
`scripts/check-proof-map.mjs` fails when this map is stale, a theorem is
missing, names repeat, or a proof uses `sorry`, `admit`, `axiom`, `unsafe`, or
`native_decide`. `npm run proof` regenerates `SeedData.lean`, runs Lean through
the gate, and checks this map.
`npm run build` runs `npm run proof` first, so the build stops with a non-zero
exit when Lean or the proof map fails.

## What is proved

| JS helper / rule | Lean model | Lean theorem(s) | JS test(s) / check(s) |
| --- | --- | --- | --- |
| `findDishMatches` | `Dish`, `MatchEntry`, `dishMatches`, `findMatches`, `insertEntry`, `sortEntries`, `findSorted`, `OrderedByMissing` | `match_has_valid_size`, `match_uses_every_pick`, `four_picks_can_match`, `no_match_under_two`, `findMatches_too_few`, `findMatches_entry_in_dishes`, `findMatches_valid`, `findMatches_has_valid_size`, `findMatches_uses_every_pick`, `findMatches_matched_length`, `findMatches_complete`, `insertEntry_mem`, `insertEntry_ordered`, `sortEntries_ordered`, `sortEntries_mem`, `findSorted_ordered`, `findSorted_mem`, `findSorted_valid`, `findSorted_complete`, `starter_pairing_finds_dish` | “findDishMatches requires at least 2 picks and uses every pick”, starter pairing test |
| `sanitizeIds` | `addUniqueEnd`, `sanitizeStep`, `sanitize` | `addUniqueEnd_mem`, `addUniqueEnd_nodup`, `addUniqueEnd_length_le`, `filter_nodup`, `map_nodup`, `sanitize_foldl_aux`, `sanitize_members_are_original_and_allowed`, `sanitize_nodup`, `sanitize_subset_allowed`, `sanitize_foldl_length_le`, `sanitize_does_not_grow` | “sanitizeIds keeps only known, unique ids” |
| `normalizeIngredient` | `lowerChar`, `isSpaceC`, `isAllowedC`, `sanitizeChar`, `collapseSpaces`, `dropWhileC`, `trimTail`, `trimEnds`, `cleanTextField`, `cleanChars`, `endsWith`, `aliases`, `lookupAlias`, `stripPlural`, `normalize` | `length_dropWhileC_le`, `length_trimTail_le`, `length_trimEnds_le`, `length_collapseSpaces_le`, `cleanTextField_length_le`, `cleanTextField_length_le_input`, `length_cleanChars_le`, `cleanChars_length_le_60`, `isAllowedC_sanitizeChar`, `mem_of_find?_eq_some`, `lookupAlias_length_le`, `stripPlural_length_le`, `normalize_length_le_60`, `normalize_tomatoes`, `normalize_black_beans`, `normalize_ramen_noodles`, `normalize_peaches_punctuation`, `normalize_couscous`, `normalize_empty`, `normalize_chillies`, `normalize_ies_plural`, `normalize_keeps_ss`, `normalize_keeps_us`, `normalize_basil`, `cleanTextField_limit_example`, `cleanTextField_trim_after_limit`, `normalize_clamps_length` | “normalizeIngredient lowercases, trims, maps aliases, and strips plurals” |
| `cleanText` (length limit) | `clamp n xs = xs.take n` | `clamp_respects_limit` | “text helpers trim, limit, and capitalize safely” |
| `cleanText` (whitespace and both-end trim) | `NoLeadingSpace`, `NoTrailingSpace`, `NoDoubleSpace`, `collapseSpacesAux`, `collapseSpaces` | `isSpaceC_false_of_not_true`, `dropWhileC_no_leading`, `noTrailing_append_nonspace`, `noTrailing_reverse_of_noLeading`, `dropWhileC_no_trailing`, `trimTail_no_trailing`, `trimEnds_no_leading`, `trimEnds_no_trailing`, `length_collapseSpacesAux_le`, `collapseSpacesAux_no_leading_true`, `noDouble_cons_of_nonspace`, `noDouble_cons_of_space`, `collapseSpacesAux_no_double`, `collapseSpaces_no_double`, `cleanTextField_no_leading`, `cleanTextField_no_trailing`, `cleanTextField_collapses_spaces` | “text helpers trim, limit, and capitalize safely” |
| `titleCase` | `titleCaseChars` (take 60, upper-case each character) | `titleCaseChars_limit`, `titleCaseChars_keeps_length` | “text helpers trim, limit, and capitalize safely” |
| `truncateLabel` | `truncateLabel`, `trimTail` | `truncateLabel_length_le`, `truncateLabel_short` | “text helpers trim, limit, and capitalize safely” |
| `dishLabelLines` | `joinWords`, `labelSplitAux`, `labelLines` | `labelLines_length_le`, `labelLines_line_length_le` | “text helpers trim, limit, and capitalize safely” |
| `dishSearchSubtitle` | `subtitleParts` | `subtitleParts_mem`, `subtitleParts_valid`, `subtitleParts_does_not_grow`, `subtitleParts_three_values_length` | server HTML checks in `tests/state.test.js` |
| `recipeMetaText` | `metaParts`, `metaText` | `metaParts_length_le`, `metaText_nonempty`, `metaText_fallback` | server HTML checks in `tests/state.test.js` |
| `escapeHtml` (`esc`) | `escChar`, `esc`, `isRawSpecial`, `entityBodies`, `entityBodyOk`, `AmpWellFormed` | `escChar_length_ge`, `esc_length_ge`, `esc_lt`, `esc_gt`, `esc_amp`, `esc_dquote`, `esc_squote`, `escChar_no_raw`, `entityBodyOk_append_right`, `esc_no_raw`, `esc_no_raw_char`, `escChar_amp`, `AmpWellFormed_append`, `esc_amp_wellformed` | “text helpers trim, limit, and capitalize safely” |
| `ariaBool` | `ariaBool` | `ariaBool_true`, `ariaBool_false` | "text helpers trim, limit, and capitalize safely" |
| `pluralize` | `pluralizeText` | `pluralize_one`, `pluralize_many` | “text helpers trim, limit, and capitalize safely” |
| `toggleId` | `toggle id xs` | `toggle_grows_by_at_most_one`, `toggle_removes_when_present`, `toggle_adds_when_absent`, `toggle_mem_iff`, `toggle_preserves_nodup`, `toggle_twice_mem_iff` | “toggleId adds and removes an id without changing the input” |
| `dishIngredientKeys` deduplication | `dedupKeys`, `dishKeys` | `foldl_addUniqueEnd_mem`, `dedupKeys_mem`, `foldl_addUniqueEnd_nodup`, `dedupKeys_nodup`, `foldl_addUniqueEnd_length_le`, `dedupKeys_length_le`, `dishKeys_nodup`, `dishKeys_mem`, `dishKeys_are_normalized_unique` | “dishIngredientKeys returns normalized unique keys for a dish” |
| `buildFlavourGraph` edges and nodes | `buildEdges`, `ValidDishes`, `allKeys`, `countKeys`, `dishNodeIds`, `ingredientNodeIds`, `dishLabel`, `emojiField`, `themeField`, `ingredientText`, `ingredientLabel` | `buildEdges_dish_mem`, `buildEdges_nodup`, `buildEdges_source_mem`, `buildEdges_target_mem`, `buildEdges_endpoints_registered`, `buildEdges_length`, `dishNodeIds_length`, `allKeys_mem_has_edge`, `ingredientNode_has_edge`, `dishNode_has_edge`, `buildEdges_nodes_registered`, `dishLabel_nonempty`, `dishLabel_length_le`, `emojiField_nonempty`, `emojiField_length_le`, `themeField_nonempty`, `themeField_length_le`, `titleCaseChars_nonempty`, `ingredientLabel_nonempty`, `ingredientLabel_length_le`, `dishNodeIds_nodup`, `ingredientNodeIds_nodup`, `ingredientNodeIds_length_le` | “buildFlavourGraph links every sample dish and ingredient” |
| `searchDishes` filter | `search`, `tokenMatch`, `searchTokens`, `searchQuery`, `prefixOf`, `isInfix`, `allInfix`, `searchInfix` | `search_results_satisfy_filter`, `search_does_not_grow`, `search_keeps_nodup`, `searchTokens_tokens_present`, `searchTokens_complete`, `searchTokens_rejects_missing_token`, `searchTokens_empty_tokens`, `searchTokens_does_not_grow`, `searchQuery_empty_tokens`, `searchQuery_tokens_present`, `searchQuery_does_not_grow`, `prefixOf_append_right`, `prefixOf_refl`, `prefixOf_sound`, `isInfix_cons_cons`, `isInfix_sound`, `isInfix_complete`, `allInfix_iff`, `searchInfix_mem_iff`, `searchInfix_empty_tokens`, `searchInfix_does_not_grow` | “searchDishes finds names, countries, and ingredients” |
| `searchDishes` score order | `matchBaseScore`, `relevanceScore` | `matchBaseScore_exact`, `matchBaseScore_pref`, `matchBaseScore_contains`, `matchBaseScore_none`, `matchBaseScore_le_hundred`, `matchBaseScore_ordered`, `relevanceScore_hits_monotone`, `relevanceScore_exact_at_least_other` | “searchDishes finds names, countries, and ingredients” |
| `rankPopularDishes` | `FeedItem`, `itemScore`, `sumTarget`, `RankedDish`, `insertRanked`, `sortRanked`, `keepPositive`, `rankDishes`, `Descending`, `RankKey`, `rankLeP`, `insertKey`, `sortKeys`, `RankOrdered` | `itemScore_supported`, `itemScore_unsupported`, `sumTarget_empty`, `sumTarget_same`, `sumTarget_other`, `insertRanked_mem`, `insertRanked_descending`, `sortRanked_descending`, `sortRanked_mem`, `keepPositive_mem`, `mem_take`, `take_pairwise`, `rankDishes_descending`, `rankDishes_positive`, `rankDishes_length_le`, `rankLeP_refl`, `rankLeP_trans`, `rankLeP_total`, `insertKey_mem`, `insertKey_ordered`, `sortKeys_ordered`, `sortKeys_mem` | “rankPopularDishes ranks by current feed activity and local support” |
| `resolveSection` | `resolveSection` | `resolveSection_known`, `resolveSection_fallback`, `resolveSection_member` | “resolveSection maps hashes to a known section and falls back to the graph” |
| `parseStepLines` | `parseSteps` | `parseSteps_no_empty_line`, `parseSteps_from_input`, `parseSteps_does_not_grow` | “recipe line parsing keeps labels, amounts, and steps” |
| `parseIngredientLines` | `ParsedIngredient`, `parseIngredients` | `parseIngredients_nonempty`, `parseIngredients_does_not_grow`, `parseIngredients_fields_from_input` | “recipe line parsing keeps labels, amounts, and steps” |
| `moveSpatialNode` edge clamp | `clampTo` | `clampTo_bounds` | “moveSpatialNode moves a node freely and stops at the view edge” |
| Layout branch and clamp | `compactLayout`, `LayoutMode`, `layoutMode`, `clampInset`, `fitSpan`, `fitCoordNat` | `compact_phone`, `compact_desktop`, `layoutMode_empty`, `layoutMode_dense`, `layoutMode_force`, `layoutMode_cases`, `clampInset_bounds`, `fitSpan_pos`, `fitSpan_ge_span`, `fitCoordNat_lower`, `fitCoordNat_upper`, `fitted_spread_bounds` | “layoutFlavourGraph is deterministic and keeps nodes inside the stage”, “layoutFlavourGraph uses the dense layout for the full database graph” |
| Seed data (P-062) | `SeedData.lean`: `SeedDish`, `dishes`, `pairings`, `dishMatches` | `seed_dishes_at_least_ten`, `seed_dish_ids_unique`, `seed_dishes_complete`, `seed_dish_keys_unique`, `seed_dish_keys_present`, `every_starter_pairing_has_dish` | “seed recipes carry complete detail for every dish”, “every starter pairing has at least one real dish”, “buildFlavourGraph links every sample dish and ingredient” |
| Live map contract (P-063) | `SeedData.lean`: `contractCarCount`, `contractTickHz`, `contractSeed`, `contractSpeedMin`, `contractSpeedMax`, `speedScalesTenths`, `contractDefaultScaleTenths`, `contractSlowThreshold`, `contractFastThreshold`, `contractMinGap`, `contractLaneOffsetScaled`, `contractMaxUpdateHz`, `contractSelectedCar` | `contract_car_count`, `contract_tick_hz`, `contract_seed`, `contract_speed_range`, `contract_speed_scales`, `contract_threshold_order`, `contract_min_gap_pos`, `contract_lane_offset_pos`, `contract_update_rate_pos`, `contract_selected_car_valid` | “shared contract and roads data match the plan” test |
| Live driver data (P-063) | `SeedData.lean`: `driverNumbers`, `driverRatings`, `driverTrips`, `driverHasDestination`, `destinationCount` | `drivers_cover_all_cars`, `drivers_count`, `drivers_ratings_valid`, `drivers_trips_valid`, `drivers_destination_count`, `drivers_destination_count_value`, `drivers_first_has_destination` | “driver profiles cover 1000 cars and show self-reported destinations” test |
| Live road data (P-063) | `SeedData.lean`: `roadPointCounts`, `roadCumulative`, `roadLngOffsets`, `roadLatOffsets`, `destinationLngOffsets`, `destinationLatOffsets` | `roads_count`, `roads_each_has_two_points`, `roads_total_points`, `roads_cumulative_count`, `roads_cumulative_last`, `roads_cumulative_increasing`, `road_coords_inside_bounds`, `destination_coords_inside_bounds` | “shared contract and roads data match the plan” test |
| Live catalog and seed normalization (P-065) | `SeedData.lean`: `catalogKeys`, `seedKeys`, `seedNormalizations` | `catalog_count`, `catalog_keys_normalized`, `seed_keys_in_catalog`, `seed_normalization_matches` | “normalizeIngredient handles plurals, aliases, and punctuation”, “seed recipes carry complete detail for every dish”, “every starter pairing has at least one real dish” |
| Picker order (`state.js`) | `pickerAll` | `picker_selected_present`, `picker_rest_present`, `picker_selected_and_rest_disjoint`, `picker_nodup` | Picker tests in `tests/state.test.js` |
| Local feed validation | `normalizeFeed` | `normalizeFeed_length_le`, `normalizeFeed_does_not_grow`, `normalizeFeed_all_valid` | “hydrateState restores valid local recipes and filters bad ids” |
| Visible feed order | `visibleFeedTop` | `visibleFeedTop_descending`, `visibleFeedTop_length_le` | “local feed shows up to four items” tests |
| Search result merge | `mergeSearch` | `mergeSearch_length_le`, `mergeSearch_mem` | “matches and search results merge without dropping the local recipes” |
| Selected dishes | `selectedExisting` | `selectedExisting_length_le`, `selectedExisting_mem` | “applyPairing selects the starter pairing and dish toggle updates the selected list” |
| Recipe validation | `RecipeDraft`, `AcceptableRecipe` | `acceptable_recipe_has_name_country_story`, `acceptable_recipe_has_two_ingredients`, `acceptable_recipe_has_three_steps` | “recipe submission validates” tests |
| Local feed rules | `submitPost`, `feedTop4` | `submitPost_valid_caps_feed`, `submitPost_valid_grows_below_cap`, `submitPost_valid_caps_at_twenty`, `submitPost_invalid_keeps_feed`, `feedTop4_length_le` | “community feed keeps local posts” and “local feed shows up to four items” tests |
| Recipe submit cap | `submitRecipe` | `submitRecipe_valid_caps`, `submitRecipe_invalid_keeps` | “recipe submission validates” tests |
| Car speed bands | `SpeedBand`, `bandRank`, `speedBand` | `speedBand_fast`, `speedBand_slow`, `speedBand_medium`, `speedBand_monotone`, `speedBand_band_cases` | Map simulation tests (`tests/map-web.test.ts`, Android, iOS) |
| Car id parsing | `carIndex?`, `carNumber` | `carId_roundtrip`, `carId_zero_out_of_range`, `carId_too_large_out_of_range`, `carIndex_valid` | Map selection tests |
| Car movement and respawn | `advance` | `advance_no_respawn`, `advance_forward_respawn`, `advance_backward_respawn`, `advance_respawn_count`, `advance_bounds` | Map simulation movement and respawn tests |
| Simulation dt clamp | `clamp01` | `clamp01_bounds`, `clamp01_caps_high`, `clamp01_caps_low`, `clamp01_keeps_mid` | Map tick and pause tests |
| Follow zoom and zoom buttons | `followZoom`, `ZoomCommand`, `requestZoom`, `cycleScale` | `followZoom_at_least_current`, `followZoom_at_least_min`, `requestZoom_zero`, `requestZoom_nonzero`, `cycleScale_index_lt` | Zoom button and follow-control tests |
| Map controls | `applyMapSelect`, `applySpeed` | `applyMapSelect_valid`, `applyMapSelect_invalid`, `applySpeed_allowed`, `applySpeed_rejected`, `applySpeed_idempotent` | Map control tests |
| Map pause and follow | `MapPanel`, `mapPause`, `mapFollow` | `mapPause_twice`, `mapFollow_twice`, `mapPause_keeps_selection`, `mapFollow_keeps_selection` | “map state transitions clamp speed and car ids” test |
| Speed colors | `SpeedColor`, `colorForSpeed` | `colorForSpeed_fast`, `colorForSpeed_slow`, `colorForSpeed_medium` | “speed bands and colors follow the contract thresholds” test |
| Minimum gap on one road | `Gapped`, `enforceDown`, `GappedUp`, `reflect`, `enforceUp` | `min_gap_step`, `enforceDown_gapped_some`, `enforceDown_gapped`, `reflect_reflect`, `enforceDown_all_le`, `gapped_reflect_up`, `reflect_all_le`, `enforceDown_all_le_of_none`, `enforceUp_gapped` | 7 m spacing and opposite-lane tests |
| Weighted road picking | `pickIdx`, `adjacentLt` | `pickIdx_eq_length_of_all_lt`, `pickIdx_sound`, `pickIdx_le_of_le`, `adjacentLt_pairwise` | Road choice tests |
| Seeded PRNG (P-065) | `mulberryStep`, `mulberryOut` | `mulberryNext_lt`, `mulberryOut_lt`, `mulberryOut_deterministic` | Map simulation tests |
| Car popup toggle (P-057) | `PopupState`, `PopupEvent`, `popupStep` | `click_other_opens`, `click_same_car_keeps_selection`, `click_selected_visible_closes`, `click_selected_open_closes`, `click_selected_closed_reopens`, `click_selected_after_fade_reopens`, `programmatic_selection_opens`, `sync_same_selected_keeps_state`, `sync_other_selected_opens`, `closed_popup_not_visible`, `click_other_resets_timer`, `click_selected_open_hides_popup`, `popup_visible_at_open`, `click_close_then_reopen` | Browser checks on web and Android, iOS UI test (verification sections 35–36) |
| Car popup fade (P-058) | `popupFadeMs`, `edgeAlpha`, `autoAlpha`, `combinedAlpha`, `popupVisible` | `autoAlpha_at_open`, `autoAlpha_zero_after_fade`, `autoAlpha_pos_iff`, `autoAlpha_zero_iff`, `autoAlpha_eq_sub`, `autoAlpha_step`, `autoAlpha_le_max`, `autoAlpha_antitone`, `autoAlpha_positive_before_fade`, `autoAlpha_at_one_three_five_six_seconds`, `edgeAlpha_le_max`, `edgeAlpha_monotone`, `edgeAlpha_antitone`, `edgeAlpha_zero_of_le`, `edgeAlpha_full_of_ge`, `edgeAlpha_zero_iff`, `edgeAlpha_at_forty`, `edgeAlpha_saturates`, `combinedAlpha_le_auto`, `combinedAlpha_le_edge`, `combinedAlpha_le_max`, `combinedAlpha_zero_after_fade`, `combinedAlpha_full_at_open`, `combinedAlpha_zero_iff`, `combinedAlpha_monotone_edge`, `combinedAlpha_antitone_elapsed`, `combinedAlpha_antitone_edge`, `reopened_popup_is_full_at_click`, `popup_hides_after_five_seconds`, `popupVisible_iff`, `popupVisible_time_iff`, `click_selected_faded_reopens_full` | Opacity readings in Chrome and Brave (section 36); no JS unit test for the popup state machine |
| USA drill levels and zoom (P-066) | `UsaMap.Level`, `levelForZoom`, `drill`, `clampZoom` | `usa_level_country`, `usa_level_state`, `usa_level_city`, `usa_level_address`, `usa_level_address_iff`, `usa_level_not_address_lt`, `usa_drill_country`, `usa_drill_state`, `usa_drill_city`, `usa_drill_address`, `usa_drill_rank_ge`, `usa_drill_rank_le_three`, `usa_clamp_zoom_lower`, `usa_clamp_zoom_upper` | USA rule tests in `tests/usa-map-web.test.ts`, Android `UsaRulesTest.kt`, iOS `UsaRulesTests.swift` |
| USA board cell and posting radius (P-066) | `cellOf`, `withinRadius`, `canPostToBoard` | `usa_same_cell_lt`, `usa_within_radius_iff`, `usa_can_post_iff`, `usa_can_post_boundary_allowed`, `usa_can_post_boundary_denied`, `usa_can_post_mono`, `usa_can_post_radius_mono`, `usa_default_radius_rule` | USA rule and server board tests |
| USA post validation and board cap (P-066) | `Kind`, `Draft`, `textOk`, `mediaOk`, `validDraft`, `appendPostToBoard` | `usa_valid_text_le`, `usa_valid_note_nonempty`, `usa_valid_snapshot_ok`, `usa_valid_video_ok`, `usa_empty_note_rejected`, `usa_long_text_rejected`, `usa_snapshot_over_limit_rejected`, `usa_video_over_limit_rejected`, `usa_snapshot_wrong_type_rejected`, `usa_note_accepts`, `usa_snapshot_accepts`, `usa_video_accepts`, `usa_board_cap_at_200`, `usa_board_grows_below_cap`, `usa_board_full_stays_at_200`, `usa_board_invalid_keeps` | USA rule and server board tests |
| USA visibility and zero-knowledge flag (P-066) | `Visibility`, `readable`, `storedPlaintext` | `usa_public_readable`, `usa_zk_hidden_without_key`, `usa_zk_readable_with_key`, `usa_zk_requires_key`, `usa_zk_no_plaintext` | USA rule tests and browser ZK round trip |
| USA board state merge and state lookup (P-066) | `Entry`, `pickNewer`, `Box`, `inBox`, `findState`, `clampChars` | `usa_pick_newer_comm`, `usa_pick_newer_idempotent`, `usa_pick_newer_mem`, `usa_pick_newer_ts`, `usa_mem_of_find?`, `usa_find_state_mem`, `usa_in_box_mem`, `usa_clamp_chars_len` | USA rule tests and Freenet relay merge test |
| USA shared contract and data (P-066) | `UsaSeedData.lean`: `stateCodes`, `stateNames`, `stateBoxChecks`, `stateLng`, `stateLat`, `cityStates`, `placeIds`, `placeStates`, `contract*` | `usa_states_count`, `usa_states_codes_unique`, `usa_states_names_nonempty`, `usa_states_centroids_inside_bounds`, `usa_states_inside_country_box`, `usa_state_bounds_inside_country_box`, `usa_cities_count`, `usa_cities_in_known_states`, `usa_cities_inside_country_box`, `usa_places_count`, `usa_places_ids_unique`, `usa_places_in_known_states`, `usa_places_categories_known`, `usa_places_inside_country_box`, `usa_contract_constants`, `usa_contract_drill_order`, `usa_contract_radius_allows_in_cell`, `usa_contract_note_limit_matches`, `usa_contract_snapshot_limit_matches`, `usa_contract_video_limit_matches` | USA shared data tests |

The USA map model (`UsaMap.lean`) models the pure rules used by the web,
Android, and iOS components as natural-number rules: zoom thresholds are
compared in tenths of a zoom level, the board radius rule compares a distance
in metres with the radius, post drafts carry a kind, text length, media byte
count, and media type flag, and board state merge picks the entry with the
newer timestamp (ties broken by higher id). The `pub`/`zk` names in the model
match `public`/`zk` in the JS, Kotlin, and Swift code. Floating-point distance
(`haversineMeters`), WebCrypto/Kotlin/Swift cryptography, geolocation, the
Freenet transport, MapLibre rendering, and htmx markup stay on tests and manual
checks, not Lean (A-090). `UsaSeedData.lean` proves the generated shared data:
51 state codes are unique, every state centroid and bounds box is inside the
country box, all 80 cities and 18 places use known state codes and known
categories, place ids are unique, and the contract constants match the plan
(150 m radius, 15 cell units, 280-character notes, 5 MiB snapshots, 25 MiB
videos, 210,000 PBKDF2 iterations, 256-bit keys, zoom thresholds 5 / 10 / 15).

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

The normalization model works on `List Char`: it cleans the text with the
60-character limit and trim, lowercases ASCII letters, turns disallowed
characters into spaces, collapses spaces, trims both ends, looks up aliases,
and applies the `ies` and `s` plural rules. It also proves the normalized text
stays at most 60 characters long. The concrete examples `normalize_*` match the
ASCII cases in `tests/logic.test.js`. The `truncateLabel` model takes at most
`maxLen` characters and appends `…` when it cuts, with the trailing trim on the
prefix. The `esc` model expands the five special characters and never shortens
the text.

The graph node model proves every edge joins a registered ingredient node and
a registered dish node, every ingredient node has at least one edge, every
dish with at least one key has at least one edge, dish node ids are unique
under valid dishes, ingredient node ids are unique, and the node counts stay
bounded. The dish label fallback is non-empty and at most 60 characters; the
emoji and theme fallbacks are non-empty and bounded (8 and 20); the ingredient
label is non-empty when the key is non-empty and at most 60 characters. The esc
model proves that no raw `<`, `>`, `"`, or `'` appears in the output, and that
every `&` starts one of the five entities (`&amp;`, `&lt;`, `&gt;`, `&quot;`,
`&#39;`). The search model now uses a real `isInfix` substring test: a token
matches a haystack exactly when the haystack can be written as prefix + token +
suffix, and the filter keeps exactly the items that hold every token. The
ranking tie-break order is reflexive, transitive, and total on score, name, and
id, and insertion sort keeps the order and membership.

The text model also proves that `cleanTextField` has no leading space, no
trailing space, no double space, and at most the requested length; the concrete
case `"  Maya   Lin  "` becomes `"Maya Lin"`, matching `cleanText`.
`dishLabelLines` returns at most two lines, each at most 16 characters;
subtitle and recipe-meta parts drop empty and `"Not stated"` values and stay
bounded; local feed validation, the top-4 feed view, the search-result merge cap
(6), selected-dish filtering, the recipe submit cap (12), map pause/follow
toggles, and speed colors are proved against small models of the JS rules.

`SeedData.lean` is generated from the live seed data, catalog, and shared map
data before Lean runs (and imports `Foodienod` for the normalization model): it
proves every seed dish has a country, origin, story, at least 2 ingredients, and
at least 3 steps; dish ids are unique; dish keys are unique and present (at
least 2); there are at least 10 dishes; and every starter pairing has at least
2 keys and matches a real dish. It also proves the live map contract (1,000
cars, 20 Hz, seed `20261227`, speed range and scales, threshold order, gap, lane
offset, update rate, selected car), the 1,000 driver car ids cover `1..1000`,
driver ratings and trips are in range, 402 drivers have a destination, the 613
roads have 4,914 points with at least 2 points each, the cumulative road point
table has 613 entries, ends at 4,914, and is strictly increasing, and all road
and destination coordinates lie in the generated longitude/latitude boxes. It
proves the catalog has 1,003 keys, every catalog key normalizes to itself, all
46 canonical seed ingredient keys are in the catalog, and every seed ingredient
name and label normalizes to the same key as the JS `normalizeIngredient`.

The layout model proves the compact threshold, the empty/dense/force branch
choice, the final inset clamp bounds, the positive fitted span, and the affine
fitted-spread bounds: a coordinate between the minimum and maximum maps to a
value inside `[inset, inset + target]`. It does not prove the floating-point
force or grid steps. The car map model also proves that the seeded `mulberry32`
output is a 32-bit unsigned value (so the fraction is in `[0, 1)`), that the
step is deterministic, and that the weighted road picker returns an index no
later than the first index whose cumulative total reaches the target.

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

These helpers have concrete unit tests in `tests/logic.test.js`,
`tests/state.test.js`, and `tests/map-web.test.ts`, but are not fully modelled
in Lean:

- `normalizeIngredient`: the regex whitespace and Unicode handling are tested
  in JS; the Lean model covers the 60-character clean step, ASCII case, allowed
  characters, space collapse and trim, aliases, and plural branches, and the
generated seed names and labels match the JS output.
- `searchDishes`: the substring filter is now proved with `isInfix`; the
  per-token hit counts in the score formula are still modelled abstractly, and
the full haystack construction stays on JS tests.
- `parseIngredientLines` and `parseStepLines`: text splitting on new lines and
  `|`, and whitespace trim and collapse, are abstracted to clamped lists and
  non-empty filters.
- `titleCase`: Unicode casing and word boundaries are simplified to
  `Char.toUpper` over a clamped list.
- `truncateLabel` and `escapeHtml`: the length limit, trailing trim, ellipsis,
  the five character escapes, no raw special characters, and the entity-aware
  `&` invariant are modelled; HTML parsing and full XSS resistance are not.
- `buildFlavourGraph`: the node field fallbacks, label/emoji/theme bounds, node
  id uniqueness, and node counts are proved; the `guessDishEmoji` keyword table
  and the catalog lookup selection are still simplified or tested in JS.
- `layoutFlavourGraph`: the deterministic force and grid layout algorithm and
  the floating-point output are not proved in Lean (assumption A-025); the
  branch choice, compact threshold, final clamp bounds, and the affine
  fitted-spread bounds are proved.
- `rankPopularDishes`: the tie-break comparator (score, name, id) is proved
  total, transitive, and sorted; the exact `localeCompare` string order is
  tested in JS.
- Seed and live map data: the recipe fields, ids, ingredient keys, starter
  pairing matches, contract constants, driver ids, ratings, trips,
  destination count, road counts, cumulative road point totals, coordinate
  bounds, catalog key count and normalization, seed key coverage, and seed
  name/label normalization are proved against the generated data in
  `SeedData.lean`; the generator is still the bridge from JS, and exact road
  lengths and sampling geometry stay on tests.
- Car map simulation: the seeded PRNG range and determinism, weighted road
  first-hit bound, speed/gap/selection rules are proved; road geometry, exact
  coordinates and sampling interpolation, lane math, destination routing, the
  1,000-car deterministic integration, map projection to screen space, and the
  Effect/Arrow-KT/Bow runtimes are tested in `tests/map-web.test.ts` and the
  mobile tests.
- 3D projection and drag: `projectSpatialNode`, `projectSpatialScene`, and
  `moveSpatialNode` use floating-point trigonometry; only the drag bound
  (`clampTo_bounds`) is proved.

## What is not covered by Lean at all

- DOM rendering, CSS, responsive layout, and accessibility behaviour.
- Timers and animation frames (`requestAnimationFrame`, the Android 50 ms loop, the iOS 20 Hz `Timer`), MapLibre popup placement, mouse/touch hit testing, and floating-point opacity.
- Event handlers, dialogs, focus management, clipboard, localStorage, service worker, and fetch.
- HTML parsing and full XSS resistance beyond escaping the five characters
  (`&`, `<`, `>`, `"`, `'`) and the entity-aware invariant.
- The Rust database implementation; it is covered by `cargo test` and cluster runs, not Lean.

Those parts are checked by the headless Chrome/Brave runs, the Android emulator
run, the iOS UI test, and the screenshots in `doc/verification.md`. The scope
choice is recorded as assumptions A-014, A-015, A-083, A-084, A-085, A-086,
A-087, and A-088 in `doc/assumptions.md`. See `doc/proof-roadmap.md` (P-064)
for ways to prove or verify each remaining item.
