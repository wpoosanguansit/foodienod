# Proof Roadmap — Ways to Prove the Rest

**Date:** 2026-12-27
**Base:** P-063, 318 Lean theorems in `proofs/Foodienod.lean` and
`proofs/SeedData.lean`, with `npm run build` gated on `npm run proof`.
**Scope:** This note lists ways to close the two remaining lists in
`proofs/README.md`: "What is tested in JS but not proved in Lean" and
"What is not covered by Lean at all". It does not add or change any proof.

P-063 already added the `cleanText` whitespace and trim proofs, the label,
subtitle, feed, search, selection, and map-toggle helpers, the live contract,
driver-id, rating, trip, destination-count, and road-count proofs, and a gate
that fails on Lean warnings and proof escapes. The items below are what is
still open after P-063.

The short answer: most remaining items are provable in Lean, but not all in
the same way. Use the smallest route that fits the gap:

1. **Universal model proof** for rules over lists, text, numbers, and state.
2. **Generated live-data proof** for facts about the current seed, catalog,
   road, and driver files (the `SeedData.lean` pattern).
3. **Golden-vector check** for concrete JS ↔ Lean agreement, using `decide`
   (no axioms) or `native_decide`.
4. **Make the code match the proof** when a JS helper is hard to model:
   share one explicit rule, or use fixed-point integers instead of floats.
5. **Out-of-Lean verification** where Lean cannot see the behaviour: browser
   property tests and static checks for the DOM, and a Rust verifier or
   snapshot model for the database.

## Closed by P-065

P-065 followed route 1 (universal model) and route 2 (generated live-data proof)
for the first two recommended steps: entity-aware escaping, `isInfix`
substring search, ranking tie-break order, node field fallbacks and node
uniqueness, affine fitted-spread bounds over natural numbers, `mulberry32`
range and determinism, weighted-road first-hit bound, seed name/label
normalization, catalog key count/normalization/coverage, cumulative road
points, and road/destination coordinate bounds are now proved in Lean. The
remaining items stay open, including exact float force/grid/3D geometry, full
Unicode/regex, the 1,000-car integration, HTML parsing, DOM/CSS/timers/storage,
and the Rust engine.

## Trial facts checked on this machine

These were small, temporary trials on Lean 4.37.1. They are not in the repo.

- **Generated normalization check works fast.** A temporary file generated
  from `src/data.js` + `src/logic.js` checked all 46 seed ingredient names
  (including starter pairing keys) with `Foodienod.normalize` against the JS
  `normalizeIngredient` output. `by decide` passed in about 2.2 s and
  `by native_decide` passed in about 1.7 s. This is the cheapest bridge from
  the JS rule to the real data.
- **Lean 4 core has the needed string and float names.** `Char.toUpper`,
  `Char.isWhitespace`, `Char.isAlpha`, `String.toList`, `List.isPrefixOf`,
  `List.splitOn`, `String.splitOn`, and `Float.sin`, `Float.cos`,
  `Float.sqrt` exist. `Char.isLetter` and `List.isInfix` do not exist; define
  a small letter predicate or an infix predicate from `List.isPrefixOf`.
  `List.isPrefixOf`, `List.splitOn`, and `String.splitOn` are enough to build
  the line and infix models.
- **Escaping has a sharper invariant than "no special character".** The raw
  characters `<`, `>`, `"`, and `'` never appear in `esc` output, but `&`
  does: every entity starts with `&`. So the right theorem is: no raw `<`,
  `>`, `"`, `'`, and every `&` starts one of `&amp;`, `&lt;`, `&gt;`,
  `&quot;`, or `&#39;`. A first trial proved false because it demanded no
  `&` at all; the entity-aware version is the one to prove.
- **Data sizes for generated proofs.** `roads.json` has 613 roads and 4,914
  points (every road has at least 2 points). `drivers.json` has 1,000
  drivers, 402 with a destination, ratings 4.5–5.0, trips 121–2,516.
  `catalog.json` has 1,003 unique ingredients and every one of the 46 seed
  keys is in the catalog. `catalog.ingredients` keys already normalize to
  themselves.
- **Build-time note.** `decide` on 46 normalizations took about 2 s; larger
  generated checks should use `decide` where it stays fast. The current gate
  (`scripts/check-proof-map.mjs`, P-063) rejects `native_decide` together
  with `sorry`, `admit`, `axiom`, and `unsafe`; keep new proofs on `decide`,
  or change the gate on purpose if a large generated check ever needs
  `native_decide`.

