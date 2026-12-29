// Static checks for the iOS USA map component. Run on a board (no Swift toolchain):
//   node components/usa-map/mobile/ios/scripts/static-check.mjs
// Also usable on any machine; validates JSON parity, package wiring, required
// files, cross-platform rule tokens, and balanced braces.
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

function readJson(path, label) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    fail(`${label} is not valid JSON: ${error.message}`);
    return null;
  }
}

const resources = "Sources/FoodienodUsaMapCore/Resources";
const contract = readJson(join(root, resources, "contract.json"), "bundled contract.json");
const regions = readJson(join(root, resources, "regions.json"), "bundled regions.json");
const places = readJson(join(root, resources, "places.json"), "bundled places.json");
const boards = readJson(join(root, resources, "boards.json"), "bundled boards.json");

if (contract) {
  check(contract.provider?.styleUrl === "https://tiles.openfreemap.org/styles/bright", "style URL matches OpenFreeMap Bright");
  check(contract.board?.radiusMeters === 150, "board radius is 150 m");
  check(contract.board?.cellDegrees === 0.0015, "board cell is 0.0015 degrees");
  check(contract.board?.maxTextLength === 280, "max text length is 280");
  check(contract.board?.maxSnapshotBytes === 5242880 && contract.board?.maxVideoBytes === 26214400, "snapshot and video limits match");
  check(contract.board?.maxPostsPerBoard === 200, "max posts per board is 200");
  check(contract.view?.fallbackZoom === 3.2 && contract.view?.locationZoom === 16, "fallback zoom 3.2 and location zoom 16");
  check(contract.drill?.levelMinZoom?.state === 5 && contract.drill?.levelMinZoom?.city === 10 && contract.drill?.levelMinZoom?.address === 15, "drill thresholds 5/10/15");
  check(contract.zk?.kdf === "PBKDF2-SHA256" && contract.zk?.iterations === 210000 && contract.zk?.cipher === "AES-256-GCM", "ZK parameters match the contract");
  check(contract.freenet?.relayPath === "/api/usa/freenet", "relay path is /api/usa/freenet");
}
if (regions) {
  check(regions.states?.length === 51, "regions.json has 51 states");
  check(new Set((regions.states || []).map((s) => s.code)).size === 51, "state codes are unique");
  check(regions.cities?.length === 80, "regions.json has 80 cities");
}
if (places) {
  check(places.places?.length === 18, "places.json has 18 places");
  check(new Set((places.places || []).map((p) => p.id)).size === 18, "place ids are unique");
}
if (boards) {
  check(boards.boards?.length === 6, "boards.json has 6 sample boards");
  check(new Set((boards.boards || []).map((b) => b.id)).size === 6, "sample board ids are unique");
  check(
    (boards.boards || []).every((b) => b.boardId === `b:${Math.floor(b.center.lng / 0.0015)}:${Math.floor(b.center.lat / 0.0015)}`),
    "each sample board id matches the cell of its center",
  );
}
for (const name of ["contract.json", "regions.json", "places.json", "boards.json"]) {
  const sharedFile = join(shared, name);
  if (existsSync(sharedFile)) {
    const same = readFileSync(sharedFile, "utf8") === readFileSync(join(root, resources, name), "utf8");
    check(same, `${name} copy matches components/usa-map/shared`);
  } else {
    pass(`shared ${name} not present in this checkout; skipped parity`);
  }
}

// Package manifest wiring.
const pkg = readFileSync(join(root, "Package.swift"), "utf8");
check(pkg.includes('name: "FoodienodUsaMap"'), "package name is FoodienodUsaMap");
check(pkg.includes("https://github.com/bow-swift/bow.git") && pkg.includes('exact: "0.8.0"'), "Bow 0.8.0 dependency");
check(pkg.includes("https://github.com/maplibre/maplibre-gl-native-distribution.git"), "MapLibre iOS dependency");
check(pkg.includes('name: "FoodienodUsaMapCore"') && pkg.includes('name: "FoodienodUsaMapUI"'), "core and UI targets");
check(pkg.includes('.copy("Resources/contract.json")') && pkg.includes('.copy("Resources/regions.json")') && pkg.includes('.copy("Resources/places.json")') && pkg.includes('.copy("Resources/boards.json")'), "JSON resources bundled");
check(pkg.includes(".iOS(.v15)"), "iOS 15 platform");

