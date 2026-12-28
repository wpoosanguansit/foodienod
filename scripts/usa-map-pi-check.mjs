// Plain Node checks for the USA map component that can run on the Pi boards
// (no Lean, Android SDK, or Xcode needed). Usage:
//   node scripts/usa-map-pi-check.mjs [--role web|android|ios|proofs|all]
// Each role prints PASS/FAIL lines and a summary; exit code 1 on any failure.
import { readFileSync, existsSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const roleArg = process.argv.indexOf("--role");
const role = roleArg >= 0 && process.argv[roleArg + 1] ? process.argv[roleArg + 1] : "all";
const validRoles = ["web", "android", "ios", "proofs", "all"];
if (!validRoles.includes(role)) {
  console.error(`Unknown role "${role}". Use one of: ${validRoles.join(", ")}`);
  process.exit(2);
}

let passed = 0;
let failed = 0;
const pass = (msg) => {
  passed += 1;
  console.log(`PASS ${msg}`);
};
const fail = (msg) => {
  failed += 1;
  console.log(`FAIL ${msg}`);
};
const check = (condition, msg) => (condition ? pass(msg) : fail(msg));
const read = (rel) => readFileSync(join(root, rel), "utf8");
const exists = (rel) => existsSync(join(root, rel));

function checkJson(rel, label) {
  if (!exists(rel)) {
    fail(`${label} missing (${rel})`);
    return null;
  }
  try {
    pass(`${label} exists and is valid JSON`);
    return JSON.parse(read(rel));
  } catch (error) {
    fail(`${label} is not valid JSON: ${error.message}`);
    return null;
  }
}

function requireTokens(rel, tokens) {
  if (!exists(rel)) {
    fail(`missing ${rel}`);
    return;
  }
  const text = read(rel);
  pass(`exists ${rel}`);
  for (const token of tokens) check(text.includes(token), `${rel} contains "${token}"`);
}

function requireFiles(files) {
  for (const rel of files) check(exists(rel), `exists ${rel}`);
}

// --- Shared data and contract -------------------------------------------------
const sharedFiles = ["contract.json", "regions.json", "places.json"];
const contract = checkJson("components/usa-map/shared/contract.json", "shared contract");
const regions = checkJson("components/usa-map/shared/regions.json", "shared regions");
const places = checkJson("components/usa-map/shared/places.json", "shared places");

if (contract) {
  check(contract.provider?.styleUrl === "https://tiles.openfreemap.org/styles/liberty", "contract style URL is OpenFreeMap Liberty");
  check(contract.provider?.geocoder === "https://nominatim.openstreetmap.org", "contract geocoder is Nominatim");
  check(contract.board?.radiusMeters === 150, "contract posting radius is 150 m");
  check(contract.board?.cellDegrees === 0.0015, "contract board cell is 0.0015 degrees");
  check(contract.board?.maxTextLength === 280, "contract max text length is 280");
  check(contract.board?.maxSnapshotBytes === 5242880 && contract.board?.maxVideoBytes === 26214400, "contract media limits are 5 MB / 25 MB");
  check(contract.board?.maxPostsPerBoard === 200, "contract max posts per board is 200");
  check(contract.view?.fallbackZoom === 3.2 && contract.view?.fallbackZoom === 3.2 && contract.view?.locationZoom === 16, "contract fallback zoom 3.2 and location zoom 16");
  check(contract.drill?.levelMinZoom?.state === 5 && contract.drill?.levelMinZoom?.city === 10 && contract.drill?.levelMinZoom?.address === 15, "contract drill thresholds are 5 / 10 / 15");
  check(contract.zk?.kdf === "PBKDF2-SHA256" && contract.zk?.iterations === 210000 && contract.zk?.cipher === "AES-256-GCM", "contract ZK is PBKDF2-SHA256 x210000 + AES-256-GCM");
  check(contract.freenet?.relayPath === "/api/usa/freenet", "contract relay path is /api/usa/freenet");
}
if (regions) {
  check(regions.states?.length === 51, "regions have 51 states");
  check(new Set((regions.states || []).map((s) => s.code)).size === 51, "state codes are unique");
  check(regions.cities?.length === 80, "regions have 80 cities");
}
if (places) {
  check(places.places?.length === 18, "places have 18 restaurants/cafés");
  check(new Set((places.places || []).map((p) => p.id)).size === 18, "place ids are unique");
}

function checkParity(dir, label) {
  for (const name of sharedFiles) {
    const target = `${dir}/${name}`;
    if (!exists(target)) {
      fail(`${label} copy ${target} is missing`);
      continue;
    }
    check(read(target) === read(`components/usa-map/shared/${name}`), `${label} ${name} matches components/usa-map/shared`);
  }
}

// --- Web ----------------------------------------------------------------------
if (role === "web" || role === "all") {
  console.log("\n# web role");
  requireFiles([
    "components/usa-map/web/rules.ts",
    "components/usa-map/web/zk.ts",
    "components/usa-map/web/freenet.ts",
    "components/usa-map/web/geo-runtime.ts",
    "components/usa-map/web/map-view.ts",
    "server/usa-store.js",
    "server/index.js",
    "server/render.js",
    "src/state.js",
    "src/logic.js",
    "src/client/main.js",
    "assets/usa-map.css",
    "index.html",
    "tests/usa-map-web.test.ts",
    "scripts/usa-map-cdp-check.mjs",
  ]);
  requireTokens("components/usa-map/web/rules.ts", [
    "haversineMeters",
    "canPostToBoard",
    "boardIdFor",
    "boardCenterFor",
    "levelForZoom",
    "validatePost",
    "mergePosts",
    "cleanPost",
    "makePostId",
    "searchLocal",
    "initialView",
  ]);
  requireTokens("components/usa-map/web/zk.ts", ["PBKDF2", "AES-GCM", "deriveKey", "sealWithPreparedKey", "openPayloadPromise"]);
  requireTokens("components/usa-map/web/freenet.ts", ["createRelayTransport", "freenetBoardAddress", "publishPost", "fetchBoard"]);
  requireTokens("components/usa-map/web/map-view.ts", ["createUsaMap", "locateMe", "showCountry", "flyToAddress", "setBoard", "places", "MapLibre", "styleUrl"]);
  requireTokens("server/usa-store.js", ["createUsaStore", "publish", "saveMedia", "getMedia", "mergePosts"]);
  requireTokens("server/index.js", ["/api/usa/freenet/", "/api/usa/media", "applyUsaPost", "/htmx/usa-", "action === \"location\"", "action === \"drill\"", "decodeURIComponent"]);
  requireTokens("server/render.js", ["usaControlsHtml", "usaSection", "data-usa-locate", "data-zk-open"]);
  requireTokens("src/state.js", ["createUsaState", "applyUsaLocation", "applyUsaDrill", "resetUsaDrill"]);
  requireTokens("src/client/main.js", ["createUsaMap", "queueUsaRequest", "reportUsaLocation", "reportUsaDrill", "sealWithPreparedKey", "openPost"]);
  requireTokens("tests/usa-map-web.test.ts", [
    "USA shared contract and data",
    "default view is the user location",
    "distance and the 150 m board posting radius",
    "zero-knowledge sealing hides the note and media",
    "Freenet relay transport publishes and fetches board state",
  ]);
}

// --- Android ------------------------------------------------------------------
if (role === "android" || role === "all") {
  console.log("\n# android role");
  const base = "components/usa-map/mobile/android";
  requireFiles([
    `${base}/settings.gradle.kts`,
    `${base}/build.gradle.kts`,
    `${base}/gradle.properties`,
    `${base}/gradlew`,
    `${base}/gradle/wrapper/gradle-wrapper.properties`,
    `${base}/usamap/build.gradle.kts`,
    `${base}/usamap/src/main/AndroidManifest.xml`,
    `${base}/usamap/src/main/java/com/foodienod/usamap/core/UsaModels.kt`,
    `${base}/usamap/src/main/java/com/foodienod/usamap/core/UsaRules.kt`,
    `${base}/usamap/src/main/java/com/foodienod/usamap/core/UsaDataLoader.kt`,
    `${base}/usamap/src/main/java/com/foodienod/usamap/core/UsaBoardJson.kt`,
    `${base}/usamap/src/main/java/com/foodienod/usamap/core/UsaZk.kt`,
    `${base}/usamap/src/main/java/com/foodienod/usamap/core/UsaRelay.kt`,
    `${base}/usamap/src/main/java/com/foodienod/usamap/ui/UsaMapState.kt`,
    `${base}/usamap/src/main/java/com/foodienod/usamap/ui/UsaMap.kt`,
    `${base}/usamap/src/test/java/com/foodienod/usamap/core/UsaRulesTest.kt`,
    `${base}/sample/build.gradle.kts`,
    `${base}/sample/src/main/AndroidManifest.xml`,
    `${base}/sample/src/main/java/com/foodienod/usamap/sample/MainActivity.kt`,
    `${base}/README.md`,
  ]);
  checkParity(`${base}/usamap/src/main/assets/usa`, "android assets");
  checkParity(`${base}/usamap/src/test/resources/usa`, "android test resources");
  requireTokens(`${base}/usamap/build.gradle.kts`, ["com.foodienod.usamap", "arrow-core:2.0.0", "org.maplibre.gl:android-sdk:11.8.0", "activity-compose", "compose"]);
  requireTokens(`${base}/usamap/src/main/AndroidManifest.xml`, ["ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION", "INTERNET"]);
  requireTokens(`${base}/usamap/src/main/java/com/foodienod/usamap/core/UsaRules.kt`, [
    "haversineMeters",
    "canPostToBoard",
    "boardIdFor",
    "boardCenterFor",
    "levelForZoom",
    "validatePost",
    "mergePosts",
    "postsForBoard",
    "searchLocal",
    "initialView",
    "makePostId",
  ]);
  requireTokens(`${base}/usamap/src/main/java/com/foodienod/usamap/core/UsaZk.kt`, ["PBKDF2WithHmacSHA256", "AES/GCM/NoPadding", "prepareKey", "sealPayloadWithKey", "openPayload", "encryptBytes", "decryptBytes"]);
  requireTokens(`${base}/usamap/src/main/java/com/foodienod/usamap/core/UsaRelay.kt`, ["interface FreenetTransport", "RelayFreenetTransport", "fetchBoard", "publishPost", "uploadMedia", "fetchMedia", "/api/usa/media"]);
  requireTokens(`${base}/usamap/src/main/java/com/foodienod/usamap/ui/UsaMap.kt`, ["fun FoodienodUsaMap", "MapView", "CircleLayer", "Use my location", "Post to my board", "Open sealed post"]);
  requireTokens(`${base}/usamap/src/test/java/com/foodienod/usamap/core/UsaRulesTest.kt`, [
    "sharedContractAndDataMatchLeanSeedProofs",
    "defaultViewIsLocationOrUsaFallback",
    "drillLevelsFollowZoomThresholds",
    "distanceAndBoardRadiusHoldAtTheBoundary",
    "mergeIsCommutativeIdempotentAndKeepsTheNewestPost",
    "sealedPostFromWebOpensOnAndroidAndBack",
  ]);
}

// --- iOS ----------------------------------------------------------------------
if (role === "ios" || role === "all") {
  console.log("\n# ios role");
  const base = "components/usa-map/mobile/ios";
  requireFiles([
    `${base}/Package.swift`,
    `${base}/Package.resolved`,
    `${base}/Sources/FoodienodUsaMapCore/UsaModels.swift`,
    `${base}/Sources/FoodienodUsaMapCore/UsaData.swift`,
    `${base}/Sources/FoodienodUsaMapCore/UsaRules.swift`,
    `${base}/Sources/FoodienodUsaMapCore/UsaBoardJSON.swift`,
    `${base}/Sources/FoodienodUsaMapCore/UsaZk.swift`,
    `${base}/Sources/FoodienodUsaMapCore/UsaRelay.swift`,
    `${base}/Sources/FoodienodUsaMapUI/UsaMapController.swift`,
    `${base}/Sources/FoodienodUsaMapUI/UsaMapRepresentable.swift`,
    `${base}/Sources/FoodienodUsaMapUI/UsaMapView.swift`,
    `${base}/Tests/FoodienodUsaMapCoreTests/UsaMapCoreTests.swift`,
    `${base}/scripts/static-check.mjs`,
    `${base}/README.md`,
  ]);
  checkParity(`${base}/Sources/FoodienodUsaMapCore/Resources`, "ios resources");
  requireTokens(`${base}/Package.swift`, ["FoodienodUsaMapCore", "FoodienodUsaMapUI", "https://github.com/bow-swift/bow.git", "exact: \"0.8.0\"", "maplibre-gl-native-distribution"]);
  requireTokens(`${base}/Sources/FoodienodUsaMapCore/UsaRules.swift`, [
    "haversineMeters",
    "canPostToBoard",
    "boardIdFor",
    "boardCenterFor",
    "levelForZoom",
    "validatePost",
    "mergePosts",
    "postsForBoard",
    "searchLocal",
    "initialView",
    "makePostId",
    "Option<Place>",
  ]);
  requireTokens(`${base}/Sources/FoodienodUsaMapCore/UsaZk.swift`, ["PBKDF2-SHA256", "CCKeyDerivationPBKDF", "AES.GCM.seal", "AES.GCM.open", "prepareKey", "encryptBytes", "decryptBytes"]);
  requireTokens(`${base}/Sources/FoodienodUsaMapCore/UsaRelay.swift`, ["protocol FreenetTransport", "RelayFreenetTransport", "fetchBoard", "publishPost", "uploadMedia", "fetchMedia", "/api/usa/media"]);
  requireTokens(`${base}/Sources/FoodienodUsaMapUI/UsaMapView.swift`, ["FoodienodUsaMapScreen", "FoodienodUsaMapView", "UsaMapRepresentable", "Show this address", "Open sealed post"]);
  const tests = exists(`${base}/Tests/FoodienodUsaMapCoreTests/UsaMapCoreTests.swift`)
    ? read(`${base}/Tests/FoodienodUsaMapCoreTests/UsaMapCoreTests.swift`)
    : "";
  for (const name of [
    "testSharedContractAndDataMatchLeanSeedProofs",
    "testDefaultViewIsLocationOrUsaFallback",
    "testDrillLevelsFollowZoomThresholds",
    "testDistanceAndBoardRadiusHoldAtTheBoundary",
    "testMergeIsCommutativeIdempotentAndKeepsTheNewestPost",
    "testSealedPostFromWebOpensOnIOSAndBack",
  ]) {
    check(tests.includes(name), `iOS tests contain ${name}`);
  }
}

// --- Proofs -------------------------------------------------------------------
if (role === "proofs" || role === "all") {
  console.log("\n# proofs role");
  requireFiles([
    "proofs/UsaMap.lean",
    "proofs/UsaSeedData.lean",
    "proofs/README.md",
    "scripts/lean-usa-data.mjs",
    "scripts/run-lean.mjs",
    "scripts/check-proof-map.mjs",
  ]);
  if (exists("proofs/UsaMap.lean")) {
    const lean = read("proofs/UsaMap.lean");
    const theoremCount = (lean.match(/^theorem\s/gm) || []).length;
    check(theoremCount === 51, `proofs/UsaMap.lean has 51 theorems (${theoremCount})`);
    check(!/\bsorry\b/.test(lean), "proofs/UsaMap.lean has no sorry");
    for (const name of ["usa_level_country", "usa_within_radius_iff", "usa_can_post_iff", "usa_board_cap_at_200", "usa_pick_newer_comm", "usa_zk_no_plaintext", "usa_find_state_mem"]) {
      check(lean.includes(name), `proofs/UsaMap.lean mentions ${name}`);
    }
  }
  if (exists("proofs/UsaSeedData.lean")) {
    const seed = read("proofs/UsaSeedData.lean");
    const theoremCount = (seed.match(/^theorem\s/gm) || []).length;
    check(theoremCount === 20, `proofs/UsaSeedData.lean has 20 theorems (${theoremCount})`);
    check(!/\bsorry\b/.test(seed), "proofs/UsaSeedData.lean has no sorry");
  }
  requireTokens("scripts/run-lean.mjs", ["UsaMap.lean", "UsaSeedData.lean"]);
  requireTokens("scripts/check-proof-map.mjs", ["UsaMap.lean", "UsaSeedData.lean"]);
  requireTokens("proofs/README.md", ["UsaMap.lean", "UsaSeedData.lean", "444"]);
  if (exists("package.json")) {
    requireTokens("package.json", ["lean-usa-data.mjs", "run-lean.mjs", "check-proof-map.mjs"]);
  }
}

console.log(`\nUSA map pi check (role=${role}): ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
