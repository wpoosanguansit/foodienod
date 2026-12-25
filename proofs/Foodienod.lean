/-!
# Foodienod core logic proofs

This file is a small Lean 4 model of the pure rules in `src/logic.js`.
It proves structural properties that do not depend on the browser:

* a matching selection has at least 2 picks and every pick is used by the dish;
* sanitized stored ids come from the stored list and the allow-list, and
  sanitizing never grows a list;
* clamped text never exceeds its limit;
* toggling an id grows a list by at most one item;
* search only returns items accepted by its filter.

The exact JavaScript string and DOM behaviour is checked by `tests/logic.test.js`
and the browser smoke run. All assumptions are listed in `doc/assumptions.md`.
-/

namespace Foodienod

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

/-- Model of `sanitizeIds`: keep stored ids that appear in the allow-list. -/
def sanitize {α : Type} [DecidableEq α] (allowed xs : List α) : List α :=
  xs.filter (fun x => decide (x ∈ allowed))

theorem sanitize_members_are_original_and_allowed {α : Type} [DecidableEq α]
    (allowed xs : List α) :
    ∀ x ∈ sanitize allowed xs, x ∈ xs ∧ x ∈ allowed := by
  intro x hx
  simp only [sanitize, List.mem_filter] at hx
  exact ⟨hx.1, of_decide_eq_true hx.2⟩

theorem sanitize_does_not_grow {α : Type} [DecidableEq α]
    (allowed xs : List α) : (sanitize allowed xs).length ≤ xs.length := by
  exact List.length_filter_le (fun x => decide (x ∈ allowed)) xs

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

/-- Model of `searchDishes`: a filter with a relevance predicate. -/
def search {α : Type} (keep : α → Bool) (xs : List α) : List α :=
  xs.filter keep

theorem search_results_satisfy_filter {α : Type} (keep : α → Bool) (xs : List α) :
    ∀ x ∈ search keep xs, keep x = true := by
  intro x hx
  simp only [search, List.mem_filter] at hx
  exact hx.2

end Foodienod
