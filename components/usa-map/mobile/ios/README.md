# Foodienod USA map and location boards — iOS

iOS Swift package for the interactive USA map. It opens at the user's current
location (with a USA overview fallback), drills from country to state to city
to address, shows restaurant pins, and gives each 0.0015° map cell a public
board. A user can post a short note, a snapshot, or a short video only to the
board of their current location (within 150 m of its center). Posts are either
public or sealed on the device with a passphrase (zero-knowledge).

- **Functional core:** Swift + Bow `0.8.0` (`Either`, `Option`).
- **Map:** MapLibre Native iOS SDK via
  `maplibre-gl-native-distribution` (6.31.0 resolved) with the OpenFreeMap
  Bright style (`https://tiles.openfreemap.org/styles/bright`), the most
  detailed and colorful free OpenFreeMap style. Other OpenFreeMap styles:
  `liberty`, `positron`, `dark`, `fiord`.
- **UI:** SwiftUI wrapper (`FoodienodUsaMapScreen` / `FoodienodUsaMapView`)
  around `MLNMapView`. The map fills the screen; a floating top bar holds the
  breadcrumb, search, and **Use my location**, zoom buttons sit at the right
  edge, and a collapsible board panel floats at the bottom. Boards draw as
  message-board icon pins (teal for sample boards, amber for the location
  board) with a red badge for the recent-message count; nearby pins cluster at
  low zoom (`usa-board-pins` source, radius 56 px, max zoom 13, in
  `UsaRules`). Tapping a pin opens that board in the panel, and tapping a
  cluster zooms in. The panel shows the posts and has a quick **Leave a
  message on this board…** box with **Send** (one public note to the
  current-location board); **More options** opens the snapshot, video, and
  sealed-post composer. Sample boards also open from their message-board pins,
  and **Back to my board** returns to the location board.
- **Boards and media:** The default `RelayFreenetTransport` talks to the
  Foodienod relay (`/api/usa/freenet/<boardId>`, `/api/usa/media`). The relay
  is the Freenet bridge; a direct Freenet transport can replace it through the
  `FreenetTransport` protocol.
- **Zero-knowledge:** PBKDF2-HMAC-SHA256 (210,000 iterations, CommonCrypto)
  derives an AES-256-GCM key (CryptoKit) from the passphrase; payload JSON and
  media bytes are encrypted on the device. The envelope is wire-compatible
  with the web (`components/usa-map/web/zk.ts`) and Android cores.

## Files

```text
Package.swift, Package.resolved
Sources/FoodienodUsaMapCore/
  UsaModels.swift       contract, states, cities, places, posts, envelopes
  UsaData.swift         UsaResources.load() -> Either<UsaError, UsaData>
  UsaRules.swift        pure rules mirroring proofs/UsaMap.lean and web/rules.ts
  UsaBoardJSON.swift    relay wire format and cleanPost
  UsaZk.swift           PBKDF2-SHA256 + AES-256-GCM sealing/opening
  UsaRelay.swift        FreenetTransport + RelayFreenetTransport
  Resources/contract.json, regions.json, places.json, boards.json   copies of components/usa-map/shared
Sources/FoodienodUsaMapUI/                  (iOS only, guarded with #if os(iOS))
  UsaMapController.swift     location, drill, board, composer, sealed posts
  UsaMapRepresentable.swift  MLNMapView with pin, user, and board layers
  UsaMapView.swift           FoodienodUsaMapScreen / FoodienodUsaMapView
Tests/FoodienodUsaMapCoreTests/UsaMapCoreTests.swift   18 unit tests
scripts/static-check.mjs                     board-friendly static checks
```

## Use in an iOS app

Add the package to your project (Xcode: **File › Add Package Dependencies ›
Add Local…**, choose `components/usa-map/mobile/ios`), then:

```swift
import SwiftUI
import FoodienodUsaMapUI

struct MapTab: View {
    var body: some View {
        FoodienodUsaMapScreen(relayBaseURL: URL(string: "https://your-foodienod-host")!)
    }
}
```

Or pass your own data / transport:

```swift
let data = UsaResources.load().fold({ fatalError($0.message) }, { $0 })
FoodienodUsaMapView(data: data, relayBaseURL: relayURL)
UsaMapController(data: data, relayBaseURL: relayURL, transport: MyTransport())
```

Add `NSLocationWhenInUseUsageDescription` to the app's `Info.plist`, for
example: “Shows your location on the USA map and lets you post to the board
where you are.” The app also needs network access for OpenFreeMap tiles and the
relay.

