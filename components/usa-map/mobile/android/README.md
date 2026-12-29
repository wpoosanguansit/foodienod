# Foodienod USA map and location boards — Android

Android library component for the interactive USA map. It opens at the user's
current location (with a USA overview fallback), drills from country to state
to city to address, shows restaurant pins, and gives each 0.0015° map cell a
public board. A user can post a short note, a snapshot, or a short video only
to the board of their current location (within 150 m of its center). Posts are
either public or sealed on the device with a passphrase (zero-knowledge).

- **Functional core:** Kotlin + Arrow-KT `2.0.0` (`Either`, `Raise`).
- **Map:** MapLibre Android SDK `11.8.0` with the OpenFreeMap Bright style
  (`https://tiles.openfreemap.org/styles/bright`), the most detailed and colorful
  free OpenFreeMap style. Other OpenFreeMap styles: `liberty`, `positron`,
  `dark`, `fiord`.
- **UI:** Jetpack Compose wrapper around `MapView`. The map fills the screen; a floating top bar holds the breadcrumb, search, and **Use my location**, zoom buttons sit at the right edge, and a collapsible board panel floats at the bottom. Boards draw as message-board icon pins (teal for sample boards, amber for the location board) with a red badge for the recent-message count; nearby pins cluster at low zoom (`usa-board-pins` source, radius 56 px, max zoom 13, in `UsaRules`). Tapping a pin opens that board in the panel, and tapping a cluster zooms in. The panel shows the posts and has a quick **Leave a message on this board…** box with **Send** (one public note to the current-location board); **More options** opens the snapshot, video, and sealed-post composer. Sample boards also open from their message-board pins,
  and **Back to my board** returns to the location board.
- **Boards and media:** The default `RelayFreenetTransport` talks to the
  Foodienod relay (`/api/usa/freenet/<boardId>`, `/api/usa/media`). The relay
  is the Freenet bridge and keeps board state with a commutative merge and
  media on disk. A direct Freenet transport can replace it through the
  `FreenetTransport` interface.
- **Zero-knowledge:** PBKDF2-HMAC-SHA256 (210,000 iterations) derives an
  AES-256-GCM key from the passphrase; the payload JSON and media bytes are
  encrypted on the device. The envelope is wire-compatible with the web
  (`components/usa-map/web/zk.ts`) and iOS cores.

## Files

```text
settings.gradle.kts, build.gradle.kts, gradle.properties, gradlew
usamap/
  build.gradle.kts
  src/main/AndroidManifest.xml                 INTERNET + location permissions
  src/main/assets/usa/contract.json, regions.json, places.json, boards.json   copies of components/usa-map/shared
  src/main/java/com/foodienod/usamap/core/
    UsaModels.kt        contract, states, cities, places, posts, envelopes
    UsaRules.kt         pure rules mirroring proofs/UsaMap.lean and web/rules.ts
    UsaDataLoader.kt    parse/load bundled data (Either<UsaError, UsaData>)
    UsaBoardJson.kt     relay wire format and cleanPost
    UsaZk.kt            PBKDF2-SHA256 + AES-256-GCM sealing/opening
    UsaRelay.kt         FreenetTransport + RelayFreenetTransport
  src/main/java/com/foodienod/usamap/ui/
    UsaMapState.kt      Compose state, board actions, composer
    UsaMap.kt           FoodienodUsaMap composable (MapLibre + panels)
  src/test/java/com/foodienod/usamap/core/UsaRulesTest.kt   17 unit tests
  src/test/resources/usa/...                   copies of components/usa-map/shared
sample/
  build.gradle.kts, src/main/java/com/foodienod/usamap/sample/MainActivity.kt
    Host app that loads the bundled data and shows FoodienodUsaMap
```

## Use in an Android app

Include `:usamap` as a Gradle module (or copy the module folder), then:

```kotlin
val data = UsaDataLoader.loadFromAssets(context)
    .fold({ error -> error("USA data: ${error.message}") }, { it })
FoodienodUsaMap(
    data = data,
    relayBaseUrl = "https://your-foodienod-host", // "http://10.0.2.2:4173" on the emulator
    modifier = Modifier.fillMaxSize(),
)
```

To use a different Freenet transport, pass `transport = MyTransport(...)`
implementing `FreenetTransport` (`fetchBoard`, `publishPost`, `uploadMedia`,
`fetchMedia`). The app needs `INTERNET`, `ACCESS_FINE_LOCATION`, and
`ACCESS_COARSE_LOCATION` (declared in the library manifest for merging).

