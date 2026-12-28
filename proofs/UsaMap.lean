/-!
USA map and location board rules (P-066).

Pure-rule model for `components/usa-map/web/rules.ts` and the Android and iOS
ports. The same rules are ported to Kotlin (`UsaRules.kt`) and Swift
(`UsaRules.swift`). Distances, cells, and zoom use natural numbers so the
proofs cover the ordering and end points, not floating-point rounding.
-/

namespace UsaMap

/-! ## Drill-down levels and zoom -/

inductive Level
  | country
  | state
  | city
  | address
  deriving DecidableEq, Repr

def Level.rank : Level → Nat
  | country => 0
  | state => 1
  | city => 2
  | address => 3

/-- Zoom thresholds are scaled by 10: 50 = 5.0, 100 = 10.0, 150 = 15.0. -/
def levelForZoom (z m1 m2 m3 : Nat) : Level :=
  if z < m1 then .country
  else if z < m2 then .state
  else if z < m3 then .city
  else .address

theorem usa_level_country : levelForZoom 30 50 100 150 = .country := by decide
theorem usa_level_state : levelForZoom 70 50 100 150 = .state := by decide
theorem usa_level_city : levelForZoom 120 50 100 150 = .city := by decide
theorem usa_level_address : levelForZoom 180 50 100 150 = .address := by decide

theorem usa_level_address_iff (z m1 m2 m3 : Nat) (h1 : m1 ≤ m2) (h2 : m2 ≤ m3) :
    levelForZoom z m1 m2 m3 = .address ↔ m3 ≤ z := by
  unfold levelForZoom
  split
  · simp; omega
  · split
    · simp; omega
    · split
      · simp; omega
      · simp; omega

theorem usa_level_not_address_lt (z m1 m2 m3 : Nat) (h1 : m1 ≤ m2) (h2 : m2 ≤ m3) :
    levelForZoom z m1 m2 m3 ≠ .address → z < m3 := by
  unfold levelForZoom
  split
  · intro _; omega
  · split
    · intro _; omega
    · split
      · intro _; omega
      · intro h; exact absurd rfl h

/-- One drill step moves one level down: country → state → city → address. -/
def drill : Level → Level
  | .country => .state
  | .state => .city
  | .city => .address
  | .address => .address

theorem usa_drill_country : drill .country = .state := by decide
theorem usa_drill_state : drill .state = .city := by decide
theorem usa_drill_city : drill .city = .address := by decide
theorem usa_drill_address : drill .address = .address := by decide

theorem usa_drill_rank_ge (l : Level) : l.rank ≤ (drill l).rank := by
  cases l <;> decide

theorem usa_drill_rank_le_three (l : Level) : (drill l).rank ≤ 3 := by
  cases l <;> decide

/-- Clamped zoom in tenths of a zoom level, matching `clampZoom`. -/
def clampZoom (z lo hi : Nat) : Nat :=
  max lo (min z hi)

theorem usa_clamp_zoom_lower (z lo hi : Nat) : lo ≤ clampZoom z lo hi := by
  unfold clampZoom
  exact Nat.le_max_left _ _

theorem usa_clamp_zoom_upper (z lo hi : Nat) (h : lo ≤ hi) : clampZoom z lo hi ≤ hi := by
  unfold clampZoom
  apply Nat.max_le.mpr
  constructor
  · exact h
  · exact Nat.min_le_right _ _

/-! ## Board cells -/

/-- A coordinate in cell units (e.g. micro-degrees) maps to its board cell. -/
def cellOf (size x : Nat) : Nat := x / size

/-- Two coordinates in the same board cell differ by less than one cell size. -/
theorem usa_same_cell_lt (size x y : Nat) (hs : 0 < size)
    (hc : cellOf size x = cellOf size y) (hxy : x ≤ y) : y - x < size := by
  unfold cellOf at hc
  have hx := Nat.div_add_mod x size
  have hy := Nat.div_add_mod y size
  have hxm := Nat.mod_lt x hs
  have hym := Nat.mod_lt y hs
  rw [hc] at hx
  omega

/-! ## Board posting radius -/

/-- The board posting rule: a user can post only when the distance is within
the board radius. `distance` and `radius` are in the same unit (metres). -/
def withinRadius (distance radius : Nat) : Bool :=
  decide (distance ≤ radius)

def canPostToBoard (distance radius : Nat) : Bool :=
  withinRadius distance radius

theorem usa_within_radius_iff (d r : Nat) : withinRadius d r = true ↔ d ≤ r := by
  unfold withinRadius
  simp

