# USA Map and Location Boards Plan (P-066)

This plan covers the `components/usa-map/` component: an interactive map of the
USA that starts at the user's current location, drills down from country to
state, city, and address, shows restaurant pins, and carries a public board for
each small map cell. People can post a short note, a snapshot, or a short video
only to the board of the cell they are in. A post is either public or sealed
with zero-knowledge client-side encryption. Board data is shared through a
Freenet transport adapter.

## Scope choice

The request is broad. This build delivers the smallest complete version:

| Request | What is built |
| --- | --- |
| Web and mobile components | Web (`web/`, Effect-TS 4.2.2 + htmx + MapLibre GL JS), Android (`mobile/android/`, Kotlin + Arrow-KT 2.0.0 + MapLibre), iOS (`mobile/ios/`, Swift + Bow 0.8.0 + MapLibre Native) |
| Interactive USA map with drill-down to address | MapLibre + OpenFreeMap map; zoom or search a restaurant/city/street address (Nominatim when online, bundled places/cities otherwise), tap a pin or the map, or use the current location. Breadcrumb: USA › State › City › Address |
| Default view is current location | Geolocation / LocationManager / CoreLocation starts at the current position at zoom 16; fallback is the center of the contiguous USA at zoom 3.2. Controls: my location, zoom in, zoom out, USA overview |
| Public board near the user | One board per map cell (0.0015°, about 166 m × 130 m at 40°N). Posting is allowed only when the user is within 150 m of the board center. The rule runs on the client and again on the server for htmx posts |
| Notes, snapshots, videos | Note up to 280 characters; image (JPEG, PNG, WebP) up to 5 MiB; video (MP4, WebM, QuickTime) up to 25 MiB. Boards hold at most 200 posts |
| Zero-knowledge or public | Public posts are stored as plaintext JSON. Zero-knowledge posts are sealed in the browser (or on the phone) with PBKDF2-SHA256 (210,000 iterations) + AES-256-GCM; the relay stores only the envelope and encrypted media bytes |
| Freenet protocol | `freenet.ts` and the mobile `FreenetTransport` adapters talk to the relay `/api/usa/freenet/<boardId>`, which keeps board state as a commutative merge (newest entry per post id) in a local file mirror. Forwarding to a live Freenet node needs a deployed board contract and a bridge; the node steps and current limits are in `components/usa-map/README.md` section 7 |
| Ready to locate restaurants | 18 sample restaurant/café pins across the USA plus a place layer, category field, place search (Tartine → 600 Guerrero St, San Francisco, CA), and tapping a pin drills to its address with "Showing this address" |
| Lean proofs as work is built | `proofs/UsaMap.lean` (51 theorems) and generated `proofs/UsaSeedData.lean` (20 theorems), wired into `npm run proof` and the build gate |
| Distribute work to online Pi boards | Task packets and checks are sent to the online Pi boards `pi03`, `pi05`, `pi10` over Tailscale SSH (see below) |
| Push incrementally to GitHub | One commit per stage, pushed to `origin main` |

## Architecture

```
components/usa-map/
  shared/contract.json      rules and limits shared by all platforms
  shared/regions.json       51 states (centroid + bounds) and 80 cities
  shared/places.json        18 sample restaurant / café pins
  web/rules.ts              pure rules: distance, board cell, post check, drill, merge
  web/zk.ts                 Effect + WebCrypto sealing and opening
  web/freenet.ts            Effect transport adapter (relay / Freenet bridge)
  web/geo-runtime.ts        Effect geolocation, address search, media upload
  web/map-view.ts           MapLibre USA map, drill-down, pins, boards, composer
  README.md                 integration guide for any web, Android, or iOS project
  mobile/android/           Kotlin library `usamap` (Arrow-KT core + MapLibre Compose) + sample app
  mobile/ios/               Swift package `FoodienodUsaMap` (Bow core + MapLibre SwiftUI)
```

Web wiring: `#usa` tab in the Foodienod app (`server/render.js`,
`server/index.js`, `src/state.js`, `src/client/main.js`), htmx fragments under
`/htmx/usa-*`, and relay routes under `/api/usa/*`.

## Steps and owners

| Step | Task | Owner | Output | Status |
| --- | --- | --- | --- | --- |
| 1 | Plan, scope, shared contract, states/cities/places data | Mac + pi03 | `doc/usa-map-plan.md`, `components/usa-map/shared/*` | Done |
| 2 | Lean model and generated data proofs; proof gate wiring | Mac + pi03 | `proofs/UsaMap.lean`, `proofs/UsaSeedData.lean`, scripts | Done |
| 3 | Web rules + ZK + Freenet adapter + server relay | pi03 checks shared rules | `components/usa-map/web/*`, `server/usa-*.js` | Done |
| 4 | Web MapLibre map view, drill-down, boards, htmx tab, styles | Mac | `web/map-view.ts`, `#usa` tab, `assets/usa-map.css` | Done |
| 5 | Web tests and build | pi03 + Mac | `tests/usa-map-web.test.ts`, `npm run check`, `npm run build` | Done |
| 6 | Android Arrow-KT core, tests, MapLibre Compose UI | pi05 | `components/usa-map/mobile/android/` | Done |
| 7 | iOS Bow core, tests, MapLibre SwiftUI UI | pi10 | `components/usa-map/mobile/ios/` | Done |
| 8 | Integration guide, records, board rows, final push | Mac + pi03 | `components/usa-map/README.md`, `doc/*`, CSV | Done (live Freenet node bridge remains; see README section 7) |
| 9 | Full-screen map, floating board panel, six sample boards, posting guide on web, Android, and iOS (P-068) | Mac | `shared/boards.json`, `web/map-view.ts`, `server/render.js`, `src/client/main.js`, `assets/usa-map.css`, Android `UsaMap*.kt`, iOS `UsaMap*.swift` | Done |
| 10 | Full-viewport map, message-board pins with recent-message count badges, clustering, panel on pin tap, and quick Leave a message box on web, Android, and iOS (P-069) | Mac | `web/rules.ts`, `web/map-view.ts`, `server/render.js`, `src/client/main.js`, `assets/usa-map.css`, Android `UsaMap*.kt`, iOS `UsaMap*.swift` | Done |

