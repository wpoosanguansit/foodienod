# iOS Simulator sample

Small host app for `FoodienodUsaMapScreen`. It uses the local package `..` and
the OpenFreeMap Bright style.

Requires `xcodegen` (`brew install xcodegen`) and a booted iOS Simulator. Start
the relay in the repository root first:

```bash
PORT=4173 node server/index.js
```

Then, in this folder:

```bash
xcodegen generate
xcodebuild -project UsaSample.xcodeproj -scheme UsaSample \
  -destination 'platform=iOS Simulator,name=iPhone 15' \
  -derivedDataPath /tmp/usa-ios-sample-dd build
xcrun simctl install booted /tmp/usa-ios-sample-dd/Build/Products/Debug-iphonesimulator/UsaSample.app
xcrun simctl privacy booted grant location com.foodienod.usamap.sample
xcrun simctl location booted set 37.7749,-122.4194
xcrun simctl launch booted com.foodienod.usamap.sample
```

`NSAllowsArbitraryLoads` is set only in this sample so the Simulator can reach
the plain-HTTP local relay; a real app should use HTTPS.

`xcodegen` writes `App/Info.plist` from the `info.properties` block in
`project.yml`, including `UILaunchScreen` and
`NSLocationWhenInUseUsageDescription`. Without `UILaunchScreen` the Simulator
runs the app letterboxed, and without the location usage string the permission
prompt does not work.

Set `USA_SAMPLE_BOARD=sb-tartine` in the launch environment to open a sample
board in the floating panel on launch:

```bash
SIMCTL_CHILD_USA_SAMPLE_BOARD=sb-tartine xcrun simctl launch booted com.foodienod.usamap.sample
```