## Build and test

The MapLibre xcframework has no macOS slice, so `swift test` on macOS is not
applicable; build and test on an iOS Simulator scheme with Xcode:

```bash
cd components/usa-map/mobile/ios
xcodebuild -scheme FoodienodUsaMap-Package \
  -destination 'platform=iOS Simulator,name=iPhone 15' test
xcodebuild -scheme FoodienodUsaMap-Package \
  -destination 'generic/platform=iOS Simulator' build
node scripts/static-check.mjs
```

The unit tests cover: shared data and contract, default view (location or USA
fallback), zoom-to-drill levels, the 150 m posting boundary, board cell
stability, state/city/restaurant lookup and search, draft validation, 200-post
board cap, commutative/idempotent merge, cleanPost, board state JSON, zero-
knowledge sealing and opening, a sealed post produced by the web core
opening on iOS, and the six sample boards pinned at their cell centers.

## Run the sample in the Simulator

`Sample/` is a small host app generated with `xcodegen` (see
`Sample/README.md`). Start the relay in the repository root
(`PORT=4173 node server/index.js`), then:

```bash
cd Sample
xcodegen generate
xcodebuild -project UsaSample.xcodeproj -scheme UsaSample \
  -destination 'platform=iOS Simulator,name=iPhone 15' \
  -derivedDataPath /tmp/usa-ios-sample-dd build
xcrun simctl install booted /tmp/usa-ios-sample-dd/Build/Products/Debug-iphonesimulator/UsaSample.app
xcrun simctl privacy booted grant location com.foodienod.usamap.sample
xcrun simctl location booted set 37.7749,-122.4194
xcrun simctl launch booted com.foodienod.usamap.sample
```

Keep `UILaunchScreen` and `NSLocationWhenInUseUsageDescription` in the host
app's `Info.plist`: without the first the app runs letterboxed, and without the
second the location prompt cannot be shown.

To open a sample board on launch, set `USA_SAMPLE_BOARD=sb-tartine` in the
launch environment (for example
`SIMCTL_CHILD_USA_SAMPLE_BOARD=sb-tartine xcrun simctl launch booted com.foodienod.usamap.sample`),
or tap a sample board's message-board pin in the app. To post to that
board, move the Simulator location to the center shown in the guide:

```bash
xcrun simctl location booted set 37.76175,-122.42475
```

Then tap **Use my location**, open the panel, write a short note, keep
**Public**, and tap **Post to my board**. The posting board is still the cell
of your current location; a sample board only opens in the panel.

## Notes and limits

- OpenFreeMap tiles and the relay load at runtime; no tile data is bundled.
- Keep `Resources/*.json` in step with `components/usa-map/shared/`.
- The board is always the cell of the reported current location. Coordinates
  are self-reported, so a modified client can claim a different location; this
  is the documented assumption A-090 in `doc/assumptions.md`.
- Zero-knowledge sealing hides the note and media from the relay. It does not
  prove who wrote the post, and it does not hide that a post exists or which
  cell it belongs to.
- The package builds for the iOS Simulator and the 18 core tests pass there.
  The SwiftUI screen ran in the iPhone 15 Simulator (iOS 17.0) via `Sample/`:
  Bright tiles, San Francisco location, board `b:-81613:25183`, and the 11
  relay posts loaded (verified 2026-12-28, see `doc/verification.md` section 45).
  After P-068 the map fills the screen with a floating board panel; launched
  with `USA_SAMPLE_BOARD=sb-tartine`, the panel showed the Tartine Bakery
  sample board (`b:-81617:25174`, 3 posts) and its posting guide (see
  `doc/verification.md` section 47).
  After P-069 the Simulator showed the amber message-board pin with badge 19
  and the sample panel with the updated Leave a message guide (see
  `doc/verification.md` section 48); pin taps and quick Send were not tapped
  on iOS because the Simulator window app is not installed in this session.
  After P-070 the package has 18 core tests (mailbox price/seal/open and
  tile-center lookup) and the Sample builds, installs, and launches on the
  iPhone 15 Simulator; the Board / Mailboxes tabs and composer were not tapped
  because this Xcode has no Simulator.app (DeviceHub is the device GUI; see
  `doc/verification.md` section 49).
  After P-071 the Mailboxes panel shows the active payment provider and one
  top-up button per pack; the button opens the provider checkout in Safari
  when a real provider (Circle or Stripe) is active, and demo mode credits at
  once; the Add
  buttons were not tapped on the Simulator (18/18 tests and the Sample build
  pass; see `doc/verification.md` section 50).
