# User Pictures, Recipes, and Procedures — Database Submission Spec

- **Status:** Specification only. Nothing in this document is implemented yet. The current prototype keeps submissions in `localStorage` and accepts text only (assumptions A-011, A-013, A-036). This file is the build-ready spec for the server phase.
- **Source prompt:** P-024 — “provide the specs for the way user can provide pictures and receipe and procedure to add to the database”.
- **Related:** requirements R16 (users provide recipes, ingredients, country, origin, story) and R36 (this spec); decisions D-012 (current local form), D-024 (proposed storage stack); tasks REC-01 to REC-04 in `doc/board-tasks.csv`.

## 1. Goal

Define how a signed-in user adds a recipe to the Foodienod database:

1. **Pictures** — a cover photo, optional step photos, and an optional gallery.
2. **Recipe** — name, country, origin, story, chef/author credit, time, difficulty, servings, tags.
3. **Procedure** — an ordered list of ingredient lines and numbered steps, each step optionally linked to a photo.
4. **Database** — the tables, upload pipeline, API, validation, moderation, and publishing rules that turn a draft into a public recipe that joins the graph, search, and feed.

The same spec covers chef test dishes and restaurant staff recipes; only the author role and credit fields differ.

## 2. Proposed stack (not chosen yet)

The spec is storage-agnostic but assumes this shape, which matches the P-011 backlog (PLT-01):

| Layer | Proposal | Why |
| --- | --- | --- |
| Database | Managed PostgreSQL 15+ | Relational integrity for recipe → ingredients/steps/images; full-text search; transactional submit. |
| Image storage | S3-compatible object storage with a CDN in front | Presigned uploads keep large files off the API; CDN serves resized variants. |
| Image processing | Worker or serverless job (Sharp/libvips) on upload | Strip EXIF, auto-orient, resize, convert, scan, then mark ready. |
| API | Small HTTP API (REST/JSON) with session or token auth | Works for the PWA today and native apps later. |
| Auth | Email magic link or OAuth, plus role (`foodie`, `chef`, `restaurant`, `editor`, `admin`) | Moderation and author credit depend on real identities. |

Render (managed web service + managed Postgres) is one candidate host if the team wants one vendor for API, database, and background jobs; object storage + CDN (for example S3/CloudFront, Cloudflare R2, or Supabase Storage) is the second piece. No provider is integrated.

## 3. Data model

All ids are UUID v4. All timestamps are `timestamptz` in UTC. Text is UTF-8.

### 3.1 `users`

| Column | Type | Rules |
| --- | --- | --- |
| `id` | uuid | Primary key |
| `handle` | citext | Unique, 3–24 chars, `[a-z0-9_]` |
| `display_name` | text | 1–60 chars |
| `email` | citext | Unique, verified before first publish |
| `role` | enum | `foodie`, `chef`, `restaurant`, `editor`, `admin` (default `foodie`) |
| `home_area` | text | Optional, for local offers later |
| `chef_verified_at` / `restaurant_verified_at` | timestamptz | Nullable; set by an editor |
| `created_at`, `updated_at` | timestamptz | Not null |

### 3.2 `recipes`

