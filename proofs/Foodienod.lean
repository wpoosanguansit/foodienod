/-!
# Foodienod core logic proofs

This file is a Lean 4 model (no Mathlib) of the pure rules in `src/logic.js`,
`src/state.js`, `src/view-helpers.js`, the shared car map contract and
simulation rules, and the car popup toggle and fade rules shared by the web,
Android, and iOS maps.

What is proved:

* match selection: a match has at least 2 picks, uses every pick, returns the
  matching dishes, and sorting keeps every match ordered by missing count;
* sanitized stored ids come from the stored list and the allow-list, have no
  duplicates, and never grow the list;
* ingredient normalization: ASCII lower-casing, allowed characters, space
  collapse, both-end trim, aliases, plural rules, and eleven concrete
  normalization examples;
* text helpers: clamping, title case, label truncation with a bound, HTML
  escaping of the five special characters, aria strings, and pluralize;
* toggle membership and uniqueness, deduplicated dish keys, picker ordering,
  recipe validation shape, local feed cap, and the top-4 feed limit;
* search keeps only items whose haystack holds every query token, every
  matching item is returned, and an empty query keeps all items; score order;
* ranking scores feed items plus local support, keeps only positive scores,
  is sorted from high to low, and respects the limit;
* graph edges link real endpoints, have no duplicates under valid dishes, and
  edge count matches key count;
* section hashes map to a known id and fall back to the first id;
* parsed steps have no empty lines and never grow the input; ingredient fields
  stay bounded;
* car map rules: speed bands and their order, car id parsing and round-trip,
  one-tick movement and respawn bounds, dt clamp, follow zoom, zoom commands,
  scale whitelist, map selection, minimum gap forward and backward on one
  road, and weighted road picking;
* the car popup toggles on a click, closes on a second click only while it is
  visible, reopens after the fade with a new timer, and hides when the
  5-second auto fade ends; edge and auto fade bounds and combined opacity.

The exact JavaScript string (Unicode/regex), timer, floating-point, layout,
and DOM behaviour is checked by `tests/logic.test.js`, `tests/state.test.js`,
`tests/map-web.test.ts`, and the browser runs. All assumptions are listed in
`doc/assumptions.md`.
-/

namespace Foodienod

/-! ## Matching dishes -/

/-- The allowed size of an ingredient selection: two or more picks. -/
def ValidSelection (n : Nat) : Prop := 2 ≤ n

/-- Every pick is present in the dish's ingredient list. -/
def AllPicksUsed {α : Type} (picks ingredients : List α) : Prop :=
  ∀ pick ∈ picks, pick ∈ ingredients

/-- The rule `findDishMatches` applies before a dish is returned. -/
def DishMatches {α : Type} (picks ingredients : List α) : Prop :=
  ValidSelection picks.length ∧ AllPicksUsed picks ingredients

theorem match_has_valid_size {α : Type} {picks ingredients : List α}
    (h : DishMatches picks ingredients) : 2 ≤ picks.length :=
  h.1

theorem match_uses_every_pick {α : Type} {picks ingredients : List α}
    (h : DishMatches picks ingredients) : ∀ pick ∈ picks, pick ∈ ingredients :=
  h.2

/-- Four picks can satisfy the match rule when the dish uses all four. -/
theorem four_picks_can_match : DishMatches (α := Nat) [1, 2, 3, 4] [1, 2, 3, 4] := by
  constructor
  · unfold ValidSelection
    decide
  · intro pick hp
    exact hp

/-- A dish with its normalized ingredient keys. -/
structure Dish where
  dishId : Nat
  keys : List Nat
  deriving Repr, DecidableEq

/-- One match returned by `findDishMatches`. -/
structure MatchEntry where
  dish : Dish
  matched : List Nat
  missing : Nat
  deriving Repr, DecidableEq

/-- `findDishMatches` keeps a dish only when every selected key is in the dish. -/
def dishMatches (keys : List Nat) (dish : Dish) : Bool :=
  keys.all (fun key => decide (key ∈ dish.keys))

/-- Unsorted matches, as `findDishMatches` builds them. -/
def findMatches (keys : List Nat) (dishes : List Dish) : List MatchEntry :=
  if keys.length < 2 then []
  else
    (dishes.filter (dishMatches keys)).map (fun dish =>
      { dish := dish
        matched := keys.filter (fun key => decide (key ∈ dish.keys))
        missing := (dish.keys.filter (fun key => decide (key ∉ keys))).length })

theorem findMatches_too_few (keys : List Nat) (dishes : List Dish)
    (h : keys.length < 2) : findMatches keys dishes = [] := by
  unfold findMatches
  simp [h]

/-- Every returned match refers to one of the input dishes. -/
theorem findMatches_entry_in_dishes (keys : List Nat) (dishes : List Dish)
    (entry : MatchEntry) (he : entry ∈ findMatches keys dishes) :
    entry.dish ∈ dishes := by
  unfold findMatches at he
  by_cases h : keys.length < 2
  · simp [h] at he
  · simp only [h, ite_false, List.mem_map, List.mem_filter] at he
    obtain ⟨dish, ⟨hd, _⟩, rfl⟩ := he
    exact hd

/-- Every returned match has at least 2 picks and uses every pick. -/
theorem findMatches_valid (keys : List Nat) (dishes : List Dish)
    (entry : MatchEntry) (he : entry ∈ findMatches keys dishes) :
    2 ≤ keys.length ∧ ∀ key ∈ keys, key ∈ entry.dish.keys := by
  unfold findMatches at he
  by_cases h : keys.length < 2
  · simp [h] at he
  · simp only [h, ite_false, List.mem_map, List.mem_filter] at he
    obtain ⟨dish, ⟨_, hmatch⟩, rfl⟩ := he
    refine ⟨by omega, ?_⟩
    intro key hkey
    have hall := (List.all_eq_true.mp hmatch) key hkey
    exact of_decide_eq_true hall

theorem findMatches_has_valid_size (keys : List Nat) (dishes : List Dish)
    (entry : MatchEntry) (he : entry ∈ findMatches keys dishes) :
    2 ≤ keys.length :=
  (findMatches_valid keys dishes entry he).1

theorem findMatches_uses_every_pick (keys : List Nat) (dishes : List Dish)
    (entry : MatchEntry) (he : entry ∈ findMatches keys dishes) :
    ∀ key ∈ keys, key ∈ entry.dish.keys :=
  (findMatches_valid keys dishes entry he).2

/-- Matched keys equal the selected keys for every returned match. -/
theorem findMatches_matched_length (keys : List Nat) (dishes : List Dish)
    (entry : MatchEntry) (he : entry ∈ findMatches keys dishes) :
    entry.matched.length = keys.length := by
  unfold findMatches at he
  by_cases h : keys.length < 2
  · simp [h] at he
  · simp only [h, ite_false, List.mem_map, List.mem_filter] at he
    obtain ⟨dish, ⟨_, hmatch⟩, rfl⟩ := he
    have hall : ∀ key ∈ keys, decide (key ∈ dish.keys) = true := by
      intro key hkey
      exact (List.all_eq_true.mp hmatch) key hkey
    have hfilter : keys.filter (fun key => decide (key ∈ dish.keys)) = keys :=
      (List.filter_eq_self).2 hall
    simp [hfilter]

/-- Every dish that uses every selected key is returned. -/
theorem findMatches_complete (keys : List Nat) (dishes : List Dish) (dish : Dish)
    (hkeys : 2 ≤ keys.length) (hdish : dish ∈ dishes)
    (hused : ∀ key ∈ keys, key ∈ dish.keys) :
    ∃ entry ∈ findMatches keys dishes, entry.dish = dish := by
  unfold findMatches
  have hnot : ¬ keys.length < 2 := by omega
  simp only [hnot, ite_false]
  refine ⟨{ dish := dish
            matched := keys.filter (fun key => decide (key ∈ dish.keys))
            missing := (dish.keys.filter (fun key => decide (key ∉ keys))).length },
          ?_, rfl⟩
  rw [List.mem_map]
  refine ⟨dish, ?_, rfl⟩
  rw [List.mem_filter]
  refine ⟨hdish, ?_⟩
  unfold dishMatches
  rw [List.all_eq_true]
  intro key hkey
  exact decide_eq_true (hused key hkey)

/-- Insert a match into a list sorted by missing count (lowest first). -/
def insertEntry (entry : MatchEntry) : List MatchEntry → List MatchEntry
  | [] => [entry]
  | x :: xs => if entry.missing ≤ x.missing then entry :: x :: xs else x :: insertEntry entry xs

/-- Insertion sort of matches by missing count, like `findDishMatches`. -/
def sortEntries : List MatchEntry → List MatchEntry
  | [] => []
  | entry :: rest => insertEntry entry (sortEntries rest)

/-- Matches are ordered from the fewest missing ingredients to the most. -/
def OrderedByMissing (entries : List MatchEntry) : Prop :=
  List.Pairwise (fun a b => a.missing ≤ b.missing) entries

theorem insertEntry_mem (entry : MatchEntry) :
    ∀ {xs : List MatchEntry} {x : MatchEntry},
      x ∈ insertEntry entry xs ↔ x = entry ∨ x ∈ xs := by
  intro xs
  induction xs with
  | nil =>
      intro x
      simp [insertEntry]
  | cons y rest ih =>
      intro x
      unfold insertEntry
      by_cases hle : entry.missing ≤ y.missing
      · simp [hle, List.mem_cons]
      · simp only [hle, ite_false, List.mem_cons, ih]
        constructor
        · intro h
          cases h with
          | inl hxy => exact Or.inr (Or.inl hxy)
          | inr hrest =>
              cases hrest with
              | inl hxe => exact Or.inl hxe
              | inr hm => exact Or.inr (Or.inr hm)
        · intro h
          cases h with
          | inl hxe => exact Or.inr (Or.inl hxe)
          | inr hrest =>
              cases hrest with
              | inl hxy => exact Or.inl hxy
              | inr hm => exact Or.inr (Or.inr hm)

theorem insertEntry_ordered (entry : MatchEntry) :
    ∀ {xs : List MatchEntry}, OrderedByMissing xs →
      OrderedByMissing (insertEntry entry xs) := by
  intro xs
  induction xs with
  | nil =>
      intro _
      simp [insertEntry, OrderedByMissing]
  | cons y rest ih =>
      intro h
      unfold insertEntry
      by_cases hle : entry.missing ≤ y.missing
      · simp only [hle, ite_true]
        unfold OrderedByMissing
        refine List.pairwise_cons.mpr ⟨?_, h⟩
        intro b hb
        rw [List.mem_cons] at hb
        cases hb with
        | inl hby => subst hby; exact hle
        | inr hbr => exact Nat.le_trans hle ((List.pairwise_cons.mp h).1 b hbr)
      · simp only [hle, ite_false]
        unfold OrderedByMissing
        refine List.pairwise_cons.mpr ⟨?_, ?_⟩
        · intro b hb
          rw [insertEntry_mem] at hb
          cases hb with
          | inl hbe =>
              subst hbe
              omega
          | inr hbr => exact (List.pairwise_cons.mp h).1 b hbr
        · exact ih (List.pairwise_cons.mp h).2

theorem sortEntries_ordered : ∀ {xs : List MatchEntry},
    OrderedByMissing (sortEntries xs) := by
  intro xs
  induction xs with
  | nil => simp [sortEntries, OrderedByMissing]
  | cons entry rest ih =>
      simp only [sortEntries]
      exact insertEntry_ordered entry ih

theorem sortEntries_mem (x : MatchEntry) :
    ∀ {xs : List MatchEntry}, x ∈ sortEntries xs ↔ x ∈ xs := by
  intro xs
  induction xs with
  | nil => simp [sortEntries]
  | cons entry rest ih =>
      simp only [sortEntries, insertEntry_mem, ih, List.mem_cons]

/-- Sorted matches, as `findDishMatches` returns them. -/
def findSorted (keys : List Nat) (dishes : List Dish) : List MatchEntry :=
  sortEntries (findMatches keys dishes)

theorem findSorted_ordered (keys : List Nat) (dishes : List Dish) :
    OrderedByMissing (findSorted keys dishes) :=
  sortEntries_ordered

theorem findSorted_mem (keys : List Nat) (dishes : List Dish) (entry : MatchEntry) :
    entry ∈ findSorted keys dishes ↔ entry ∈ findMatches keys dishes :=
  sortEntries_mem entry

theorem findSorted_valid (keys : List Nat) (dishes : List Dish)
    (entry : MatchEntry) (he : entry ∈ findSorted keys dishes) :
    2 ≤ keys.length ∧ ∀ key ∈ keys, key ∈ entry.dish.keys :=
  findMatches_valid keys dishes entry ((findSorted_mem keys dishes entry).mp he)

theorem findSorted_complete (keys : List Nat) (dishes : List Dish) (dish : Dish)
    (hkeys : 2 ≤ keys.length) (hdish : dish ∈ dishes)
    (hused : ∀ key ∈ keys, key ∈ dish.keys) :
    ∃ entry ∈ findSorted keys dishes, entry.dish = dish := by
  obtain ⟨entry, he, hdish'⟩ := findMatches_complete keys dishes dish hkeys hdish hused
  exact ⟨entry, (findSorted_mem keys dishes entry).mpr he, hdish'⟩

/-- A starter pairing (2 or more keys all used by a real dish) finds that dish. -/
theorem starter_pairing_finds_dish (keys : List Nat) (dishes : List Dish) (dish : Dish)
    (hkeys : 2 ≤ keys.length) (hdish : dish ∈ dishes)
    (hused : AllPicksUsed keys dish.keys) :
    ∃ entry ∈ findSorted keys dishes, entry.dish = dish :=
  findSorted_complete keys dishes dish hkeys hdish hused

/-! ## Sanitized ids -/

/-- Add an id at the end only when it is not already in the list. -/
def addUniqueEnd {α : Type} [DecidableEq α] (xs : List α) (x : α) : List α :=
  if x ∈ xs then xs else xs ++ [x]

theorem addUniqueEnd_mem {α : Type} [DecidableEq α] (xs : List α) (x y : α) :
    y ∈ addUniqueEnd xs x ↔ y ∈ x :: xs := by
  unfold addUniqueEnd
  by_cases h : x ∈ xs
  · simp only [h, ite_true]
    constructor
    · intro hy
      rw [List.mem_cons]
      exact Or.inr hy
    · intro hy
      rw [List.mem_cons] at hy
      cases hy with
      | inl hyx => rw [hyx]; exact h
      | inr hyxs => exact hyxs
  · simp only [h, ite_false]
    constructor
    · intro hy
      rw [List.mem_append] at hy
      rw [List.mem_cons]
      cases hy with
      | inl hyxs => exact Or.inr hyxs
      | inr hyx =>
          rw [List.mem_singleton] at hyx
          exact Or.inl hyx
    · intro hy
      rw [List.mem_cons] at hy
      rw [List.mem_append]
      cases hy with
      | inl hyx => exact Or.inr (by simp [hyx])
      | inr hyxs => exact Or.inl hyxs

theorem addUniqueEnd_nodup {α : Type} [DecidableEq α] (xs : List α) (x : α)
    (h : xs.Nodup) : (addUniqueEnd xs x).Nodup := by
  unfold addUniqueEnd
  by_cases hx : x ∈ xs
  · simp only [hx, ite_true]
    exact h
  · simp only [hx, ite_false]
    rw [List.nodup_append]
    refine ⟨h, by simp, ?_⟩
    intro a ha b hb
    rw [List.mem_singleton] at hb
    subst hb
    intro hab
    subst hab
    exact hx ha

theorem addUniqueEnd_length_le {α : Type} [DecidableEq α] (xs : List α) (x : α) :
    (addUniqueEnd xs x).length ≤ xs.length + 1 := by
  unfold addUniqueEnd
  by_cases h : x ∈ xs
  · simp only [h, ite_true]
    omega
  · simp only [h, ite_false, List.length_append]
    simp

/-- Every element of a filtered list satisfies the filter. -/
theorem filter_nodup {α : Type} {p : α → Bool} : ∀ {xs : List α},
    xs.Nodup → (xs.filter p).Nodup := by
  intro xs
  induction xs with
  | nil => intro _; simp
  | cons a rest ih =>
      intro h
      rw [List.nodup_cons] at h
      cases hp : p a with
      | false =>
          rw [List.filter_cons_of_neg (by simp [hp])]
          exact ih h.2
      | true =>
          rw [List.filter_cons_of_pos (by simp [hp])]
          rw [List.nodup_cons]
          constructor
          · intro hmem
            rw [List.mem_filter] at hmem
            exact h.1 hmem.1
          · exact ih h.2

/-- A map with an injective function keeps a list free of duplicates. -/
theorem map_nodup {α β : Type} {f : α → β}
    (hf : ∀ a b, f a = f b → a = b) : ∀ {xs : List α},
    xs.Nodup → (xs.map f).Nodup := by
  intro xs
  induction xs with
  | nil => intro _; simp
  | cons a rest ih =>
      intro h
      rw [List.nodup_cons] at h
      rw [List.map_cons, List.nodup_cons]
      constructor
      · intro hmem
        rw [List.mem_map] at hmem
        obtain ⟨b, hb, hab⟩ := hmem
        have hba : b = a := hf b a hab
        subst hba
        exact h.1 hb
      · exact ih h.2

/-- One step of `sanitizeIds`: keep an allowed id when it is new. -/
def sanitizeStep {α : Type} [DecidableEq α] (allowed : List α)
    (acc : List α) (x : α) : List α :=
  if decide (x ∈ allowed) then addUniqueEnd acc x else acc

/-- Model of `sanitizeIds`: keep stored ids that appear in the allow-list, once. -/
def sanitize {α : Type} [DecidableEq α] (allowed xs : List α) : List α :=
  xs.foldl (sanitizeStep allowed) []

theorem sanitize_foldl_aux {α : Type} [DecidableEq α] (allowed : List α) :
    ∀ (tail whole acc : List α),
      (∀ z ∈ tail, z ∈ whole) →
      (∀ y ∈ acc, y ∈ allowed ∧ y ∈ whole) →
      acc.Nodup →
      let r := tail.foldl (sanitizeStep allowed) acc
      (∀ y ∈ r, y ∈ allowed ∧ y ∈ whole) ∧ r.Nodup := by
  intro tail
  induction tail with
  | nil =>
      intro whole acc _ hmem hnod
      exact ⟨hmem, hnod⟩
  | cons x rest ih =>
      intro whole acc hsub hmem hnod
      rw [List.foldl_cons]
      apply ih
      · intro z hz
        apply hsub z
        simp [hz]
      · unfold sanitizeStep
        split
        · rename_i heq
          have hall : x ∈ allowed := of_decide_eq_true heq
          intro y hy
          rw [addUniqueEnd_mem, List.mem_cons] at hy
          cases hy with
          | inl hyx =>
              rw [hyx]
              exact ⟨hall, hsub x (by simp)⟩
          | inr hyacc => exact hmem y hyacc
        · intro y hy
          exact hmem y hy
      · unfold sanitizeStep
        split
        · exact addUniqueEnd_nodup acc x hnod
        · exact hnod

theorem sanitize_members_are_original_and_allowed {α : Type} [DecidableEq α]
    (allowed xs : List α) :
    ∀ x ∈ sanitize allowed xs, x ∈ xs ∧ x ∈ allowed := by
  intro x hx
  have h := (sanitize_foldl_aux allowed xs xs [] (fun z hz => hz)
    (by simp) (by simp)).1 x hx
  exact ⟨h.2, h.1⟩

theorem sanitize_nodup {α : Type} [DecidableEq α] (allowed xs : List α) :
    (sanitize allowed xs).Nodup :=
  (sanitize_foldl_aux allowed xs xs [] (fun z hz => hz) (by simp) (by simp)).2