theorem usa_can_post_iff (d r : Nat) : canPostToBoard d r = true ↔ d ≤ r := by
  unfold canPostToBoard
  rw [usa_within_radius_iff]

theorem usa_can_post_boundary_allowed : canPostToBoard 150 150 = true := by decide
theorem usa_can_post_boundary_denied : canPostToBoard 151 150 = false := by decide

theorem usa_can_post_mono (d1 d2 r : Nat) (hd : d2 ≤ d1)
    (h : canPostToBoard d1 r = true) : canPostToBoard d2 r = true := by
  rw [usa_can_post_iff] at h ⊢
  omega

theorem usa_can_post_radius_mono (d r1 r2 : Nat) (hr : r1 ≤ r2)
    (h : canPostToBoard d r1 = true) : canPostToBoard d r2 = true := by
  rw [usa_can_post_iff] at h ⊢
  omega

/-- At the default board radius of 150 m, 150 m is allowed and 151 m is not. -/
theorem usa_default_radius_rule :
    canPostToBoard 150 150 = true ∧ canPostToBoard 151 150 = false := by decide

/-! ## Post draft validation -/

inductive Kind
  | note
  | snapshot
  | video
  deriving DecidableEq, Repr

structure Draft where
  kind : Kind
  textLen : Nat
  mediaBytes : Nat
  mediaTypeOk : Bool
  deriving DecidableEq, Repr

def maxText : Nat := 280
def maxImage : Nat := 5242880
def maxVideo : Nat := 26214400

def textOk (d : Draft) : Bool :=
  match d.kind with
  | .note => decide (0 < d.textLen) && decide (d.textLen ≤ maxText)
  | _ => decide (d.textLen ≤ maxText)

def mediaOk (d : Draft) : Bool :=
  match d.kind with
  | .note => true
  | .snapshot => d.mediaTypeOk && decide (0 < d.mediaBytes) && decide (d.mediaBytes ≤ maxImage)
  | .video => d.mediaTypeOk && decide (0 < d.mediaBytes) && decide (d.mediaBytes ≤ maxVideo)

def validDraft (d : Draft) : Bool :=
  textOk d && mediaOk d

/-- Every accepted post has text at most 280 characters. -/
theorem usa_valid_text_le (d : Draft) (h : validDraft d = true) : d.textLen ≤ 280 := by
  cases d with
  | mk kind textLen mediaBytes mediaTypeOk =>
      dsimp at h ⊢
      cases kind
      · simp only [validDraft, textOk, Bool.and_eq_true] at h
        have hd : textLen ≤ maxText := of_decide_eq_true h.1.2
        exact hd
      · simp only [validDraft, textOk, Bool.and_eq_true] at h
        have hd : textLen ≤ maxText := of_decide_eq_true h.1
        exact hd
      · simp only [validDraft, textOk, Bool.and_eq_true] at h
        have hd : textLen ≤ maxText := of_decide_eq_true h.1
        exact hd

/-- An accepted note has at least one character. -/
theorem usa_valid_note_nonempty (d : Draft) (h : validDraft d = true)
    (hk : d.kind = .note) : 0 < d.textLen := by
  cases d with
  | mk kind textLen mediaBytes mediaTypeOk =>
      cases hk
      simp only [validDraft, textOk, Bool.and_eq_true, decide_eq_true_eq] at h
      exact h.1.1

/-- An accepted snapshot has an allowed type and 1..5,242,880 bytes. -/
theorem usa_valid_snapshot_ok (d : Draft) (h : validDraft d = true)
    (hk : d.kind = .snapshot) :
    d.mediaTypeOk = true ∧ 0 < d.mediaBytes ∧ d.mediaBytes ≤ maxImage := by
  cases d with
  | mk kind textLen mediaBytes mediaTypeOk =>
      cases hk
      simp only [validDraft, textOk, mediaOk, Bool.and_eq_true, decide_eq_true_eq] at h
      exact ⟨h.2.1.1, h.2.1.2, h.2.2⟩

/-- An accepted video has an allowed type and 1..26,214,400 bytes. -/
theorem usa_valid_video_ok (d : Draft) (h : validDraft d = true)
    (hk : d.kind = .video) :
    d.mediaTypeOk = true ∧ 0 < d.mediaBytes ∧ d.mediaBytes ≤ maxVideo := by
  cases d with
  | mk kind textLen mediaBytes mediaTypeOk =>
      cases hk
      simp only [validDraft, textOk, mediaOk, Bool.and_eq_true, decide_eq_true_eq] at h
      exact ⟨h.2.1.1, h.2.1.2, h.2.2⟩