| Column | Type | Rules |
| --- | --- | --- |
| `id` | uuid | Primary key |
| `slug` | text | Unique, generated from title, `-2`, `-3` on collision |
| `title` | text | Required to submit; 3–80 chars, trimmed, no control chars |
| `summary` | text | Required to submit; 20–280 chars |
| `story` | text | Required to submit; 20–1500 chars (origin and personal story) |
| `country` | text | Required to submit; 2–60 chars |
| `origin` | text | Optional region/city; 2–80 chars |
| `cuisine` | text | Optional; defaults to `country` (matches current prototype) |
| `meal` | text | Optional; e.g. “Dinner”, defaults to “Community” |
| `difficulty` | enum | `easy`, `medium`, `hard`; default `easy` |
| `prep_minutes` | int | 0–1440; default 15 |
| `cook_minutes` | int | 0–1440; default 10 |
| `servings` | int | 1–50; default 2 |
| `tags` | text[] | Up to 8, each 1–24 chars, lowercased, deduplicated |
| `author_id` | uuid | FK `users(id)`; not null |
| `status` | enum | `draft`, `submitted`, `in_review`, `changes_requested`, `published`, `rejected`, `archived`; default `draft` |
| `revision_no` | int | Starts at 1; +1 on every published edit |
| `license` | enum | `all-rights-reserved`, `cc-by`, `cc-by-sa`; default `cc-by` (author keeps credit) |
| `rights_confirmed_at` | timestamptz | Set when the author ticks “I own or have permission to share this recipe and these photos” |
| `published_at`, `created_at`, `updated_at` | timestamptz | `published_at` set on first publish |
| `search_tsv` | tsvector | Generated from title, summary, story, country, origin, tags, ingredient names |
| `source` | enum | `seed`, `user`, `chef`, `restaurant`; default `user` |

Checks: `char_length(title) BETWEEN 3 AND 80`; `prep_minutes + cook_minutes <= 2880`; `servings BETWEEN 1 AND 50`.

### 3.3 `ingredient_catalog`

| Column | Type | Rules |
| --- | --- | --- |
| `id` | uuid | Primary key |
| `key` | text | Unique, normalized (same rules as `normalizeIngredient` in `src/logic.js`) |
| `name` | text | Display name |
| `aliases` | text[] | Optional |
| `emoji` | text | Optional |
| `category` | text | Optional |
| `created_by` | uuid | Nullable FK `users(id)` |

Publishing a recipe links each ingredient line to a catalog row by normalized `key`. If no row exists, the API creates one in `pending` state only after an editor approves it (or auto-creates when the new key appears in at least 3 published recipes), so misspellings do not pollute the graph.

### 3.4 `recipe_ingredients`

| Column | Type | Rules |
| --- | --- | --- |
| `id` | uuid | Primary key |
| `recipe_id` | uuid | FK `recipes(id)` on delete cascade |
| `position` | int | 1-based, unique per recipe |
| `raw_text` | text | Required; 2–80 chars, e.g. “200 g sweet corn, kernels cut off” |
| `name` | text | Parsed or typed ingredient name; 1–60 chars |
| `quantity` | numeric | Optional, > 0 |
| `unit` | text | Optional, from a unit allow-list (`g`, `kg`, `ml`, `l`, `tsp`, `tbsp`, `cup`, `piece`, `clove`, `slice`, `pinch`, `to taste`) |
| `amount_text` | text | Display override, e.g. “a few leaves” |
| `ingredient_id` | uuid | Nullable FK `ingredient_catalog(id)` |
| `optional` | boolean | Default false |
| `group_label` | text | Optional, e.g. “For the sauce” |

Limits: 2–30 ingredient lines per recipe; at least 2 non-optional lines are required to submit.

### 3.5 `recipe_steps`

| Column | Type | Rules |
| --- | --- | --- |
| `id` | uuid | Primary key |
| `recipe_id` | uuid | FK `recipes(id)` on delete cascade |
| `position` | int | 1-based, unique per recipe |
| `instruction` | text | Required; 10–600 chars |
| `timer_seconds` | int | Optional; 0–86400 |
| `image_id` | uuid | Nullable FK `recipe_images(id)` on delete set null |

Limits: 3–30 steps per recipe.

### 3.6 `recipe_images`