## Work distribution to online Pi boards

`tailscale status` on 2026-12-28 shows `pi03`, `pi05`, and `pi10` online. All
three are reachable as `infra@<board>` with SSH key login and run Node.js and
npm. They do not run `pi`, Lean, the Android SDK, or Xcode, so the boards get
packets they can check: the shared contract and data, platform wiring and rule
tokens, test names, and proof file/theorem checks. The Mac keeps the Lean,
Xcode, and Gradle runs.

Results on commit `236817c`: pi03 web 103/0 and proofs 50/0; pi05 android
97/0 (checked out detached at `origin/main`; its old `map/pi05-android` branch
was kept); pi10 ios 83/0. Total 333 checks, 0 failures. Details in
`doc/usa-map-pi-boards.md`.

| Board | Packet | Check on the board | Record |
| --- | --- | --- | --- |
| pi03 | Plan, shared contract/data, web rules, Lean file list | `node scripts/usa-map-pi-check.mjs` on the synced repo copy | `doc/usa-map-pi-boards.md` |
| pi05 | Android task packet, shared contract/data, Kotlin rule mirror | `node scripts/usa-map-pi-check.mjs --role android` | `doc/usa-map-pi-boards.md` |
| pi10 | iOS task packet, shared contract/data, Swift rule mirror | `node scripts/usa-map-pi-check.mjs --role ios` | `doc/usa-map-pi-boards.md` |

## Limits and assumptions (A-090)

- A browser or phone reports its own location. The 150 m posting rule is
  enforced on the client and by the server for htmx posts, but a modified client
  can lie about its coordinates. Strong location proof needs signed device
  attestation and is out of scope.
- "Zero-knowledge" here means the post and its media are encrypted on the
  user's device before they leave it; the relay and Freenet peers see only
  ciphertext, sizes, and timestamps. It is not a zero-knowledge proof of
  location or authorship.
- The Freenet relay ships with a local file mirror so the component runs with
  no node. A live Freenet network needs a deployed board contract (WASM) and a
  node; the adapter boundary and the node steps are documented in the component
  README.
- State hit testing uses approximate bounds boxes, not legal boundaries. City
  and address search uses OpenStreetMap Nominatim when the network allows it
  and falls back to the bundled states, cities, and places.
- Media bytes are capped and type-checked but not decoded or scanned for
  content. Moderation and reporting are out of scope.
| 11 | Personal mailboxes on each board tile: paid micro-payment subscription from a demo wallet, Mailboxes tab on the panel, and owner-only encrypted text/image/video messages (P-070) | Mac + Pi boards | `shared/contract.json`, `web/mailbox.ts`, `web/rules.ts`, `server/usa-mailboxes.js`, `server/index.js`, `server/render.js`, `src/client/main.js`, `assets/usa-map.css`, Android `UsaModels.kt`, `UsaRules.kt`, `UsaZk.kt`, `UsaRelay.kt`, `UsaMapState.kt`, `UsaMap.kt`, iOS `UsaModels.swift`, `UsaRules.swift`, `UsaZk.swift`, `UsaRelay.swift`, `UsaMapController.swift`, `UsaMapView.swift` | Done |
| 12 | Real payment provider behind a switchable provider layer: Stripe Checkout top-ups, verified wallet credit, demo provider for offline use, and Add-funds UI on web, Android, and iOS (P-071) | Mac + Pi boards | `server/payments/index.js`, `server/payments/stripe.js`, `server/payments/demo.js`, `server/payments/options.js`, `server/usa-mailboxes.js`, `server/index.js`, `server/render.js`, `src/client/main.js`, `assets/usa-map.css`, Android `UsaModels.kt`, `UsaRelay.kt`, `UsaMapState.kt`, `UsaMap.kt`, iOS `UsaModels.swift`, `UsaRelay.swift`, `UsaMapController.swift`, `UsaMapView.swift` | Done |
| 13 | Circle USDC provider behind the switchable layer: transient payment intents, local `/pay/circle/<id>` checkout page with exact amount/chain/address/expiry and status polling, server-side confirmation and verified webhooks, one-time wallet credit, return flow, and removal of the Sample boards chip section on web, Android, and iOS (P-072) | Mac + Pi boards | `server/payments/circle.js`, `server/payments/index.js`, `server/index.js`, `server/render.js`, `src/client/main.js`, `assets/usa-map.css`, Android `UsaMap.kt`, iOS `UsaMapView.swift`, `.env.example`, `tests/usa-map-web.test.ts`, `scripts/*`, `doc/*`, `README.md` | Done |
