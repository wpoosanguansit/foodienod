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

It also models the car popup toggle and fade rules shared by the web, Android,
and iOS maps: a click on another car opens its popup, a second click on the
selected car closes it and keeps the selection, a click after the fade reopens
it, and the popup hides when the 5-second auto fade ends.

The exact JavaScript string, timer, and DOM behaviour is checked by
`tests/logic.test.js`, `tests/map-web.test.ts`, and the browser run. All
assumptions are listed in `doc/assumptions.md`.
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

theorem edgeAlpha_le_max (edge : Nat) : edgeAlpha edge ≤ 80 := by
  unfold edgeAlpha
  split
  · omega
  · exact Nat.min_le_left _ _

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
  simp [autoAlpha_zero_after_fade elapsed h]

theorem combinedAlpha_full_at_open (edge : Nat) (h : 120 ≤ edge) :
    combinedAlpha edge 0 = 80 := by
  have h1 : ¬ edge ≤ 40 := by omega
  have h2 : min 80 (edge - 40) = 80 := by
    apply Nat.min_eq_left
    omega
  unfold combinedAlpha edgeAlpha autoAlpha popupFadeMs
  simp [h1, h2]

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

theorem reopened_popup_is_full_at_click (s : PopupState) (id t : Nat)
    (hs : s.selected ≠ some id) (edge : Nat) (he : 120 ≤ edge) :
    combinedAlpha edge (t - (popupStep s (.clickCar id t)).openedAt) = 80 := by
  have hc : ¬ (s.selected = some id ∧ s.popupOpen = true) := fun h' => hs h'.1
  simp [popupStep, hc, combinedAlpha_full_at_open edge he]

end Foodienod
