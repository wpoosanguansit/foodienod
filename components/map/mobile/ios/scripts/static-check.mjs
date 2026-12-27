// Static checks for the iOS map component. Run on the board (no Swift toolchain):
//   node components/map/mobile/ios/scripts/static-check.mjs
// Validates JSON, resource copies, package wiring, required files and basic Swift tokens.
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, relative } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const shared = join(root, "..", "..", "shared");

let failures = 0;
const pass = (msg) => console.log(`ok   ${msg}`);
const fail = (msg) => {
  failures += 1;
  console.error(`FAIL ${msg}`);
};
const check = (condition, msg) => (condition ? pass(msg) : fail(msg));

// 1. JSON validity and shared parity.
function readJson(path, label) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    fail(`${label} is not valid JSON: ${error.message}`);
    return null;
  }
}

const contractPath = join(root, "Sources/FoodienodMapCore/Resources/contract.json");
const roadsPath = join(root, "Sources/FoodienodMapCore/Resources/roads.json");
const contract = readJson(contractPath, "bundled contract.json");
const roads = readJson(roadsPath, "bundled roads.json");

if (contract) {
  check(contract.provider?.styleUrl === "https://tiles.openfreemap.org/styles/liberty", "style URL matches OpenFreeMap");
  check(contract.simulation?.carCount === 1000, "contract carCount is 1000");
  check(contract.simulation?.tickHz === 20, "contract tickHz is 20");
  check(contract.simulation?.seed === 20261227, "contract seed is 20261227");
  check(JSON.stringify(contract.simulation?.speedScales) === JSON.stringify([0.5, 1, 2, 4]), "speed scales are [0.5,1,2,4]");
  check(contract.rendering?.maxUpdateHz === 20, "maxUpdateHz is 20");
  check(contract.colors?.selected === "#0057ff" && contract.colors?.stroke === "#ffffff", "colors present");
}
if (roads) {
  check(roads.roads?.length === 613, "roads.json has 613 roads");
  const points = (roads.roads || []).reduce((n, r) => n + (r.points?.length || 0), 0);
  check(points === 4914, `roads.json has 4914 points (got ${points})`);
  const bad = (roads.roads || []).find((r) => !Array.isArray(r.points) || r.points.length < 2 || r.points.some((p) => !Array.isArray(p) || p.length !== 2));
  check(!bad, "all road points are [lng, lat] pairs");
}
const drivers = readJson(join(root, "Sources/FoodienodMapCore/Resources/drivers.json"), "bundled drivers.json");
if (drivers) {
  check(drivers.drivers?.length === 1000, "drivers.json has 1000 drivers");
  check(drivers.drivers?.filter((d) => d.destination != null).length === 402, "402 drivers reported a destination");
}
for (const name of ["contract.json", "roads.json", "drivers.json"]) {
  const sharedFile = join(shared, name);
  if (existsSync(sharedFile)) {
    const same = readFileSync(sharedFile, "utf8") === readFileSync(join(root, "Sources/FoodienodMapCore/Resources", name), "utf8");
    check(same, `${name} copy matches components/map/shared`);
  } else {
    pass(`shared ${name} not present in this checkout; skipped parity`);
  }
}

// 2. Package manifest wiring.
const pkg = readFileSync(join(root, "Package.swift"), "utf8");
check(pkg.includes('name: "FoodienodMap"'), "package name is FoodienodMap");
check(pkg.includes("https://github.com/bow-swift/bow.git") && pkg.includes('exact: "0.8.0"'), "Bow 0.8.0 dependency");
check(pkg.includes("https://github.com/maplibre/maplibre-gl-native-distribution.git"), "MapLibre iOS dependency");
check(pkg.includes('name: "FoodienodMapCore"') && pkg.includes('name: "FoodienodMapUI"'), "core and UI targets");
check(pkg.includes(".copy(\"Resources/contract.json\")") && pkg.includes(".copy(\"Resources/roads.json\")") && pkg.includes(".copy(\"Resources/drivers.json\")"), "JSON resources bundled");
check(pkg.includes(".iOS(.v15)"), "iOS 15 platform");

