/-!
# Foodienod core logic proofs

This file is a Lean 4 model (no Mathlib) of the pure rules in `src/logic.js`,
the car popup toggle and fade rules shared by the web, Android, and iOS maps,
and the graph, search, ranking, parsing, and clamping rules around them.

What is proved:

* match selection: a match has at least 2 picks, uses every pick, returns the
  matching dishes, and sorting keeps every match ordered by missing count;
* sanitized stored ids come from the stored list and the allow-list, have no
  duplicates, and never grow the list;
* clamped text never exceeds its limit; drag clamping stays inside its bounds;
* toggle grows by at most one item, removes the id when present, adds it when
  absent, keeps no duplicates, and toggling twice keeps membership;
* deduplicated ingredient keys keep every key, have no duplicates, and do not
  grow; dish keys and starter pairings use the same rules;
* search keeps only items whose haystack holds every query token, every
  matching item is returned, and an empty query keeps all items;
* ranking scores feed items plus local support, keeps only positive scores,
  is sorted from high to low, and respects the limit;
* section hashes map to a known id and fall back to the first id;
* parsed steps have no empty lines and never grow the input;
* the car popup toggles on a click, closes on a second click of the selected
  car, reopens after the fade, and hides when the 5-second auto fade ends.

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

/-! ## Car popup toggle and fade -/

/-- Popup state shared by the web, Android, and iOS car maps. -/
structure PopupState where
  selected : Option Nat
  popupOpen : Bool
  openedAt : Nat
  deriving Repr, DecidableEq

/-- Inputs that change the popup state. `clickCar` is a tap on a car;
`selectCar` is a programmatic selection that opens the popup; `syncSelected` is
the web state sync, which keeps a closed popup closed for the same car. -/
inductive PopupEvent
  | clickCar (id : Nat) (time : Nat)
  | selectCar (id : Nat) (time : Nat)
  | syncSelected (id : Nat) (time : Nat)

/-- Model of the popup toggle on all three platforms: a click on another car
selects it and opens its popup; a click on the selected car closes an open
popup and keeps the selection; a click on the selected car after it faded
reopens the popup with a new timer. -/
def popupStep (s : PopupState) : PopupEvent → PopupState
  | .clickCar id t =>
      if s.selected = some id ∧ s.popupOpen = true then
        { s with popupOpen := false }
      else
        { selected := some id, popupOpen := true, openedAt := t }
  | .selectCar id t => { selected := some id, popupOpen := true, openedAt := t }
  | .syncSelected id t =>
      if s.selected = some id then s
      else { selected := some id, popupOpen := true, openedAt := t }

/-- The 5-second popup fade duration in milliseconds. -/
def popupFadeMs : Nat := 5000

/-- Edge fade: fully opaque at least 40 px from the edge, fading to 0 over the
next 80 px, on a 0–80 scale. -/
def edgeAlpha (edge : Nat) : Nat :=
  if edge ≤ 40 then 0 else min 80 (edge - 40)

/-- Auto-fade alpha in 1/5000 units: 5000 at open, 0 after 5 seconds. -/
def autoAlpha (elapsed : Nat) : Nat :=
  if elapsed ≥ popupFadeMs then 0 else popupFadeMs - elapsed

/-- Popup opacity is the smaller of the edge fade and the auto fade. -/
def combinedAlpha (edge elapsed : Nat) : Nat :=
  min (edgeAlpha edge) (autoAlpha elapsed)

/-- The popup is visible while it is open and the auto fade has not ended. -/
def popupVisible (s : PopupState) (now : Nat) : Prop :=
  s.popupOpen = true ∧ autoAlpha (now - s.openedAt) > 0

theorem autoAlpha_at_open : autoAlpha 0 = popupFadeMs := by
  simp [autoAlpha, popupFadeMs]

theorem autoAlpha_zero_after_fade (elapsed : Nat) (h : elapsed ≥ popupFadeMs) :
    autoAlpha elapsed = 0 := by
  simp [autoAlpha, h]

theorem autoAlpha_le_max (elapsed : Nat) : autoAlpha elapsed ≤ popupFadeMs := by
  unfold autoAlpha popupFadeMs
  split <;> omega

theorem autoAlpha_antitone (a b : Nat) (h : a ≤ b) :
    autoAlpha b ≤ autoAlpha a := by
  unfold autoAlpha popupFadeMs
  split <;> split <;> omega

theorem autoAlpha_positive_before_fade (elapsed : Nat) (h : elapsed < popupFadeMs) :
    autoAlpha elapsed > 0 := by
  have hnot : ¬ elapsed ≥ popupFadeMs := by omega
  unfold autoAlpha
  simp only [hnot, ite_false]
  omega

theorem autoAlpha_at_one_three_five_six_seconds :
    autoAlpha 1000 = 4000 ∧ autoAlpha 3000 = 2000 ∧
    autoAlpha 5000 = 0 ∧ autoAlpha 6000 = 0 := by
  decide

theorem edgeAlpha_le_max (edge : Nat) : edgeAlpha edge ≤ 80 := by
  unfold edgeAlpha
  split
  · omega
  · exact Nat.min_le_left _ _

theorem edgeAlpha_monotone (a b : Nat) (h : a ≤ b) : edgeAlpha a ≤ edgeAlpha b := by
  unfold edgeAlpha
  split <;> split <;> omega

theorem edgeAlpha_at_forty : edgeAlpha 40 = 0 := by
  simp [edgeAlpha]

theorem edgeAlpha_saturates (edge : Nat) (h : 120 ≤ edge) : edgeAlpha edge = 80 := by
  have h1 : ¬ edge ≤ 40 := by omega
  unfold edgeAlpha
  simp only [h1, ite_false]
  exact Nat.min_eq_left (by omega)