| Column | Type | Rules |
| --- | --- | --- |
| `id` | uuid | Primary key |
| `recipe_id` | uuid | FK `recipes(id)` on delete cascade |
| `uploader_id` | uuid | FK `users(id)`; must equal the author or an editor |
| `role` | enum | `cover`, `step`, `gallery` |
| `step_id` | uuid | Nullable FK `recipe_steps(id)` on delete set null; required when `role = step` |
| `storage_key` | text | Unique; final key never reused |
| `content_type` | text | `image/jpeg` or `image/webp` after processing |
| `width`, `height` | int | Original pixel size after auto-orient |
| `bytes` | int | Final stored size of the largest variant |
| `sha256` | bytea | Unique per recipe; blocks duplicate uploads |
| `alt_text` | text | Required before publish; 3–160 chars |
| `caption` | text | Optional; 0–120 chars |
| `credit` | text | Optional; default is the author’s display name |
| `sort_order` | int | 0-based within role |
| `status` | enum | `uploading`, `processing`, `pending_review`, `approved`, `rejected`; default `uploading` |
| `reject_reason` | text | Optional; shown to the author |
| `created_at`, `approved_at` | timestamptz | |

Constraints: one `cover` per recipe (partial unique index `(recipe_id) WHERE role = 'cover'`); max 8 images per recipe (1 cover + up to 5 step + up to 4 gallery, with step photos counting toward the 8). A step can have at most one image.

### 3.7 `recipe_revisions` and `moderation_events`

- `recipe_revisions`: `id`, `recipe_id`, `revision_no`, `snapshot jsonb` (recipe row + ingredients + steps + image ids/alt text), `editor_id`, `reason`, `created_at`. One snapshot on each submit and each published edit; published revisions are immutable.
- `moderation_events`: `id`, `recipe_id`, `image_id` (nullable), `actor_id`, `action` (`submitted`, `approved`, `changes_requested`, `rejected`, `hidden`, `restored`), `reason`, `created_at`. Every status change writes one row in the same transaction.

## 4. Image rules

### 4.1 Accepted input

| Rule | Value |
| --- | --- |
| Accepted MIME types | `image/jpeg`, `image/png`, `image/webp`, `image/heic`, `image/heif` (HEIC/HEIF converted server-side) |
| Rejected | SVG, GIF, TIFF, BMP, PDF, video, anything else → HTTP 415 with message “Use a JPEG, PNG, WebP, or HEIC photo.” |
| Max raw file size | 10 MB per image |
| Min dimensions | 800 × 600 px (either orientation) |
| Max dimensions | 8000 × 8000 px |
| Aspect ratio | Between 1:2 and 2:1; 4:3 or 3:2 recommended for the cover |
| Photos per recipe | Up to 8 (see 3.6) |
| Per-user rate limit | 20 uploads per hour, 5 per minute |

Client-side checks before upload: type, size, and dimensions. Server re-checks everything and is the source of truth.

### 4.2 Processing pipeline

Every stored image goes through these steps in order; failure at any step sets status `rejected` with a reason:

1. **Receive** into a quarantine key `uploads/<user_id>/<uuid>/original` through a presigned POST (expires in 10 minutes; max 10 MB; content-type locked to the accepted list).
2. **Verify** magic bytes match the declared type; decode; reject corrupt files.
3. **Strip metadata** — remove EXIF, XMP, IPTC, and GPS data; auto-orient by EXIF before stripping (privacy: no location leaks; camera serial numbers removed).
4. **Scan** for malware and known-bad signatures; reject on hit.
5. **Generate variants** (all WebP, quality 82; JPEG fallback for older clients):
   - `thumb` 320 px wide (feed cards, graph)
   - `card` 640 px wide (grid cards)
   - `large` 1280 px wide (recipe dialog)
   - `detail` up to 2048 px wide / 5 MB (lightbox)
   - No upscaling; never enlarge past the original.
6. **Record** final `width`, `height`, `bytes`, `sha256`; delete the quarantine object; write the final row with status `pending_review`.
7. **Moderate** (section 7). Approved images move to `public` access; rejected images are deleted after 30 days or immediately on author request.

Public URL shape: `https://cdn.<host>/recipes/<recipe_id>/<image_id>/<variant>.<ext>`. Original files are never served publicly.

### 4.3 Author-facing rules