// Required files and Swift tokens.
const requiredFiles = {
  "Sources/FoodienodUsaMapCore/UsaModels.swift": ["public struct UsaContract", "public struct BoardPost", "public struct ZkEnvelope", "public struct DrillState", "public struct Place"],
  "Sources/FoodienodUsaMapCore/UsaData.swift": ["public enum UsaResources", "Either<UsaError, UsaData>", "public static func load()"],
  "Sources/FoodienodUsaMapCore/UsaRules.swift": [
    "public static func haversineMeters",
    "public static func canPostToBoard",
    "public static func boardIdFor",
    "public static func levelForZoom",
    "public static func validatePost",
    "public static func mergePosts",
    "public static func makePostId",
    "public static func sampleBoardPosts",
    "public static func nearestSampleBoard",
    "public static func recentMessageBadge",
    "boardPinClusterRadius",
    "Option<StateRegion>",
    "Option<Place>",
  ],
  "Sources/FoodienodUsaMapCore/UsaBoardJSON.swift": ["public enum UsaBoardJSON", "cleanPost", "boardState(from"],
  "Sources/FoodienodUsaMapCore/UsaZk.swift": ["PBKDF2-SHA256", "CCKeyDerivationPBKDF", "AES.GCM.seal", "AES.GCM.open", "public static func prepareKey", "public static func encryptBytes", "public static func decryptBytes"],
  "Sources/FoodienodUsaMapCore/UsaRelay.swift": ["public protocol FreenetTransport", "RelayFreenetTransport", "fetchBoard", "api/usa/media", "publishPost", "uploadMedia"],
  "Sources/FoodienodUsaMapUI/UsaMapController.swift": ["public final class UsaMapController", "CLLocationManagerDelegate", "requestCurrentLocation", "setLocation", "onMapTap", "func publish(", "openPost", "UsaZk.prepareKey", "UsaZk.openPayload", "selectSampleBoard", "sampleGuide", "quickPost", "openOwnBoard", "panelRequest"],
  "Sources/FoodienodUsaMapUI/UsaMapRepresentable.swift": ["MLNMapView", "MLNShapeSource", "MLNCircleStyleLayer", "MLNSymbolStyleLayer", "didFinishLoading", "dismantleUIView", "usa-places", "usa-user", "usa-board-pins", "usa-board-clusters-layer", "boardPinImage", "usa-sample-view"],
  "Sources/FoodienodUsaMapUI/UsaMapView.swift": ["public struct FoodienodUsaMapScreen", "public struct FoodienodUsaMapView", "UsaMapRepresentable", "Show this address", "UsaMediaPicker", "Open sealed post", "How to add a simple post to this board", "Show board", "Leave a message on this board", "More options: photo, video, or sealed post"],
  "Tests/FoodienodUsaMapCoreTests/UsaMapCoreTests.swift": ["final class UsaMapCoreTests", "testDefaultViewIsLocationOrUsaFallback", "testDrillLevelsFollowZoomThresholds", "testDistanceAndBoardRadiusHoldAtTheBoundary", "testSealedPostFromWebOpensOnIOSAndBack", "testZeroKnowledgeSealsPostAndMediaAndOpensOnlyWithPassphrase", "testSampleBoardsAreSeededAtTheirCell", "testBoardPinsShowRecentMessageCountsAndClusterWhenClose"],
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
for (const uiFile of ["UsaMapController.swift", "UsaMapRepresentable.swift", "UsaMapView.swift"]) {
  const text = readFileSync(join(root, "Sources/FoodienodUsaMapUI", uiFile), "utf8");
  check(text.startsWith("#if os(iOS)") && text.trimEnd().endsWith("#endif"), `${uiFile} is guarded for iOS`);
}
check(readdirSync(join(root, "Sources/FoodienodUsaMapCore")).filter((f) => f.endsWith(".swift")).length === 6, "six core Swift source files");

// README.
const readme = join(root, "README.md");
check(existsSync(readme), "README.md exists");
if (existsSync(readme)) {
  const text = readFileSync(readme, "utf8");
  check(text.includes("xcodebuild") && text.includes("FoodienodUsaMapScreen") && text.includes("static-check.mjs"), "README has build, usage and checks");
}

console.log(`checked ${relative(process.cwd(), root) || "."}`);
if (failures > 0) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
console.log("all static checks passed");