## 1. Strings, regex, and Unicode

**Gap:** `normalizeIngredient` uses `/\s+/g`, `/[^a-z0-9\s-]/g`, and
`.toLowerCase()`; `titleCase` uses `\b\p{L}` with `toUpperCase`; line
parsers split on `/\r?\n/` and `|`; search uses substring tests. The Lean
models use `List Char`, five ASCII whitespace characters, ASCII case, and
abstract token hits.

**Ways to prove:**

- **Model the exact character rules on `List Char`.** P-063 fixed the
  `cleanText` space collapse and proved no leading space, no trailing space,
  no double space, and the concrete `"  Maya   Lin  "` example. The next
  step is the same treatment for allowed characters, aliases, plurals, and
  the JS regex class: state them as small recursive functions and prove the
  output properties (allowed characters only, length ≤ 60, alias and plural
  branches). This covers `normalizeIngredient` without any regex.
- **Replace regexes with a shared explicit rule.** Define the allowed
  character predicate and whitespace predicate as one list in a shared file
  or in both JS and Lean, and test that membership is the same. Then the
  Lean proof is about the rule both sides run. For `\s`, JS accepts more
  Unicode spaces than the five ASCII ones; either list every JS whitespace
  code point in the model, or document that the rule is ASCII-only and
  enforce that in JS.
- **Golden vectors for concrete strings.** Generate `(input, expected)`
  pairs from JS for all cases in `tests/logic.test.js`, all seed ingredient
  names, catalog keys, and local recipe fields. Prove the Lean model returns
  the expected string with `decide`. This proves the real data now, not all
  possible Unicode input.
- **`titleCase`:** define word starts with an explicit letter predicate
  (ASCII `a-z`/`A-Z`, or `Char.isAlpha`) and prove every word start is
  upper-cased and the result length is ≤ 60. Full Unicode `\p{L}` parity
  with the JS engine needs either a table generated from the JS regex or a
  restricted rule. The table can be checked in Lean for the code points that
  occur in the data; all 1,114,112 code points are not worth the build time.
- **Line parsers:** define `splitLines : List Char → List (List Char)` on
  `\n` and `\r\n`, and `splitOnBar`. Prove `parseStepLines` returns non-empty
  lines of at most 400 chars, each from an input line; prove
  `parseIngredientLines` returns label/amount fields from the input, with
  limits 60/40, and drops rows with an empty name or label. Add concrete
  examples from the JS tests. The remaining unproved part is only the regex
  newline handling, which disappears when the split is written as a small
  function.
- **`searchDishes`:** define `isInfix needle haystack` from
  `List.isPrefixOf` on suffixes (or `∃ pre suf, haystack = pre ++ needle ++
  suf`). Prove the token filter keeps exactly the items whose haystack holds
  every token, and prove the score function equals the JS formula. This
  gives the real substring rule, not abstract booleans.
- **Tie-break order:** define the comparator for `rankPopularDishes`
  (`score` high to low, then name, then id) and `searchDishes` (`score` high
  to low, then name), prove the comparator is total and transitive, and
  prove the sorted output is ordered by it.

**First step:** universal `isInfix`, split-line, and tie-break models plus
golden vectors from the existing JS tests. **Cost:** small for the models;
medium for Unicode parity.

## 2. HTML escaping and rendering safety

**Gap:** the five character replacements are modelled, but HTML parsing and
full XSS resistance are not.

**Ways to prove:**

- Prove the entity-aware escape theorem: no raw `<`, `>`, `"`, `'` in
  `esc xs`; every `&` in `esc xs` starts one of the five entities. This is a
  short induction over `List Char`.
- Model an HTML text/attribute context, or take the practical route: prove
  the escaper properties and add a static check that every dynamic value in
  `server/render.js` and the two `innerHTML` sites in `src/client/main.js`
  passes through `esc`, `ariaBool`, a number, or a fixed literal. Fail the
  build if a raw template interpolation reaches HTML. Prefer `textContent`
  and DOM node creation over `innerHTML` for new code.
- P-063 added the warning and proof-escape gate; the sink check is the next
  static guard to add.
