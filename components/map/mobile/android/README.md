# Foodienod live car map — Android

Android library component for the Foodienod live car map. It shows **1,000
active cars** on a San Francisco street network with visible movement.

- **Map:** MapLibre Android SDK `11.8.0` with the free OpenFreeMap style
  (`https://tiles.openfreemap.org/styles/liberty`).
- **Functional core:** Kotlin + Arrow-KT `2.0.0` (`Either`, `Raise`/`ensure`).
- **UI:** Jetpack Compose wrapper around `MapView`. One GeoJSON source and
  four symbol layers draw all cars as top-down car icons (fast, medium, slow,
  selected), rotated by heading. A purple circle marks the selected driver's
  self-reported destination.
- **Motion:** a 20 Hz coroutine ticker advances the deterministic simulation
  (seed `20261227`, 6–15 m/s), caps a slow frame to one tick, and stops when
  paused or hidden. Cars keep a `minGapMeters` (7 m) gap on the same road and
  direction, and opposite directions use opposite lanes, so cars do not
  overlap. Selection by tap uses the nearest car; follow mode keeps the camera
  on the selected car. A popup above the selected car shows the driver and
  their reported destination; it appears at once, follows the car and fades
  gradually as the car nears the edge of the map. It also fades out over 5
  seconds after it opens if no car is tapped again. Tapping the selected car
  again closes the popup; tapping another car shows that car's popup and starts
  a new 5-second fade. Floating + and − buttons at the top right zoom the map
  in and out.

## Files

```text
settings.gradle.kts, build.gradle.kts, gradle.properties, gradlew
map/
  build.gradle.kts
  src/main/AndroidManifest.xml
  src/main/assets/map/contract.json, roads.json, drivers.json   copies of components/map/shared
  src/main/java/com/foodienod/map/core/
    MapModels.kt         Coordinate, Road, RoadNetwork, MapContract, MapData, SpeedBand
    Mulberry32.kt        shared PRNG
    MapDataLoader.kt     parse contract + roads into core (Either<MapError, MapData>)
    CarSimulation.kt     1,000-car simulation, selectCar/nearestCar via Arrow Raise
    CarGeoJson.kt        GeoJSON FeatureCollection builder
  src/main/java/com/foodienod/map/ui/
    CarMapController.kt  Compose state + tick driver
    CarMap.kt            FoodienodCarMap composable (MapLibre + controls)
  src/test/java/com/foodienod/map/core/CarSimulationTest.kt
  src/test/resources/contract.json, roads.json, drivers.json
sample/
  build.gradle.kts, src/main/java/com/foodienod/map/sample/MainActivity.kt
    Small host app that shows FoodienodCarMap
```

## Use in an Android app

Copy or include `:map` as a Gradle module, then:

```kotlin
val data = MapDataLoader.loadFromAssets(context)
    .fold({ error -> error("Map data: $error") }, { it })
FoodienodCarMap(data = data, modifier = Modifier.fillMaxSize())
```

The layout needs `android.permission.INTERNET` for OpenFreeMap tiles (the
library manifest declares it for merging into the app).

## Build and test

Requirements: JDK 27, Android SDK (platform 34, build-tools 34), Gradle 9.9.4
through the wrapper. Point `ANDROID_HOME` at the SDK or create a local
`local.properties` with `sdk.dir=/path/to/Android/sdk` (not committed).

```bash
cd components/map/mobile/android
./gradlew :map:testDebugUnitTest
./gradlew :sample:assembleDebug      # host app APK
./gradlew :sample:installDebug       # install on a running emulator or phone
```

The host app starts `MainActivity`, which loads the bundled map data and shows
`FoodienodCarMap` full screen. Tap a car to select it and see the driver and
destination.

The unit tests cover: data loading, 1,000 cars, determinism, valid bounds,
bounded per-tick movement, respawn keeping 1,000 cars, slow-frame clamping,
speed scaling, Arrow `Either` selection errors, and GeoJSON output.

## Notes

- The board agent (pi05) wrote the first draft on the Raspberry Pi, which has
  no JDK or Android SDK. The Mac built the module and ran the tests.
- OpenFreeMap tiles are loaded at runtime; no tile data is bundled.
- Keep `assets/map/roads.json`, `contract.json`, and `drivers.json` in step
  with `components/map/shared/` (run the shared generators, then copy the files).