- At least **1 cover photo** is required to publish; drafts may have none.
- **Alt text** is required for each image before submit (suggested placeholder: “<title> — <role>”, editable; must describe the photo, not “image of food”).
- The author must confirm: “I took this photo or have permission to share it, and any people in it agree to it being shown.” Stored in `rights_confirmed_at`.
- Step photos are optional; each step can have one. A step with a photo shows a small badge in the dialog.
- Photos with visible brand logos, menus, or other people’s faces may be rejected by moderation.
- Uploads from phones use `<input type="file" accept="image/*" capture="environment">` so the camera opens directly.

## 5. Form and procedure specs (user side)

The “Share a recipe” dialog becomes a 3-step wizard (the current single dialog is the text-only version, D-012):

**Step 1 — The dish.** Title, summary, country, origin (optional), story, author credit (default: display name; chefs can select their verified kitchen), tags (optional), meal, difficulty, prep and cook minutes, servings.

**Step 2 — Ingredients and procedure.**
- Ingredient lines: add rows, reorder, or paste multiple lines (one per line). A parser fills `name`, `quantity`, `unit` from `raw_text`; the author can correct them. Group labels are optional (“For the sauce”). Minimum 2, maximum 30.
- Steps: numbered list, add/reorder/delete. Each step has a text box (10–600 chars), an optional timer, and an optional “Add photo” button. Minimum 3, maximum 30.
- A step photo must finish uploading before submit; a failed upload shows “Retry” and does not block the text.

**Step 3 — Photos and review.**
- Cover photo picker (drag-and-drop on desktop, camera or library on phone), then optional step photos and gallery photos.
- Each image shows a preview, alt-text input, caption (optional), and a “Replace” and “Remove” button.
- A preview renders the recipe exactly as the public dialog will look.
- A checklist shows missing items (“Add a cover photo”, “Add 2 more steps”, “Add alt text for the cover”) with links to the field.
- Buttons: “Save draft” (anytime), “Submit for review” (enabled only when the checklist passes), “Delete draft”.

**Editing after publish.** Published recipes can be edited by the author. Text/ingredient/step edits create a new revision and go back to `in_review` before replacing the public version. Image changes always go through moderation. The public version stays live until the edit is approved. A recipe with open reports is locked for edits.

**Autosave and offline.** Drafts save to IndexedDB (text every 2 seconds after typing, images as blobs) and sync to the API when online; `localStorage` stays only for prototype state. On flaky mobile connections, text saves first and images upload in the background with progress and retry.

## 6. API spec

Base path `/v1`. JSON request/response bodies; auth as `Authorization: Bearer <token>` for writes. Error shape: `{ "error": { "code": "VALIDATION", "message": "Add a cover photo to publish.", "field": "cover" } }`.

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `POST` | `/recipes` | Create a draft recipe with title and optional fields | User |
| `PATCH` | `/recipes/{id}` | Update draft or edit a published recipe (new revision) | Author |
| `PUT` | `/recipes/{id}/ingredients` | Replace the ingredient list (ordering included) | Author |
| `PUT` | `/recipes/{id}/steps` | Replace the step list (ordering included) | Author |
| `POST` | `/recipes/{id}/images/upload-url` | Get a presigned upload ticket: body `{ "role": "cover" \| "step" \| "gallery", "step_id": "…?", "content_type": "image/jpeg", "bytes": 2345678 }` | Author |
| `POST` | `/recipes/{id}/images` | Register the uploaded object: body `{ "upload_id": "…", "alt_text": "…", "caption": "…", "credit": "…" }` → 202 with image row `status = processing` | Author |
| `GET` | `/recipes/{id}/images` | Poll upload/processing/moderation status | Author |
| `PATCH` | `/recipes/{id}/images/{image_id}` | Edit alt text, caption, credit, sort order, or set `role` | Author |
| `DELETE` | `/recipes/{id}/images/{image_id}` | Remove an image (draft, or in an edit revision) | Author |
| `POST` | `/recipes/{id}/submit` | Run the publish checklist and move `draft`/`changes_requested` → `submitted` (images → `pending_review`) | Author |
| `POST` | `/recipes/{id}/delete` | Delete a draft or archive a published recipe | Author |
| `GET` | `/recipes/{id}` | Full recipe with approved images, ingredients, steps | Public if `published`; author/editor sees all states |
| `GET` | `/recipes?query=&country=&tag=&page=` | Search published recipes (uses `search_tsv` + ingredient names) | Public |
| `GET` | `/me/recipes` | The author’s drafts and published recipes with their status and rejection reasons | User |
| `GET` | `/moderation/queue?status=pending_review` | Queue of recipes and images awaiting review | Editor |
| `POST` | `/moderation/recipes/{id}/decision` | `{ "action": "approve" \| "changes_requested" \| "reject", "reason": "…" }` | Editor |
| `POST` | `/moderation/images/{id}/decision` | `{ "action": "approve" \| "reject", "reason": "…" }` | Editor |
| `POST` | `/reports` | Report a recipe or image: `{ "target_type": "recipe" \| "image", "target_id": "…", "reason": "…" }` | User |