theorem combinedAlpha_le_auto (edge elapsed : Nat) :
    combinedAlpha edge elapsed ≤ autoAlpha elapsed := by
  unfold combinedAlpha
  exact Nat.min_le_right _ _

theorem combinedAlpha_le_edge (edge elapsed : Nat) :
    combinedAlpha edge elapsed ≤ edgeAlpha edge := by
  unfold combinedAlpha
  exact Nat.min_le_left _ _

theorem combinedAlpha_le_max (edge elapsed : Nat) :
    combinedAlpha edge elapsed ≤ 80 :=
  Nat.le_trans (combinedAlpha_le_edge edge elapsed) (edgeAlpha_le_max edge)

theorem combinedAlpha_zero_after_fade (edge elapsed : Nat) (h : elapsed ≥ popupFadeMs) :
    combinedAlpha edge elapsed = 0 := by
  unfold combinedAlpha
  simp [autoAlpha_zero_after_fade elapsed h]

theorem combinedAlpha_full_at_open (edge : Nat) (h : 120 ≤ edge) :
    combinedAlpha edge 0 = 80 := by
  have h1 : ¬ edge ≤ 40 := by omega
  have h2 : min 80 (edge - 40) = 80 := by
    apply Nat.min_eq_left
    omega
  unfold combinedAlpha edgeAlpha autoAlpha popupFadeMs
  simp [h1, h2]

theorem combinedAlpha_monotone_edge (a b elapsed : Nat) (h : a ≤ b) :
    combinedAlpha a elapsed ≤ combinedAlpha b elapsed := by
  unfold combinedAlpha
  have he := edgeAlpha_monotone a b h
  omega

theorem click_other_opens (s : PopupState) (id t : Nat) (h : s.selected ≠ some id) :
    (popupStep s (.clickCar id t)).selected = some id ∧
    (popupStep s (.clickCar id t)).popupOpen = true ∧
    (popupStep s (.clickCar id t)).openedAt = t := by
  have hc : ¬ (s.selected = some id ∧ s.popupOpen = true) := fun h' => h h'.1
  simp [popupStep, hc]

theorem click_selected_open_closes (s : PopupState) (id t : Nat)
    (hs : s.selected = some id) (ho : s.popupOpen = true) :
    (popupStep s (.clickCar id t)).popupOpen = false ∧
    (popupStep s (.clickCar id t)).selected = s.selected :=
  by
    have hc : s.selected = some id ∧ s.popupOpen = true := ⟨hs, ho⟩
    simp [popupStep, hc]

theorem click_same_car_keeps_selection (s : PopupState) (id t : Nat) :
    (popupStep s (.clickCar id t)).selected = some id := by
  by_cases hc : s.selected = some id ∧ s.popupOpen = true
  · simp [popupStep, hc]
  · simp [popupStep, hc]

theorem click_selected_closed_reopens (s : PopupState) (id t : Nat)
    (_hs : s.selected = some id) (hc : s.popupOpen = false) :
    (popupStep s (.clickCar id t)).popupOpen = true ∧
    (popupStep s (.clickCar id t)).openedAt = t ∧
    (popupStep s (.clickCar id t)).selected = some id := by
  have hn : ¬ (s.selected = some id ∧ s.popupOpen = true) := fun h' => by
    rw [hc] at h'
    exact Bool.false_ne_true h'.2
  simp [popupStep, hn]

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
    (h : s.selected ≠ some id) :
    (popupStep s (.syncSelected id t)).selected = some id ∧
    (popupStep s (.syncSelected id t)).popupOpen = true ∧
    (popupStep s (.syncSelected id t)).openedAt = t := by
  simp [popupStep, h]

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

theorem popupVisible_iff (s : PopupState) (now : Nat) :
    popupVisible s now ↔ s.popupOpen = true ∧ now - s.openedAt < popupFadeMs := by
  constructor
  · intro hv
    refine ⟨hv.1, ?_⟩
    by_cases hlt : now - s.openedAt < popupFadeMs
    · exact hlt
    · have hzero : autoAlpha (now - s.openedAt) = 0 :=
        autoAlpha_zero_after_fade _ (by omega)
      have hpos := hv.2
      rw [hzero] at hpos
      omega
  · intro h
    exact ⟨h.1, autoAlpha_positive_before_fade _ h.2⟩

theorem reopened_popup_is_full_at_click (s : PopupState) (id t : Nat)
    (hs : s.selected ≠ some id) (edge : Nat) (he : 120 ≤ edge) :
    combinedAlpha edge (t - (popupStep s (.clickCar id t)).openedAt) = 80 := by
  have hc : ¬ (s.selected = some id ∧ s.popupOpen = true) := fun h' => hs h'.1
  simp [popupStep, hc, combinedAlpha_full_at_open edge he]

theorem click_other_resets_timer (s : PopupState) (id t now : Nat)
    (h : s.selected ≠ some id) (hnow : now - t < popupFadeMs) :
    popupVisible (popupStep s (.clickCar id t)) now := by
  have hopen := click_other_opens s id t h
  refine (popupVisible_iff _ _).2 ⟨hopen.2.1, ?_⟩
  rw [hopen.2.2]
  exact hnow

theorem click_selected_open_hides_popup (s : PopupState) (id now : Nat)
    (hs : s.selected = some id) (ho : s.popupOpen = true) :
    ¬ popupVisible (popupStep s (.clickCar id now)) now := by
  have hclose := click_selected_open_closes s id now hs ho
  exact closed_popup_not_visible _ _ hclose.1

end Foodienod