theorem sanitize_subset_allowed {α : Type} [DecidableEq α] (allowed xs : List α) :
    ∀ x ∈ sanitize allowed xs, x ∈ allowed :=
  fun x hx => (sanitize_members_are_original_and_allowed allowed xs x hx).2

theorem sanitize_foldl_length_le {α : Type} [DecidableEq α] (allowed : List α) :
    ∀ (tail acc : List α),
      (tail.foldl (sanitizeStep allowed) acc).length ≤ acc.length + tail.length := by
  intro tail
  induction tail with
  | nil =>
      intro acc
      simp
  | cons x rest ih =>
      intro acc
      rw [List.foldl_cons, List.length_cons]
      have h1 := ih (sanitizeStep allowed acc x)
      have hstep : (sanitizeStep allowed acc x).length ≤ acc.length + 1 := by
        unfold sanitizeStep
        split
        · exact addUniqueEnd_length_le acc x
        · omega
      omega

theorem sanitize_does_not_grow {α : Type} [DecidableEq α]
    (allowed xs : List α) : (sanitize allowed xs).length ≤ xs.length := by
  have h := sanitize_foldl_length_le allowed xs []
  unfold sanitize
  simp only [List.length_nil, Nat.zero_add] at h
  exact h

/-! ## Clamped text and toggle -/

/-- Model of `cleanText`: take at most `n` characters. -/
def clamp {α : Type} (n : Nat) (xs : List α) : List α :=
  xs.take n

theorem clamp_respects_limit {α : Type} (n : Nat) (xs : List α) :
    (clamp n xs).length ≤ n := by
  unfold clamp
  rw [List.length_take]
  omega

/-- Model of `toggleId`: remove the id when present, otherwise add it. -/
def toggle {α : Type} [DecidableEq α] (id : α) (xs : List α) : List α :=
  if id ∈ xs then xs.filter (fun x => decide (x ≠ id)) else id :: xs

theorem toggle_grows_by_at_most_one {α : Type} [DecidableEq α]
    (id : α) (xs : List α) : (toggle id xs).length ≤ xs.length + 1 := by
  unfold toggle
  by_cases h : id ∈ xs
  · simp only [h, ite_true]
    have hle : (xs.filter (fun x => decide (x ≠ id))).length ≤ xs.length :=
      List.length_filter_le (fun x => decide (x ≠ id)) xs
    omega
  · simp only [h, ite_false, List.length_cons]
    omega

theorem toggle_removes_when_present {α : Type} [DecidableEq α]
    (id : α) (xs : List α) (h : id ∈ xs) :
    id ∉ toggle id xs ∧ (toggle id xs).length ≤ xs.length := by
  unfold toggle
  simp only [h, ite_true]
  refine ⟨?_, List.length_filter_le (fun x => decide (x ≠ id)) xs⟩
  intro hmem
  rw [List.mem_filter] at hmem
  exact (of_decide_eq_true hmem.2) rfl

theorem toggle_adds_when_absent {α : Type} [DecidableEq α]
    (id : α) (xs : List α) (h : id ∉ xs) :
    id ∈ toggle id xs ∧ (toggle id xs).length = xs.length + 1 := by
  unfold toggle
  simp only [h, ite_false]
  constructor
  · rw [List.mem_cons]
    exact Or.inl rfl
  · simp [List.length_cons]

theorem toggle_mem_iff {α : Type} [DecidableEq α]
    (id x : α) (xs : List α) (hx : x ≠ id) :
    x ∈ toggle id xs ↔ x ∈ xs := by
  unfold toggle
  by_cases h : id ∈ xs
  · simp only [h, ite_true]
    rw [List.mem_filter]
    constructor
    · intro hmem
      exact hmem.1
    · intro hmem
      refine ⟨hmem, ?_⟩
      simp [hx]
  · simp only [h, ite_false, List.mem_cons]
    constructor
    · intro hmem
      cases hmem with
      | inl hxi => exact absurd hxi hx
      | inr hmem => exact hmem
    · intro hmem
      exact Or.inr hmem

/-- Toggling keeps no duplicates. -/
theorem toggle_preserves_nodup {α : Type} [DecidableEq α]
    (id : α) (xs : List α) (h : xs.Nodup) : (toggle id xs).Nodup := by
  unfold toggle
  by_cases hin : id ∈ xs
  · simp only [hin, ite_true]
    exact filter_nodup (p := fun x => decide (x ≠ id)) h
  · simp only [hin, ite_false]
    rw [List.nodup_cons]
    exact ⟨hin, h⟩

theorem toggle_twice_mem_iff {α : Type} [DecidableEq α]
    (id x : α) (xs : List α) :
    x ∈ toggle id (toggle id xs) ↔ x ∈ xs := by
  by_cases hx : x = id
  · rw [hx]
    by_cases hin : id ∈ xs
    · have h1 := toggle_removes_when_present id xs hin
      have h2 := toggle_adds_when_absent id (toggle id xs) h1.1
      exact ⟨fun _ => hin, fun _ => h2.1⟩
    · have h1 := toggle_adds_when_absent id xs hin
      have h2 := toggle_removes_when_present id (toggle id xs) h1.1
      exact ⟨fun hmem => absurd hmem h2.1, fun hmem => absurd hmem hin⟩
  · rw [toggle_mem_iff id x (toggle id xs) hx, toggle_mem_iff id x xs hx]

/-- Drag clamping: keep a value between two bounds. -/
def clampTo (lo hi x : Nat) : Nat :=
  min hi (max lo x)

theorem clampTo_bounds (lo hi x : Nat) (h : lo ≤ hi) :
    lo ≤ clampTo lo hi x ∧ clampTo lo hi x ≤ hi := by
  unfold clampTo
  constructor
  · rw [Nat.le_min]
    exact ⟨h, Nat.le_max_left lo x⟩
  · exact Nat.min_le_left hi (max lo x)

/-! ## Layout branch and bounds -/

/-- Compact layout threshold used by `layoutFlavourGraph`. -/
def compactLayout (w : Nat) : Bool := w < 600

theorem compact_phone : compactLayout 390 = true := by decide

theorem compact_desktop : compactLayout 1200 = false := by decide

/-- Layout branch chosen for a node count: empty, dense ellipse, or force. -/
inductive LayoutMode where
  | empty
  | dense
  | force
  deriving Repr, DecidableEq

def layoutMode (count : Nat) : LayoutMode :=
  if count = 0 then .empty else if 320 < count then .dense else .force

theorem layoutMode_empty (count : Nat) (h : count = 0) :
    layoutMode count = .empty := by
  unfold layoutMode
  simp [h]

theorem layoutMode_dense (count : Nat) (h : 320 < count) :
    layoutMode count = .dense := by
  unfold layoutMode
  have hnz : count ≠ 0 := by omega
  simp [hnz, h]

theorem layoutMode_force (count : Nat) (h0 : count ≠ 0) (h1 : ¬ 320 < count) :
    layoutMode count = .force := by
  unfold layoutMode
  simp [h0, h1]

theorem layoutMode_cases (count : Nat) :
    layoutMode count = .empty ∨ layoutMode count = .dense ∨ layoutMode count = .force := by
  unfold layoutMode
  by_cases h0 : count = 0
  · simp [h0]
  · by_cases h1 : 320 < count
    · simp [h0, h1]
    · simp [h0, h1]

/-- Final layout clamp used for each node in both layouts. -/
def clampInset (padding radius total x : Nat) : Nat :=
  min (total - padding - radius) (max (padding + radius) x)

theorem clampInset_bounds (padding radius total x : Nat)
    (h : padding + radius ≤ total - padding - radius) :
    padding + radius ≤ clampInset padding radius total x ∧
    clampInset padding radius total x ≤ total - padding - radius := by
  unfold clampInset
  constructor
  · rw [Nat.le_min]
    exact ⟨h, Nat.le_max_left _ _⟩
  · exact Nat.min_le_left _ _

/-! ## Duplicate-free keys -/

/-- Model of `dishIngredientKeys` deduplication: keep the first occurrence. -/
def dedupKeys {α : Type} [DecidableEq α] (xs : List α) : List α :=
  xs.foldl (fun acc x => addUniqueEnd acc x) []

theorem foldl_addUniqueEnd_mem {α : Type} [DecidableEq α] (xs : List α) :
    ∀ acc z, z ∈ xs.foldl (fun a x => addUniqueEnd a x) acc ↔ z ∈ acc ∨ z ∈ xs := by
  induction xs with
  | nil =>
      intro acc z
      simp
  | cons x rest ih =>
      intro acc z
      rw [List.foldl_cons]
      rw [ih (addUniqueEnd acc x) z]
      rw [addUniqueEnd_mem]
      simp [List.mem_cons, or_assoc, or_left_comm, or_comm]

theorem dedupKeys_mem {α : Type} [DecidableEq α] (z : α) (xs : List α) :
    z ∈ dedupKeys xs ↔ z ∈ xs := by
  unfold dedupKeys
  rw [foldl_addUniqueEnd_mem xs [] z]
  simp

theorem foldl_addUniqueEnd_nodup {α : Type} [DecidableEq α] (xs : List α) :
    ∀ acc, acc.Nodup → (xs.foldl (fun a x => addUniqueEnd a x) acc).Nodup := by
  induction xs with
  | nil =>
      intro acc h
      exact h
  | cons x rest ih =>
      intro acc h
      rw [List.foldl_cons]
      exact ih (addUniqueEnd acc x) (addUniqueEnd_nodup acc x h)

theorem dedupKeys_nodup {α : Type} [DecidableEq α] (xs : List α) :
    (dedupKeys xs).Nodup := by
  unfold dedupKeys
  exact foldl_addUniqueEnd_nodup xs [] (by simp)

theorem foldl_addUniqueEnd_length_le {α : Type} [DecidableEq α] (xs : List α) :
    ∀ acc, (xs.foldl (fun a x => addUniqueEnd a x) acc).length ≤ acc.length + xs.length := by
  induction xs with
  | nil =>
      intro acc
      simp
  | cons x rest ih =>
      intro acc
      rw [List.foldl_cons, List.length_cons]
      have h1 := ih (addUniqueEnd acc x)
      have hstep := addUniqueEnd_length_le acc x
      omega

theorem dedupKeys_length_le {α : Type} [DecidableEq α] (xs : List α) :
    (dedupKeys xs).length ≤ xs.length := by
  unfold dedupKeys
  have h := foldl_addUniqueEnd_length_le xs []
  simp only [List.length_nil, Nat.zero_add] at h
  exact h

/-! ## Flavour graph edges -/

/-- Model of `buildFlavourGraph` edges: one per unique dish ingredient key. -/
def buildEdges : List (Nat × List Nat) → List (Nat × Nat)
  | [] => []
  | (dishId, keys) :: rest => keys.map (fun key => (key, dishId)) ++ buildEdges rest

/-- Each dish has unique keys and each dish id appears once. -/
def ValidDishes : List (Nat × List Nat) → Prop
  | [] => True
  | (dishId, keys) :: rest =>
      keys.Nodup ∧ (∀ dish ∈ rest, dish.1 ≠ dishId) ∧ ValidDishes rest

theorem buildEdges_dish_mem : ∀ {dishes : List (Nat × List Nat)} {edge : Nat × Nat},
    edge ∈ buildEdges dishes → ∃ dish ∈ dishes, edge.2 = dish.1 := by
  intro dishes
  induction dishes with
  | nil =>
      intro edge he
      simp [buildEdges] at he
  | cons pair rest ih =>
      intro edge he
      obtain ⟨dishId, keys⟩ := pair
      simp only [buildEdges, List.mem_append, List.mem_map] at he
      cases he with
      | inl h =>
          obtain ⟨key, _, rfl⟩ := h
          exact ⟨(dishId, keys), by simp, rfl⟩
      | inr h =>
          obtain ⟨dish, hdish, hval⟩ := ih h
          exact ⟨dish, by simp [hdish], hval⟩

theorem buildEdges_nodup : ∀ {dishes : List (Nat × List Nat)},
    ValidDishes dishes → (buildEdges dishes).Nodup := by
  intro dishes
  induction dishes with
  | nil =>
      intro _
      simp [buildEdges]
  | cons pair rest ih =>
      intro h
      obtain ⟨dishId, keys⟩ := pair
      simp only [buildEdges]
      unfold ValidDishes at h
      obtain ⟨hkeys, hdisjoint, hrest⟩ := h
      rw [List.nodup_append]
      refine ⟨?_, ih hrest, ?_⟩
      · exact map_nodup (f := fun key => (key, dishId))
          (fun a b hab => congrArg Prod.fst hab) hkeys
      · intro edge hedge edge2 hedge2 heq
        rw [List.mem_map] at hedge
        obtain ⟨key, _, rfl⟩ := hedge
        obtain ⟨dish, hdish, hval⟩ := buildEdges_dish_mem hedge2
        have hdishId : dish.1 = dishId := by
          have h := congrArg Prod.snd heq
          simpa [hval] using h.symm
        exact hdisjoint dish hdish hdishId

/-- All ingredient keys in the dish list. -/
def allKeys : List (Nat × List Nat) → List Nat
  | [] => []
  | (_, keys) :: rest => keys ++ allKeys rest

theorem buildEdges_source_mem : ∀ {dishes : List (Nat × List Nat)} {edge : Nat × Nat},
    edge ∈ buildEdges dishes → edge.1 ∈ allKeys dishes := by
  intro dishes
  induction dishes with
  | nil =>
      intro edge he
      simp [buildEdges] at he
  | cons pair rest ih =>
      intro edge he
      obtain ⟨dishId, keys⟩ := pair
      simp only [buildEdges, List.mem_append, List.mem_map, allKeys] at he ⊢
      cases he with
      | inl h =>
          obtain ⟨key, hkey, rfl⟩ := h
          exact Or.inl hkey
      | inr h =>
          exact Or.inr (ih h)

theorem buildEdges_target_mem : ∀ {dishes : List (Nat × List Nat)} {edge : Nat × Nat},
    edge ∈ buildEdges dishes → edge.2 ∈ dishes.map (fun dish => dish.1) := by
  intro dishes edge he
  obtain ⟨dish, hdish, hval⟩ := buildEdges_dish_mem he
  rw [List.mem_map]
  exact ⟨dish, hdish, hval.symm⟩

/-- Every edge joins an existing ingredient node and an existing dish node. -/
theorem buildEdges_endpoints_registered {dishes : List (Nat × List Nat)} {edge : Nat × Nat}
    (he : edge ∈ buildEdges dishes) :
    edge.1 ∈ dedupKeys (allKeys dishes) ∧
    edge.2 ∈ dishes.map (fun dish => dish.1) := by
  constructor
  · exact (dedupKeys_mem edge.1 (allKeys dishes)).mpr (buildEdges_source_mem he)
  · exact buildEdges_target_mem he

/-- Number of ingredient uses in the dish list. -/
def countKeys : List (Nat × List Nat) → Nat
  | [] => 0
  | (_, keys) :: rest => keys.length + countKeys rest

theorem buildEdges_length (dishes : List (Nat × List Nat)) :
    (buildEdges dishes).length = countKeys dishes := by
  induction dishes with
  | nil =>
      simp [buildEdges, countKeys]
  | cons pair rest ih =>
      obtain ⟨dishId, keys⟩ := pair
      simp [buildEdges, countKeys, List.length_append, List.length_map, ih]

/-- Dish node ids shown by `buildFlavourGraph`. -/
def dishNodeIds (dishes : List (Nat × List Nat)) : List Nat :=
  dishes.map (fun dish => dish.1)

/-- Ingredient node keys shown by `buildFlavourGraph`. -/
def ingredientNodeIds (dishes : List (Nat × List Nat)) : List Nat :=
  dedupKeys (allKeys dishes)

theorem dishNodeIds_length (dishes : List (Nat × List Nat)) :
    (dishNodeIds dishes).length = dishes.length := by
  unfold dishNodeIds
  rw [List.length_map]

/-- Every ingredient key appears as the source of at least one edge. -/
theorem allKeys_mem_has_edge : ∀ {dishes : List (Nat × List Nat)} {key : Nat},
    key ∈ allKeys dishes → ∃ edge ∈ buildEdges dishes, edge.1 = key := by
  intro dishes
  induction dishes with
  | nil =>
      intro key hkey
      simp [allKeys] at hkey
  | cons pair rest ih =>
      intro key hkey
      obtain ⟨dishId, keys⟩ := pair
      simp only [allKeys, List.mem_append] at hkey
      cases hkey with
      | inl hkeys =>
          refine ⟨(key, dishId), ?_, rfl⟩
          simp only [buildEdges, List.mem_append]
          exact Or.inl (List.mem_map.mpr ⟨key, hkeys, rfl⟩)
      | inr hrest =>
          obtain ⟨edge, hedge, hfirst⟩ := ih hrest
          exact ⟨edge, by simp [buildEdges, hedge], hfirst⟩

/-- Every ingredient node has at least one edge to a dish. -/
theorem ingredientNode_has_edge {dishes : List (Nat × List Nat)} {key : Nat}
    (hkey : key ∈ ingredientNodeIds dishes) :
    ∃ edge ∈ buildEdges dishes, edge.1 = key :=
  allKeys_mem_has_edge ((dedupKeys_mem key (allKeys dishes)).mp hkey)

/-- Every dish with at least one key has at least one edge from an ingredient. -/
theorem dishNode_has_edge : ∀ {dishes : List (Nat × List Nat)} {dish : Nat × List Nat},
    dish ∈ dishes → dish.2 ≠ [] → ∃ edge ∈ buildEdges dishes, edge.2 = dish.1 := by
  intro dishes
  induction dishes with
  | nil =>
      intro dish hdish
      cases hdish
  | cons pair rest ih =>
      intro dish hdish hkeys
      rw [List.mem_cons] at hdish
      cases hdish with
      | inl hpair =>
          subst hpair
          cases hk : dish.2 with
          | nil => contradiction
          | cons key ks =>
              refine ⟨(key, dish.1), ?_, rfl⟩
              simp only [buildEdges, List.mem_append]
              exact Or.inl (List.mem_map.mpr ⟨key, by simp [hk], rfl⟩)
      | inr hrest =>
          obtain ⟨edge, hedge, hsecond⟩ := ih hrest hkeys
          exact ⟨edge, by simp [buildEdges, hedge], hsecond⟩

/-- Edges join a registered ingredient node and a registered dish node. -/
theorem buildEdges_nodes_registered {dishes : List (Nat × List Nat)} {edge : Nat × Nat}
    (he : edge ∈ buildEdges dishes) :
    edge.1 ∈ ingredientNodeIds dishes ∧ edge.2 ∈ dishNodeIds dishes := by
  constructor
  · exact (dedupKeys_mem edge.1 (allKeys dishes)).mpr (buildEdges_source_mem he)
  · exact buildEdges_target_mem he

/-! ## Search -/

/-- Model of `searchDishes`: a filter with a relevance predicate. -/
def search {α : Type} (keep : α → Bool) (xs : List α) : List α :=
  xs.filter keep

theorem search_results_satisfy_filter {α : Type} (keep : α → Bool) (xs : List α) :
    ∀ x ∈ search keep xs, keep x = true := by
  intro x hx
  simp only [search, List.mem_filter] at hx
  exact hx.2

theorem search_does_not_grow {α : Type} (keep : α → Bool) (xs : List α) :
    (search keep xs).length ≤ xs.length :=
  List.length_filter_le keep xs

theorem search_keeps_nodup {α : Type} (keep : α → Bool) {xs : List α}
    (h : xs.Nodup) : (search keep xs).Nodup :=
  filter_nodup h

/-- A query token matches when the haystack has that token. -/
def tokenMatch (tokens : List String) (haystack : List String) : Bool :=
  tokens.all (fun token => decide (token ∈ haystack))