**Upload ticket response (example):**

```json
{
  "upload_id": "6f1c…",
  "url": "https://storage.example/recipes/…",
  "fields": { "key": "uploads/u_123/6f1c/original", "Content-Type": "image/jpeg", "policy": "…", "x-amz-signature": "…" },
  "expires_at": "2026-12-25T12:10:00Z",
  "max_bytes": 10485760
}
```

**Submit checklist (server-side, mirrors the client):**

1. Title 3–80 chars; summary 20–280; story 20–1500; country 2–60; origin and cuisine if present 2–80.
2. At least 2 non-optional ingredient lines and at least 3 steps, each passing its length rule.
3. Exactly one cover image with status `approved` or `pending_review`; every other included image is not `rejected`; every included image has alt text.
4. `rights_confirmed_at` is set; the author’s email is verified.
5. Author is the owner and the recipe is not locked by an open report.

Failure returns HTTP 422 with a list of failing fields in the same shape the checklist uses, so the UI can show each item inline.

**Status codes:** 400 malformed input; 401 no/invalid session; 403 not the author or not an editor; 404 missing or not visible; 409 slug conflict or edited while locked; 413 image too large; 415 unsupported image type; 422 checklist failure; 429 rate limit exceeded.

## 7. Moderation and publishing lifecycle

```text
draft ──submit──▶ submitted ──editor claims──▶ in_review ──approve──▶ published
                       │                            ├──changes_requested──▶ (author edits) ──▶ submitted
                       └──auto-check fails──▶ changes_requested
                                                    └──reject──▶ rejected ──author edits──▶ submitted
published ──author edit──▶ in_review (public version stays live) ──approve──▶ published (revision +1)
published ──hidden by moderator/report──▶ archived
```

- **Queue order:** oldest first; recipes with a verified chef or restaurant author may be fast-tracked (images still checked).
- **Target turnaround:** 48 hours for recipes; a rejected image shows the reason and the author can replace it.
- **Auto-checks before human review:** checklist, duplicate-image hash, image malware scan, banned-word list in title/summary (warn only), rate limits.
- **Human image check:** no nudity, gore, hate symbols, identifiable minors, private documents, or obvious copyright watermarks. One human reviewer must approve every image and every user recipe before first publish.
- **Reasons shown to the author:** short, concrete, field-linked (“Cover photo is blurry; replace it with a sharper photo taken in daylight”).
- **Audit:** every decision writes a `moderation_events` row; authors can appeal once through support.

## 8. Publishing side effects (graph, search, feed)

On the transition to `published` (single transaction plus a post-commit job):

