# Foodienod Live Car Map — iOS

Swift package `FoodienodMap` for the Foodienod live car map (P-051).

- **FoodienodMapCore** — pure cross-platform simulation core. Uses Bow 0.8.0 types (`Either`, `Option`) and the shared contract. It simulates 1,000 cars on the 613-street OpenStreetMap network, with deterministic `mulberry32(20261227)`. Cars keep a 7 m gap on the same road and direction, and opposite directions use opposite lanes.
- **FoodienodMapUI** — iOS 15+ SwiftUI view. Wraps `MLNMapView` from MapLibre Native iOS and renders all 1,000 cars in one `MLNShapeSource` with four `MLNSymbolStyleLayer` car-icon layers rotated by heading, updated at 20 Hz. A circle layer marks the selected driver's self-reported destination, and a popup above the selected car shows the driver details.

Only files under `components/map/mobile/ios` belong to this component.

## Layout

```text
components/map/mobile/ios/
  Package.swift
  README.md
  Sources/
    FoodienodMapCore/
      MapContract.swift          contract, roads models, resource loader
      OpenFreeMap.swift          style URL and attribution constants
      Mulberry32.swift           shared PRNG
      RoadNetwork.swift          road geometry, metric lengths, weighted lookup
      CarSimulation.swift        car state, init, tick, respawn, selection
      CarGeoJSONBuilder.swift    flat Double buffers and GeoJSON builder
      Resources/
        contract.json            copied from components/map/shared
        roads.json               copied from components/map/shared
        drivers.json             copied from components/map/shared
  Example/
    project.yml, generate.sh   host app project (xcodegen + local package link)
    Sources/FoodienodMapExampleApp.swift
    UITests/MapUITests.swift    UI test: tap a car, capture the driver popup, tap again to close it
    FoodienodMapUI/
      FoodienodMapController.swift   simulation, 20 Hz ticker, controls, cleanup
      FoodienodMapRepresentable.swift  MLNMapView wrapper, source, layer, tap select
      FoodienodMapView.swift         SwiftUI screen, map view, control bar
  Tests/
    FoodienodMapCoreTests/
      SimulationTests.swift
  scripts/
    static-check.mjs             JSON and static checks for the board
```

## Requirements

- Xcode 15 or newer, Swift 5.9, iOS 15+ deployment target.
- Dependencies come from Swift Package Manager:
  - Bow 0.8.0 — `https://github.com/bow-swift/bow.git`
  - MapLibre Native iOS distribution — `https://github.com/maplibre/maplibre-gl-native-distribution.git` (product `MapLibre`, resolved from 6.0.0)
- Network access on first resolve. Map tiles load from `https://tiles.openfreemap.org/styles/liberty`.

## Build and test (on the Mac with Xcode)

```bash
cd components/map/mobile/ios
swift package resolve
swift test                      # FoodienodMapCoreTests (core is cross-platform)
xcodebuild -scheme FoodienodMap -destination 'platform=iOS Simulator,name=iPhone 15' build
```

Or add the package with **File → Add Package Dependencies… → Add Local…** and select `components/map/mobile/ios`.

### Run the example app in the iOS Simulator

```bash
cd components/map/mobile/ios/Example
./generate.sh                 # generates the Xcode project and links the local package
xcodebuild -project FoodienodMapExample.xcodeproj -scheme FoodienodMapExample \
  -configuration Debug \
  -destination 'platform=iOS Simulator,name=iPhone 15' \
  -derivedDataPath /tmp/foodienod-ios-example build
xcrun simctl boot 'iPhone 15'
xcrun simctl install booted /tmp/foodienod-ios-example/Build/Products/Debug-iphonesimulator/FoodienodMapExample.app
xcrun simctl launch booted com.foodienod.map.example
```

## Usage

Add the package product `FoodienodMap` to your app target, then show the ready-made screen. The product provides two modules, `FoodienodMapCore` and `FoodienodMapUI`:

```swift
import SwiftUI
import FoodienodMapUI

struct MapTabView: View {
    var body: some View {
        FoodienodMapScreen()
    }
}
```

`FoodienodMapScreen` loads the bundled `contract.json` and `roads.json` with `MapResources.load()`, then shows `FoodienodMapView(data:)`. If you already have `MapData`, use `FoodienodMapView(data: data)` directly.

You can drive the map without SwiftUI using the controller:

```swift
import FoodienodMapCore
import FoodienodMapUI

let data = MapResources.load().getOrElse { fatalError("missing map resources: \($0)") }
let controller = FoodienodMapController(data: data)
controller.setVisible(true)          // starts the 20 Hz ticker
controller.togglePause()             // pause / resume
controller.cycleSpeedScale()         // 0.5x, 1x, 2x, 4x
controller.selectCar(id: "car-0042") // highlight a car; simulation keeps running
controller.setFollowing(true)        // camera follows the selected car
controller.setVisible(false)         // stops the ticker (hidden tab / background)
```

## Behaviour

- **Simulation** follows `components/map/shared/README.md` and `contract.json`:
  1. `mulberry32(20261227)` drives all random choices: road (length-weighted), direction, distance, and speed (6–15 m/s).
  2. Each tick: `distance += direction * speed * speedScale / tickHz * dtFactor`. `dtFactor` is clamped to `[0, 1]`, so a slow frame never makes cars jump. Then cars on the same road and direction keep a 7 m gap: a trailing car waits behind the car ahead.
  3. Leaving a road respawns the car on a new length-weighted road at the matching end, keeps direction, and picks a new speed. The count stays at 1,000.
  4. Position is linear interpolation along the road polyline, plus a perpendicular lane offset (`laneOffsetDegrees`, left/right by car index parity). Heading is the segment compass bearing, flipped for direction `-1`.
  5. Colors: fast `>= 12 m/s`, medium `8–12 m/s`, slow `< 8 m/s`. The selected car uses `colors.selected` and `selectedRadiusPx`.
- **Rendering:** one `MLNShapeSource` and four `MLNSymbolStyleLayer` car-icon layers are created when the style loads. Each 20 Hz frame updates only the source shape; no source or layer is created per frame. GeoJSON is built in a reused string buffer and positions/headings live in reusable flat `[Double]` buffers. Cars on the same road and direction keep a 7 m gap, and opposite directions use opposite lanes. A separate source and circle layer mark the selected driver's self-reported destination in purple.
- **Controls:** tap the map to select the nearest car, the + and − buttons at the top right zoom the map in and out (clamped to the contract zoom limits), and the control bar has Pause/Resume, speed cycle (`0.5x` to `4x`), and Follow. A popup above the selected car shows the driver (name, vehicle, rating, trips) and their self-reported destination, or "No destination reported". It appears at once on tap, follows the car at 20 Hz, and fades gradually as the car nears the edge of the map (also while panning or zooming with the simulation paused). It also fades out over 5 seconds after it opens if no car is tapped again. Tapping the selected car again closes the popup; tapping another car shows that car's popup and starts a new 5-second fade. Selection keeps the simulation running. Follow recenters the camera on the selected car at zoom 15.
- **Lifecycle:** the ticker stops when the view disappears, when the scene is not active, when paused, and when the map is dismantled. `dismantleUIView` clears the frame handler, delegate, source, layer, and map reference; `deinit` cancels the timer.
- **Attribution:** `OpenFreeMap © OpenMapTiles Data from OpenStreetMap`. MapLibre shows the style attribution on the map.

## Checks on the board

The Raspberry Pi board has no Swift toolchain, so this branch validates JSON and static checks only:

```bash
node components/map/mobile/ios/scripts/static-check.mjs
```

The Mac must run `swift test` and the Xcode build to verify compilation and unit tests.