/-- Model of the token filter in `searchDishes`: haystack holds every token. -/
def searchTokens (tokens : List String) (items : List (String × List String)) :
    List (String × List String) :=
  items.filter (fun item => tokenMatch tokens item.2)

theorem searchTokens_tokens_present (tokens : List String)
    (items : List (String × List String)) :
    ∀ item ∈ searchTokens tokens items, ∀ token ∈ tokens, token ∈ item.2 := by
  intro item hitem token htoken
  unfold searchTokens at hitem
  rw [List.mem_filter] at hitem
  unfold tokenMatch at hitem
  have h := (List.all_eq_true.mp hitem.2) token htoken
  exact of_decide_eq_true h

theorem searchTokens_complete (tokens : List String)
    (items : List (String × List String)) (item : String × List String)
    (hi : item ∈ items) (h : ∀ token ∈ tokens, token ∈ item.2) :
    item ∈ searchTokens tokens items := by
  unfold searchTokens
  rw [List.mem_filter]
  refine ⟨hi, ?_⟩
  unfold tokenMatch
  rw [List.all_eq_true]
  intro token htoken
  exact decide_eq_true (h token htoken)

theorem searchTokens_rejects_missing_token (tokens : List String)
    (items : List (String × List String)) (item : String × List String)
    (token : String) (ht : token ∈ tokens) (hmissing : token ∉ item.2) :
    item ∉ searchTokens tokens items := by
  intro hitem
  have h := searchTokens_tokens_present tokens items item hitem token ht
  exact hmissing h

theorem searchTokens_empty_tokens (items : List (String × List String)) :
    searchTokens [] items = items := by
  unfold searchTokens
  rw [List.filter_eq_self]
  intro item _
  rfl

theorem searchTokens_does_not_grow (tokens : List String)
    (items : List (String × List String)) :
    (searchTokens tokens items).length ≤ items.length :=
  List.length_filter_le _ _

/-- Model of `searchDishes`: a blank query returns no items. -/
def searchQuery (tokens : List String) (items : List (String × List String)) :
    List (String × List String) :=
  if tokens = [] then [] else searchTokens tokens items

theorem searchQuery_empty_tokens (items : List (String × List String)) :
    searchQuery [] items = [] := by
  simp [searchQuery]

theorem searchQuery_tokens_present (tokens : List String)
    (items : List (String × List String)) (item : String × List String)
    (he : item ∈ searchQuery tokens items) :
    tokens ≠ [] ∧ ∀ token ∈ tokens, token ∈ item.2 := by
  unfold searchQuery at he
  by_cases h : tokens = []
  · simp [h] at he
  · simp only [h, ite_false] at he
    exact ⟨h, searchTokens_tokens_present tokens items item he⟩

theorem searchQuery_does_not_grow (tokens : List String)
    (items : List (String × List String)) :
    (searchQuery tokens items).length ≤ items.length := by
  unfold searchQuery
  by_cases h : tokens = []
  · simp [h]
  · simp only [h, ite_false]
    exact searchTokens_does_not_grow tokens items

/-- Name-match base score used by `searchDishes`. -/
def matchBaseScore (exact pref contains : Bool) : Nat :=
  if exact then 100
  else if pref then 70
  else if contains then 50
  else 0

/-- Relevance score used by `searchDishes`: base plus name and haystack hits. -/
def relevanceScore (exact pref contains : Bool) (nameHits hayHits : Nat) : Nat :=
  matchBaseScore exact pref contains + 20 * nameHits + 4 * hayHits

theorem matchBaseScore_exact (pref contains : Bool) :
    matchBaseScore true pref contains = 100 := rfl

theorem matchBaseScore_pref (contains : Bool) :
    matchBaseScore false true contains = 70 := rfl

theorem matchBaseScore_contains : matchBaseScore false false true = 50 := rfl

theorem matchBaseScore_none : matchBaseScore false false false = 0 := rfl

theorem matchBaseScore_le_hundred (exact pref contains : Bool) :
    matchBaseScore exact pref contains ≤ 100 := by
  cases exact <;> cases pref <;> cases contains <;> decide

theorem matchBaseScore_ordered (contains : Bool) :
    matchBaseScore false false contains ≤ matchBaseScore false true contains ∧
    matchBaseScore false true contains ≤ matchBaseScore true false contains := by
  cases contains <;> decide

theorem relevanceScore_hits_monotone (exact pref contains : Bool)
    (nameHits hayHits nameHits2 hayHits2 : Nat)
    (hname : nameHits ≤ nameHits2) (hhay : hayHits ≤ hayHits2) :
    relevanceScore exact pref contains nameHits hayHits ≤
    relevanceScore exact pref contains nameHits2 hayHits2 := by
  unfold relevanceScore
  omega

theorem relevanceScore_exact_at_least_other (nameHits hayHits : Nat) :
    relevanceScore false false true nameHits hayHits ≤
    relevanceScore true false false nameHits hayHits := by
  unfold relevanceScore
  simp only [matchBaseScore_exact, matchBaseScore_contains]
  omega

/-! ## Ranking -/

/-- One feed item, modelled with its target dish, base score, and support flag. -/
structure FeedItem where
  target : Nat
  base : Nat
  supported : Bool
  deriving Repr, DecidableEq

/-- Feed score plus one for local support, as `rankPopularDishes` counts it. -/
def itemScore (item : FeedItem) : Nat :=
  item.base + (if item.supported then 1 else 0)

/-- Sum of scores for one dish over the feed. -/
def sumTarget (target : Nat) : List FeedItem → Nat
  | [] => 0
  | item :: rest =>
      (if item.target = target then itemScore item else 0) + sumTarget target rest

theorem itemScore_supported (item : FeedItem) :
    itemScore { item with supported := true } = item.base + 1 := by
  simp [itemScore]

theorem itemScore_unsupported (item : FeedItem) :
    itemScore { item with supported := false } = item.base := by
  simp [itemScore]

theorem sumTarget_empty (target : Nat) : sumTarget target [] = 0 := rfl

theorem sumTarget_same (item : FeedItem) (rest : List FeedItem) :
    sumTarget item.target (item :: rest) = itemScore item + sumTarget item.target rest := by
  simp [sumTarget]

theorem sumTarget_other (target : Nat) (item : FeedItem) (rest : List FeedItem)
    (h : item.target ≠ target) :
    sumTarget target (item :: rest) = sumTarget target rest := by
  simp [sumTarget, h]

/-- A ranked dish with its score. -/
structure RankedDish where
  dishId : Nat
  score : Nat
  deriving Repr, DecidableEq

/-- Scores descend from high to low. -/
def Descending (entries : List RankedDish) : Prop :=
  List.Pairwise (fun a b => b.score ≤ a.score) entries

/-- Insert a ranked dish into a list sorted from high score to low score. -/
def insertRanked (entry : RankedDish) : List RankedDish → List RankedDish
  | [] => [entry]
  | x :: xs => if x.score < entry.score then entry :: x :: xs else x :: insertRanked entry xs

/-- Insertion sort of ranked dishes from high score to low score. -/
def sortRanked : List RankedDish → List RankedDish
  | [] => []
  | entry :: rest => insertRanked entry (sortRanked rest)

/-- Keep only positive scores, as `rankPopularDishes` drops zero scores. -/
def keepPositive (entries : List RankedDish) : List RankedDish :=
  entries.filter (fun entry => decide (0 < entry.score))

/-- Model of `rankPopularDishes` ordering and cut: sorted, positive, limited. -/
def rankDishes (entries : List RankedDish) (limit : Nat) : List RankedDish :=
  (sortRanked (keepPositive entries)).take limit

theorem insertRanked_mem (entry : RankedDish) :
    ∀ {xs : List RankedDish} {x : RankedDish},
      x ∈ insertRanked entry xs ↔ x = entry ∨ x ∈ xs := by
  intro xs
  induction xs with
  | nil =>
      intro x
      simp [insertRanked]
  | cons y rest ih =>
      intro x
      unfold insertRanked
      by_cases hlt : y.score < entry.score
      · simp [hlt, List.mem_cons]
      · simp only [hlt, ite_false, List.mem_cons, ih]
        constructor
        · intro h
          cases h with
          | inl hxy => exact Or.inr (Or.inl hxy)
          | inr hrest =>
              cases hrest with
              | inl hxe => exact Or.inl hxe
              | inr hm => exact Or.inr (Or.inr hm)
        · intro h
          cases h with
          | inl hxe => exact Or.inr (Or.inl hxe)
          | inr hrest =>
              cases hrest with
              | inl hxy => exact Or.inl hxy
              | inr hm => exact Or.inr (Or.inr hm)

theorem insertRanked_descending (entry : RankedDish) :
    ∀ {xs : List RankedDish}, Descending xs →
      Descending (insertRanked entry xs) := by
  intro xs
  induction xs with
  | nil =>
      intro _
      simp [insertRanked, Descending]
  | cons y rest ih =>
      intro h
      unfold insertRanked
      by_cases hlt : y.score < entry.score
      · simp only [hlt, ite_true]
        unfold Descending
        refine List.pairwise_cons.mpr ⟨?_, h⟩
        intro b hb
        rw [List.mem_cons] at hb
        cases hb with
        | inl hby => subst hby; omega
        | inr hbr =>
            have hyb : b.score ≤ y.score := (List.pairwise_cons.mp h).1 b hbr
            omega
      · simp only [hlt, ite_false]
        unfold Descending
        refine List.pairwise_cons.mpr ⟨?_, ?_⟩
        · intro b hb
          rw [insertRanked_mem] at hb
          cases hb with
          | inl hbe =>
              subst hbe
              omega
          | inr hbr => exact (List.pairwise_cons.mp h).1 b hbr
        · exact ih (List.pairwise_cons.mp h).2

theorem sortRanked_descending : ∀ {xs : List RankedDish}, Descending (sortRanked xs) := by
  intro xs
  induction xs with
  | nil => simp [sortRanked, Descending]
  | cons entry rest ih =>
      simp only [sortRanked]
      exact insertRanked_descending entry ih

theorem sortRanked_mem (x : RankedDish) :
    ∀ {xs : List RankedDish}, x ∈ sortRanked xs ↔ x ∈ xs := by
  intro xs
  induction xs with
  | nil => simp [sortRanked]
  | cons entry rest ih =>
      simp only [sortRanked, insertRanked_mem, ih, List.mem_cons]

theorem keepPositive_mem (x : RankedDish) :
    ∀ {xs : List RankedDish}, x ∈ keepPositive xs ↔ x ∈ xs ∧ 0 < x.score := by
  intro xs
  unfold keepPositive
  rw [List.mem_filter]
  constructor
  · intro h
    exact ⟨h.1, of_decide_eq_true h.2⟩
  · intro h
    exact ⟨h.1, decide_eq_true h.2⟩

theorem mem_take {α : Type} : ∀ {n : Nat} {xs : List α} {x : α},
    x ∈ xs.take n → x ∈ xs := by
  intro n xs x hx
  induction xs generalizing n with
  | nil => simp at hx
  | cons a rest ih =>
      cases n with
      | zero => simp at hx
      | succ n =>
          rw [List.take_succ_cons] at hx
          rw [List.mem_cons] at hx ⊢
          cases hx with
          | inl hxa => exact Or.inl hxa
          | inr hrest => exact Or.inr (ih hrest)

theorem take_pairwise {α : Type} {R : α → α → Prop} :
    ∀ (n : Nat) {xs : List α}, List.Pairwise R xs → List.Pairwise R (xs.take n) := by
  intro n xs h
  induction xs generalizing n with
  | nil =>
      simp
  | cons a rest ih =>
      cases n with
      | zero => simp
      | succ n =>
          rw [List.take_succ_cons]
          rw [List.pairwise_cons] at h
          rw [List.pairwise_cons]
          exact ⟨fun b hb => h.1 b (mem_take hb), ih n h.2⟩

theorem rankDishes_descending (entries : List RankedDish) (limit : Nat) :
    Descending (rankDishes entries limit) := by
  unfold rankDishes
  exact take_pairwise limit sortRanked_descending

theorem rankDishes_positive (entries : List RankedDish) (limit : Nat)
    (entry : RankedDish) (he : entry ∈ rankDishes entries limit) :
    0 < entry.score := by
  unfold rankDishes at he
  have hmem : entry ∈ sortRanked (keepPositive entries) := mem_take he
  have hkeep := (sortRanked_mem entry).mp hmem
  exact ((keepPositive_mem entry).mp hkeep).2

theorem rankDishes_length_le (entries : List RankedDish) (limit : Nat) :
    (rankDishes entries limit).length ≤ limit := by
  unfold rankDishes
  rw [List.length_take]
  omega

/-! ## Section hashes and parsed lines -/

/-- Model of `resolveSection`: keep a known hash, otherwise use the first id. -/
def resolveSection (hash : String) (ids : List String) : String :=
  match ids with
  | [] => hash
  | first :: _ => if hash ∈ ids then hash else first

theorem resolveSection_known (hash : String) (first : String) (rest : List String)
    (h : hash ∈ first :: rest) : resolveSection hash (first :: rest) = hash := by
  simp [resolveSection, h]

theorem resolveSection_fallback (hash first : String) (rest : List String)
    (h : hash ∉ first :: rest) : resolveSection hash (first :: rest) = first := by
  simp [resolveSection, h]

theorem resolveSection_member (hash : String) (ids : List String) (h : ids ≠ []) :
    resolveSection hash ids ∈ ids := by
  cases ids with
  | nil => contradiction
  | cons first rest =>
      unfold resolveSection
      by_cases hin : hash ∈ first :: rest
      · simp [hin]
      · simp [hin]

/-- Model of `parseStepLines`: clamp each line and drop empty lines. -/
def parseSteps (raw : List (List Char)) : List (List Char) :=
  (raw.map (fun line => line.take 400)).filter (fun line => decide (line ≠ []))

theorem parseSteps_no_empty_line (raw : List (List Char)) :
    ∀ line ∈ parseSteps raw, line ≠ [] := by
  intro line hline
  unfold parseSteps at hline
  rw [List.mem_filter] at hline
  exact of_decide_eq_true hline.2

theorem parseSteps_from_input (raw : List (List Char)) :
    ∀ line ∈ parseSteps raw, ∃ original ∈ raw, line = original.take 400 := by
  intro line hline
  unfold parseSteps at hline
  rw [List.mem_filter] at hline
  rw [List.mem_map] at hline
  obtain ⟨original, horiginal, rfl⟩ := hline.1
  exact ⟨original, horiginal, rfl⟩

theorem parseSteps_does_not_grow (raw : List (List Char)) :
    (parseSteps raw).length ≤ raw.length := by
  unfold parseSteps
  have h1 : ((raw.map (fun line => line.take 400)).filter (fun line => decide (line ≠ []))).length
      ≤ (raw.map (fun line => line.take 400)).length :=
    List.length_filter_le _ _
  rw [List.length_map] at h1
  exact h1

/-- Model of `pluralize`: count 1 uses the singular word. -/
def pluralizeText (count : Nat) (singular pluralWord : String) : String :=
  if count = 1 then singular else pluralWord

theorem pluralize_one (singular pluralWord : String) :
    pluralizeText 1 singular pluralWord = singular := rfl

theorem pluralize_many (count : Nat) (singular pluralWord : String) (h : count ≠ 1) :
    pluralizeText count singular pluralWord = pluralWord := by
  simp [pluralizeText, h]

/-- Model of `titleCase`: clamp to 60 characters and upper-case each one. -/
def titleCaseChars (raw : List Char) : List Char :=
  (raw.take 60).map Char.toUpper

theorem titleCaseChars_limit (raw : List Char) : (titleCaseChars raw).length ≤ 60 := by
  unfold titleCaseChars
  rw [List.length_map, List.length_take]
  omega

theorem titleCaseChars_keeps_length (raw : List Char) (h : raw.length ≤ 60) :
    (titleCaseChars raw).length = raw.length := by
  unfold titleCaseChars
  rw [List.length_map, List.length_take]
  omega

/-- One parsed ingredient line with its clamped fields. -/
structure ParsedIngredient where
  name : List Char
  label : List Char
  amount : List Char
  deriving Repr, DecidableEq

/-- Model of `parseIngredientLines`: clamp fields and drop empty names or labels. -/
def parseIngredients (raw : List (List Char × List Char × List Char)) :
    List ParsedIngredient :=
  (raw.map (fun entry =>
    { name := entry.1.take 60, label := entry.2.1.take 60,
      amount := entry.2.2.take 40 })).filter
    (fun item => decide (item.name ≠ [] ∧ item.label ≠ []))

theorem parseIngredients_nonempty (raw : List (List Char × List Char × List Char)) :
    ∀ item ∈ parseIngredients raw, item.name ≠ [] ∧ item.label ≠ [] := by
  intro item hitem
  unfold parseIngredients at hitem
  rw [List.mem_filter] at hitem
  exact of_decide_eq_true hitem.2

theorem parseIngredients_does_not_grow (raw : List (List Char × List Char × List Char)) :
    (parseIngredients raw).length ≤ raw.length := by
  unfold parseIngredients
  have h1 : ((raw.map (fun entry =>
      ({ name := entry.1.take 60, label := entry.2.1.take 60,
         amount := entry.2.2.take 40 } : ParsedIngredient))).filter
      (fun item => decide (item.name ≠ [] ∧ item.label ≠ []))).length ≤
      (raw.map (fun entry =>
      ({ name := entry.1.take 60, label := entry.2.1.take 60,
         amount := entry.2.2.take 40 } : ParsedIngredient))).length :=
    List.length_filter_le _ _
  rw [List.length_map] at h1
  exact h1

theorem parseIngredients_fields_from_input (raw : List (List Char × List Char × List Char)) :
    ∀ item ∈ parseIngredients raw, ∃ entry ∈ raw,
      item.name = entry.1.take 60 ∧ item.label = entry.2.1.take 60 ∧
      item.amount = entry.2.2.take 40 := by
  intro item hitem
  unfold parseIngredients at hitem
  rw [List.mem_filter] at hitem
  rw [List.mem_map] at hitem
  obtain ⟨entry, hentry, rfl⟩ := hitem.1
  exact ⟨entry, hentry, rfl, rfl, rfl⟩

/-! ## Ingredient normalization and display text helpers -/

def isSpaceC (c : Char) : Bool :=
  c = ' ' || c = '\t' || c = '\n' || c = '\r'

theorem isSpaceC_false_of_not_true {c : Char} (h : ¬ isSpaceC c = true) :
    isSpaceC c = false := by
  cases hc : isSpaceC c with
  | false => rfl
  | true => exact absurd hc h

/-- No space at the start of a character list. -/
def NoLeadingSpace : List Char → Prop
  | [] => True
  | c :: _ => isSpaceC c = false

/-- No space at the end of a character list. -/
def NoTrailingSpace : List Char → Prop
  | [] => True
  | c :: rest =>
      match rest with
      | [] => isSpaceC c = false
      | _ => NoTrailingSpace rest

/-- No two adjacent spaces in a character list. -/
def NoDoubleSpace : List Char → Prop
  | [] => True
  | [_] => True
  | a :: b :: rest => (isSpaceC a = true → isSpaceC b = false) ∧ NoDoubleSpace (b :: rest)

def dropWhileC : List Char → List Char
  | [] => []
  | c :: cs => if isSpaceC c then dropWhileC cs else c :: cs

theorem length_dropWhileC_le : ∀ (xs : List Char), (dropWhileC xs).length ≤ xs.length
  | [] => by simp [dropWhileC]
  | c :: cs => by
      simp only [dropWhileC]
      split
      · exact Nat.le_trans (length_dropWhileC_le cs) (Nat.le_succ _)
      · simp only [List.length_cons]; omega

def trimTail (xs : List Char) : List Char :=
  (dropWhileC xs.reverse).reverse