1. Write a `recipe_revisions` snapshot and increment `revision_no` when it is an edit.
2. Link ingredient lines to `ingredient_catalog` keys (creating pending keys as in 3.3); the public graph endpoint returns published recipes with their linked ingredient keys, so the recipe joins the ingredient graph exactly like seed dishes.
3. Update `search_tsv`.
4. Insert a “New recipe by <author>” feed item and mark the author’s local previous draft as consumed.
5. Emit an event `recipe.published` for the feed, notifications, and future analytics.
6. The recipe dialog gains a photo strip: cover as the header image, step photos beside step numbers, gallery in a lightbox with alt text, and credit line “Photo: <credit>”. Public pages use `large` images with `thumb`/`card` for lists.

## 9. Security and privacy requirements

- Signed, short-lived upload URLs (10 minutes) scoped to one key and one content type; object keys are never derived from user-supplied names.
- No image is publicly readable before approval; quarantine and pending objects use private ACLs.
- EXIF/GPS removed (4.2 step 3); originals deleted after variants are made, or kept private only if the author asks for archival.
- HTML in every text field is escaped on output (the prototype’s `escapeHtml` rule stays); the API stores plain text and never renders HTML.
- Size, count, rate, and time-out limits enforced server-side; request bodies capped at 64 KB for JSON and 10 MB for images.
- Authorisation: only the author edits their draft; only editors call moderation endpoints; restaurant/chef credit changes require a verified account.
- Copyright: rights confirmation checkbox with timestamp (3.2); a takedown contact and a procedure to hide an image/recipe within one business day; repeat-infringer rule on accounts.
- Deletion: deleting a draft removes its objects and rows immediately; deleting an account anonymises published recipes’ author to “Deleted chef” or removes them if the author chooses.
- Backups: daily database snapshot; object storage versioning off (objects are immutable once written); restore drill before launch.
- Personal data in photos (faces, documents, minors) is a moderation rejection reason unless the author has consent; the consent question is shown next to the upload.

## 10. Acceptance criteria for the build

- AC-S1. A signed-in user can create a draft, see it in “My recipes”, reload, and continue editing.
- AC-S2. Cover, step, and gallery images upload with progress, produce `thumb`/`card`/`large`/`detail` variants, and strip EXIF/GPS.
- AC-S3. A 10 MB JPEG and a 12 MB file give 202 and 413 respectively; an SVG gives 415; a corrupt JPEG gives a clear rejected status.
- AC-S4. Submitting with any checklist item missing returns 422 with a field-linked message and the client shows it inline.
- AC-S5. A submitted recipe with approved cover photo appears in search, the graph, and the New feed only after approval; a draft or rejected recipe is not readable publicly (404).
- AC-S6. A user cannot edit or submit another user’s recipe (403); an editor can approve, request changes, or reject with a reason; the author sees the reason.
- AC-S7. Step photos show beside their step numbers in the recipe dialog; gallery opens a lightbox; every image has alt text and a credit line.
- AC-S8. Deleting a draft removes its database rows and stored objects.
- AC-S9. A recipe edited after publish keeps the old version public until the edit is approved, then increments `revision_no`.
- AC-S10. Unit tests cover the checklist, parsing, and slug rules; API tests cover the status codes above; one end-to-end browser run covers draft → upload → submit → approve → graph.

## 11. Migration from the current prototype

- `foodienod:local-recipes:v1` entries map to `recipes` rows (title, country, origin → cuisine/origin, story, author, ingredients, steps); defaults from assumption A-012 stay.
- On the first successful sign-in with a backend, the client offers “Send your local recipes to your account”: each becomes a draft with no images, and the user is prompted to add a cover photo before submitting.
- Local data is not deleted until the server confirms receipt; keys stay versioned so a later sync can retry.

## 12. Open questions (decide before build)

1. Which vendor hosts the API, Postgres, and object storage (PLT-01)?
2. Email magic link or OAuth for sign-in? What is the minimal chef verification step?
3. Is a cover photo required to publish, or only strongly recommended? (This spec requires it.)
4. Who moderates at launch, what is the response time, and is there an appeal path?
5. Should restaurant/chef recipes be fast-tracked (auto-publish after image check) or wait for the same review?
6. Image retention: delete originals always, or keep private originals for authors?