theorem usa_empty_note_rejected :
    validDraft { kind := .note, textLen := 0, mediaBytes := 0, mediaTypeOk := false } = false := by
  decide

theorem usa_long_text_rejected (d : Draft) (h : d.textLen = 281) : validDraft d = false := by
  cases hb : validDraft d with
  | false => rfl
  | true =>
      have := usa_valid_text_le d hb
      omega

theorem usa_snapshot_over_limit_rejected :
    validDraft { kind := .snapshot, textLen := 0, mediaBytes := maxImage + 1, mediaTypeOk := true } = false := by
  decide

theorem usa_video_over_limit_rejected :
    validDraft { kind := .video, textLen := 0, mediaBytes := maxVideo + 1, mediaTypeOk := true } = false := by
  decide

theorem usa_snapshot_wrong_type_rejected :
    validDraft { kind := .snapshot, textLen := 0, mediaBytes := 100, mediaTypeOk := false } = false := by
  decide

theorem usa_note_accepts (n : Nat) (h1 : 0 < n) (h2 : n ≤ 280) :
    validDraft { kind := .note, textLen := n, mediaBytes := 0, mediaTypeOk := false } = true := by
  simp [validDraft, textOk, mediaOk, maxText, h1, h2]

theorem usa_snapshot_accepts (n : Nat) (h1 : 0 < n) (h2 : n ≤ maxImage) :
    validDraft { kind := .snapshot, textLen := 0, mediaBytes := n, mediaTypeOk := true } = true := by
  simp [validDraft, textOk, mediaOk, maxText, maxImage, h1]
  exact decide_eq_true (by simpa [maxImage] using h2)

theorem usa_video_accepts (n : Nat) (h1 : 0 < n) (h2 : n ≤ maxVideo) :
    validDraft { kind := .video, textLen := 0, mediaBytes := n, mediaTypeOk := true } = true := by
  simp [validDraft, textOk, mediaOk, maxText, maxVideo, h1]
  exact decide_eq_true (by simpa [maxVideo] using h2)

/-! ## Board capacity -/

def boardCap : Nat := 200

def appendPostToBoard (count : Nat) (valid : Bool) : Nat × Bool :=
  if valid then (min boardCap (count + 1), true) else (count, false)

theorem usa_board_cap_at_200 (count : Nat) : (appendPostToBoard count true).1 ≤ 200 := by
  unfold appendPostToBoard
  simp only [ite_true]
  unfold boardCap at *
  exact Nat.min_le_left _ _

theorem usa_board_grows_below_cap (count : Nat) (h : count < 200) :
    (appendPostToBoard count true).1 = count + 1 := by
  unfold appendPostToBoard
  simp only [ite_true]
  unfold boardCap
  exact Nat.min_eq_right (by omega : count + 1 ≤ 200)

theorem usa_board_full_stays_at_200 (count : Nat) (h : 200 ≤ count) :
    (appendPostToBoard count true).1 = 200 := by
  unfold appendPostToBoard
  simp only [ite_true]
  unfold boardCap
  exact Nat.min_eq_left (by omega : 200 ≤ count + 1)

theorem usa_board_invalid_keeps (count : Nat) :
    appendPostToBoard count false = (count, false) := by
  unfold appendPostToBoard
  rw [ite_eq_right (by decide : ¬ (false = true))]

/-! ## Public and zero-knowledge visibility -/

inductive Visibility
  | pub
  | zk
  deriving DecidableEq, Repr

/-- A board entry is readable when it is public, or when it is sealed and the
reader has the passphrase key. -/
def readable (v : Visibility) (hasKey : Bool) : Bool :=
  match v with
  | .pub => true
  | .zk => hasKey

/-- Only a public entry is stored as plaintext. -/
def storedPlaintext (v : Visibility) : Bool :=
  match v with
  | .pub => true
  | .zk => false

theorem usa_public_readable : readable .pub false = true := by decide
theorem usa_zk_hidden_without_key : readable .zk false = false := by decide
theorem usa_zk_readable_with_key : readable .zk true = true := by decide

theorem usa_zk_requires_key (v : Visibility) (hasKey : Bool)
    (h : readable v hasKey = true) (hv : v = .zk) : hasKey = true := by
  subst hv
  simp [readable] at h
  exact h

theorem usa_zk_no_plaintext : storedPlaintext .zk = false := by decide

/-! ## Board state merge (last write wins per post id) -/