theorem dropWhileC_no_leading : ∀ xs : List Char, NoLeadingSpace (dropWhileC xs) := by
  intro xs
  induction xs with
  | nil => simp [dropWhileC, NoLeadingSpace]
  | cons c cs ih =>
      unfold dropWhileC
      split
      · exact ih
      · simp only [NoLeadingSpace]
        exact isSpaceC_false_of_not_true (by assumption)

theorem noTrailing_append_nonspace : ∀ (l : List Char) (c : Char),
    isSpaceC c = false → NoTrailingSpace (l ++ [c]) := by
  intro l c hc
  induction l with
  | nil => simp [NoTrailingSpace, hc]
  | cons a rest ih =>
      cases rest with
      | nil => simp [NoTrailingSpace, hc]
      | cons b bs =>
          simp only [List.cons_append]
          exact ih

theorem noTrailing_reverse_of_noLeading : ∀ {ys : List Char},
    NoLeadingSpace ys → NoTrailingSpace ys.reverse := by
  intro ys h
  cases ys with
  | nil => simp [NoTrailingSpace]
  | cons c cs =>
      have hc : isSpaceC c = false := h
      simp only [List.reverse_cons]
      exact noTrailing_append_nonspace cs.reverse c hc

theorem dropWhileC_no_trailing : ∀ (xs : List Char),
    NoTrailingSpace xs → NoTrailingSpace (dropWhileC xs) := by
  intro xs
  induction xs with
  | nil => intro _; simp [dropWhileC, NoTrailingSpace]
  | cons c cs ih =>
      intro h
      unfold dropWhileC
      split
      · cases cs with
        | nil =>
            simp [NoTrailingSpace] at h
            rename_i hc
            rw [h] at hc
            contradiction
        | cons d ds =>
            exact ih h
      · exact h

theorem length_trimTail_le (xs : List Char) : (trimTail xs).length ≤ xs.length := by
  unfold trimTail
  calc ((dropWhileC xs.reverse).reverse).length
      = (dropWhileC xs.reverse).length := List.length_reverse
    _ ≤ xs.reverse.length := length_dropWhileC_le xs.reverse
    _ = xs.length := List.length_reverse

theorem trimTail_no_trailing (xs : List Char) : NoTrailingSpace (trimTail xs) := by
  unfold trimTail
  exact noTrailing_reverse_of_noLeading (ys := dropWhileC xs.reverse)
    (dropWhileC_no_leading xs.reverse)

/-- Trim whitespace from both ends. -/
def trimEnds (xs : List Char) : List Char :=
  dropWhileC (trimTail xs)

theorem length_trimEnds_le (xs : List Char) : (trimEnds xs).length ≤ xs.length := by
  unfold trimEnds
  exact Nat.le_trans (length_dropWhileC_le _) (length_trimTail_le xs)

theorem trimEnds_no_leading (xs : List Char) : NoLeadingSpace (trimEnds xs) := by
  unfold trimEnds
  exact dropWhileC_no_leading (trimTail xs)

theorem trimEnds_no_trailing (xs : List Char) : NoTrailingSpace (trimEnds xs) := by
  unfold trimEnds
  exact dropWhileC_no_trailing (trimTail xs) (trimTail_no_trailing xs)


def lowerChar (c : Char) : Char :=
  if 'A' ≤ c ∧ c ≤ 'Z' then Char.ofNat (c.toNat + 32) else c

def isAllowedC (c : Char) : Bool :=
  (('a' ≤ c ∧ c ≤ 'z') || ('0' ≤ c ∧ c ≤ '9') || isSpaceC c || c = '-')

def sanitizeChar (c : Char) : Char :=
  if isAllowedC c then c else ' '

/-- Collapse every run of spaces to one space, like `replace(/\s+/g, ' ')`. -/
def collapseSpacesAux : Bool → List Char → List Char
  | _, [] => []
  | prevSpace, c :: cs =>
      if isSpaceC c then
        if prevSpace then collapseSpacesAux true cs
        else ' ' :: collapseSpacesAux true cs
      else c :: collapseSpacesAux false cs

def collapseSpaces (xs : List Char) : List Char := collapseSpacesAux false xs

theorem length_collapseSpacesAux_le : ∀ (prev : Bool) (xs : List Char),
    (collapseSpacesAux prev xs).length ≤ xs.length := by
  intro prev xs
  induction xs generalizing prev with
  | nil => simp [collapseSpacesAux]
  | cons c cs ih =>
      unfold collapseSpacesAux
      split
      · cases prev with
        | true =>
            simp
            have h := ih true
            omega
        | false =>
            simp
            have h := ih true
            omega
      · simp
        have h := ih false
        omega

theorem length_collapseSpaces_le (xs : List Char) :
    (collapseSpaces xs).length ≤ xs.length :=
  length_collapseSpacesAux_le false xs

theorem collapseSpacesAux_no_leading_true : ∀ xs : List Char,
    NoLeadingSpace (collapseSpacesAux true xs) := by
  intro xs
  induction xs with
  | nil => simp [collapseSpacesAux, NoLeadingSpace]
  | cons c cs ih =>
      unfold collapseSpacesAux
      split
      · exact ih
      · simp only [NoLeadingSpace]
        exact isSpaceC_false_of_not_true (by assumption)

theorem noDouble_cons_of_nonspace (c : Char) (rest : List Char)
    (hc : ¬ isSpaceC c = true) (h : NoDoubleSpace rest) : NoDoubleSpace (c :: rest) := by
  cases rest with
  | nil => simp [NoDoubleSpace]
  | cons d ds =>
      simp only [NoDoubleSpace]
      exact ⟨fun hspace => absurd hspace hc, h⟩

theorem noDouble_cons_of_space (rest : List Char)
    (hlead : NoLeadingSpace rest) (h : NoDoubleSpace rest) : NoDoubleSpace (' ' :: rest) := by
  cases rest with
  | nil => simp [NoDoubleSpace]
  | cons d ds =>
      have hd : isSpaceC d = false := hlead
      simp only [NoDoubleSpace]
      exact ⟨fun _ => hd, h⟩

theorem collapseSpacesAux_no_double : ∀ (prev : Bool) (xs : List Char),
    NoDoubleSpace (collapseSpacesAux prev xs) := by
  intro prev xs
  induction xs generalizing prev with
  | nil => simp [collapseSpacesAux, NoDoubleSpace]
  | cons c cs ih =>
      unfold collapseSpacesAux
      split
      · cases prev with
        | true => exact ih true
        | false =>
            cases hcs : collapseSpacesAux true cs with
            | nil => simp [NoDoubleSpace]
            | cons x rest =>
                have hlead := collapseSpacesAux_no_leading_true cs
                rw [hcs] at hlead
                have hd := ih true
                rw [hcs] at hd
                exact noDouble_cons_of_space (x :: rest) hlead hd
      · exact noDouble_cons_of_nonspace c _ (by assumption) (ih false)

theorem collapseSpaces_no_double (xs : List Char) : NoDoubleSpace (collapseSpaces xs) :=
  collapseSpacesAux_no_double false xs

/-- Model of `cleanText`: collapse spaces, trim, take the limit, trim again. -/
def cleanTextField (maxLen : Nat) (xs : List Char) : List Char :=
  trimEnds ((trimEnds (collapseSpaces xs)).take maxLen)

theorem cleanTextField_length_le (maxLen : Nat) (xs : List Char) :
    (cleanTextField maxLen xs).length ≤ maxLen := by
  unfold cleanTextField
  have h1 := length_trimEnds_le ((trimEnds (collapseSpaces xs)).take maxLen)
  have h2 : ((trimEnds (collapseSpaces xs)).take maxLen).length ≤ maxLen := by
    rw [List.length_take]
    exact Nat.min_le_left _ _
  omega

theorem cleanTextField_length_le_input (maxLen : Nat) (xs : List Char) :
    (cleanTextField maxLen xs).length ≤ xs.length := by
  unfold cleanTextField
  calc (trimEnds ((trimEnds (collapseSpaces xs)).take maxLen)).length
      ≤ ((trimEnds (collapseSpaces xs)).take maxLen).length := length_trimEnds_le _
    _ ≤ (trimEnds (collapseSpaces xs)).length := by
        rw [List.length_take]
        exact Nat.min_le_right _ _
    _ ≤ (collapseSpaces xs).length := length_trimEnds_le _
    _ ≤ xs.length := length_collapseSpaces_le xs

theorem cleanTextField_no_leading (maxLen : Nat) (xs : List Char) :
    NoLeadingSpace (cleanTextField maxLen xs) := by
  unfold cleanTextField
  exact trimEnds_no_leading _

theorem cleanTextField_no_trailing (maxLen : Nat) (xs : List Char) :
    NoTrailingSpace (cleanTextField maxLen xs) := by
  unfold cleanTextField
  exact trimEnds_no_trailing _

theorem cleanTextField_collapses_spaces :
    cleanTextField 20 "  Maya   Lin  ".toList = "Maya Lin".toList := by decide

def cleanChars (xs : List Char) : List Char :=
  trimEnds (collapseSpaces ((cleanTextField 60 xs).map lowerChar |>.map sanitizeChar))

def endsWith (suf xs : List Char) : Bool :=
  let n := suf.length
  if xs.length < n then false else (xs.drop (xs.length - n)) == suf

def aliases : List (List Char × List Char) :=
  [ ("tomatoes".toList, "tomato".toList),
    ("potatoes".toList, "potato".toList),
    ("peaches".toList, "peach".toList),
    ("chillies".toList, "chilli".toList),
    ("chilies".toList, "chilli".toList),
    ("chili".toList, "chilli".toList),
    ("chillis".toList, "chilli".toList),
    ("ramen noodles".toList, "ramen".toList),
    ("noodles".toList, "ramen".toList),
    ("miso paste".toList, "miso".toList) ]

def lookupAlias (xs : List Char) : Option (List Char) :=
  (aliases.find? (fun p => p.1 == xs)).map (fun p => p.2)

def stripPlural (xs : List Char) : List Char :=
  if endsWith "ies".toList xs && 4 < xs.length then
    xs.take (xs.length - 3) ++ ['y']
  else if endsWith "s".toList xs && 3 < xs.length &&
      !endsWith "ss".toList xs && !endsWith "us".toList xs && !endsWith "is".toList xs then
    xs.take (xs.length - 1)
  else xs

def normalize (xs : List Char) : List Char :=
  let clean := cleanChars xs
  if clean.isEmpty then []
  else match lookupAlias clean with
    | some a => a
    | none =>
      let stripped := stripPlural clean
      match lookupAlias stripped with
      | some a => a
      | none => stripped

theorem mem_of_find?_eq_some {α : Type} {p : α → Bool} : ∀ {xs : List α} {x : α},
    xs.find? p = some x → x ∈ xs := by
  intro xs
  induction xs with
  | nil =>
      intro x h
      simp at h
  | cons a rest ih =>
      intro x h
      by_cases hp : p a = true
      · simp [List.find?, hp] at h
        subst h
        simp
      · simp [List.find?, hp] at h
        exact List.mem_cons_of_mem a (ih h)

theorem lookupAlias_length_le (xs a : List Char)
    (h : lookupAlias xs = some a) : a.length ≤ 60 := by
  unfold lookupAlias at h
  cases hfind : aliases.find? (fun p => p.1 == xs) with
  | none => simp [hfind] at h
  | some p =>
      simp [hfind] at h
      have hmem : p ∈ aliases := mem_of_find?_eq_some hfind
      have hall : ∀ q ∈ aliases, q.2.length ≤ 60 := by decide
      have hp := hall p hmem
      rw [← h]
      exact hp

theorem stripPlural_length_le (xs : List Char) :
    (stripPlural xs).length ≤ xs.length := by
  unfold stripPlural
  split
  · rename_i h
    simp only [Bool.and_eq_true, decide_eq_true_eq] at h
    rw [List.length_append, List.length_take, List.length_singleton,
      Nat.min_eq_left (Nat.sub_le _ _)]
    omega
  · split
    · rename_i h
      simp only [Bool.and_eq_true, decide_eq_true_eq] at h
      rw [List.length_take, Nat.min_eq_left (Nat.sub_le _ _)]
      omega
    · simp

/-- Concrete normalization examples that match `tests/logic.test.js`. -/

theorem length_cleanChars_le (xs : List Char) :
    (cleanChars xs).length ≤ xs.length := by
  unfold cleanChars
  calc (trimEnds (collapseSpaces ((cleanTextField 60 xs).map lowerChar |>.map sanitizeChar))).length
      ≤ (collapseSpaces ((cleanTextField 60 xs).map lowerChar |>.map sanitizeChar)).length :=
        length_trimEnds_le _
    _ ≤ ((cleanTextField 60 xs).map lowerChar |>.map sanitizeChar).length :=
        length_collapseSpaces_le _
    _ = (cleanTextField 60 xs).length := by simp
    _ ≤ xs.length := cleanTextField_length_le_input 60 xs

theorem cleanChars_length_le_60 (xs : List Char) : (cleanChars xs).length ≤ 60 := by
  unfold cleanChars
  calc (trimEnds (collapseSpaces ((cleanTextField 60 xs).map lowerChar |>.map sanitizeChar))).length
      ≤ (collapseSpaces ((cleanTextField 60 xs).map lowerChar |>.map sanitizeChar)).length :=
        length_trimEnds_le _
    _ ≤ ((cleanTextField 60 xs).map lowerChar |>.map sanitizeChar).length :=
        length_collapseSpaces_le _
    _ = (cleanTextField 60 xs).length := by simp
    _ ≤ 60 := cleanTextField_length_le 60 xs

theorem normalize_length_le_60 (xs : List Char) :
    (normalize xs).length ≤ 60 := by
  unfold normalize
  dsimp only
  by_cases h : (cleanChars xs).isEmpty = true
  · simp [h]
  · rw [ite_eq_right h]
    cases h1 : lookupAlias (cleanChars xs) with
    | some a =>
        exact lookupAlias_length_le _ _ h1
    | none =>
        cases h2 : lookupAlias (stripPlural (cleanChars xs)) with
        | some a => exact lookupAlias_length_le _ _ h2
        | none =>
            exact Nat.le_trans (stripPlural_length_le (cleanChars xs))
              (cleanChars_length_le_60 xs)

theorem isAllowedC_sanitizeChar (c : Char) : isAllowedC (sanitizeChar c) = true := by
  unfold sanitizeChar
  by_cases h : isAllowedC c = true
  · simp [h]
  · simp [h]
    decide

theorem normalize_tomatoes : normalize "  Tomatoes ".toList = "tomato".toList := by decide
theorem normalize_black_beans : normalize "Black beans".toList = "black bean".toList := by decide
theorem normalize_ramen_noodles : normalize "ramen noodles".toList = "ramen".toList := by decide
theorem normalize_peaches_punctuation : normalize "Peaches!".toList = "peach".toList := by decide
theorem normalize_couscous : normalize "couscous".toList = "couscous".toList := by decide
theorem normalize_empty : normalize "".toList = "".toList := by decide
theorem normalize_chillies : normalize "chillies".toList = "chilli".toList := by decide
theorem normalize_ies_plural : normalize "cookies".toList = "cooky".toList := by decide
theorem normalize_keeps_ss : normalize "class".toList = "class".toList := by decide
theorem normalize_keeps_us : normalize "bus".toList = "bus".toList := by decide
theorem normalize_basil : normalize "basil".toList = "basil".toList := by decide

theorem cleanTextField_limit_example :
    cleanTextField 4 "abcdef".toList = "abcd".toList := by decide

theorem cleanTextField_trim_after_limit :
    cleanTextField 3 "ab  c".toList = "ab".toList := by decide

theorem normalize_clamps_length :
    (normalize (List.replicate 80 'a')).length = 60 := by decide

def truncateLabel (maxLen : Nat) (xs : List Char) : List Char :=
  if xs.length > maxLen then
    trimTail (xs.take (maxLen - 1)) ++ ['…']
  else xs

theorem truncateLabel_length_le (maxLen : Nat) (xs : List Char) (h : 1 ≤ maxLen) :
    (truncateLabel maxLen xs).length ≤ maxLen := by
  unfold truncateLabel
  split
  · rename_i hlt
    rw [List.length_append]
    have h1 : (trimTail (xs.take (maxLen - 1))).length ≤ (xs.take (maxLen - 1)).length :=
      length_trimTail_le _
    have h2 : (xs.take (maxLen - 1)).length ≤ maxLen - 1 := by
      simp only [List.length_take]
      exact Nat.min_le_left _ _
    simp only [List.length_singleton]
    omega
  · rename_i hge
    omega

def escChar (c : Char) : List Char :=
  match c with
  | '&' => "&amp;".toList
  | '<' => "&lt;".toList
  | '>' => "&gt;".toList
  | '"' => "&quot;".toList
  | '\'' => "&#39;".toList
  | _ => [c]

def esc (xs : List Char) : List Char := xs.flatMap escChar

theorem escChar_length_ge (c : Char) : 1 ≤ (escChar c).length := by
  unfold escChar
  split <;> simp

theorem esc_length_ge (xs : List Char) : xs.length ≤ (esc xs).length := by
  induction xs with
  | nil => simp [esc]
  | cons c cs ih =>
    have hc := escChar_length_ge c
    simp only [esc, List.flatMap_cons, List.length_append, List.length_cons] at ih ⊢
    omega

theorem truncateLabel_short (maxLen : Nat) (xs : List Char) (h : xs.length ≤ maxLen) :
    truncateLabel maxLen xs = xs := by
  unfold truncateLabel
  rw [ite_eq_right (by omega : ¬ xs.length > maxLen)]


def ariaBool (b : Bool) : List Char :=
  if b then "true".toList else "false".toList

theorem ariaBool_true : ariaBool true = "true".toList := rfl
theorem ariaBool_false : ariaBool false = "false".toList := rfl

theorem esc_lt : esc "<".toList = "&lt;".toList := rfl
theorem esc_gt : esc ">".toList = "&gt;".toList := rfl
theorem esc_amp : esc "&".toList = "&amp;".toList := rfl
theorem esc_dquote : esc "\"".toList = "&quot;".toList := rfl
theorem esc_squote : esc "'".toList = "&#39;".toList := rfl

/-! ## Picker order, recipe validation, and local feed rules -/

def pickerAll {α : Type} [DecidableEq α] (all selected : List α) (keep : α → Bool) : List α :=
  let selectedItems := all.filter (fun x => decide (x ∈ selected))
  let rest := all.filter (fun x => decide (x ∉ selected) && keep x)
  selectedItems ++ rest

theorem picker_selected_present {α : Type} [DecidableEq α] (all selected : List α)
    (keep : α → Bool) (x : α) (hx : x ∈ all) (hsel : x ∈ selected) :
    x ∈ pickerAll all selected keep := by
  unfold pickerAll
  apply List.mem_append.mpr
  left
  rw [List.mem_filter]
  exact ⟨hx, by simp [hsel]⟩

theorem picker_rest_present {α : Type} [DecidableEq α] (all selected : List α)
    (keep : α → Bool) (x : α) (hx : x ∈ all) (hnot : x ∉ selected) (hk : keep x = true) :
    x ∈ pickerAll all selected keep := by
  unfold pickerAll
  apply List.mem_append.mpr
  right
  rw [List.mem_filter]
  refine ⟨hx, ?_⟩
  simp [hnot, hk]

theorem picker_selected_and_rest_disjoint {α : Type} [DecidableEq α] (all selected : List α)
    (keep : α → Bool) (x : α) :
    x ∈ all.filter (fun y => decide (y ∈ selected)) →
    x ∈ all.filter (fun y => decide (y ∉ selected) && keep y) → False := by
  intro h1 h2
  have hsel := of_decide_eq_true (List.mem_filter.mp h1).2
  have h2' := Bool.and_eq_true_iff.mp (List.mem_filter.mp h2).2
  have hnot := of_decide_eq_true h2'.1
  exact hnot hsel