- Treat URL and event-handler contexts separately: escaping does not make
  `javascript:` URLs safe. Check that URL fields use a scheme allow-list and
  test it in the browser.

**First step:** the no-raw-special theorem plus a sink inventory check.
**Cost:** small. Full HTML safety still needs tests.

## 3. Graph nodes, labels, emoji, and catalog

**Gap:** node fields, labels, emoji choice, and catalog lookup are not
modelled. Edges, endpoints, and node registration are proved.

**Ways to prove:**

- Extend the graph model to the node list: dish nodes are unique when dish
  ids are unique; ingredient nodes are unique per deduplicated key; node ids
  match `dish:<id>` and `ingredient:<key>`; every edge joins nodes in the
  list; each node count matches the unique dish and key counts.
- Model the field fallbacks: `cleanText (name, 60) || "Untitled dish"`,
  emoji clamp 8 then `guessDishEmoji` then `"🍲"`, theme clamp 20 then
  `"saffron"`. Prove the output label is non-empty and at most 60 chars and
  the emoji at most 8 chars.
- Model `guessDishEmoji` as an ordered rule list; prove first-match order and
  the concrete result for each seed dish name by `decide`.
- Generate the catalog (`1,003` items) into a data file and prove keys are
  unique, non-empty, already normalized, labels are bounded, and every seed
  ingredient key has a catalog item (already checked by a trial script).
  Prove the lookup takes the catalog item when present and falls back to the
  title-cased key otherwise.

**First step:** add catalog and node data to the generator and prove node
count and id invariants. **Cost:** small to medium.

## 4. Layout: force, grid, and fitted spread

**Gap:** the deterministic force layout, the dense grid layout, the 700 and
64 loops, and the fitted spread step are floating-point code and are not
proved (A-025).

**Ways to prove:**

- **Structural invariants first (no float proof needed).** The loops have
  fixed bounds, so termination is immediate. Prove that output node count,
  ids, and edges match the input; the initial width and height are at least
  320; the per-step clamp keeps each node in `[padding + radius, w - padding
  - radius]`; the fitted spread is an affine map with positive span that
  maps `[minX, maxX]` into `[insetX, insetX + targetWidth]` and
  `[minY, maxY]` into `[insetY, insetY + targetHeight]` when the span is at
  least 1. These work over rationals and give real guarantees.
- **Float options, in order of cost:**
  1. **Concrete checks:** model `Float` in Lean core and prove the output for
     fixed seed graphs and fixed stage sizes with `decide`. This covers the
     real seed graph only, and Lean/JS last-bit equality is not guaranteed
     for `sin`/`cos` across engines.
  2. **Interval arithmetic:** bound each float step with intervals (add
     Mathlib for reals or build a tiny interval type over rationals). This
     can prove bounds like "all nodes stay inside the inset box after
     rounding", not the exact pixel output.
  3. **Fixed-point or table-driven math:** replace `sin`/`cos`/`sqrt` in the
     layout with fixed-point integer operations or a generated table, then
     prove the exact JS algorithm in Lean. This is the only route to an
     exact, platform-independent proof of the layout output without a full
     IEEE-754 model.
- Convergence and "no overlapping discs" are numerical quality properties.
  The 64 grid passes do not guarantee no overlap for all inputs; prove the
  bounds and keep a browser test for overlap counts.
- **3D projection and drag:** prove the structural parts (finite fields,
  clamp inside margin, clamped drag target on screen, same depth plane) and
  the real-number inverse property with `sin² + cos² = 1` if Mathlib is
  added. Exact bit-level float proof needs the same choice as the layout:
  concrete vectors, intervals, or fixed-point code.

**First step:** prove the affine fitted-spread bounds and the per-step clamp
over rationals; then pick a float route. **Cost:** medium for structure;
large for exact float guarantees.

## 5. Seed data, map data, and the generator bridge

**Gap:** the seed data file already proves the 11 dishes and 3 pairings, but
normalization examples and the map/catalog data are not proved; the
generator is only a bridge from JS.

**Ways to prove:**

- Add the 46-name normalization agreement check to the generator (trial
  passed with `decide`). Add match, search, and graph outputs generated from
  JS for the seed data and prove the Lean models return the same dishes,
  order, keys, and edges with `decide`.