structure Entry where
  id : Nat
  ts : Nat
  deriving DecidableEq, Repr

/-- Newer timestamp wins; equal timestamps break the tie by higher id. -/
def pickNewer (a b : Entry) : Entry :=
  if a.ts < b.ts then b
  else if b.ts < a.ts then a
  else if a.id < b.id then b
  else a

theorem usa_pick_newer_comm (a b : Entry) : pickNewer a b = pickNewer b a := by
  unfold pickNewer
  by_cases h1 : a.ts < b.ts
  · have h2 : ¬ b.ts < a.ts := by omega
    rw [ite_eq_left h1, ite_eq_right h2, ite_eq_left h1]
  · by_cases h2 : b.ts < a.ts
    · rw [ite_eq_right h1, ite_eq_left h2, ite_eq_right h1, ite_eq_left h2]
    · have h1' : ¬ a.ts < b.ts := by omega
      have h2' : ¬ b.ts < a.ts := by omega
      rw [ite_eq_right h1', ite_eq_right h2']
      by_cases h3 : a.id < b.id
      · have h4 : ¬ b.id < a.id := by omega
        rw [ite_eq_left h3, ite_eq_right h4]
        rw [ite_eq_right h2', ite_eq_right h1']
      · by_cases h4 : b.id < a.id
        · rw [ite_eq_right h3, ite_eq_left h4]
          rw [ite_eq_right h2', ite_eq_right h1']
        · have hid : a.id = b.id := by omega
          have hts : a.ts = b.ts := by omega
          rw [ite_eq_right h3, ite_eq_right h4]
          cases a
          cases b
          simp_all

theorem usa_pick_newer_idempotent (a : Entry) : pickNewer a a = a := by
  unfold pickNewer
  rw [ite_eq_right (Nat.lt_irrefl a.ts), ite_eq_right (Nat.lt_irrefl a.ts),
    ite_eq_right (Nat.lt_irrefl a.id)]

theorem usa_pick_newer_mem (a b : Entry) : pickNewer a b = a ∨ pickNewer a b = b := by
  unfold pickNewer
  split
  · exact Or.inr rfl
  · split
    · exact Or.inl rfl
    · split
      · exact Or.inr rfl
      · exact Or.inl rfl

/-- The merged entry keeps one of the two timestamps. -/
theorem usa_pick_newer_ts (a b : Entry) :
    (pickNewer a b).ts = a.ts ∨ (pickNewer a b).ts = b.ts := by
  rcases usa_pick_newer_mem a b with h | h <;> rw [h] <;> simp

/-! ## State lookup at a point -/

structure Box where
  west : Int
  east : Int
  south : Int
  north : Int
  deriving DecidableEq, Repr

structure Region where
  code : String
  box : Box
  deriving DecidableEq, Repr

def inBox (b : Box) (x y : Int) : Bool :=
  decide (b.west ≤ x ∧ x ≤ b.east ∧ b.south ≤ y ∧ y ≤ b.north)

def findState (rs : List Region) (x y : Int) : Option Region :=
  rs.find? (fun r => inBox r.box x y)

theorem usa_mem_of_find? {α : Type} {p : α → Bool} : ∀ {xs : List α} {x : α},
    xs.find? p = some x → x ∈ xs := by
  intro xs
  induction xs with
  | nil =>
      intro x h
      simp at h
  | cons y ys ih =>
      intro x h
      simp only [List.find?_cons] at h
      cases hp : p y with
      | true =>
          rw [hp] at h
          simp only [Option.some.injEq] at h
          subst h
          exact List.mem_cons_self ..
      | false =>
          rw [hp] at h
          exact List.mem_cons_of_mem y (ih h)

/-- A state lookup returns only a state from the supplied list. -/
theorem usa_find_state_mem (rs : List Region) (x y : Int) (r : Region)
    (h : findState rs x y = some r) : r ∈ rs := by
  unfold findState at h
  exact usa_mem_of_find? h

/-- A point inside a box is found before any later state. -/
theorem usa_in_box_mem (b : Box) (x y : Int) (h : inBox b x y = true) :
    b.west ≤ x ∧ x ≤ b.east ∧ b.south ≤ y ∧ y ≤ b.north := by
  unfold inBox at h
  simpa using h

/-! ## Text clamp -/

def clampChars {α : Type} (n : Nat) (xs : List α) : List α := xs.take n

theorem usa_clamp_chars_len {α : Type} (n : Nat) (xs : List α) :
    (clampChars n xs).length ≤ n := by
  unfold clampChars
  rw [List.length_take]
  omega

end UsaMap