theorem picker_nodup {α : Type} [DecidableEq α] (all selected : List α)
    (keep : α → Bool) (h : all.Nodup) :
    (pickerAll all selected keep).Nodup := by
  unfold pickerAll
  rw [List.nodup_append]
  constructor
  · exact List.Pairwise.filter _ h
  · constructor
    · exact List.Pairwise.filter _ h
    · intro x hx y hy
      have hxsel := of_decide_eq_true (List.mem_filter.mp hx).2
      have hynot := of_decide_eq_true (Bool.and_eq_true_iff.mp (List.mem_filter.mp hy).2).1
      intro hxy
      subst hxy
      exact hynot hxsel

structure RecipeDraft where
  name : Nat
  country : Nat
  story : Nat
  ingredientCount : Nat
  steps : Nat

def AcceptableRecipe (r : RecipeDraft) : Prop :=
  0 < r.name ∧ 0 < r.country ∧ 0 < r.story ∧
    2 ≤ r.ingredientCount ∧ 3 ≤ r.steps

theorem acceptable_recipe_has_name_country_story (r : RecipeDraft)
    (h : AcceptableRecipe r) : 0 < r.name ∧ 0 < r.country ∧ 0 < r.story :=
  ⟨h.1, h.2.1, h.2.2.1⟩

theorem acceptable_recipe_has_two_ingredients (r : RecipeDraft)
    (h : AcceptableRecipe r) : 2 ≤ r.ingredientCount :=
  h.2.2.2.1

theorem acceptable_recipe_has_three_steps (r : RecipeDraft)
    (h : AcceptableRecipe r) : 3 ≤ r.steps :=
  h.2.2.2.2

def submitPost (feedLen : Nat) (valid : Bool) : Nat × Bool :=
  if valid then (min 20 (feedLen + 1), true) else (feedLen, false)

theorem submitPost_valid_caps_feed (feedLen : Nat) :
    (submitPost feedLen true).1 ≤ 20 := by
  unfold submitPost
  simp only [ite_true]
  exact Nat.min_le_left _ _

theorem submitPost_invalid_keeps_feed (feedLen : Nat) :
    submitPost feedLen false = (feedLen, false) := by
  unfold submitPost
  rw [ite_eq_right (by decide : ¬ (false = true))]

def feedTop4 (xs : List Nat) : List Nat := xs.take 4

theorem feedTop4_length_le (xs : List Nat) : (feedTop4 xs).length ≤ 4 := by
  unfold feedTop4
  rw [List.length_take]
  exact Nat.min_le_left _ _

def dishKeys {α β : Type} [DecidableEq β] (f : α → β) (ingredients : List α) : List β :=
  dedupKeys (ingredients.map f)

theorem dishKeys_nodup {α β : Type} [DecidableEq β] (f : α → β) (ingredients : List α) :
    (dishKeys f ingredients).Nodup := by
  unfold dishKeys
  exact dedupKeys_nodup _

theorem dishKeys_mem {α β : Type} [DecidableEq β] (f : α → β) (ingredients : List α) (k : β) :
    k ∈ dishKeys f ingredients ↔ ∃ x ∈ ingredients, f x = k := by
  unfold dishKeys
  rw [dedupKeys_mem, List.mem_map]

theorem dishKeys_are_normalized_unique {α β : Type} [DecidableEq β]
    (f : α → β) (ingredients : List α) :
    (dishKeys f ingredients).Nodup ∧
    ∀ k ∈ dishKeys f ingredients, ∃ x ∈ ingredients, f x = k := by
  exact ⟨dishKeys_nodup f ingredients, fun k hk => (dishKeys_mem f ingredients k).mp hk⟩

theorem no_match_under_two {picks ingredients : List Nat} (h : picks.length < 2) :
    ¬ DishMatches picks ingredients := by
  intro hm
  have hvalid := hm.1
  unfold ValidSelection at hvalid
  omega


/-! ## Car map simulation and scale controls -/

inductive SpeedBand where
  | slow
  | medium
  | fast
  deriving Repr, DecidableEq

def bandRank : SpeedBand → Nat
  | .slow => 0
  | .medium => 1
  | .fast => 2

def speedBand (slowT fastT speed : Nat) : SpeedBand :=
  if speed ≥ fastT then .fast else if speed ≥ slowT then .medium else .slow

theorem speedBand_fast (slowT fastT speed : Nat) (h : fastT ≤ speed) :
    speedBand slowT fastT speed = .fast := by
  unfold speedBand
  rw [ite_eq_left h]

theorem speedBand_slow (slowT fastT speed : Nat) (hlow : slowT ≤ fastT)
    (h : speed < slowT) :
    speedBand slowT fastT speed = .slow := by
  unfold speedBand
  have hf : ¬ fastT ≤ speed := by omega
  have hs : ¬ slowT ≤ speed := by omega
  rw [ite_eq_right hf, ite_eq_right hs]

theorem speedBand_medium (slowT fastT speed : Nat) (_hlow : slowT ≤ fastT)
    (hs : slowT ≤ speed) (hf : speed < fastT) :
    speedBand slowT fastT speed = .medium := by
  unfold speedBand
  have hnot : ¬ fastT ≤ speed := by omega
  rw [ite_eq_right hnot, ite_eq_left hs]

theorem speedBand_monotone (slowT fastT a b : Nat) (h : a ≤ b) :
    bandRank (speedBand slowT fastT a) ≤ bandRank (speedBand slowT fastT b) := by
  unfold speedBand
  by_cases hb : fastT ≤ b
  · rw [ite_eq_left hb]
    by_cases ha : fastT ≤ a
    · rw [ite_eq_left ha]
      unfold bandRank
      decide
    · rw [ite_eq_right ha]
      by_cases has : slowT ≤ a
      · rw [ite_eq_left has]
        unfold bandRank
        decide
      · rw [ite_eq_right has]
        unfold bandRank
        decide
  · rw [ite_eq_right hb]
    by_cases ha : fastT ≤ a
    · have : fastT ≤ b := by omega
      exact absurd this hb
    rw [ite_eq_right ha]
    by_cases hbs : slowT ≤ b
    · rw [ite_eq_left hbs]
      by_cases has : slowT ≤ a
      · rw [ite_eq_left has]
        unfold bandRank
        decide
      · rw [ite_eq_right has]
        unfold bandRank
        decide
    · rw [ite_eq_right hbs]
      have hnot : ¬ slowT ≤ a := by omega
      rw [ite_eq_right hnot]
      unfold bandRank
      decide

theorem speedBand_band_cases (slowT fastT speed : Nat) (_h : slowT ≤ fastT) :
    speedBand slowT fastT speed = .slow ∨
      speedBand slowT fastT speed = .medium ∨
      speedBand slowT fastT speed = .fast := by
  unfold speedBand
  by_cases hf : fastT ≤ speed
  · rw [ite_eq_left hf]; right; right; rfl
  · rw [ite_eq_right hf]
    by_cases hs : slowT ≤ speed
    · rw [ite_eq_left hs]; right; left; rfl
    · rw [ite_eq_right hs]; left; rfl

def carIndex? (n count : Nat) : Option Nat :=
  if 1 ≤ n ∧ n ≤ count then some (n - 1) else none

def carNumber (i : Nat) : Nat := i + 1

theorem carId_roundtrip (i count : Nat) (h : i < count) :
    carIndex? (carNumber i) count = some i := by
  unfold carIndex?
  have hc : 1 ≤ carNumber i ∧ carNumber i ≤ count := by unfold carNumber; omega
  rw [ite_eq_left hc]
  simp [carNumber]

theorem carId_zero_out_of_range (count : Nat) : carIndex? 0 count = none := by
  unfold carIndex?
  rw [ite_eq_right (by omega : ¬ (1 ≤ 0 ∧ 0 ≤ count))]

theorem carId_too_large_out_of_range (n count : Nat) (h : count < n) :
    carIndex? n count = none := by
  unfold carIndex?
  rw [ite_eq_right (by omega : ¬ (1 ≤ n ∧ n ≤ count))]

theorem carIndex_valid (n count i : Nat) (h : carIndex? n count = some i) :
    1 ≤ n ∧ n ≤ count ∧ i = n - 1 := by
  unfold carIndex? at h
  by_cases hc : 1 ≤ n ∧ n ≤ count
  · rw [ite_eq_left hc] at h
    injection h with heq
    exact ⟨hc.1, hc.2, heq.symm⟩
  · rw [ite_eq_right hc] at h
    cases h

def advance (d len nextLen dir speed dt : Int) : Int × Bool :=
  let d' := d + dir * speed * dt
  if d' < 0 ∨ len < d' then
    ((if 0 < dir then 0 else nextLen), true)
  else (d', false)

theorem advance_no_respawn (d len nextLen dir speed dt : Int)
    (h0 : 0 ≤ d + dir * speed * dt) (h1 : d + dir * speed * dt ≤ len) :
    advance d len nextLen dir speed dt = (d + dir * speed * dt, false) := by
  unfold advance
  rw [ite_eq_right (by omega : ¬ (d + dir * speed * dt < 0 ∨ len < d + dir * speed * dt))]

theorem advance_forward_respawn (d len nextLen dir speed dt : Int)
    (hdir : 0 < dir) (h : len < d + dir * speed * dt) :
    advance d len nextLen dir speed dt = (0, true) := by
  unfold advance
  have hcond : d + dir * speed * dt < 0 ∨ len < d + dir * speed * dt := Or.inr h
  rw [ite_eq_left hcond, ite_eq_left hdir]

theorem advance_backward_respawn (d len nextLen dir speed dt : Int)
    (hdir : dir < 0) (h : d + dir * speed * dt < 0) :
    advance d len nextLen dir speed dt = (nextLen, true) := by
  unfold advance
  have hcond : d + dir * speed * dt < 0 ∨ len < d + dir * speed * dt := Or.inl h
  have hn : ¬ (0 < dir) := by omega
  rw [ite_eq_left hcond, ite_eq_right hn]

theorem advance_respawn_count (d len nextLen dir speed dt : Int) :
    (advance d len nextLen dir speed dt).2 = true ↔
      d + dir * speed * dt < 0 ∨ len < d + dir * speed * dt := by
  unfold advance
  by_cases h : d + dir * speed * dt < 0 ∨ len < d + dir * speed * dt
  · rw [ite_eq_left h]
    simp [h]
  · rw [ite_eq_right h]
    simp [h]

theorem advance_bounds (d len nextLen dir speed dt : Int) (hnext : 0 ≤ nextLen) :
    0 ≤ (advance d len nextLen dir speed dt).1 ∧
    ((advance d len nextLen dir speed dt).2 = true →
      (advance d len nextLen dir speed dt).1 ≤ nextLen) ∧
    ((advance d len nextLen dir speed dt).2 = false →
      (advance d len nextLen dir speed dt).1 ≤ len) := by
  unfold advance
  by_cases h : d + dir * speed * dt < 0 ∨ len < d + dir * speed * dt
  · rw [ite_eq_left h]
    constructor
    · split <;> omega
    · constructor
      · intro _; split <;> omega
      · intro hfalse; cases hfalse
  · rw [ite_eq_right h]
    have h0 : 0 ≤ d + dir * speed * dt := by omega
    have h1 : d + dir * speed * dt ≤ len := by omega
    refine ⟨h0, ?_, ?_⟩
    · intro htrue; cases htrue
    · intro _; exact h1

def clamp01 (x : Int) : Int :=
  if x < 0 then 0 else if 1 < x then 1 else x

theorem clamp01_bounds (x : Int) : 0 ≤ clamp01 x ∧ clamp01 x ≤ 1 := by
  unfold clamp01
  by_cases h0 : x < 0
  · rw [ite_eq_left h0]
    decide
  · rw [ite_eq_right h0]
    by_cases h1 : 1 < x
    · rw [ite_eq_left h1]
      decide
    · rw [ite_eq_right h1]
      omega

theorem clamp01_caps_high (x : Int) (h : 1 ≤ x) : clamp01 x = 1 := by
  unfold clamp01
  have h0 : ¬ x < 0 := by omega
  rw [ite_eq_right h0]
  by_cases h1 : 1 < x
  · rw [ite_eq_left h1]
  · rw [ite_eq_right h1]
    omega

theorem clamp01_caps_low (x : Int) (h : x ≤ 0) : clamp01 x = 0 := by
  unfold clamp01
  by_cases h0 : x < 0
  · rw [ite_eq_left h0]
  · rw [ite_eq_right h0]
    rw [ite_eq_right (by omega : ¬ (1 < x))]
    omega

theorem clamp01_keeps_mid (x : Int) (h0 : 0 ≤ x) (h1 : x ≤ 1) : clamp01 x = x := by
  unfold clamp01
  rw [ite_eq_right (by omega : ¬ x < 0), ite_eq_right (by omega : ¬ 1 < x)]

def followZoom (current : Nat) : Nat := max current 152

theorem followZoom_at_least_current (z : Nat) : z ≤ followZoom z := by
  unfold followZoom
  exact Nat.le_max_left _ _

theorem followZoom_at_least_min (z : Nat) : 152 ≤ followZoom z := by
  unfold followZoom
  exact Nat.le_max_right _ _

inductive ZoomCommand where
  | none
  | some (id : Nat) (delta : Int)

def requestZoom (counter : Nat) (cmd : ZoomCommand) (delta : Int) : Nat × ZoomCommand :=
  if delta = 0 then (counter, cmd) else (counter + 1, ZoomCommand.some (counter + 1) delta)

theorem requestZoom_zero (counter : Nat) (cmd : ZoomCommand) :
    requestZoom counter cmd 0 = (counter, cmd) := by
  unfold requestZoom
  rw [ite_eq_left rfl]

theorem requestZoom_nonzero (counter : Nat) (cmd : ZoomCommand) (delta : Int) (h : delta ≠ 0) :
    requestZoom counter cmd delta = (counter + 1, ZoomCommand.some (counter + 1) delta) := by
  unfold requestZoom
  rw [ite_eq_right h]

def cycleScale (scales : List Nat) (index : Nat) : Nat :=
  scales[(index + 1) % scales.length]!

-- Previous index exists and length > 0; index+1 mod length < length.
theorem cycleScale_index_lt (scales : List Nat) (index : Nat) (h : 0 < scales.length) :
    (index + 1) % scales.length < scales.length := by
  exact Nat.mod_lt _ h

-- Selecting a valid car updates to its index; invalid keeps current.
def applyMapSelect (current : Option Nat) (n count : Nat) : Option Nat :=
  match carIndex? n count with
  | some i => some i
  | none => current

theorem applyMapSelect_valid (current : Option Nat) (n count : Nat) (h1 : 1 ≤ n) (h2 : n ≤ count) :
    applyMapSelect current n count = some (n - 1) := by
  unfold applyMapSelect carIndex?
  have hc : 1 ≤ n ∧ n ≤ count := ⟨h1, h2⟩
  simp only [hc, and_self, ite_true]

theorem applyMapSelect_invalid (current : Option Nat) (n count : Nat)
    (h : ¬ (1 ≤ n ∧ n ≤ count)) :
    applyMapSelect current n count = current := by
  unfold applyMapSelect carIndex?
  rw [ite_eq_right h]

-- Speed scale whitelist: accepted when listed, rejected otherwise.
def applySpeed (current : Nat) (allowed : List Nat) (scale : Nat) : Nat :=
  if scale ∈ allowed then scale else current

theorem applySpeed_allowed (current : Nat) (allowed : List Nat) (scale : Nat)
    (h : scale ∈ allowed) : applySpeed current allowed scale = scale := by
  unfold applySpeed
  rw [ite_eq_left h]

theorem applySpeed_rejected (current : Nat) (allowed : List Nat) (scale : Nat)
    (h : scale ∉ allowed) : applySpeed current allowed scale = current := by
  unfold applySpeed
  rw [ite_eq_right h]

theorem applySpeed_idempotent (current : Nat) (allowed : List Nat) (scale : Nat) :
    applySpeed (applySpeed current allowed scale) allowed scale =
      applySpeed current allowed scale := by
  by_cases h : scale ∈ allowed
  · rw [applySpeed_allowed _ _ _ h, applySpeed_allowed _ _ _ h]
  · rw [applySpeed_rejected _ _ _ h, applySpeed_rejected _ _ _ h]

/-! ## Minimum gap enforcement and road picking -/

def Gapped (gap : Nat) : List Nat → Prop
  | [] => True
  | [_] => True
  | a :: b :: rest => (b = 0 ∨ b + gap ≤ a) ∧ Gapped gap (b :: rest)

def enforceDown (gap : Nat) : Option Nat → List Nat → List Nat
  | _, [] => []
  | none, x :: xs => x :: enforceDown gap (some x) xs
  | some limit, x :: xs =>
      let x' := if x > limit - gap then limit - gap else x
      x' :: enforceDown gap (some x') xs

theorem min_gap_step (gap l x : Nat) :
    let x' := if x > l - gap then l - gap else x
    x' = 0 ∨ x' + gap ≤ l := by
  dsimp only
  by_cases h : x > l - gap
  · rw [ite_eq_left h]
    by_cases hg : gap ≤ l
    · right; omega
    · left; omega
  · rw [ite_eq_right h]
    by_cases hg : gap ≤ l
    · right; omega
    · left; omega

