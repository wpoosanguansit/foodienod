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
const sharedFiles = ["contract.json", "regions.json", "places.json", "boards.json"];
const contract = checkJson("components/usa-map/shared/contract.json", "shared contract");
const regions = checkJson("components/usa-map/shared/regions.json", "shared regions");
const places = checkJson("components/usa-map/shared/places.json", "shared places");
const boards = checkJson("components/usa-map/shared/boards.json", "shared sample boards");

if (contract) {
  check(contract.provider?.styleUrl === "https://tiles.openfreemap.org/styles/bright", "contract style URL is OpenFreeMap Bright");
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
  check(contract.mailbox?.priceMicros === 10000 && contract.mailbox?.currency === "USD" && contract.mailbox?.periodDays === 30, "contract mailbox costs 10000 micros ($0.01) per 30 days");
  check(contract.mailbox?.trialMicros === 0, "contract mailbox wallet starts with no free credit");
  check(contract.mailbox?.maxMailboxesPerBoard === 12 && contract.mailbox?.maxMessagesPerMailbox === 100 && contract.mailbox?.maxNameLength === 40 && contract.mailbox?.maxTextLength === 280, "contract mailbox caps are 12 per board, 100 messages, 40-char name, 280-char text");
  check(contract.mailbox?.keyAlg === "ECDH-P256" && contract.mailbox?.kdf === "HKDF-SHA256" && contract.mailbox?.cipher === "AES-256-GCM" && contract.mailbox?.hkdfInfo === "foodienod-mailbox-v1" && contract.mailbox?.envelopeVersion === 1, "contract mailbox encryption is ECDH-P256 + HKDF-SHA256 + AES-256-GCM v1");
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
if (boards && contract && places) {
  const cell = contract.board?.cellDegrees || 0.0015;
  const list = boards.boards || [];
  check(list.length === 6, "sample boards: 6 boards pinned on the map");
  check(new Set(list.map((b) => b.id)).size === 6, "sample board ids are unique");
  check(
    list.every((b) => b.boardId === `b:${Math.floor(b.center.lng / cell)}:${Math.floor(b.center.lat / cell)}`),
    "each sample board id matches the cell of its center",
  );
  check(
    list.every((b) => (places.places || []).some((p) => p.id === b.placeId)),
    "each sample board points at a sample restaurant",
  );
  check(
    list.every((b) => (b.posts || []).length >= 2 && b.posts.every((p) => p.text && p.text.length <= contract.board.maxTextLength)),
    "each sample board has short sample posts",
  );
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
    "components/usa-map/web/mailbox.ts",
    "components/usa-map/web/freenet.ts",
    "components/usa-map/web/geo-runtime.ts",
    "components/usa-map/web/map-view.ts",
    "server/usa-store.js",
    "server/usa-mailboxes.js",
    "server/payments/index.js",
    "server/payments/demo.js",
    "server/payments/stripe.js",
    "server/payments/unconfigured.js",
    "server/payments/options.js",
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
  requireTokens("components/usa-map/web/mailbox.ts", ["createMailboxIdentity", "prepareMailboxKey", "sealMailboxPayload", "openMailboxEnvelope", "encryptMailboxMedia", "encryptBytes", "decryptBytes", "ECDH", "HKDF"]);
  requireTokens("components/usa-map/web/rules.ts", ["mailboxPriceText", "mailboxActive", "validMailboxName", "cleanMailboxEnvelope", "validateMailboxText", "isValidOwnerKey"]);
  requireTokens("server/usa-mailboxes.js", ["createMailboxStore", "getOrCreateWallet", "listBoard", "addMessage", "renew", "priceMicros", "hashToken", "renewHash", "recordPayment", "creditPayment", "pendingPayments"]);
  requireTokens("server/payments/index.js", ["PAYMENT_PROVIDERS", "createPaymentProvider", "resolvePaymentProviderName", "USA_PAYMENT_PROVIDER", "demo", "stripe", "circle", "unconfigured"]);
  requireTokens("server/payments/unconfigured.js", ["createUnconfiguredPaymentProvider", "STRIPE_SECRET_KEY", "CIRCLE_API_KEY", "USA_PAYMENT_PROVIDER=demo", "topUpOptions: []"]);
  requireTokens("server/payments/stripe.js", ["createStripePaymentProvider", "checkout/sessions", "createHmac", "timingSafeEqual", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "verifyWebhook", "fetchPayment"]);
  requireTokens("server/payments/circle.js", ["createCirclePaymentProvider", "CIRCLE_API_KEY", "paymentIntents", "transient", "verifyWebhook", "fetchPayment", "x-circle-signature", "ECDSA_SHA_256", "Circle USDC"]);
  requireTokens("server/payments/demo.js", ["createDemoPaymentProvider", "no real charge", "immediate"]);
  requireTokens("server/payments/options.js", ["parseTopUpOptions", "USA_TOPUP_PACKS_USD", "isTopUpAmount"]);
  requireTokens("server/index.js", ["/api/usa/mailboxes/wallet", "/api/usa/mailboxes/wallet/topup", "/api/usa/mailboxes/wallet/sync", "/api/usa/payments/webhook", "/api/usa/payments/", "/pay/circle/", "circleCheckoutHtml", "loadEnvFile", "/api/usa/mailboxes/create", "/api/usa/mailboxes/renew", "/messages", "canPostToBoard", "parseBoardId", "createMailboxStore", "createPaymentProvider", "syncWalletPayments", "action === \"mailbox-open\""]);
  requireTokens("server/render.js", ["usa-panel-tabs", "data-usa-panel-tab", "usa-mailbox-form", "data-usa-mailbox-open", "data-usa-mailbox-create", "data-usa-mailbox-renew", "data-mailbox-output", "data-usa-topup", "data-usa-mailbox-pay", "data-usa-mailbox-save-passwords", "circleCheckoutHtml", "data-circle-checkout", "pay-status"]);
  check(!read("server/render.js").includes("data-usa-view-board"), "the Sample boards chip section is removed from web render");
  requireTokens("src/client/main.js", ["syncUsaMailboxes", "createUsaMailbox", "renewUsaMailbox", "submitUsaMailboxMessage", "sealMailboxPayload", "openMailboxEnvelope", "decryptBytes", "MAILBOX_IDENTITY_KEY", "topUpUsaWallet", "renderMailboxTopUp", "saveMailboxKeyToPasswords", "mailboxKeyPayload", "funding.real", "USA_PAID_ID", "paymentId", "usaTopupNote", "funding.provider === \"unconfigured\""]);
  requireTokens("scripts/usa-map-cdp-check.mjs", ["personal mailbox tab", "Encrypted for the owner", "data-usa-mailbox-open", "provider top-up button", "top-up adds $5.00", "sample-board chip section is removed"]);
  requireTokens("components/usa-map/web/freenet.ts", ["createRelayTransport", "freenetBoardAddress", "publishPost", "fetchBoard"]);
  requireTokens("components/usa-map/web/rules.ts", ["sampleBoards", "sampleBoardById", "sampleBoardPosts", "nearestSampleBoard", "recentMessageBadge", "BOARD_PIN_CLUSTER_RADIUS"]);
  requireTokens("components/usa-map/web/map-view.ts", ["createUsaMap", "locateMe", "showCountry", "flyToAddress", "setBoard", "setPins", "places", "MapLibre", "styleUrl", "onBoardSelect", "usa-board-pins", "usa-board-pin", "usa-board-clusters", "setSampleBoard", "showBoard"]);
  requireTokens("server/usa-store.js", ["createUsaStore", "publish", "saveMedia", "getMedia", "mergePosts"]);
  requireTokens("server/index.js", ["/api/usa/freenet/", "/api/usa/media", "applyUsaPost", "/htmx/usa-", "action === \"location\"", "action === \"drill\"", "action === \"view\"", "decodeURIComponent"]);
  requireTokens("server/render.js", ["usaControlsHtml", "usaSection", "usaAppbar", "data-usa-locate", "data-zk-open", "usa-guide", "data-usa-view-close", "How to add a simple post to this board", "usa-quick-form", "Leave a message on this board", "More options: snapshot, video, or sealed post", "pins,"]);
  requireTokens("server/usa-store.js", ["sampleBoards", "sampleBoardPosts"]);
  requireTokens("src/state.js", ["createUsaState", "applyUsaLocation", "applyUsaDrill", "resetUsaDrill", "applyUsaView"]);
  requireTokens("src/client/main.js", ["createUsaMap", "queueUsaRequest", "reportUsaLocation", "reportUsaDrill", "sealWithPreparedKey", "openPost", "usa-view", "onBoardSelect", "setSampleBoard", "setPins", "submitUsaQuickPost", "usa-quick-form"]);
  requireTokens("tests/usa-map-web.test.ts", [
    "USA shared contract and data",
    "default view is the user location",
    "distance and the 150 m board posting radius",
    "zero-knowledge sealing hides the note and media",
    "Freenet relay transport publishes and fetches board state",
    "sample boards are pinned at their cell",
    "circle provider creates USDC intents",
    "board pins show recent message counts and cluster when close",
    "personal mailboxes charge micro-payments",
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
    "sampleBoardPosts",
    "nearestSampleBoard",
    "recentMessageBadge",
    "BOARD_PIN_CLUSTER_RADIUS",
  ]);
  requireTokens(`${base}/usamap/src/main/java/com/foodienod/usamap/core/UsaDataLoader.kt`, ["boards.json", "SampleBoard"]);
  requireTokens(`${base}/usamap/src/main/java/com/foodienod/usamap/core/UsaRules.kt`, ["formatMicros", "mailboxPriceText", "mailboxActive", "renewedExpiry", "validMailboxName", "validateMailboxText", "mailboxBoardCenter"]);
  requireTokens(`${base}/usamap/src/main/java/com/foodienod/usamap/core/UsaModels.kt`, ["MailboxConfig", "MailboxEnvelope", "MailboxMessage", "MailboxWallet", "MailboxFunding", "MailboxTopUp", "MailboxTopUpOption"]);
  requireTokens(`${base}/usamap/src/main/java/com/foodienod/usamap/core/UsaZk.kt`, ["generateMailboxIdentity", "prepareMailboxSeal", "sealMailboxPayload", "openMailboxEnvelope", "ECDH"]);
  requireTokens(`${base}/usamap/src/main/java/com/foodienod/usamap/core/UsaRelay.kt`, ["interface MailboxTransport", "fetchWallet", "topUpWallet", "createMailbox", "renewMailbox", "fetchMailboxes", "fetchMailboxMessages", "sendMailboxMessage", "/api/usa/mailboxes", "/api/usa/mailboxes/wallet/topup"]);
  requireTokens(`${base}/usamap/src/main/java/com/foodienod/usamap/ui/UsaMapState.kt`, ["selectPanelTab", "refreshMailboxes", "openMailbox", "createMailbox", "renewMailbox", "topUpWallet", "sendMailboxMessage", "mailboxTransport", "mailboxKeyExportJson"]);
  requireTokens(`${base}/usamap/src/main/java/com/foodienod/usamap/ui/UsaMap.kt`, ["saveMailboxKeyToPasswordManager", "CreatePasswordRequest", "Save key to Google Password Manager"]);
  requireTokens(`${base}/usamap/src/main/java/com/foodienod/usamap/ui/UsaMap.kt`, ["MailboxPanel", "AndroidMailboxKeyStore", "Create & pay", "Mailboxes (", "Encrypted for the owner", "Send encrypted message", "topUpWallet", "Real payments via"]);
  check(!read(`${base}/usamap/src/main/java/com/foodienod/usamap/ui/UsaMap.kt`).includes('Text("Sample boards"'), "the Sample boards chip section is removed from Android");
  requireTokens(`${base}/usamap/src/test/java/com/foodienod/usamap/core/UsaRulesTest.kt`, ["mailboxRulesPriceSealForOwnerOnlyAndRejectOtherKeys", "mailboxBoardCenterFollowsTheBoardCell"]);
  requireTokens(`${base}/usamap/src/main/java/com/foodienod/usamap/ui/UsaMapState.kt`, ["selectSampleBoard", "sampleGuide", "closeSampleBoard", "quickPost", "openOwnBoard", "panelRequest"]);
  requireTokens(`${base}/usamap/src/main/java/com/foodienod/usamap/core/UsaZk.kt`, ["PBKDF2WithHmacSHA256", "AES/GCM/NoPadding", "prepareKey", "sealPayloadWithKey", "openPayload", "encryptBytes", "decryptBytes"]);
  requireTokens(`${base}/usamap/src/main/java/com/foodienod/usamap/core/UsaRelay.kt`, ["interface FreenetTransport", "RelayFreenetTransport", "fetchBoard", "publishPost", "uploadMedia", "fetchMedia", "/api/usa/media"]);
  requireTokens(`${base}/usamap/src/main/java/com/foodienod/usamap/ui/UsaMap.kt`, ["fun FoodienodUsaMap", "MapView", "CircleLayer", "SymbolLayer", "Use my location", "Post to my board", "Open sealed post", "How to add a simple post to this board", "Show board", "usa-board-pins", "usa-board-clusters-layer", "boardPinBitmap", "quickPost", "Leave a message on this board"]);
  requireTokens(`${base}/usamap/src/test/java/com/foodienod/usamap/core/UsaRulesTest.kt`, [
    "sharedContractAndDataMatchLeanSeedProofs",
    "defaultViewIsLocationOrUsaFallback",
    "drillLevelsFollowZoomThresholds",
    "distanceAndBoardRadiusHoldAtTheBoundary",
    "mergeIsCommutativeIdempotentAndKeepsTheNewestPost",
    "sealedPostFromWebOpensOnAndroidAndBack",
    "sampleBoardsAreSeededAtTheirCell",
    "boardPinsShowRecentMessageCountsAndClusterWhenClose",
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
  requireTokens(`${base}/Package.swift`, ["FoodienodUsaMapCore", "FoodienodUsaMapUI", "https://github.com/bow-swift/bow.git", "exact: \"0.8.0\"", "maplibre-gl-native-distribution", "Resources/boards.json"]);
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
    "sampleBoardPosts",
    "nearestSampleBoard",
    "recentMessageBadge",
    "boardPinClusterRadius",
  ]);
  requireTokens(`${base}/Sources/FoodienodUsaMapCore/UsaData.swift`, ["boards", "sampleBoards"]);
  requireTokens(`${base}/Sources/FoodienodUsaMapCore/UsaZk.swift`, ["PBKDF2-SHA256", "CCKeyDerivationPBKDF", "AES.GCM.seal", "AES.GCM.open", "prepareKey", "encryptBytes", "decryptBytes"]);
  requireTokens(`${base}/Sources/FoodienodUsaMapCore/UsaRules.swift`, ["formatMicros", "mailboxPriceText", "mailboxActive", "renewedExpiry", "validMailboxName", "validateMailboxText", "mailboxBoardCenter"]);
  requireTokens(`${base}/Sources/FoodienodUsaMapCore/UsaModels.swift`, ["MailboxConfig", "MailboxEnvelope", "MailboxMessage", "MailboxWallet", "MailboxFunding", "MailboxTopUp", "MailboxTopUpOption"]);
  requireTokens(`${base}/Sources/FoodienodUsaMapCore/UsaZk.swift`, ["generateMailboxIdentity", "prepareMailboxSeal", "sealMailboxPayload", "openMailboxEnvelope", "P256.KeyAgreement"]);
  requireTokens(`${base}/Sources/FoodienodUsaMapCore/UsaRelay.swift`, ["protocol MailboxTransport", "fetchWallet", "topUpWallet", "createMailbox", "renewMailbox", "fetchMailboxes", "fetchMailboxMessages", "sendMailboxMessage", "/api/usa/mailboxes", "/api/usa/mailboxes/wallet/topup"]);
  requireTokens(`${base}/Sources/FoodienodUsaMapUI/UsaMapView.swift`, ["mailboxPanel", "Create & pay", "Mailboxes (", "Encrypted for the owner", "Send encrypted message", "showMailboxPicker", "topUpWallet", "Real payments via", "Save key to Apple Passwords"]);
  check(!read(`${base}/Sources/FoodienodUsaMapUI/UsaMapView.swift`).includes("private var sampleChips"), "the Sample boards chip section is removed from iOS");
  requireTokens(`${base}/Sources/FoodienodUsaMapUI/UsaMapController.swift`, ["selectPanelTab", "refreshMailboxes", "openMailbox", "createMailbox", "renewMailbox", "topUpWallet", "sendMailboxMessage", "mailboxTransport", "saveMailboxKeyToPasswords", "foodienod.usa.mailbox.identity.v1"]);
  requireTokens(`${base}/Sources/FoodienodUsaMapCore/UsaRelay.swift`, ["protocol FreenetTransport", "RelayFreenetTransport", "fetchBoard", "publishPost", "uploadMedia", "fetchMedia", "/api/usa/media"]);
  requireTokens(`${base}/Sources/FoodienodUsaMapUI/UsaMapView.swift`, ["FoodienodUsaMapScreen", "FoodienodUsaMapView", "UsaMapRepresentable", "Show this address", "Open sealed post", "How to add a simple post to this board", "Show board", "Leave a message on this board", "More options: photo, video, or sealed post"]);
  requireTokens(`${base}/Sources/FoodienodUsaMapUI/UsaMapController.swift`, ["selectSampleBoard", "sampleGuide", "closeSampleBoard", "quickPost", "openOwnBoard", "panelRequest"]);
  requireTokens(`${base}/Sources/FoodienodUsaMapUI/UsaMapRepresentable.swift`, ["usa-board-pins", "usa-board-clusters-layer", "boardPinImage", "usa-sample-view"]);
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
    "testSampleBoardsAreSeededAtTheirCell",
    "testBoardPinsShowRecentMessageCountsAndClusterWhenClose",
    "testMailboxRulesPriceSealForOwnerOnlyAndRejectOtherKeys",
    "testMailboxBoardCenterFollowsTheBoardCell",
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
