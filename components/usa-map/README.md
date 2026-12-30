# USA Map and Location Boards (`components/usa-map`)

An interactive map of the USA that starts at the user's current location,
drills from country to state to city to address, shows restaurant pins, and
gives every small map cell a public board for people who are nearby. A user can
post a short note, a snapshot, or a short video only to the board of the cell
they are in. A post is either public or sealed on the device with a passphrase
(zero-knowledge). Board state travels through a Freenet transport adapter.

The same rules and data run on three platforms:

| Platform | Folder | Stack | Tests |
| --- | --- | --- | --- |
| Web | `web/` (+ Foodienod app wiring) | Effect-TS 4.2.2, htmx 2, MapLibre GL JS, OpenFreeMap Bright | `tests/usa-map-web.test.ts` (22), `scripts/usa-map-cdp-check.mjs` (headless Chrome) |
| Android | `mobile/android/` | Kotlin, Arrow-KT 2.0.0, MapLibre Android 11.8.0, Compose, OpenFreeMap Bright | `UsaRulesTest.kt` (15), sample APK |
| iOS | `mobile/ios/` | Swift, Bow 0.8.0, MapLibre Native, SwiftUI, OpenFreeMap Bright | `UsaMapCoreTests.swift` (16), Simulator build |
| Proofs | `../../proofs/UsaMap.lean`, `UsaSeedData.lean` | Lean 4 (51 + 20 = 71 theorems) | `npm run proof` |

---

## 1. What the component does

- **Layout:** the map covers the whole screen. On web the `#usa` section is
  fixed to the viewport with a floating brand/tab bar over the map (the site
  header is covered); Android and iOS use the whole screen. The board panel
  floats over the map: a card on the right on wide screens, a bottom sheet on
  narrow screens, and a collapsible bottom card on Android and iOS.
- **Default view:** the user's current location at zoom 16. If location is
  unavailable or not allowed, the USA overview at zoom 3.2 (center
  -98.5795, 39.8283). Controls: **Use my location**, **+**, **−**, **USA**.
- **Message-board pins:** every board on the map (the six sample boards and
  your current-location board) is a message-board icon pin: a speech bubble
  with three message lines, drawn in teal for sample boards and amber for your
  board. A red badge at the top-right shows the number of recent messages
  (the posts the board keeps, newest first; values above 99 show `99+`, and no
  badge shows at 0). Pins that sit close together at low zoom draw as one dark
  teal cluster circle with the number of boards (`3 boards` text on web; the
  count on Android and iOS); tapping a cluster zooms in until the pins split
  (web uses the MapLibre cluster expansion zoom, Android and iOS add 2 zoom
  levels; cluster radius 56 px, max zoom 13, in the shared rules).