- P-063 already generates contract constants, driver ids/ratings/trips/
  destination count, and road count/point count into `SeedData.lean`. The
  next generator additions are:
  - destination coordinates and road coordinates inside the road bounds;
  - cumulative point counts monotone and the first and last point on each
    road inside bounds;
  - catalog data (`1,003` unique items, already-normalized keys, bounded
    labels and emoji, all 46 seed keys covered);
  - normalization agreement for the 46 seed ingredient names (trial passed).
- Make the generator check every theorem name with the existing proof-map
  script. Since `npm run proof` regenerates before Lean runs, these facts
  stay tied to the live files.

**First step:** move the trial normalization check and the map-data counts
into `scripts/lean-data.mjs` and `proofs/SeedData.lean`. **Cost:** small;
this is the highest value per hour.

## 6. Car map rules and the 1,000-car simulation

**Gap:** road geometry and sampling, lanes, drivers, destination data, the
1,000-car integration, map projection to screen space, and the
Effect/Arrow-KT/Bow runtimes are tested, not proved. The Lean model covers
the pure speed, id, movement, clamp, zoom, selection, gap, and weighted-pick
rules.

**Ways to prove:**

- **PRNG:** `mulberry32` uses only 32-bit integer operations. Model it with
  `UInt32` or `BitVec 32` (including `Math.imul` as 32-bit multiply and the
  unsigned shift), prove the state range and that the output is in
  `[0, 2^32)`, and prove deterministic replay. This removes the last
  unknown from the integration loop.
- **Weighted road table:** prove the binary search returns the first index
  whose cumulative length is at least `random * total`, with a positive
  total and non-decreasing cumulative lengths. Generate the real lengths as
  scaled integers or rationals from `roads.json` and prove total length > 0
  and the cumulative list is strictly increasing.
- **Road sampling and lanes:** prove the segment index is in range, the
  interpolation factor is in `[0, 1]`, the point lies between the two
  segment ends (a convex combination), and the heading is in `[0, 360)`.
  The lane offset is a bounded perpendicular shift. The remaining float
  part is the equirectangular length and `cos`/`atan2`; use the same float
  choice as the layout (concrete vectors, intervals, or fixed-point).
- **One tick and minimum gap:** extend the single-road `enforceDown` /
  `enforceUp` proofs to groups of cars per road and direction, and prove
  the global rules: car count is constant, road index is valid, distance is
  in `[0, length]`, speed is in `[min, max]`, respawn happens exactly when
  the new distance leaves the road, and after gap enforcement same-road
  same-direction cars keep the 7 m gap. Prove the tick is deterministic for
  a fixed PRNG state.
- **1,000-car integration:** prove the per-step invariants above for all
  cars by induction on ticks, then run concrete ticks on the live initial
  state with a generated vector check. The JS test's 400-tick run can stay
  as the runtime check for float parity.
- **Map projection to screen space:** MapLibre's projection is library code
  and cannot be proved in Lean. Prove our own `projectSpatialNode` /
  `projectSpatialScene` bounds and test the MapLibre placement in the
  browser. For the mobile runtimes, prove the shared pure state transitions
  and test the Effect/Arrow-KT/Bow glue with the existing unit tests; full
  runtime proofs are out of scope.

**First step:** PRNG model and road-table invariants with generated road
data; then extend the gap proof to groups. **Cost:** medium.

## 7. DOM, CSS, events, timers, storage, and the service worker

**Gap:** this is the "not covered by Lean at all" list: DOM rendering, CSS,
responsive layout, accessibility, timers and animation frames, MapLibre
popup placement, mouse/touch hit testing, floating opacity, event handlers,
dialogs, focus, clipboard, localStorage, service worker, and fetch.

**Ways to prove or check:**

- **Move rules into pure state machines.** The popup model is the template.
  Extend it with events for pause/resume, speed, follow, selection, search,
  dialog open/close, submit, and hydrate. Model time as natural milliseconds
  and prove invariants: pause does not change the clock, a speed in the
  allow-list sticks, a rejected speed does not change state, follow toggles,
  the popup hides after 5 s, and a tick never moves more than one tick of
  distance. This turns many browser rules into Lean theorems.
- **Browser property tests for what is left.** Drive the page with seeded
  random clicks, keys, and resizes in headless Chrome and assert state and
  DOM invariants. Add an accessibility scan (for example axe-core) and
  screenshot checks for layout. Keep the existing manual browser, emulator,
  and iOS runs. A full CSS/rendering proof is not practical.