// 3. Required files and Swift tokens.
const requiredFiles = {
  "Sources/FoodienodMapCore/MapContract.swift": ["public struct MapContract", "MapResources", "Either<MapDataError", "public struct DriverProfile", "loadDrivers"],
  "Sources/FoodienodMapCore/OpenFreeMap.swift": ["tiles.openfreemap.org/styles/liberty", "OpenFreeMap © OpenMapTiles Data from OpenStreetMap"],
  "Sources/FoodienodMapCore/Mulberry32.swift": ["0x6D2B79F5", "public mutating func next()"],
  "Sources/FoodienodMapCore/RoadNetwork.swift": ["cumulativeRoadMeters", "111320", "110570"],
  "Sources/FoodienodMapCore/CarSimulation.swift": ["public final class CarSimulation", "public func tick", "public func nearestCar", "Option<Int>", "car-%04d"],
  "Sources/FoodienodMapCore/CarGeoJSONBuilder.swift": ["CarGeometryBuffer", "CarGeoJSONBuilder", "FeatureCollection", "removeAll(keepingCapacity: true)"],
  "Sources/FoodienodMapUI/FoodienodMapController.swift": ["public final class FoodienodMapController", "DispatchSourceTimer", "togglePause", "cycleSpeedScale", "setFollowing", "selectNearest", "deinit"],
  "Sources/FoodienodMapUI/FoodienodMapRepresentable.swift": ["MLNMapView", "MLNShapeSource", "MLNCircleStyleLayer", "didFinishLoading", "dismantleUIView", "source.shape = shape", "handleTap", "foodienod-destination", "DriverPopupView"],
  "Sources/FoodienodMapUI/FoodienodMapView.swift": ["public struct FoodienodMapView", "FoodienodMapScreen", "MapResources.load()", "onAppear", "onDisappear", "scenePhase", "zoomButton"],
  "Tests/FoodienodMapCoreTests/SimulationTests.swift": ["final class SimulationTests", "testCarCountStaysAt1000AfterRespawns", "testSlowFrameDoesNotJump", "testMulberry32MatchesSharedReference", "testDriversAndDestinationsLoad"]
};
for (const [rel, tokens] of Object.entries(requiredFiles)) {
  const file = join(root, rel);
  if (!existsSync(file)) {
    fail(`missing ${rel}`);
    continue;
  }
  const text = readFileSync(file, "utf8");
  check(true, `exists ${rel}`);
  for (const token of tokens) {
    check(text.includes(token), `${rel} contains "${token}"`);
  }
  // Rough brace balance, ignoring string interpolation is enough for these files.
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (const ch of text) {
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth += 1;
    else if (ch === "}") depth -= 1;
    if (depth < 0) break;
  }
  check(depth === 0, `${rel} has balanced braces`);
}
for (const uiFile of ["FoodienodMapController.swift", "FoodienodMapRepresentable.swift", "FoodienodMapView.swift"]) {
  const text = readFileSync(join(root, "Sources/FoodienodMapUI", uiFile), "utf8");
  check(text.startsWith("#if os(iOS)") && text.trimEnd().endsWith("#endif"), `${uiFile} is guarded for iOS`);
}
check(readdirSync(join(root, "Sources/FoodienodMapCore")).filter((f) => f.endsWith(".swift")).length === 6, "six core Swift source files");

// 4. README.
const readme = join(root, "README.md");
check(existsSync(readme), "README.md exists");
if (existsSync(readme)) {
  const text = readFileSync(readme, "utf8");
  check(text.includes("swift test") && text.includes("FoodienodMapScreen") && text.includes("static-check.mjs"), "README has build, usage and checks");
}

console.log(`checked ${relative(process.cwd(), root) || "."}`);
if (failures > 0) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
console.log("all static checks passed");