- **Sample boards:** six sample boards (`shared/boards.json`) sit at sample
  restaurants (Tartine Bakery, Katz's Delicatessen, Franklin Barbecue, Lou
  Malnati's Pizzeria, Gjelina, Canlis). Click or tap the message-board pin or
  use "Open the sample board" in the restaurant popup at lower zoom (the
  Sample boards chip section was removed in P-072). The panel then shows that board's
  posts and the steps **How to add a simple post to this board**: move the test
  location to the cell center (browser DevTools Sensors, `adb emu geo fix`, or
  `xcrun simctl location booted set`), press **Use my location**, type a short
  message in the **Leave a message** box, and press **Send**, or open **More
  options** for a snapshot, video, or sealed post. Opening a sample board
  never moves the posting board: only the current-location cell can receive
  posts. The relay seeds the sample posts once, so a post added while standing
  there stays on the same board.
- **Tap a pin to open its board:** clicking or tapping the message-board pin
  opens that board in the panel to read the messages, open sealed posts, and
  add a message. On web the panel is already floating; on Android and iOS it
  expands. Tapping your own board pin returns the panel to the location board.
- **Easy way to leave a message:** the location board panel starts with one
  **Leave a message on this board…** box and a **Send** button. Send posts a
  public note to the current-location board (still checked against the 150 m
  rule). The full composer (snapshot, video, public or zero-knowledge, media
  picker) stays available under **More options**.
- **Drill-down:** country → state → city → address. Zoom thresholds are
  `5 / 10 / 15` (`contract.drill.levelMinZoom`). Tapping a restaurant pin or
  searching a restaurant, city, or street address drills to the address and
  flies there ("Show this address").
- **Restaurant pins:** `shared/places.json` holds 18 sample restaurants and
  cafés (category, address, city, state, lng, lat). Replace it with any place
  list that has the same fields; no code changes are needed.
- **Location board:** one board per cell of `0.0015°`:
  `boardId = "b:" + floor(lng / 0.0015) + ":" + floor(lat / 0.0015)`, with the
  board center at `((x + 0.5) * 0.0015, (y + 0.5) * 0.0015)`. A post is
  allowed only when the user is within **150 m** of the board center and the
  board holds fewer than **200** posts. The board is always the cell of the
  user's reported current location; there is no "post to another board" path.
- **Posts:** note (≤ 280 characters), snapshot (JPEG/PNG/WebP, ≤ 5 MiB), short
  video (MP4/WebM/QuickTime, ≤ 25 MiB). Public posts are plaintext JSON; sealed
  posts are PBKDF2-SHA256 (210,000 iterations) + AES-256-GCM on the device,
  with the media bytes encrypted with the same key.
- **Sharing:** the relay stores board state as a commutative merge (newest
  entry per post id, higher id on a tie) and keeps media bytes on disk. The
  transport is an interface, so a direct Freenet node transport can replace
  the relay.

---

## 2. Shared data and contract

**Map style:** `provider.styleUrl` is OpenFreeMap **Bright**
(`https://tiles.openfreemap.org/styles/bright`), the richest free OpenFreeMap
style (about 119 layers: all road classes, places, POIs, land use, water, and
buildings). MapLibre renders it on web, Android, and iOS. OpenFreeMap also
serves `liberty`, `positron`, `dark`, and `fiord` at
`https://tiles.openfreemap.org/styles/<name>`. To change the look, edit
`styleUrl` in `shared/contract.json`, copy the file to the Android and iOS
resource folders, and rerun `npm run proof`.

Everything platform-specific reads these three files from `shared/`:

| File | Contents |
| --- | --- |
| `contract.json` | Provider URLs, view zooms, drill thresholds, board limits, visibility modes, ZK parameters, Freenet settings |
| `regions.json` | 51 state/DC boxes (code, name, centroid, bounds) and 80 cities |
| `places.json` | 18 restaurant/café pins |
| `boards.json` | 6 sample boards (name, place, cell id and center, 2–3 sample note posts) |

Copies live at `mobile/android/usamap/src/main/assets/usa/`,
`mobile/android/usamap/src/test/resources/usa/`, and
`mobile/ios/Sources/FoodienodUsaMapCore/Resources/`. `scripts/usa-map-pi-check.mjs`
fails if any copy differs from `shared/`. When you change `shared/`, copy the
four files to those folders and rerun `npm run proof` (the generated seed
proofs read `shared/`).

Key contract values:

```json
{
  "board": { "radiusMeters": 150, "cellDegrees": 0.0015, "maxTextLength": 280,
             "maxSnapshotBytes": 5242880, "maxVideoBytes": 26214400, "maxPostsPerBoard": 200 },
  "view": { "fallbackZoom": 3.2, "locationZoom": 16, "minZoom": 2.5, "maxZoom": 19 },
  "drill": { "levelMinZoom": { "country": 2.5, "state": 5, "city": 10, "address": 15 } },
  "zk": { "kdf": "PBKDF2-SHA256", "iterations": 210000, "cipher": "AES-256-GCM",
          "saltBytes": 16, "ivBytes": 12, "keyBits": 256, "envelopeVersion": 1 },
  "freenet": { "contractKey": "", "gatewayUrl": "http://127.0.0.1:7509",
               "commandPath": "/v1/contract/command", "relayPath": "/api/usa/freenet", "stateVersion": 1 }
}
```

---

## 3. Integrating the web component into any project

The web part has three pieces: the pure rules/data (`shared/` + `web/rules.ts`),
the browser modules (`web/zk.ts`, `web/freenet.ts`, `web/geo-runtime.ts`,
`web/map-view.ts`), and a small server side (htmx fragments + relay routes).
You can take all three, or only the browser map with your own relay.

### 3.1 Dependencies

```bash
npm install effect htmx.org maplibre-gl
# build tool: Vite (or any bundler that understands `?url` imports and JSON imports)
```

Peer requirements: a bundler that supports `import workerUrl from
"maplibre-gl/dist/maplibre-gl-worker.mjs?url"` (Vite does; see
`web/map-view.ts`) and JSON imports with `with { type: "json" }` (Node 22+,
Vite). The browser needs WebGL2 for MapLibre; if WebGL2 is missing,
`createUsaMap` throws and the Foodienod wrapper records the message in
`data-usa-error` while the rest of the page keeps working.

### 3.2 Files to copy

```text
components/usa-map/shared/        contract.json, regions.json, places.json, boards.json
components/usa-map/web/           rules.ts, zk.ts, freenet.ts, geo-runtime.ts, map-view.ts
assets/usa-map.css                styles for the full-screen canvas, floating panel, board, composer
```

Server files (if you reuse the Foodienod relay and htmx pattern):

```text
server/usa-store.js               board state merge + media files on disk
server/index.js                   routes /api/usa/freenet/*, /api/usa/media, /htmx/usa-*
server/render.js                  usaSection, usaControlsHtml, usaPostHtml
src/state.js                      createUsaState, applyUsaLocation, applyUsaDrill, resetUsaDrill
src/client/main.js                map init, htmx sync, search, posting, sealed-post opening
```

### 3.3 Mount the map (minimal browser embed)

```html
<link rel="stylesheet" href="/assets/usa-map.css" />
<div class="usa-canvas" id="usa-canvas"></div>

<script type="module">
  import { createUsaMap } from "/components/usa-map/web/map-view.ts";

  const usa = createUsaMap(document.getElementById("usa-canvas"), {
    // Optional: pass a known location to skip the first locate call.
    location: null,
    onLocation(location) {
      // persist or send to your server; location = { lng, lat }
      console.log("location", location);
    },
    onDrill(drill) {
      // { level, stateCode, stateName, city, address }
      console.log("drill", drill);
    },
    onNotice(message) {
      console.log("notice", message);
    },
  });

  // Default view: current location, with the USA fallback.
  usa.locateMe();

  // Other controller methods:
  // usa.showCountry(); usa.showState("CA");
  // usa.flyToAddress({ level: "address", stateCode: "CA", city: "San Francisco",
  //                    address: "600 Guerrero St, San Francisco, CA",
  //                    lng: -122.4241, lat: 37.7614 });
  // usa.setBoard({ boardId: "b:-81613:25183", center: { lng: -122.41875, lat: 37.77525 }, posts: [] });
  // usa.zoomIn(); usa.zoomOut(); usa.userBoard(); usa.destroy();
</script>
```

`createUsaMap` draws the USA overview, 18 place pins, city labels at higher
zoom, the user marker, the current board cell, place popups, and handles
zoom-based drill levels. It is independent of htmx: the options callbacks let
another framework drive the board panel.

### 3.4 htmx board panel and endpoints (Foodienod pattern)

The Foodienod app renders `#usa` (tab **USA map**) with `#usa-controls`
containing the breadcrumb, search, board panel, composer, and a JSON script
tag `#usa-board-data` with `{ boardId, center, posts }`. htmx swaps the whole
`#usa-controls` fragment from these endpoints (all `POST`, form-encoded unless
noted):

| Endpoint | Fields | Result |
| --- | --- | --- |
| `/htmx/usa-location` | `lng`, `lat` | Sets the current-location board; returns controls |
| `/htmx/usa-drill` | `level`, `stateCode`, `city`, `address` | Updates the breadcrumb; returns controls |
| `/htmx/usa-reset` | — | Back to the USA overview; returns controls |
| `/htmx/usa-refresh` | — | Re-reads the board from the relay; returns controls |
| `/htmx/usa-view` | `boardId` (a sample board id, or empty to close) | Opens a sample board in the floating panel with its posts and posting guide; never changes the posting board |
| `/htmx/usa-post` | `kind` (`note`/`snapshot`/`video`), `text`, `visibility` (`public`/`zk`), `lng`, `lat`, `payload` (sealed envelope JSON or empty), `media` (`{id,mime,size}` JSON for public media or empty) | Validates, stores, merges, and returns controls with status text |

The client (`src/client/main.js`) serialises its htmx swaps with
`queueUsaRequest` so a fast drill click and a location report cannot overwrite
each other. Reuse that pattern if you copy the client code: htmx swaps target
`#usa-controls` by `outerHTML`; two concurrent requests on the same target can
drop one response.

Relay routes (JSON/raw bytes):

| Route | Method | Notes |
| --- | --- | --- |
| `/api/usa/freenet/<boardId>` | `GET` | Returns `{ version, boardId, updatedAt, posts, transport }` |
| `/api/usa/freenet/<boardId>` | `POST` | Body: one post, `{ post }`, or `{ posts: [...] }`; posts are cleaned (`cleanPost`) and must match the board id; returns the merged board |
| `/api/usa/media` | `POST` | Raw bytes body; headers `X-Media-Id` (`[a-z0-9]{6,40}`), `X-Media-Mime`, `X-Media-Encrypted` (`1`/`0`); returns `201` `{ id, mime, size, encrypted, createdAt }` |
| `/api/usa/media/<id>` | `GET` | Raw bytes (`application/octet-stream` when encrypted) |

The board id contains colons (`b:-81613:25183`); clients may percent-encode
it and the server decodes the segment before validating. A fresh install keeps
its relay data under `.data/usa-map/freenet/` (`boards.json`,
`media/index.json`, `media/<id>.bin`).

Security notes for a server copy: the relay route accepts up to 60,000 bytes
per board update and caps media at the contract limits; the htmx post route
re-derives the board from the submitted `lng`/`lat` and re-checks the 150 m
radius, the 280-character limit, MIME allow-lists, media size, and 200-post
cap. Untrusted payloads are rebuilt by `cleanPost`, so extra keys are dropped.
The client renders all text with escaping (`usaPostHtml` escapes note text
once; do not escape it again in a wrapper).

### 3.5 Using only the rules (no UI)

`web/rules.ts` is pure and runs in Node tests and the browser:

```ts
import { boardIdFor, boardCenterFor, canPostToBoard, mergePosts, validatePost } from "./components/usa-map/web/rules.ts";
```

It mirrors `proofs/UsaMap.lean` (distance and radius boundary, cell ids, zoom
levels, draft validation, 200-post cap, commutative/idempotent merge, sealed
envelopes) and the Kotlin/Swift cores.

---

## 4. Integrating the Android component

Full details are in [`mobile/android/README.md`](mobile/android/README.md).

1. Add `components/usa-map/mobile/android/usamap` as a Gradle module (or copy
   the folder and include `:usamap`). It needs AGP 9.5.3, Kotlin 2.5.0, JDK 27,
   compileSdk 34, minSdk 26, and the Compose compiler plugin.
2. The module pulls in Compose BOM 2024.08.00, Arrow-KT 2.0.0, MapLibre
   11.8.0, and activity-compose 1.9.2. Its manifest merges `INTERNET`,
   `ACCESS_FINE_LOCATION`, and `ACCESS_COARSE_LOCATION` into your app.
3. Load the bundled data and show the composable:

```kotlin
val data = UsaDataLoader.loadFromAssets(context)
    .fold({ error -> error("USA data: ${error.message}") }, { it })

FoodienodUsaMap(
    data = data,
    relayBaseUrl = "https://your-foodienod-host", // "http://10.0.2.2:4173" on the emulator
    modifier = Modifier.fillMaxSize(),
)
```

To plug in another transport, implement `FreenetTransport` (`fetchBoard`,
`publishPost`, `uploadMedia`, `fetchMedia`) and pass it as `transport = ...`.
`UsaMapState(data, transport, coroutineScope)` is reusable if you want your own
UI. Rules live in `UsaRules`, sealing in `UsaZk`, the relay in `UsaRelay`, and
JSON cleanup in `UsaBoardJson`.

---

## 5. Integrating the iOS component

Full details are in [`mobile/ios/README.md`](mobile/ios/README.md).

1. Add `components/usa-map/mobile/ios` as a local Swift Package (Xcode:
   **File › Add Package Dependencies › Add Local…**). Platforms: iOS 15+.
   Dependencies resolve via `Package.resolved` (Bow 0.8.0, MapLibre Native
   6.31.0).
2. Add `NSLocationWhenInUseUsageDescription` to your app's `Info.plist`, for
   example: “Shows your location on the USA map and lets you post to the board
   where you are.”
3. Show the screen or view:

```swift
import SwiftUI
import FoodienodUsaMapUI

FoodienodUsaMapScreen(relayBaseURL: URL(string: "https://your-foodienod-host")!)

// or with your own data / transport:
let data = UsaResources.load().fold({ fatalError($0.message) }, { $0 })
FoodienodUsaMapView(data: data, relayBaseURL: relayURL)
UsaMapController(data: data, relayBaseURL: relayURL, transport: MyTransport())
```

Implement `FreenetTransport` to replace the relay. Note that `swift test` on
macOS is not applicable because the MapLibre xcframework has no macOS slice;
run tests and builds on an iOS Simulator scheme with `xcodebuild` (see the
iOS README).

---

## 6. Zero-knowledge format (cross-platform)

A sealed post has this wire envelope in `payload` (and `visibility: "zk"`):

```json
{
  "v": 1,
  "kind": "zk",
  "kdf": "PBKDF2-SHA256",
  "iterations": 210000,
  "salt": "<base64, 16 bytes>",
  "iv": "<base64, 12 bytes>",
  "ciphertext": "<base64, AES-256-GCM ciphertext || 16-byte tag>"
}
```

- Key: PBKDF2-HMAC-SHA256(passphrase UTF-8, salt, iterations, 256 bits).
- Cipher: AES-256-GCM, 12-byte random IV, no AAD, 128-bit tag appended to the
  ciphertext (WebCrypto `AES-GCM` output format).
- Passphrase: at least 8 characters (checked by clients; the relay only sees
  the envelope).
- Plaintext: UTF-8 JSON `{ "kind": "note"|"snapshot"|"video", "text": "...",
  "media"?: { "id", "mime", "size", "encrypted": true, "iv": "<base64>" } }`.
- Sealed media: the file bytes are encrypted with the **same key** and a new
  12-byte IV (stored as `media.iv`); the ciphertext is uploaded with
  `X-Media-Encrypted: 1` and the original MIME type. Public media is uploaded
  unencrypted (`X-Media-Encrypted: 0`) and referenced by `{ id, mime, size }`.

The same vector is checked on Android (`sealedPostFromWebOpensOnAndroidAndBack`)
and iOS (`testSealedPostFromWebOpensOnIOSAndBack`): a post sealed by
`web/zk.ts` with passphrase `taco-night-2026` opens there, including media
decryption, and a post sealed on Android/iOS is parsed back from the same
envelope JSON. The web opening path lives in `src/client/main.js`
(`openPost` + `decryptBytes`).

Limits: sealing hides the note and media from the relay and peers; it does not
prove who wrote the post, does not hide that a post exists, its cell, its size,
or its time, and a weak passphrase can be guessed offline. See assumption
A-090 in `doc/assumptions.md`.

---

## 7. Freenet transport and relay

The component talks to a Freenet transport through a small interface on every
platform:

| Platform | Interface | Default adapter |
| --- | --- | --- |
| Web | `FreenetTransport` in `web/freenet.ts` (Effect) | `createRelayTransport()` → `GET`/`POST /api/usa/freenet/<boardId>` |
| Android | `FreenetTransport` in `UsaRelay.kt` | `RelayFreenetTransport(baseUrl, contract)` |
| iOS | `FreenetTransport` in `UsaRelay.swift` | `RelayFreenetTransport(baseURL:, contract:)` |

Board state is a set of posts merged with the same rule everywhere:
- group by post id, keep the newer `createdAt` (higher id on a tie);
- sort newest first (`createdAt` descending, then id descending);
- cap each board at 200 posts.

That merge is commutative, associative, and idempotent (proved in Lean as
`usa_pick_newer_comm`, `usa_pick_newer_idempotent`, `usa_pick_newer_mem`, etc.),
so relay and clients can exchange state in any order.

**What ships today:** the relay is the bridge boundary. With
`contract.freenet.contractKey` empty, `/api/usa/freenet/*` is a local file
mirror (`transport: "local-mirror"`). With `contractKey` set, the store labels
responses `transport: "freenet-relay"`, but it still persists to the local
mirror; forwarding state to a live Freenet node is **not implemented in this
repo**.

**Steps to connect a live Freenet node (remaining work):**

1. Build and publish a board contract with `fdev` (Freenet 1.0):
   - state = list of posts + board id, update = `mergePosts`, validate =
     `cleanPost` + `isValidBoardId` + envelope check (use the same rules as
     `web/rules.ts`);
   - publish it to your node and note the contract key;
   - Freenet 1.0 clients talk to the node at the WebSocket command path
     `contract.freenet.commandPath` (`/v1/contract/command`, default gateway
     `http://127.0.0.1:7509`).
2. Put the key in `shared/contract.json` (`freenet.contractKey`) and set
   `gatewayUrl` if the node is not local. Copy `contract.json` to the mobile
   resource folders and rerun `npm run proof`.
3. Implement the bridge: either a server-side Freenet client (`@freenetorg/freenet-stdlib`
   0.4.0 or a native WebSocket client) that loads the contract, merges relay
   POSTs into it, and serves GETs from it, or a direct `FreenetTransport`
   implementation in `web/freenet.ts`, `UsaRelay.kt`, and `UsaRelay.swift`.
   The relay adapter and the UI stay unchanged because they only use the
   transport interface.
4. Media stays on the relay (`/api/usa/media`); for fully peer-to-peer media,
   put the media bytes into the same contract or a second contract and change
   `uploadMedia`/`fetchMedia`. Media is capped (5 MiB / 25 MiB); check the
   node's contract size limits before moving media on-chain.

Until step 1–4 are done, treat `/api/usa/freenet/*` as a single-host shared
board, not a peer-to-peer Freenet board.

### Payments (wallet top-ups)

The relay selects one payment provider from configuration only (`server/payments/`):

- `circle` (USDC via Circle Managed Payments Stablecoin Payins) when `CIRCLE_API_KEY`
  is set, or when `USA_PAYMENT_PROVIDER=circle`.
- `stripe` (card Checkout Sessions) when `STRIPE_SECRET_KEY` is set, or when
  `USA_PAYMENT_PROVIDER=stripe`.
- `demo` (no money; instant credit; labelled "Demo mode — no real charge")
  otherwise or when `USA_PAYMENT_PROVIDER=demo`.

Copy `.env.example` to `.env` and fill one provider. Circle variables:
`CIRCLE_API_KEY` (sandbox keys start with `TEST_API_KEY` and use
`https://api-sandbox.circle.com` automatically), optional `CIRCLE_CHAIN`
(default `BASE`), `CIRCLE_MERCHANT_WALLET_ID`, `CIRCLE_PURPOSE_OF_TRANSFER`, and
`CIRCLE_API_BASE`. Stripe variables: `STRIPE_SECRET_KEY`,
`STRIPE_WEBHOOK_SECRET`. Shared: `USA_PUBLIC_URL` (public base URL for return
links) and `USA_TOPUP_PACKS_USD` (default `5,10,25`).

With Circle, `POST /api/usa/mailboxes/wallet/topup` creates a transient payment
intent for the exact pack amount and returns `/pay/circle/<id>`. That page shows
the exact USDC amount, the chain warning, the one-time deposit address, and the
expiry, polls `GET /api/usa/payments/<id>` every 5 seconds, and links back to
`/?usa_paid=<id>#usa` after payment. The relay credits the wallet only when
Circle reports the full amount paid (server-side status lookup or signed
webhook), exactly once; underpaid, expired, failed, or cancelled intents never
credit. Circle webhooks go to `POST /api/usa/payments/webhook` and are verified
with `X-Circle-Signature` (ECDSA_SHA_256) using the key from Circle's public-key
endpoint. Stripe uses Checkout Sessions and its `Stripe-Signature` HMAC; the
webhook route is provider-specific only by signature verification and the
selected provider's `verifyWebhook`.

**Live status:** provider mechanics are covered by unit tests with a fake fetch.
A live Circle USDC payment has not been run in this repo because no
`CIRCLE_API_KEY` was available; set a Circle sandbox key in `.env` to exercise a
real sandbox payment and webhook.

---

## 8. Verification

From the repo root:

```bash
npm run check                 # node --test: 70 tests (incl. 27 USA web tests)
npm run proof                 # Lean gate: 444 theorems (71 USA), no warnings, no escapes
npm run build                 # proof gate, then Vite build

# Headless Chrome flow (needs a running server):
PORT=4199 node server/index.js &
node scripts/usa-map-cdp-check.mjs http://127.0.0.1:4199

# Android
cd components/usa-map/mobile/android
./gradlew :usamap:testDebugUnitTest :sample:assembleDebug

# iOS (Simulator; Package.swift has no usable macOS slice for MapLibre)
cd components/usa-map/mobile/ios
xcodebuild -scheme FoodienodUsaMap-Package \
  -destination 'platform=iOS Simulator,name=iPhone 15' test
node scripts/static-check.mjs

# Android sample on an emulator (relay on 4173 in the repo root):
adb install -r components/usa-map/mobile/android/sample/build/outputs/apk/debug/sample-debug.apk
adb shell pm grant com.foodienod.usamap.sample android.permission.ACCESS_FINE_LOCATION
adb shell pm grant com.foodienod.usamap.sample android.permission.ACCESS_COARSE_LOCATION
adb emu geo fix -122.4194 37.7749
adb shell am start -n com.foodienod.usamap.sample/com.foodienod.usamap.sample.MainActivity

# iOS sample in the Simulator (see mobile/ios/Sample/README.md):
cd components/usa-map/mobile/ios/Sample && xcodegen generate && cd ..
xcodebuild -project Sample/UsaSample.xcodeproj -scheme UsaSample \
  -destination 'platform=iOS Simulator,name=iPhone 15' \
  -derivedDataPath /tmp/usa-ios-sample-dd build
xcrun simctl install booted /tmp/usa-ios-sample-dd/Build/Products/Debug-iphonesimulator/UsaSample.app
xcrun simctl privacy booted grant location com.foodienod.usamap.sample
xcrun simctl location booted set 37.7749,-122.4194
xcrun simctl launch booted com.foodienod.usamap.sample

# Any machine or Pi board (plain Node, no toolchains):
node scripts/usa-map-pi-check.mjs --role web|android|ios|proofs|all
```

What was observed on 2026-12-28 (macOS, Node 26.15.1, Lean 4.37.1, JDK 27,
Xcode 27.3):

- `npm run check`: 70/70 tests pass (27 USA web tests: contract/data parity
  with Lean seeds, location/fallback view, drill thresholds, 150 m boundary,
  cell ids, state/city/place lookup, draft validation, 200-post cap, merge
  laws, `cleanPost`, ZK seal/open, relay store, state transitions, htmx
  render, sample boards pinned at their cell, relay seeding, the sample panel
  guide, and the board-pin badge, cluster constants, pin list, and quick
  Leave a message form).
- `npm run proof`: 444 theorems mapped, no warnings or proof escapes.
- `npm run build`: exit 0 (Lean gate, then Vite in about 170 ms; Vite's usual
  chunk-size and htmx `eval` warnings).
- `scripts/usa-map-cdp-check.mjs`: passed in headless Chrome (SwiftShader
  WebGL2) with geolocation set to San Francisco: map canvas, start at current
  location, board `b:-81613:25183`, posting enabled, search "Tartine" drills
  to the address, public note posts and renders, sealed note hides plaintext,
  opens with the passphrase, relay keeps both posts, zero console errors.
  Run against a local server; it does not test media upload in the browser.
- Android: `:usamap:testDebugUnitTest` 15/15 pass; `:sample:assembleDebug`
  builds a debug APK. The sample ran on the `Pixel_7_Pro_API_34` emulator: the
  Bright map opens at San Francisco, board `b:-81613:25183`, 69 m notice, and
  11 relay posts load. After P-068 the map fills the screen, the board panel
  floats at the bottom (collapsed until **Show board**), and a sample pin opens
  the sample board with its guide. P-072 removed the Sample boards chip section;
  sample boards still open from their map pins.
- iOS: `xcodebuild … test` on the iPhone 15 Simulator passes 18/18 core tests;
  `xcodebuild -destination 'generic/platform=iOS Simulator' build` succeeds
  with no warnings in the component files. The sample in `mobile/ios/Sample/`
  ran in the iPhone 15 Simulator full screen: Bright map at San Francisco,
  board `b:-81613:25183`, 69 m notice, and 11 relay posts load. After P-068
  the map fills the screen with a floating top bar and collapsible bottom
  panel; launched with `USA_SAMPLE_BOARD=sb-tartine`, the panel shows the
  Tartine Bakery sample board, its chips, and the posting guide.
- Pi boards (Tailscale SSH, plain Node check script): see `doc/usa-map-pi-boards.md` for the latest per-board results.
- Not checked: real Freenet node transport, Safari/Firefox, live device GPS,
  posting and sealed-post opening through the mobile UIs, the mobile media
  picker, media upload through the browser UI, tapping a sample board pin
  directly on the mobile maps (opened through the panel chips instead), and
  moderation/abuse paths (out of scope).
- P-068 (2026-12-28): web `npm run check` 60/60, CDP flow passed with zero
  console errors (full-screen map, floating panel, six sample boards, sample
  panel guide, highlight, posting board unchanged), screenshots reviewed;
  Android 14/14 tests and emulator screenshots; iOS 15/15 tests and Simulator
  screenshot; Pi check 336/0 and static checks passed. See `doc/verification.md`
  section 47.
- P-069 (2026-12-28): web `npm run check` 61/61, CDP flow passed with zero
  console errors (viewport-wide map with floating tab bar, 7 counted
  message-board pins, pin click opens the panel, a cluster at low zoom, quick
  Leave a message post), screenshots reviewed; Android 15/15 tests and the
  emulator pin tap and quick Send post; iOS 16/16 tests and Simulator
  screenshots; Pi check 371/0 and static checks passed. See `doc/verification.md`
  section 48.

---

## 9. Limits

- **Location is self-reported.** The 150 m rule is enforced on the client and
  again by the server for htmx posts, but a modified client can claim other
  coordinates. Strong location needs signed device attestation (out of scope;
  A-090).
- **Zero-knowledge is client-side encryption**, not a proof of location,
  authorship, or uniqueness. Metadata (cell, size, time) stays visible.
- **Freenet is a transport boundary**, not a deployed network here: the relay
  keeps a local mirror until a board contract and node bridge are added
  (section 7).
- **Approximate geography.** State boxes are framing rectangles, not legal
  boundaries; city/address search uses OpenStreetMap Nominatim when online and
  falls back to bundled places/cities.
- **Media is type- and size-checked, not content-scanned.**
- Keep `shared/` copies in sync in the three platforms; the Pi check script
  enforces it.
- P-070 (2026-12-28): personal mailboxes with paid micro-payment subscriptions and
  owner-only encryption. Web `npm run check` 65/65, CDP flow passed with zero
  console errors (create and pay, owner decrypt, renew, non-owner locked);
  Android 17/17 tests and sample APK; iOS 18/18 tests and Simulator launch
  (mailbox UI not tapped); Pi check 526/0 locally and Pi boards 613/0 on
  `43ea00f`. See `doc/verification.md` section 49.
- P-071 (2026-12-28): real payment provider behind a switchable layer.
  `server/payments/` holds the registry and interface (`index.js`), Stripe
  Checkout (`stripe.js`), the no-money dev provider (`demo.js`), and top-up
  packs (`options.js`). Switch with `USA_PAYMENT_PROVIDER=demo|stripe`; Stripe
  is chosen when `STRIPE_SECRET_KEY` is set. Env: `STRIPE_SECRET_KEY`,
  `STRIPE_WEBHOOK_SECRET`, optional `USA_PUBLIC_URL`, `USA_TOPUP_PACKS_USD`;
  webhook: `POST /api/usa/payments/webhook`. Real-provider wallets start at $0
  and are credited only by a paid, verified payment (once per payment); demo
  mode says "Demo mode — no real charge". Web `npm run check` 69/69, CDP flow
  passed (top-up button and demo credit to $5.048, zero console errors);
  Android 17/17 tests and sample APK; iOS 18/18 tests and Sample build; Pi
  check 584/0 locally and Pi boards 671/0 on `941aa6c`. Live Stripe card payment
  was not run (no keys). See `doc/verification.md` section 50.
- P-072 (2026-12-29): Circle USDC provider, local `/pay/circle/<id>` checkout
  page, server-side status polling, signed webhook verification, return flow
  with one-time wallet credit, and removal of the Sample boards chip section on
  web, Android, and iOS (sample pins remain). `server/payments/circle.js` is
  selected by `CIRCLE_API_KEY` (then Stripe, then demo). Env: `CIRCLE_API_KEY`,
  `CIRCLE_CHAIN` (default `BASE`), optional `CIRCLE_MERCHANT_WALLET_ID`,
  `CIRCLE_PURPOSE_OF_TRANSFER`, `CIRCLE_API_BASE`; see `.env.example`. Web
  `npm run check` 70/70, build exit 0, CDP flow passed with zero sample
  chips/heading and demo credit to `$5.048`; Android 17/17 and iOS 18/18 tests,
  sample builds, and static checks passed; Pi check 608/0 locally and Pi boards
  695/0 on `496872d` (web 272 + proofs 60, android 188, ios 175). Circle
  intents, statuses, webhooks, and checkout HTML are tested with a fake fetch;
  a live Circle USDC payment was not run (no API key). See
  `doc/verification.md` section 51.
- P-073 (2026-12-29): local end-to-end Circle USDC check with a made-up test
  key (`TEST_API_KEY:local-check`) against a mock Circle API, using the real
  relay on port 4187 and a temp data folder. `scripts/usa-map-circle-local-check.mjs`
  passed 48/0 (selection, intent request shape and auth, checkout page,
  pending/paid/underpaid/expired status, one-time credit, signed and tampered
  webhooks, unknown payment), and the real Circle sandbox returned 401 for the
  made-up key. `server/index.js` adds `USA_DATA_DIR` and reports `underpaid` on
  failed checkouts. No real Circle payment or USDC transfer was run. See
  `doc/verification.md` section 52.
- P-074 (2026-12-29): every mailbox wallet now starts at $0 (the demo trial
  credit is gone), duplicate mailbox names on a board are rejected before any
  charge, the Mailboxes tab shows the public key and has Download keys, Upload
  key file, and Use public key, and a temporary howto is in the tab and
  `doc/mailbox-howto.md`. The howto covers demo mode and adding a Stripe
  test-mode or Circle sandbox key to `.env`. See `doc/verification.md`
  section 53.
- P-075 (2026-12-29): mailboxes now cost $0.01 (10,000 micros) per 30 days.
  The Mailboxes tab shows a "Pay for your mailbox" box (wallet, Add buttons,
  two steps) before Create & pay $0.01 and before Renew — $0.01, and adds
  "Save key to Apple Passwords / Google Password Manager" on web, "Save key
  to Google Password Manager" on Android (Credential Manager
  `CreatePasswordRequest`), and "Save key to Apple Passwords" on iOS
  (synchronizable iCloud Keychain). The CDP flow passed with zero console
  errors (create and renew each charge $0.01); the password-manager clicks
  and native builds were not run here. See `doc/verification.md` section 54.
- P-076 (2026-12-29): with no payment keys the relay now uses an
  `unconfigured` provider that shows no Add buttons and refuses wallet
  top-ups; it never adds play money without payment. Demo play money needs an
  explicit `USA_PAYMENT_PROVIDER=demo`. Real card payment uses Stripe Checkout
  once `STRIPE_SECRET_KEY` is in `.env`; Circle USDC uses `CIRCLE_API_KEY`.
  See `doc/verification.md` section 55.