- **Timers:** prove the pure time formulas (the popup fade already does).
  The wall-clock scheduler and animation frame timing stay browser-tested.
- **Storage, fetch, and service worker:** model the validation and
  normalization of stored data (`sanitizeIds`, local recipe and feed
  filters, picker order) and prove round-trip and rejection properties;
  malformed JSON, network failure, and cache updates stay browser tests.
  Add a check that the service worker cache name matches the app version.
- **MapLibre placement and hit testing:** test with real pointer events in
  the browser; the library is not modelled in Lean.

**First step:** extend the popup state machine to the other map controls and
add a static sink check for HTML interpolation. **Cost:** small per rule;
no full DOM proof.

## 8. Rust database

**Gap:** the database is Rust; the 20 `cargo test` tests and cluster runs
cover it, not Lean.

**Ways to prove:**

- **Lean invariants from snapshots and operation logs.** Generate a Lean
  data file from a cluster snapshot and a replay log, then prove the data
  invariants: dish and ingredient ids are unique, keys are normalized,
  graph edges have real endpoints, WAL sequence numbers increase, snapshot
  counts match, and search/match results are ordered. This follows the
  `SeedData.lean` pattern and checks real database output.
- **Rust verification tool.** Use a verifier that works on the Rust code
  itself: Kani for bounded model checking (no panics, no overflow, assert
  contracts on auth, token compare, rate limits, WAL replay), or
  Creusot/Prusti for functional contracts with annotations. These are
  separate CI jobs, not Lean proofs, but they prove the implementation
  rather than a model.
- **Differential property tests.** Generate random operations in JS or Rust,
  run them through the Rust code and a Lean reference model (or a second
  independent implementation), and compare. This catches drift in the parts
  that are too large to prove at once.

**First step:** snapshot invariants in Lean plus Kani on the auth and WAL
paths. **Cost:** medium to large; start with the security-critical paths.

## Recommended order

1. **Generator bridge (small).** Add seed normalization agreement, catalog
   data, and map-data invariants to `scripts/lean-data.mjs` and the Lean
   data file. Proves real data now and keeps the build gate meaningful.
2. **Universal string and line models (small to medium).** Split lines,
   infix search, tie-break sorts, entity-aware escape. Add golden vectors
   from the JS tests.
3. **PRNG and road-table invariants (medium).** Exact integer PRNG model;
   weighted-pick binary search correctness on the real roads; gap proof for
   groups.
4. **Layout and projection structure (medium).** Prove count, termination,
   clamp, and affine-fit bounds. Choose a float route if exact output
   matters: fixed-point shared spec first, interval or concrete vectors
   second.
5. **Non-Lean coverage (ongoing).** Browser property tests and static sink
   checks; Rust verifier on security-critical paths and snapshot invariants
   in Lean.

## What not to force into Lean

- A full browser, DOM, CSS, layout engine, MapLibre, or operating-system
  timer model.
- The full Unicode standard and every regex engine corner case.
- Exact IEEE-754 `sin`/`cos`/`atan2` and force-layout convergence without a
  float library or fixed-point code.
- The whole Rust runtime and network stack.

Those parts should stay on property tests, static checks, external
verifiers, and the existing browser, emulator, and iOS runs. The aim is to
move every rule that can be stated as a pure function into Lean, and to
make the remaining surface small and checked.

## Proof hygiene

- P-063 made `scripts/run-lean.mjs` fail on a non-zero exit, error, warning,
  or `sorry`, and made `scripts/check-proof-map.mjs` reject `sorry`,
  `admit`, `axiom`, `unsafe`, and `native_decide`. Keep these gates on. A
  future check can also print `#print axioms` for the key theorems.
- Prefer `decide` to `native_decide`: `decide` depends on no axioms (checked
  on a sample theorem), while `native_decide` uses the compiler trust axiom
  and is now rejected by the map check.
- Adding Mathlib needs a Lake project and a cached build. It unlocks reals,
  analysis, and interval reasoning for the layout and projection bounds,
  but is not needed for data, integer, list, or line proofs.
- For JS ↔ Lean drift, run the generated vectors in both and compare in CI,
  in addition to the Lean `decide` checks.
- Keep this roadmap and `proofs/README.md` in step when a gap is closed.