theorem enforceDown_gapped_some (gap : Nat) (l : Nat) (xs : List Nat) :
    Gapped gap (enforceDown gap (some l) xs) ∧
    (∀ y, (enforceDown gap (some l) xs).head? = some y → y = 0 ∨ y + gap ≤ l) := by
  induction xs generalizing l with
  | nil =>
    constructor
    · simp [enforceDown, Gapped]
    · intro y hy
      simp [enforceDown] at hy
  | cons x xs ih =>
    let x' := (if x > l - gap then l - gap else x)
    have hx' : x' = 0 ∨ x' + gap ≤ l := by
      dsimp only [x']
      exact min_gap_step gap l x
    have hres : enforceDown gap (some l) (x :: xs) =
        x' :: enforceDown gap (some x') xs := by
      simp only [enforceDown]
      rfl
    have ih' := ih x'
    constructor
    · rw [hres]
      cases htail : enforceDown gap (some x') xs with
      | nil => simp [Gapped]
      | cons y ys =>
        have hhead := ih'.2 y (by rw [htail]; rfl)
        have hgtail := ih'.1
        rw [htail] at hgtail
        exact ⟨hhead, hgtail⟩
    · intro y hy
      rw [hres] at hy
      simp only [List.head?_cons, Option.some.injEq] at hy
      rw [← hy]
      exact hx'

theorem enforceDown_gapped (gap : Nat) (limit : Option Nat) (xs : List Nat) :
    Gapped gap (enforceDown gap limit xs) := by
  cases limit with
  | some l => exact (enforceDown_gapped_some gap l xs).1
  | none =>
    cases xs with
    | nil => simp [enforceDown, Gapped]
    | cons x xs =>
      have h := enforceDown_gapped_some gap x xs
      simp only [enforceDown]
      cases htail : enforceDown gap (some x) xs with
      | nil => simp [Gapped]
      | cons y ys =>
        have hhead := h.2 y (by rw [htail]; rfl)
        have hgtail := h.1
        rw [htail] at hgtail
        exact ⟨hhead, hgtail⟩

def reflect (len : Nat) (xs : List Nat) : List Nat :=
  xs.map (fun d => len - d)

def GappedUp (gap len : Nat) : List Nat → Prop
  | [] => True
  | [_] => True
  | a :: b :: rest => (b = len ∨ a + gap ≤ b) ∧ GappedUp gap len (b :: rest)

theorem reflect_reflect (len : Nat) (xs : List Nat) (h : ∀ d ∈ xs, d ≤ len) :
    reflect len (reflect len xs) = xs := by
  induction xs with
  | nil => rfl
  | cons x xs ih =>
    have hx : x ≤ len := h x (by simp)
    have hxs : ∀ d ∈ xs, d ≤ len := fun d hd => h d (List.mem_cons_of_mem x hd)
    unfold reflect at ih ⊢
    simp only [List.map_cons]
    rw [ih hxs]
    congr 1
    omega

theorem enforceDown_all_le (gap : Nat) (limit : Option Nat) (xs : List Nat) (M : Nat)
    (hxs : ∀ x ∈ xs, x ≤ M) (hlim : ∀ l, limit = some l → l ≤ M) :
    ∀ y ∈ enforceDown gap limit xs, y ≤ M := by
  induction xs generalizing limit with
  | nil => simp [enforceDown]
  | cons x xs ih =>
    have hxM : x ≤ M := hxs x (by simp)
    have hxs' : ∀ z ∈ xs, z ≤ M := fun z hz => hxs z (List.mem_cons_of_mem x hz)
    intro y hy
    cases limit with
    | none =>
      simp only [enforceDown, List.mem_cons] at hy
      rcases hy with rfl | hyxs
      · exact hxM
      · exact ih (some x) hxs' (fun l hl => by injection hl with hl'; rw [← hl']; exact hxM) y hyxs
    | some l =>
      let x' := if x > l - gap then l - gap else x
      have hxle : x' ≤ x := by
        dsimp only [x']
        by_cases h : x > l - gap
        · rw [ite_eq_left h]; omega
        · rw [ite_eq_right h]; omega
      have hres : enforceDown gap (some l) (x :: xs) =
          x' :: enforceDown gap (some x') xs := by
        simp only [enforceDown]; rfl
      rw [hres, List.mem_cons] at hy
      rcases hy with rfl | hyxs
      · omega
      · exact ih (some x') hxs' (fun l hl => by injection hl with hl'; rw [← hl']; omega) y hyxs

theorem gapped_reflect_up (gap len : Nat) (es : List Nat)
    (hbound : ∀ e ∈ es, e ≤ len) :
    Gapped gap es → GappedUp gap len (reflect len es) := by
  induction es with
  | nil => intro _; simp [reflect, GappedUp]
  | cons a rest ih =>
    cases rest with
    | nil => intro _; simp [reflect, GappedUp]
    | cons b bs =>
      intro hg
      have ha : a ≤ len := hbound a (by simp)
      have hb : b ≤ len := hbound b (by simp)
      have hbrest : ∀ e ∈ b :: bs, e ≤ len := fun e he => hbound e (List.mem_cons_of_mem a he)
      have hg' := hg
      simp only [Gapped] at hg'
      rcases hg' with ⟨hstep, hgtail⟩
      have ih' := ih hbrest hgtail
      simp only [reflect, List.map_cons]
      change ((len - b) = len ∨ (len - a) + gap ≤ len - b) ∧
        GappedUp gap len ((len - b) :: List.map (fun d => len - d) bs)
      constructor
      · rcases hstep with hzero | hgap
        · left
          omega
        · right
          omega
      · simpa only [reflect, List.map_cons] using ih'

def enforceUp (gap len : Nat) (xs : List Nat) : List Nat :=
  reflect len (enforceDown gap none (reflect len xs))

theorem reflect_all_le (len : Nat) (xs : List Nat) :
    ∀ e ∈ reflect len xs, e ≤ len := by
  intro e he
  rw [reflect] at he
  rcases List.mem_map.mp he with ⟨d, hd, rfl⟩
  omega

theorem enforceDown_all_le_of_none (gap : Nat) (xs : List Nat) (M : Nat)
    (hxs : ∀ x ∈ xs, x ≤ M) :
    ∀ y ∈ enforceDown gap none xs, y ≤ M :=
  enforceDown_all_le gap none xs M hxs (fun l hl => by cases hl)

theorem enforceUp_gapped (gap len : Nat) (xs : List Nat) :
    GappedUp gap len (enforceUp gap len xs) := by
  unfold enforceUp
  have h1 : ∀ e ∈ reflect len xs, e ≤ len := reflect_all_le len xs
  have h2 : Gapped gap (enforceDown gap none (reflect len xs)) :=
    enforceDown_gapped gap none (reflect len xs)
  have h3 : ∀ e ∈ enforceDown gap none (reflect len xs), e ≤ len :=
    enforceDown_all_le_of_none gap (reflect len xs) len h1
  exact gapped_reflect_up gap len (enforceDown gap none (reflect len xs)) h3 h2

def pickIdx (target : Nat) : List Nat → Nat
  | [] => 0
  | c :: cs => if target ≤ c then 0 else 1 + pickIdx target cs

theorem pickIdx_eq_length_of_all_lt (target : Nat) (cum : List Nat)
    (h : ∀ c ∈ cum, c < target) : pickIdx target cum = cum.length := by
  induction cum with
  | nil => rfl
  | cons c cs ih =>
    have hc : ¬ target ≤ c := by
      have := h c (by simp); omega
    rw [pickIdx, ite_eq_right hc]
    rw [ih (fun x hx => h x (List.mem_cons_of_mem c hx))]
    simp only [List.length_cons]
    omega

theorem pickIdx_sound (target : Nat) (cum : List Nat)
    (h : ∃ c ∈ cum, target ≤ c) :
    pickIdx target cum < cum.length ∧
    ∃ c, cum[pickIdx target cum]? = some c ∧ target ≤ c := by
  induction cum with
  | nil => rcases h with ⟨c, hc, _⟩; cases hc
  | cons c cs ih =>
    by_cases hc : target ≤ c
    · rw [pickIdx, ite_eq_left hc]
      constructor
      · simp only [List.length_cons]
        omega
      · exact ⟨c, rfl, hc⟩
    · rw [pickIdx, ite_eq_right hc]
      have hcs : ∃ d ∈ cs, target ≤ d := by
        rcases h with ⟨d, hd, htd⟩
        rcases List.mem_cons.mp hd with rfl | hd'
        · exact absurd htd hc
        · exact ⟨d, hd', htd⟩
      rcases ih hcs with ⟨hlt, d, hget, htd⟩
      constructor
      · simp only [List.length_cons]
        omega
      · refine ⟨d, ?_, htd⟩
        rw [show 1 + pickIdx target cs = pickIdx target cs + 1 by omega]
        rw [List.getElem?_cons_succ]
        exact hget

/-! ## Car popup toggle and fade -/

/-- Popup state shared by the web, Android, and iOS car maps. -/
structure PopupState where
  selected : Option Nat
  popupOpen : Bool
  openedAt : Nat
  deriving Repr, DecidableEq

inductive PopupEvent
  | clickCar (id : Nat) (time : Nat)
  | selectCar (id : Nat) (time : Nat)
  | syncSelected (id : Nat) (time : Nat)

def popupFadeMs : Nat := 5000

def edgeAlpha (edge : Nat) : Nat :=
  if edge ≤ 40 then 0 else min 80 (edge - 40)

def autoAlpha (elapsed : Nat) : Nat :=
  if elapsed ≥ popupFadeMs then 0 else popupFadeMs - elapsed

def combinedAlpha (edge elapsed : Nat) : Nat :=
  min (edgeAlpha edge) (autoAlpha elapsed)

def popupVisible (s : PopupState) (now : Nat) : Prop :=
  s.popupOpen = true ∧ autoAlpha (now - s.openedAt) > 0

instance popupVisibleDecidable (s : PopupState) (now : Nat) : Decidable (popupVisible s now) := by
  unfold popupVisible
  infer_instance

def popupStep (s : PopupState) : PopupEvent → PopupState
  | .clickCar id t =>
      if s.selected = some id ∧ popupVisible s t then
        { s with popupOpen := false }
      else
        { selected := some id, popupOpen := true, openedAt := t }
  | .selectCar id t => { selected := some id, popupOpen := true, openedAt := t }
  | .syncSelected id t =>
      if s.selected = some id then s
      else { selected := some id, popupOpen := true, openedAt := t }

theorem autoAlpha_at_open : autoAlpha 0 = popupFadeMs := by
  simp [autoAlpha, popupFadeMs]

theorem autoAlpha_zero_after_fade (elapsed : Nat) (h : elapsed ≥ popupFadeMs) :
    autoAlpha elapsed = 0 := by
  unfold autoAlpha
  rw [ite_eq_left h]

theorem autoAlpha_pos_iff (elapsed : Nat) :
    autoAlpha elapsed > 0 ↔ elapsed < popupFadeMs := by
  unfold autoAlpha popupFadeMs
  by_cases h : elapsed ≥ 5000
  · rw [ite_eq_left h]
    omega
  · rw [ite_eq_right h]
    omega

theorem autoAlpha_eq_sub (elapsed : Nat) (h : elapsed < popupFadeMs) :
    autoAlpha elapsed = popupFadeMs - elapsed := by
  unfold autoAlpha
  rw [ite_eq_right (by omega : ¬ elapsed ≥ popupFadeMs)]

theorem autoAlpha_step (t : Nat) (h : t < popupFadeMs) :
    autoAlpha (t + 1) = autoAlpha t - 1 := by
  rw [autoAlpha_eq_sub t h]
  by_cases hlt : t + 1 < popupFadeMs
  · rw [autoAlpha_eq_sub (t + 1) hlt]
    omega
  · have heq : t + 1 = popupFadeMs := by omega
    rw [heq, autoAlpha_zero_after_fade _ (by omega)]
    omega

theorem autoAlpha_le_max (elapsed : Nat) : autoAlpha elapsed ≤ popupFadeMs := by
  unfold autoAlpha popupFadeMs
  split <;> omega

theorem autoAlpha_antitone (a b : Nat) (h : a ≤ b) :
    autoAlpha b ≤ autoAlpha a := by
  unfold autoAlpha popupFadeMs
  by_cases ha : a ≥ 5000
  · have hb : b ≥ 5000 := by omega
    rw [ite_eq_left ha, ite_eq_left hb]
    simp
  · by_cases hb : b ≥ 5000
    · rw [ite_eq_left hb, ite_eq_right ha]
      omega
    · rw [ite_eq_right hb, ite_eq_right ha]
      omega

theorem edgeAlpha_le_max (edge : Nat) : edgeAlpha edge ≤ 80 := by
  unfold edgeAlpha
  split
  · omega
  · exact Nat.min_le_left _ _

theorem edgeAlpha_zero_of_le (edge : Nat) (h : edge ≤ 40) : edgeAlpha edge = 0 := by
  unfold edgeAlpha
  rw [ite_eq_left h]

theorem edgeAlpha_full_of_ge (edge : Nat) (h : 120 ≤ edge) : edgeAlpha edge = 80 := by
  unfold edgeAlpha
  rw [ite_eq_right (by omega : ¬ edge ≤ 40)]
  apply Nat.min_eq_left
  omega

theorem edgeAlpha_antitone (a b : Nat) (h : a ≤ b) :
    edgeAlpha a ≤ edgeAlpha b := by
  unfold edgeAlpha
  by_cases ha : a ≤ 40
  · rw [ite_eq_left ha]
    omega
  · have hb : ¬ b ≤ 40 := by omega
    rw [ite_eq_right ha, ite_eq_right hb]
    have hsub : a - 40 ≤ b - 40 := by omega
    by_cases h80 : b - 40 ≤ 80
    · calc min 80 (a - 40) ≤ a - 40 := Nat.min_le_right _ _
        _ ≤ b - 40 := hsub
        _ = min 80 (b - 40) := by rw [Nat.min_eq_right h80]
    · have hmin : min 80 (b - 40) = 80 := by
        apply Nat.min_eq_left
        omega
      rw [hmin]
      exact Nat.min_le_left _ _

theorem combinedAlpha_le_auto (edge elapsed : Nat) :
    combinedAlpha edge elapsed ≤ autoAlpha elapsed := by
  unfold combinedAlpha
  exact Nat.min_le_right _ _

theorem combinedAlpha_le_edge (edge elapsed : Nat) :
    combinedAlpha edge elapsed ≤ edgeAlpha edge := by
  unfold combinedAlpha
  exact Nat.min_le_left _ _

theorem combinedAlpha_zero_after_fade (edge elapsed : Nat) (h : elapsed ≥ popupFadeMs) :
    combinedAlpha edge elapsed = 0 := by
  unfold combinedAlpha
  rw [autoAlpha_zero_after_fade elapsed h]
  exact Nat.min_zero _

theorem combinedAlpha_full_at_open (edge : Nat) (h : 120 ≤ edge) :
    combinedAlpha edge 0 = 80 := by
  unfold combinedAlpha
  rw [edgeAlpha_full_of_ge edge h, autoAlpha_at_open]
  apply Nat.min_eq_left
  simp [popupFadeMs]

theorem edgeAlpha_zero_iff (edge : Nat) : edgeAlpha edge = 0 ↔ edge ≤ 40 := by
  unfold edgeAlpha
  by_cases h : edge ≤ 40
  · rw [ite_eq_left h]
    simp [h]
  · rw [ite_eq_right h]
    constructor
    · intro hmin
      rcases Nat.min_eq_zero_iff.mp hmin with h80 | hsub
      · omega
      · omega
    · intro h; omega

theorem autoAlpha_zero_iff (elapsed : Nat) :
    autoAlpha elapsed = 0 ↔ elapsed ≥ popupFadeMs := by
  unfold autoAlpha
  by_cases h : elapsed ≥ popupFadeMs
  · rw [ite_eq_left h]
    simp [h]
  · rw [ite_eq_right h]
    constructor
    · intro he; omega
    · intro hh; exact absurd hh h

theorem combinedAlpha_zero_iff (edge elapsed : Nat) :
    combinedAlpha edge elapsed = 0 ↔ edge ≤ 40 ∨ elapsed ≥ popupFadeMs := by
  unfold combinedAlpha
  rw [Nat.min_eq_zero_iff, edgeAlpha_zero_iff, autoAlpha_zero_iff]

theorem combinedAlpha_antitone_elapsed (edge a b : Nat) (h : a ≤ b) :
    combinedAlpha edge b ≤ combinedAlpha edge a := by
  unfold combinedAlpha
  have hauto := autoAlpha_antitone a b h
  by_cases hb : autoAlpha b ≤ edgeAlpha edge
  · rw [Nat.min_eq_right hb, Nat.le_min]
    exact ⟨hb, hauto⟩
  · have hlt : edgeAlpha edge < autoAlpha b := Nat.lt_of_not_ge hb
    have hle : edgeAlpha edge ≤ autoAlpha b := Nat.le_of_lt hlt
    rw [Nat.min_eq_left hle, Nat.le_min]
    exact ⟨Nat.le_refl _, by omega⟩

theorem combinedAlpha_antitone_edge (a b elapsed : Nat) (h : a ≤ b) :
    combinedAlpha a elapsed ≤ combinedAlpha b elapsed := by
  unfold combinedAlpha
  have hedge := edgeAlpha_antitone a b h
  by_cases hb : autoAlpha elapsed ≤ edgeAlpha b
  · rw [Nat.min_eq_right hb]
    exact Nat.min_le_right _ _
  · have hlt : edgeAlpha b < autoAlpha elapsed := Nat.lt_of_not_ge hb
    rw [Nat.min_eq_left (Nat.le_of_lt hlt)]
    exact Nat.le_trans (Nat.min_le_left _ _) hedge

theorem combinedAlpha_le_max (edge elapsed : Nat) :
    combinedAlpha edge elapsed ≤ 80 := by
  exact Nat.le_trans (combinedAlpha_le_edge edge elapsed) (edgeAlpha_le_max edge)

theorem popupVisible_iff (s : PopupState) (now : Nat) :
    popupVisible s now ↔ s.popupOpen = true ∧ now - s.openedAt < popupFadeMs := by
  unfold popupVisible
  rw [autoAlpha_pos_iff]

theorem popupVisible_time_iff (s : PopupState) (now : Nat) :
    popupVisible s now ↔ s.popupOpen = true ∧ now < s.openedAt + popupFadeMs := by
  have hpos : 0 < popupFadeMs := by decide
  rw [popupVisible_iff]
  constructor
  · intro h; rcases h with ⟨ho, hel⟩
    refine ⟨ho, ?_⟩
    by_cases h : s.openedAt ≤ now
    · omega
    · omega
  · intro h; rcases h with ⟨ho, hlt⟩
    refine ⟨ho, ?_⟩
    by_cases h : s.openedAt ≤ now
    · omega
    · rw [Nat.sub_eq_zero_of_le (by omega : now ≤ s.openedAt)]
      omega

theorem click_other_opens (s : PopupState) (id t : Nat) (h : s.selected ≠ some id) :
    (popupStep s (.clickCar id t)).selected = some id ∧
    (popupStep s (.clickCar id t)).popupOpen = true ∧
    (popupStep s (.clickCar id t)).openedAt = t := by
  have hc : ¬ (s.selected = some id ∧ popupVisible s t) := fun h' => h h'.1
  simp [popupStep, hc]

theorem click_selected_visible_closes (s : PopupState) (id t : Nat)
    (hs : s.selected = some id) (ho : s.popupOpen = true)
    (hv : autoAlpha (t - s.openedAt) > 0) :
    (popupStep s (.clickCar id t)).popupOpen = false ∧
    (popupStep s (.clickCar id t)).selected = s.selected := by
  have hc : s.selected = some id ∧ popupVisible s t := ⟨hs, ⟨ho, hv⟩⟩
  simp [popupStep, hc]

theorem click_same_car_keeps_selection (s : PopupState) (id t : Nat) :
    (popupStep s (.clickCar id t)).selected = some id := by
  by_cases hc : s.selected = some id ∧ popupVisible s t
  · have hs : s.selected = some id := hc.1
    simp [popupStep, hc]
  · simp [popupStep, hc]

theorem click_selected_closed_reopens (s : PopupState) (id t : Nat)
    (_hs : s.selected = some id) (hc : s.popupOpen = false) :
    (popupStep s (.clickCar id t)).popupOpen = true ∧
    (popupStep s (.clickCar id t)).openedAt = t ∧
    (popupStep s (.clickCar id t)).selected = some id := by
  have hnv : ¬ popupVisible s t := by
    unfold popupVisible
    rw [hc]
    intro h
    exact Bool.false_ne_true h.1
  have hnot : ¬ (s.selected = some id ∧ popupVisible s t) := fun h' => hnv h'.2
  simp [popupStep, hnot]

theorem closed_popup_not_visible (s : PopupState) (now : Nat)
    (h : s.popupOpen = false) : ¬ popupVisible s now := by
  intro hv
  unfold popupVisible at hv
  rw [h] at hv
  exact Bool.false_ne_true hv.1

theorem popup_hides_after_five_seconds (s : PopupState) (now : Nat)
    (h : now - s.openedAt ≥ popupFadeMs) : ¬ popupVisible s now := by
  intro hv
  have hz := hv.2
  rw [autoAlpha_zero_after_fade (now - s.openedAt) h] at hz
  omega

theorem click_selected_after_fade_reopens (s : PopupState) (id t : Nat)
    (_hs : s.selected = some id) (hf : t - s.openedAt ≥ popupFadeMs) :
    (popupStep s (.clickCar id t)).popupOpen = true ∧
    (popupStep s (.clickCar id t)).openedAt = t ∧
    (popupStep s (.clickCar id t)).selected = some id := by
  have hnv : ¬ popupVisible s t := popup_hides_after_five_seconds s t hf
  have hnot : ¬ (s.selected = some id ∧ popupVisible s t) := fun h' => hnv h'.2
  simp [popupStep, hnot]

theorem programmatic_selection_opens (s : PopupState) (id t : Nat) :
    (popupStep s (.selectCar id t)).selected = some id ∧
    (popupStep s (.selectCar id t)).popupOpen = true ∧
    (popupStep s (.selectCar id t)).openedAt = t :=
  ⟨rfl, rfl, rfl⟩

theorem sync_same_selected_keeps_state (s : PopupState) (id t : Nat)
    (hs : s.selected = some id) :
    popupStep s (.syncSelected id t) = s := by
  simp [popupStep, hs]

theorem sync_other_selected_opens (s : PopupState) (id t : Nat)
    (hs : s.selected ≠ some id) :
    (popupStep s (.syncSelected id t)).selected = some id ∧
    (popupStep s (.syncSelected id t)).popupOpen = true ∧
    (popupStep s (.syncSelected id t)).openedAt = t := by
  have hnot : ¬ (s.selected = some id) := hs
  simp [popupStep, hnot]

theorem popup_visible_at_open (s : PopupState) (now : Nat)
    (ho : s.popupOpen = true) (hat : s.openedAt = now) : popupVisible s now := by
  unfold popupVisible
  rw [ho, hat]
  constructor
  · rfl
  · rw [Nat.sub_self, autoAlpha_at_open]
    decide

theorem reopened_popup_is_full_at_click (s : PopupState) (id t : Nat)
    (hs : s.selected ≠ some id) (edge : Nat) (he : 120 ≤ edge) :
    combinedAlpha edge (t - (popupStep s (.clickCar id t)).openedAt) = 80 := by
  have hc : ¬ (s.selected = some id ∧ popupVisible s t) := fun h' => hs h'.1
  simp only [popupStep, hc, ite_false]
  rw [Nat.sub_self, combinedAlpha_full_at_open edge he]

theorem click_selected_faded_reopens_full (s : PopupState) (id t : Nat)
    (_hs : s.selected = some id) (hf : t - s.openedAt ≥ popupFadeMs)
    (edge : Nat) (he : 120 ≤ edge) :
    (popupStep s (.clickCar id t)).popupOpen = true ∧
    combinedAlpha edge (t - (popupStep s (.clickCar id t)).openedAt) = 80 := by
  have hnv : ¬ popupVisible s t := popup_hides_after_five_seconds s t hf
  have hnot : ¬ (s.selected = some id ∧ popupVisible s t) := fun h' => hnv h'.2
  constructor
  · simp [popupStep, hnot]
  · simp only [popupStep, hnot, ite_false]
    rw [Nat.sub_self, combinedAlpha_full_at_open edge he]

theorem click_close_then_reopen (s : PopupState) (id t1 t2 : Nat)
    (hs : s.selected = some id) (ho : s.popupOpen = true)
    (hv : autoAlpha (t1 - s.openedAt) > 0) :
    let s1 := popupStep s (.clickCar id t1)
    let s2 := popupStep s1 (.clickCar id t2)
    s1.popupOpen = false ∧ s2.popupOpen = true ∧
    s2.openedAt = t2 ∧ s2.selected = some id := by
  have hc : s.selected = some id ∧ popupVisible s t1 := ⟨hs, ⟨ho, hv⟩⟩
  have hs1 : popupStep s (.clickCar id t1) = { s with popupOpen := false } := by
    simp [popupStep, hc]
  have hnot : ¬ (({ s with popupOpen := false } : PopupState).selected = some id ∧
      popupVisible { s with popupOpen := false } t2) := by
    intro h'
    have hclose := closed_popup_not_visible { s with popupOpen := false } t2 rfl
    exact hclose h'.2
  dsimp only
  rw [hs1]
  refine ⟨rfl, ?_, ?_, ?_⟩
  · simp [popupStep, hnot]
  · simp [popupStep, hnot]
  · simp [popupStep, hnot]


theorem autoAlpha_positive_before_fade (elapsed : Nat) (h : elapsed < popupFadeMs) :
    autoAlpha elapsed > 0 :=
  (autoAlpha_pos_iff elapsed).2 h

theorem autoAlpha_at_one_three_five_six_seconds :
    autoAlpha 1000 = 4000 ∧ autoAlpha 3000 = 2000 ∧
    autoAlpha 5000 = 0 ∧ autoAlpha 6000 = 0 := by
  decide

theorem edgeAlpha_monotone (a b : Nat) (h : a ≤ b) : edgeAlpha a ≤ edgeAlpha b :=
  edgeAlpha_antitone a b h

theorem edgeAlpha_at_forty : edgeAlpha 40 = 0 :=
  edgeAlpha_zero_of_le 40 (by decide)

theorem edgeAlpha_saturates (edge : Nat) (h : 120 ≤ edge) : edgeAlpha edge = 80 :=
  edgeAlpha_full_of_ge edge h

theorem combinedAlpha_monotone_edge (a b elapsed : Nat) (h : a ≤ b) :
    combinedAlpha a elapsed ≤ combinedAlpha b elapsed :=
  combinedAlpha_antitone_edge a b elapsed h

theorem click_selected_open_closes (s : PopupState) (id t : Nat)
    (hs : s.selected = some id) (ho : s.popupOpen = true)
    (hv : autoAlpha (t - s.openedAt) > 0) :
    (popupStep s (.clickCar id t)).popupOpen = false ∧
    (popupStep s (.clickCar id t)).selected = s.selected :=
  click_selected_visible_closes s id t hs ho hv

theorem click_selected_open_hides_popup (s : PopupState) (id now : Nat)
    (hs : s.selected = some id) (ho : s.popupOpen = true)
    (hv : autoAlpha (now - s.openedAt) > 0) :
    ¬ popupVisible (popupStep s (.clickCar id now)) now := by
  have hclose := click_selected_open_closes s id now hs ho hv
  exact closed_popup_not_visible _ _ hclose.1

theorem click_other_resets_timer (s : PopupState) (id t now : Nat)
    (h : s.selected ≠ some id) (hnow : now - t < popupFadeMs) :
    popupVisible (popupStep s (.clickCar id t)) now := by
  have hopen := click_other_opens s id t h
  refine (popupVisible_iff _ _).2 ⟨hopen.2.1, ?_⟩
  rw [hopen.2.2]
  exact hnow


/-! ## Display helpers from `src/view-helpers.js` -/

/-- Join two words with one space, like the label split in `dishLabelLines`. -/
def joinWords (a b : List Char) : List Char := a ++ ' ' :: b

/-- Split words into a first line of at most 15 characters and a rest line. -/
def labelSplitAux (first rest : List Char) : List (List Char) → List Char × List Char
  | [] => (first, rest)
  | w :: ws =>
      if first = [] then labelSplitAux w rest ws
      else if rest = [] ∧ (joinWords first w).length ≤ 15 then
        labelSplitAux (joinWords first w) rest ws
      else labelSplitAux first (if rest = [] then w else joinWords rest w) ws

/-- Model of `dishLabelLines`: at most two lines, each cut by `truncateLabel 16`. -/
def labelLines (words : List (List Char)) : List (List Char) :=
  let p := labelSplitAux [] [] words
  ([p.1, p.2].filter (fun line => decide (line ≠ []))).map (fun line => truncateLabel 16 line)

theorem labelLines_length_le (words : List (List Char)) :
    (labelLines words).length ≤ 2 := by
  unfold labelLines
  dsimp only
  rw [List.length_map]
  have h := List.length_filter_le (fun line : List Char => decide (line ≠ []))
    [(labelSplitAux [] [] words).1, (labelSplitAux [] [] words).2]
  simpa using h

theorem labelLines_line_length_le (words : List (List Char)) :
    ∀ line ∈ labelLines words, line.length ≤ 16 := by
  intro line hline
  unfold labelLines at hline
  dsimp only at hline
  rw [List.mem_map] at hline
  obtain ⟨raw, _, rfl⟩ := hline
  exact truncateLabel_length_le 16 raw (by decide)

/-- Model of `dishSearchSubtitle`: keep values that are present and not "Not stated". -/
def subtitleParts (values : List String) : List String :=
  values.filter (fun value => decide (value ≠ "" ∧ value ≠ "Not stated"))

theorem subtitleParts_mem (values : List String) (x : String)
    (hx : x ∈ subtitleParts values) : x ∈ values := by
  unfold subtitleParts at hx
  exact (List.mem_filter.mp hx).1

theorem subtitleParts_valid (values : List String) (x : String)
    (hx : x ∈ subtitleParts values) : x ≠ "" ∧ x ≠ "Not stated" := by
  unfold subtitleParts at hx
  exact of_decide_eq_true (List.mem_filter.mp hx).2

theorem subtitleParts_does_not_grow (values : List String) :
    (subtitleParts values).length ≤ values.length := by
  unfold subtitleParts
  exact List.length_filter_le _ _

theorem subtitleParts_three_values_length (a b c : String) :
    (subtitleParts [a, b, c]).length ≤ 3 := by
  have h := subtitleParts_does_not_grow [a, b, c]
  simpa using h

/-- Model of `recipeMetaText`: time, difficulty, and servings when present. -/
def metaParts (time difficulty : String) (servings : Nat) : List String :=
  (if time ≠ "" ∧ time ≠ "Not stated" then [time] else []) ++
  (if difficulty ≠ "" ∧ difficulty ≠ "Not stated" then [difficulty] else []) ++
  (if 0 < servings then ["Serves"] else [])

theorem metaParts_length_le (time difficulty : String) (servings : Nat) :
    (metaParts time difficulty servings).length ≤ 3 := by
  unfold metaParts
  split <;> split <;> split <;> simp_all

def metaText (time difficulty : String) (servings : Nat) : List String :=
  let parts := metaParts time difficulty servings
  if parts = [] then ["Recipe details not stated by source"] else parts

theorem metaText_nonempty (time difficulty : String) (servings : Nat) :
    metaText time difficulty servings ≠ [] := by
  unfold metaText
  dsimp only
  by_cases h : metaParts time difficulty servings = []
  · simp [h]
  · simp [h]

theorem metaText_fallback (time difficulty : String) (servings : Nat)
    (h : metaParts time difficulty servings = []) :
    metaText time difficulty servings = ["Recipe details not stated by source"] := by
  simp [metaText, h]

/-! ## Remaining state rules from `src/state.js` -/

/-- Model of `normalizeLocalFeed`: filter and keep at most 20 items. -/
def normalizeFeed (valid : Nat → Bool) (xs : List Nat) : List Nat :=
  (xs.filter valid).take 20

theorem normalizeFeed_length_le (valid : Nat → Bool) (xs : List Nat) :
    (normalizeFeed valid xs).length ≤ 20 := by
  unfold normalizeFeed
  rw [List.length_take]
  exact Nat.min_le_left _ _

theorem normalizeFeed_does_not_grow (valid : Nat → Bool) (xs : List Nat) :
    (normalizeFeed valid xs).length ≤ xs.length := by
  unfold normalizeFeed
  have htake : ((xs.filter valid).take 20).length ≤ (xs.filter valid).length := by
    rw [List.length_take]
    exact Nat.min_le_right _ _
  exact Nat.le_trans htake (List.length_filter_le valid xs)

theorem normalizeFeed_all_valid (valid : Nat → Bool) (xs : List Nat) (x : Nat)
    (hx : x ∈ normalizeFeed valid xs) : valid x = true := by
  unfold normalizeFeed at hx
  exact (List.mem_filter.mp (mem_take hx)).2

/-- Model of `visibleFeed` in popular order: highest score first, up to 4. -/
def visibleFeedTop (entries : List RankedDish) : List RankedDish :=
  (sortRanked entries).take 4

theorem visibleFeedTop_descending (entries : List RankedDish) :
    Descending (visibleFeedTop entries) :=
  take_pairwise 4 sortRanked_descending

theorem visibleFeedTop_length_le (entries : List RankedDish) :
    (visibleFeedTop entries).length ≤ 4 := by
  unfold visibleFeedTop
  rw [List.length_take]
  exact Nat.min_le_left _ _

/-- Model of `setSearchResults`: unique results from local and database lists, capped at 6. -/
def mergeSearch (localKeys remote : List Nat) : List Nat :=
  (dedupKeys (localKeys ++ remote)).take 6

theorem mergeSearch_length_le (localKeys remote : List Nat) :
    (mergeSearch localKeys remote).length ≤ 6 := by
  unfold mergeSearch
  rw [List.length_take]
  exact Nat.min_le_left _ _

theorem mergeSearch_mem (localKeys remote : List Nat) (x : Nat)
    (hx : x ∈ mergeSearch localKeys remote) : x ∈ localKeys ∨ x ∈ remote := by
  unfold mergeSearch at hx
  have hmem := (dedupKeys_mem x (localKeys ++ remote)).mp (mem_take hx)
  exact List.mem_append.mp hmem

/-- Model of `selectedDishes`: keep ids that resolve to a dish, in selection order. -/
def selectedExisting (present : Nat → Bool) (ids : List Nat) : List Nat :=
  ids.filter present

theorem selectedExisting_length_le (present : Nat → Bool) (ids : List Nat) :
    (selectedExisting present ids).length ≤ ids.length :=
  List.length_filter_le present ids

theorem selectedExisting_mem (present : Nat → Bool) (ids : List Nat) (x : Nat)
    (hx : x ∈ selectedExisting present ids) : x ∈ ids ∧ present x = true := by
  unfold selectedExisting at hx
  rw [List.mem_filter] at hx
  exact ⟨hx.1, hx.2⟩

theorem submitPost_valid_grows_below_cap (feedLen : Nat) (h : feedLen < 20) :
    (submitPost feedLen true).1 = feedLen + 1 := by
  unfold submitPost
  simp only [ite_true]
  exact Nat.min_eq_right (by omega : feedLen + 1 ≤ 20)

theorem submitPost_valid_caps_at_twenty (feedLen : Nat) (h : 20 ≤ feedLen) :
    (submitPost feedLen true).1 = 20 := by
  unfold submitPost
  simp only [ite_true]
  exact Nat.min_eq_left (by omega : 20 ≤ feedLen + 1)

/-- Model of `applyRecipeSubmit`: a valid recipe adds one item and stays at most 12. -/
def submitRecipe (recipeLen : Nat) (valid : Bool) : Nat × Bool :=
  if valid then (min 12 (recipeLen + 1), true) else (recipeLen, false)

theorem submitRecipe_valid_caps (recipeLen : Nat) :
    (submitRecipe recipeLen true).1 ≤ 12 := by
  unfold submitRecipe
  simp only [ite_true]
  exact Nat.min_le_left _ _

theorem submitRecipe_invalid_keeps (recipeLen : Nat) :
    submitRecipe recipeLen false = (recipeLen, false) := by
  unfold submitRecipe
  simp

/-- Map controls shared by the live car map buttons. -/
structure MapPanel where
  paused : Bool
  selected : Nat
  follow : Bool
  deriving Repr, DecidableEq

def mapPause (s : MapPanel) : MapPanel := { s with paused := !s.paused }

def mapFollow (s : MapPanel) : MapPanel := { s with follow := !s.follow }

theorem mapPause_twice (s : MapPanel) : mapPause (mapPause s) = s := by
  cases s with
  | mk paused selected follow =>
      cases paused <;> simp [mapPause]

theorem mapFollow_twice (s : MapPanel) : mapFollow (mapFollow s) = s := by
  cases s with
  | mk paused selected follow =>
      cases follow <;> simp [mapFollow]

theorem mapPause_keeps_selection (s : MapPanel) :
    (mapPause s).selected = s.selected := rfl

theorem mapFollow_keeps_selection (s : MapPanel) :
    (mapFollow s).selected = s.selected := rfl

/-- Speed color chosen from the speed band in the web and mobile maps. -/
inductive SpeedColor where
  | fast
  | medium
  | slow
  deriving Repr, DecidableEq

def colorForSpeed (slowT fastT speed : Nat) : SpeedColor :=
  match speedBand slowT fastT speed with
  | .fast => .fast
  | .medium => .medium
  | .slow => .slow

theorem colorForSpeed_fast (slowT fastT speed : Nat) (h : fastT ≤ speed) :
    colorForSpeed slowT fastT speed = .fast := by
  unfold colorForSpeed
  rw [speedBand_fast slowT fastT speed h]

theorem colorForSpeed_slow (slowT fastT speed : Nat) (hlow : slowT ≤ fastT)
    (h : speed < slowT) :
    colorForSpeed slowT fastT speed = .slow := by
  unfold colorForSpeed
  rw [speedBand_slow slowT fastT speed hlow h]

theorem colorForSpeed_medium (slowT fastT speed : Nat) (hlow : slowT ≤ fastT)
    (hs : slowT ≤ speed) (hf : speed < fastT) :
    colorForSpeed slowT fastT speed = .medium := by
  unfold colorForSpeed
  rw [speedBand_medium slowT fastT speed hlow hs hf]


/-! ## Substring search and entity-aware escaping -/

/-- Prefix test on lists, matching `String.prototype.startsWith` for tokens. -/
def prefixOf {α : Type} [DecidableEq α] : List α → List α → Bool
  | [], _ => true
  | _ :: _, [] => false
  | a :: as, b :: bs => (a = b) && prefixOf as bs

/-- Substring test on lists, matching `String.prototype.includes`. -/
def isInfix {α : Type} [DecidableEq α] : List α → List α → Bool
  | [], _ => true
  | n :: ns, h :: hs => prefixOf (n :: ns) (h :: hs) || isInfix (n :: ns) hs
  | _ :: _, [] => false

theorem prefixOf_append_right {α : Type} [DecidableEq α] (p x y : List α)
    (h : prefixOf p x = true) : prefixOf p (x ++ y) = true := by
  induction p generalizing x with
  | nil => rfl
  | cons a as ih =>
      cases x with
      | nil => simp [prefixOf] at h
      | cons b bs =>
          unfold prefixOf at h
          simp only [Bool.and_eq_true] at h
          change ((a = b) && prefixOf as (bs ++ y)) = true
          simp only [Bool.and_eq_true]
          exact ⟨h.1, ih bs h.2⟩

theorem prefixOf_refl {α : Type} [DecidableEq α] (xs : List α) :
    prefixOf xs xs = true := by
  induction xs with
  | nil => rfl
  | cons a as ih =>
      change ((a = a) && prefixOf as as) = true
      simp [ih]

theorem prefixOf_sound {α : Type} [DecidableEq α] (p x : List α)
    (h : prefixOf p x = true) : ∃ suf, x = p ++ suf := by
  induction p generalizing x with
  | nil => exact ⟨x, rfl⟩
  | cons a as ih =>
      cases x with
      | nil => simp [prefixOf] at h
      | cons b bs =>
          unfold prefixOf at h
          simp only [Bool.and_eq_true] at h
          obtain ⟨suf, hsuf⟩ := ih bs h.2
          have hab := of_decide_eq_true h.1
          exact ⟨suf, by rw [hsuf, List.cons_append, ← hab]⟩

theorem isInfix_cons_cons {α : Type} [DecidableEq α]
    (n : α) (ns : List α) (h : α) (hs : List α) :
    isInfix (n :: ns) (h :: hs) = (prefixOf (n :: ns) (h :: hs) || isInfix (n :: ns) hs) :=
  rfl

theorem isInfix_sound {α : Type} [DecidableEq α] (needle haystack : List α)
    (h : isInfix needle haystack = true) :
    ∃ pre suf, haystack = pre ++ needle ++ suf := by
  induction haystack generalizing needle with
  | nil =>
      cases needle with
      | nil => exact ⟨[], [], rfl⟩
      | cons n ns => simp [isInfix] at h
  | cons c cs ih =>
      cases needle with
      | nil => exact ⟨[], c :: cs, by simp⟩
      | cons n ns =>
          rw [isInfix_cons_cons] at h
          simp only [Bool.or_eq_true] at h
          cases h with
          | inl hp =>
              obtain ⟨suf, hsuf⟩ := prefixOf_sound (n :: ns) (c :: cs) hp
              exact ⟨[], suf, by simpa using hsuf⟩
          | inr hi =>
              obtain ⟨pre, suf, hsuf⟩ := ih (n :: ns) hi
              exact ⟨c :: pre, suf, by simp [hsuf]⟩

theorem isInfix_complete {α : Type} [DecidableEq α] (needle haystack pre suf : List α)
    (h : haystack = pre ++ needle ++ suf) : isInfix needle haystack = true := by
  induction pre generalizing haystack needle with
  | nil =>
      rw [h, List.nil_append]
      cases needle with
      | nil => simp [isInfix]
      | cons n ns =>
          rw [List.cons_append, isInfix_cons_cons, Bool.or_eq_true]
          left
          exact prefixOf_append_right (n :: ns) (n :: ns) suf (prefixOf_refl _)
  | cons c cs ih =>
      rw [h]
      rw [show (c :: cs) ++ needle ++ suf = c :: (cs ++ needle ++ suf) by simp]
      cases needle with
      | nil => simp [isInfix]
      | cons n ns =>
          rw [isInfix_cons_cons, Bool.or_eq_true]
          right
          exact ih (needle := n :: ns) (haystack := cs ++ n :: ns ++ suf) rfl

/-- Every query token is a substring of the haystack. -/
def allInfix (tokens : List (List Char)) (haystack : List Char) : Bool :=
  tokens.all (fun token => isInfix token haystack)

/-- Model of the token filter in `searchDishes` with real substring matching. -/
def searchInfix (tokens : List (List Char)) (items : List (List Char × List Char)) :
    List (List Char × List Char) :=
  items.filter (fun item => allInfix tokens item.2)

theorem allInfix_iff (tokens : List (List Char)) (haystack : List Char) :
    allInfix tokens haystack = true ↔
      ∀ token ∈ tokens, ∃ pre suf, haystack = pre ++ token ++ suf := by
  unfold allInfix
  rw [List.all_eq_true]
  constructor
  · intro h token htoken
    exact isInfix_sound token haystack (h token htoken)
  · intro h token htoken
    obtain ⟨pre, suf, hsuf⟩ := h token htoken
    exact isInfix_complete token haystack pre suf hsuf

theorem searchInfix_mem_iff (tokens : List (List Char))
    (items : List (List Char × List Char)) (item : List Char × List Char) :
    item ∈ searchInfix tokens items ↔
      item ∈ items ∧ ∀ token ∈ tokens, ∃ pre suf, item.2 = pre ++ token ++ suf := by
  unfold searchInfix
  rw [List.mem_filter, allInfix_iff]

theorem searchInfix_empty_tokens (items : List (List Char × List Char)) :
    searchInfix [] items = items := by
  unfold searchInfix allInfix
  simp

theorem searchInfix_does_not_grow (tokens : List (List Char))
    (items : List (List Char × List Char)) :
    (searchInfix tokens items).length ≤ items.length :=
  List.length_filter_le _ _

/-- Characters that `esc` must never emit raw. -/
def isRawSpecial (c : Char) : Bool :=
  match c with
  | '<' => true
  | '>' => true
  | '"' => true
  | '\'' => true
  | _ => false

theorem escChar_no_raw (c : Char) :
    (escChar c).all (fun x => !isRawSpecial x) = true := by
  unfold escChar
  split
  · decide
  · decide
  · decide
  · decide
  · decide
  · unfold isRawSpecial
    simp_all

def entityBodies : List (List Char) :=
  ["amp;".toList, "lt;".toList, "gt;".toList, "quot;".toList, "#39;".toList]

def entityBodyOk (xs : List Char) : Bool :=
  entityBodies.any (fun body => prefixOf body xs)

theorem entityBodyOk_append_right (x y : List Char)
    (h : entityBodyOk x = true) : entityBodyOk (x ++ y) = true := by
  unfold entityBodyOk at h ⊢
  rw [List.any_eq_true] at h ⊢
  obtain ⟨body, hbody, hpre⟩ := h
  exact ⟨body, hbody, prefixOf_append_right body x y hpre⟩

/-- Every ampersand in the list starts one of the five entities. -/
def AmpWellFormed : List Char → Bool
  | [] => true
  | c :: rest =>
      if c = '&' then entityBodyOk rest && AmpWellFormed rest
      else AmpWellFormed rest

theorem esc_no_raw (xs : List Char) :
    (esc xs).all (fun x => !isRawSpecial x) = true := by
  induction xs with
  | nil => simp [esc]
  | cons c cs ih =>
      have hsplit : esc (c :: cs) = escChar c ++ esc cs := by
        simp [esc, List.flatMap_cons]
      rw [hsplit, List.all_append]
      rw [Bool.and_eq_true]
      exact ⟨escChar_no_raw c, ih⟩

theorem esc_no_raw_char (xs : List Char) (x : Char) (hx : x ∈ esc xs) :
    isRawSpecial x = false := by
  have hall := esc_no_raw xs
  have hx' := (List.all_eq_true.mp hall) x hx
  simpa using hx'

theorem escChar_amp (c : Char) : AmpWellFormed (escChar c) = true := by
  unfold escChar
  split
  · decide
  · decide
  · decide
  · decide
  · decide
  · unfold AmpWellFormed
    rw [ite_eq_right (by assumption : ¬ c = '&')]
    rfl

theorem AmpWellFormed_append (a b : List Char)
    (ha : AmpWellFormed a = true) (hb : AmpWellFormed b = true) :
    AmpWellFormed (a ++ b) = true := by
  revert ha hb b
  induction a with
  | nil =>
      intro b ha hb
      simpa using hb
  | cons c cs ih =>
      intro b ha hb
      unfold AmpWellFormed at ha ⊢
      change (if c = '&' then entityBodyOk cs && AmpWellFormed cs else AmpWellFormed cs) = true at ha
      change (if c = '&' then entityBodyOk (cs ++ b) && AmpWellFormed (cs ++ b)
        else AmpWellFormed (cs ++ b)) = true
      by_cases hc : c = '&'
      · rw [ite_eq_left hc] at ha
        rw [ite_eq_left hc]
        rw [Bool.and_eq_true] at ha ⊢
        exact ⟨entityBodyOk_append_right cs b ha.1, ih b ha.2 hb⟩
      · rw [ite_eq_right hc] at ha
        rw [ite_eq_right hc]
        exact ih b ha hb

theorem esc_amp_wellformed (xs : List Char) :
    AmpWellFormed (esc xs) = true := by
  induction xs with
  | nil => simp [esc, AmpWellFormed]
  | cons c cs ih =>
      have hsplit : esc (c :: cs) = escChar c ++ esc cs := by
        simp [esc, List.flatMap_cons]
      rw [hsplit]
      exact AmpWellFormed_append (escChar c) (esc cs) (escChar_amp c) ih

/-! ## Ranking tie-break order -/

structure RankKey where
  score : Nat
  name : Nat
  id : Nat
  deriving Repr, DecidableEq

/-- Order used by `rankPopularDishes`: higher score first, then name, then id. -/
def rankLeP (a b : RankKey) : Prop :=
  b.score < a.score ∨
    (a.score = b.score ∧ (a.name < b.name ∨ (a.name = b.name ∧ a.id ≤ b.id)))

instance rankLePDecidable (a b : RankKey) : Decidable (rankLeP a b) := by
  unfold rankLeP
  infer_instance

theorem rankLeP_refl (a : RankKey) : rankLeP a a := by
  unfold rankLeP
  simp

theorem rankLeP_trans (a b c : RankKey) (hab : rankLeP a b) (hbc : rankLeP b c) :
    rankLeP a c := by
  unfold rankLeP at *
  omega

theorem rankLeP_total (a b : RankKey) : rankLeP a b ∨ rankLeP b a := by
  unfold rankLeP
  omega

def insertKey (k : RankKey) : List RankKey → List RankKey
  | [] => [k]
  | x :: xs => if rankLeP k x then k :: x :: xs else x :: insertKey k xs

def RankOrdered (ks : List RankKey) : Prop := List.Pairwise rankLeP ks

theorem insertKey_mem (k : RankKey) :
    ∀ {xs : List RankKey} {y : RankKey},
      y ∈ insertKey k xs ↔ y = k ∨ y ∈ xs := by
  intro xs
  induction xs with
  | nil =>
      intro y
      simp [insertKey]
  | cons x rest ih =>
      intro y
      unfold insertKey
      by_cases h : rankLeP k x
      · simp [h, List.mem_cons]
      · simp only [h, ite_false, List.mem_cons, ih]
        constructor
        · intro hy
          cases hy with
          | inl hyx => exact Or.inr (Or.inl hyx)
          | inr hrest =>
              cases hrest with
              | inl hyk => exact Or.inl hyk
              | inr hyxs => exact Or.inr (Or.inr hyxs)
        · intro hy
          cases hy with
          | inl hyk => exact Or.inr (Or.inl hyk)
          | inr hrest =>
              cases hrest with
              | inl hyx => exact Or.inl hyx
              | inr hyxs => exact Or.inr (Or.inr hyxs)

theorem insertKey_ordered (k : RankKey) :
    ∀ {xs : List RankKey}, RankOrdered xs → RankOrdered (insertKey k xs) := by
  intro xs
  induction xs with
  | nil =>
      intro _
      simp [insertKey, RankOrdered]
  | cons x rest ih =>
      intro h
      unfold insertKey
      by_cases hkx : rankLeP k x
      · simp only [hkx, ite_true]
        unfold RankOrdered at h ⊢
        rw [List.pairwise_cons]
        have hx := List.pairwise_cons.mp h
        refine ⟨?_, h⟩
        intro y hy
        rw [List.mem_cons] at hy
        cases hy with
        | inl hyx =>
            subst hyx
            exact hkx
        | inr hyr =>
            exact rankLeP_trans k x y hkx (hx.1 y hyr)
      · simp only [hkx, ite_false]
        unfold RankOrdered at h ⊢
        rw [List.pairwise_cons]
        have hx := List.pairwise_cons.mp h
        have hxk : rankLeP x k := by
          rcases rankLeP_total x k with hok | hok
          · exact hok
          · exact absurd hok hkx
        refine ⟨?_, ih hx.2⟩
        intro y hy
        rw [insertKey_mem] at hy
        cases hy with
        | inl hyk =>
            subst hyk
            exact hxk
        | inr hyr => exact hx.1 y hyr

def sortKeys : List RankKey → List RankKey
  | [] => []
  | k :: ks => insertKey k (sortKeys ks)

theorem sortKeys_ordered : ∀ {ks : List RankKey}, RankOrdered (sortKeys ks) := by
  intro ks
  induction ks with
  | nil => simp [sortKeys, RankOrdered]
  | cons k ks ih =>
      simp only [sortKeys]
      exact insertKey_ordered k ih

theorem sortKeys_mem (y : RankKey) :
    ∀ {ks : List RankKey}, y ∈ sortKeys ks ↔ y ∈ ks := by
  intro ks
  induction ks with
  | nil => simp [sortKeys]
  | cons k ks ih =>
      simp only [sortKeys, insertKey_mem, ih, List.mem_cons]

/-! ## Graph node fields and unique nodes -/

/-- Dish label fallback: trimmed text, then `Untitled dish`. -/
def dishLabel (name : List Char) : List Char :=
  if cleanTextField 60 name = [] then "Untitled dish".toList else cleanTextField 60 name

theorem dishLabel_nonempty (name : List Char) : dishLabel name ≠ [] := by
  unfold dishLabel
  split
  · decide
  · assumption

theorem dishLabel_length_le (name : List Char) : (dishLabel name).length ≤ 60 := by
  unfold dishLabel
  split
  · decide
  · exact cleanTextField_length_le 60 name

/-- Emoji field: clamped raw emoji, then guess, then the dish fallback. -/
def emojiField (raw guess : List Char) : List Char :=
  if cleanTextField 8 raw = [] then
    (if guess = [] then "🍲".toList else guess)
  else cleanTextField 8 raw

theorem emojiField_nonempty (raw guess : List Char) : emojiField raw guess ≠ [] := by
  unfold emojiField
  split
  · split
    · decide
    · assumption
  · assumption

theorem emojiField_length_le (raw guess : List Char) (hg : guess.length ≤ 8) :
    (emojiField raw guess).length ≤ 8 := by
  unfold emojiField
  split
  · split
    · decide
    · exact hg
  · exact cleanTextField_length_le 8 raw

/-- Theme field: clamped raw theme, then `saffron`. -/
def themeField (raw : List Char) : List Char :=
  if cleanTextField 20 raw = [] then "saffron".toList else cleanTextField 20 raw

theorem themeField_nonempty (raw : List Char) : themeField raw ≠ [] := by
  unfold themeField
  split
  · decide
  · assumption

theorem themeField_length_le (raw : List Char) : (themeField raw).length ≤ 20 := by
  unfold themeField
  split
  · decide
  · exact cleanTextField_length_le 20 raw

theorem titleCaseChars_nonempty (raw : List Char) (h : raw ≠ []) :
    titleCaseChars raw ≠ [] := by
  cases raw with
  | nil => contradiction
  | cons c cs =>
      unfold titleCaseChars
      simp

/-- Ingredient text sources in `buildFlavourGraph` order. -/
def ingredientText (catalogName label name key : List Char) : List Char :=
  if catalogName ≠ [] then catalogName
  else if label ≠ [] then label
  else if name ≠ [] then name else key

/-- Ingredient node label: catalog/label/name/key text, then title case of the key. -/
def ingredientLabel (catalogName label name key : List Char) : List Char :=
  if cleanTextField 32 (ingredientText catalogName label name key) = [] then
    titleCaseChars key
  else cleanTextField 32 (ingredientText catalogName label name key)

theorem ingredientLabel_nonempty (catalogName label name key : List Char)
    (hkey : key ≠ []) : ingredientLabel catalogName label name key ≠ [] := by
  unfold ingredientLabel
  split
  · exact titleCaseChars_nonempty key hkey
  · assumption

theorem ingredientLabel_length_le (catalogName label name key : List Char) :
    (ingredientLabel catalogName label name key).length ≤ 60 := by
  unfold ingredientLabel
  split
  · exact titleCaseChars_limit key
  · exact Nat.le_trans
      (cleanTextField_length_le 32 (ingredientText catalogName label name key))
      (by decide : 32 ≤ 60)

theorem dishNodeIds_nodup : ∀ {dishes : List (Nat × List Nat)},
    ValidDishes dishes → (dishNodeIds dishes).Nodup := by
  intro dishes
  induction dishes with
  | nil =>
      intro _
      simp [dishNodeIds]
  | cons pair rest ih =>
      intro h
      obtain ⟨dishId, keys⟩ := pair
      unfold ValidDishes at h
      obtain ⟨_, hdisjoint, hrest⟩ := h
      simp only [dishNodeIds, List.map_cons, List.nodup_cons]
      refine ⟨?_, ih hrest⟩
      intro hmem
      rw [List.mem_map] at hmem
      obtain ⟨dish, hdish, heq⟩ := hmem
      exact hdisjoint dish hdish heq

theorem ingredientNodeIds_nodup (dishes : List (Nat × List Nat)) :
    (ingredientNodeIds dishes).Nodup := by
  unfold ingredientNodeIds
  exact dedupKeys_nodup _

theorem ingredientNodeIds_length_le (dishes : List (Nat × List Nat)) :
    (ingredientNodeIds dishes).length ≤ (allKeys dishes).length := by
  unfold ingredientNodeIds
  exact dedupKeys_length_le _

/-! ## Fitted layout spread bounds -/

def fitSpan (minV maxV : Nat) : Nat := max 1 (maxV - minV)

theorem fitSpan_pos (minV maxV : Nat) : 0 < fitSpan minV maxV :=
  Nat.lt_of_lt_of_le (by decide : 0 < 1) (Nat.le_max_left _ _)

theorem fitSpan_ge_span (minV maxV : Nat) : maxV - minV ≤ fitSpan minV maxV :=
  Nat.le_max_right _ _

def fitCoordNat (inset span target x minV : Nat) : Nat :=
  inset + ((x - minV) * target) / span

theorem fitCoordNat_lower (inset span target x minV : Nat) :
    inset ≤ fitCoordNat inset span target x minV :=
  Nat.le_add_right _ _

theorem fitCoordNat_upper (inset span target x minV : Nat) (_hspan : 0 < span)
    (hx : x - minV ≤ span) :
    fitCoordNat inset span target x minV ≤ inset + target := by
  unfold fitCoordNat
  have hmul : (x - minV) * target ≤ span * target :=
    Nat.mul_le_mul_right target hx
  have hdiv : ((x - minV) * target) / span ≤ target :=
    Nat.div_le_of_le_mul hmul
  omega

theorem fitted_spread_bounds (inset target x minV maxV : Nat)
    (hxhi : x ≤ maxV) :
    inset ≤ fitCoordNat inset (fitSpan minV maxV) target x minV ∧
    fitCoordNat inset (fitSpan minV maxV) target x minV ≤ inset + target := by
  refine ⟨fitCoordNat_lower _ _ _ _ _, ?_⟩
  apply fitCoordNat_upper
  · exact fitSpan_pos minV maxV
  · have hd : x - minV ≤ maxV - minV := Nat.sub_le_sub_right hxhi minV
    exact Nat.le_trans hd (fitSpan_ge_span minV maxV)

/-! ## Seeded PRNG (mulberry32) -/

def mulberryStep (state : UInt32) : UInt32 :=
  let s := state + 0x6D2B79F5
  let t1 := (s ^^^ (s >>> 15)) * (1 ||| s)
  t1 ^^^ (t1 + ((t1 ^^^ (t1 >>> 7)) * (61 ||| t1)))

def mulberryOut (state : UInt32) : UInt32 :=
  let t := mulberryStep state
  t ^^^ (t >>> 14)

theorem mulberryNext_lt (state : UInt32) :
    (state + 0x6D2B79F5).toNat < 4294967296 :=
  UInt32.toNat_lt_size _

theorem mulberryOut_lt (state : UInt32) :
    (mulberryOut state).toNat < 4294967296 :=
  UInt32.toNat_lt_size _

theorem mulberryOut_deterministic (state : UInt32) :
    mulberryOut state = mulberryOut state := rfl

/-! ## Weighted road table and increasing totals -/

theorem pickIdx_le_of_le (target : Nat) (cum : List Nat) (i : Nat)
    (hi : i < cum.length) (h : target ≤ cum[i]) : pickIdx target cum ≤ i := by
  induction cum generalizing i with
  | nil => simp at hi
  | cons c cs ih =>
      unfold pickIdx
      by_cases hc : target ≤ c
      · rw [ite_eq_left hc]
        omega
      · rw [ite_eq_right hc]
        cases i with
        | zero =>
            simp at h
            exact absurd h hc
        | succ k =>
            have hk : k < cs.length := by simp at hi; omega
            simp only [List.getElem_cons_succ] at h
            have := ih k hk h
            omega

def adjacentLt : List Nat → Bool
  | [] => true
  | _ :: [] => true
  | a :: b :: rest => decide (a < b) && adjacentLt (b :: rest)

theorem adjacentLt_pairwise : ∀ {xs : List Nat},
    adjacentLt xs = true → List.Pairwise (fun a b => a < b) xs := by
  intro xs
  induction xs with
  | nil =>
      intro _
      simp
  | cons a rest ih =>
      cases rest with
      | nil =>
          intro _
          simp
      | cons b bs =>
          intro h
          unfold adjacentLt at h
          simp only [Bool.and_eq_true, decide_eq_true_eq] at h
          rw [List.pairwise_cons]
          refine ⟨?_, ih h.2⟩
          intro y hy
          have hpair := ih h.2
          rw [List.pairwise_cons] at hpair
          rw [List.mem_cons] at hy
          cases hy with
          | inl hyb =>
              subst hyb
              exact h.1
          | inr hybs => exact Nat.lt_trans h.1 (hpair.1 y hybs)

end Foodienod