## Build and test

Requirements: JDK 27, Android SDK (platform 34), Gradle 9.9.4 through the
wrapper. Create `local.properties` with `sdk.dir=/path/to/Android/sdk` (not
committed).

```bash
cd components/usa-map/mobile/android
./gradlew :usamap:testDebugUnitTest
./gradlew :sample:assembleDebug      # host app APK
./gradlew :sample:installDebug       # install on a running emulator or phone
```

The unit tests cover: shared data and contract, default view (location or USA
fallback), zoom-to-drill levels, the 150 m posting boundary, board cell
stability, state/city/restaurant lookup and search, draft validation, 200-post
board cap, commutative/idempotent merge, cleanPost, zero-knowledge sealing and
opening, a sealed post produced by the web core opening on Android, the six
sample boards pinned at their cell centers, and the mailbox rules (price,
renewal, expiry, caps, owner-only ECDH sealing, tile-center lookup).

## Run the sample on an emulator

Start the relay in the repository root first (`PORT=4173 node server/index.js`).
The sample reaches it at `http://10.0.2.2:4173`, so its manifest sets
`android:usesCleartextTraffic="true"`. The library manifest does not set it;
real apps should use HTTPS.

```bash
emulator -avd Pixel_7_Pro_API_34 &
./gradlew :sample:installDebug
adb shell pm grant com.foodienod.usamap.sample android.permission.ACCESS_FINE_LOCATION
adb shell pm grant com.foodienod.usamap.sample android.permission.ACCESS_COARSE_LOCATION
adb emu geo fix -122.4194 37.7749
adb shell am start -n com.foodienod.usamap.sample/com.foodienod.usamap.sample.MainActivity
```

The app asks GPS and network providers once and keeps the first fix, so the
emulator GPS fix arrives even when the network provider stays silent. A board
is not loaded when the relay is unreachable; the map, pins, and search still
work from the bundled data.

To try a sample board, tap its message-board pin on the map (or open it from
the restaurant popup), read the **How to add a simple post to
this board** steps, then set the location to the board center it shows:

```bash
adb emu geo fix -122.42475 37.76175
```

Tap **Use my location**, open the panel again, write a short note, keep
**Public**, and tap **Post to my board**. The posting board is still the cell
of your current location; a sample board only opens in the panel.

## Notes and limits

- OpenFreeMap tiles and the relay load at runtime; no tile data is bundled.
- Keep `assets/usa/*` and `src/test/resources/usa/*` in step with
  `components/usa-map/shared/`.
- The board is always the cell of the reported current location. Coordinates
  are self-reported, so a modified client can claim a different location; this
  is the documented assumption A-090 in `doc/assumptions.md`.
- Zero-knowledge sealing hides the note and media from the relay. It does not
  prove who wrote the post, and it does not hide the fact that a post exists or
  which cell it belongs to.
- When the relay is unreachable, the map, search, and pins still work from the
  bundled data; the board panel shows a load status.
- The module was built and unit-tested on the Mac (Gradle, AGP 9.5.3, Kotlin
  2.5.0). The sample app ran on the `Pixel_7_Pro_API_34` emulator: Bright
  tiles, San Francisco location, board `b:-81613:25183`, and the 11 relay
  posts loaded (verified 2026-12-28, see `doc/verification.md` section 45).
  After P-068 the map fills the screen with a floating board panel, and the
  Tartine Bakery sample board (`b:-81617:25174`, 3 posts) showed its posting
  guide (see `doc/verification.md` section 47); P-072 removed the Sample boards
  chip section, so sample boards open from their map pins.
  After P-069 the amber location-board pin showed the message-board icon with
  badge `18`; tapping it opened the panel with the quick Leave a message box,
  and Send added a post (19 posts, badge 19; see `doc/verification.md`
  section 48).
  After P-070 the panel has Board / Mailboxes tabs and a `MailboxPanel` with
  create-and-pay, renew, owner-decrypted messages and an encrypted composer;
  the APK installed and launched, but the mailbox taps were not exercised on
  the emulator (covered by unit tests and the web CDP flow; see
  `doc/verification.md` section 49).
  After P-071 the Mailboxes panel shows the active payment provider and one
  `Add $5.00`-style top-up button per pack; the button opens the provider
  checkout in the browser when a real provider (Circle or Stripe) is active,
  and demo
  mode credits at once; the Add buttons were not tapped on the emulator
  (17/17 unit tests and the sample APK build pass; see
  `doc/verification.md` section 50).
