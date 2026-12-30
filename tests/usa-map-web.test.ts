// Tests for the USA map and location boards: shared data, pure rules that
// mirror proofs/UsaMap.lean, zero-knowledge sealing, the Freenet relay
// transport, the relay store, and the htmx fragment rendering.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHmac, createSign, generateKeyPairSync } from "node:crypto";
import { Effect } from "effect";
import contractJson from "../components/usa-map/shared/contract.json" with { type: "json" };
import regionsJson from "../components/usa-map/shared/regions.json" with { type: "json" };
import placesJson from "../components/usa-map/shared/places.json" with { type: "json" };
import {
  BOARD_PIN_CLUSTER_MAX_ZOOM,
  BOARD_PIN_CLUSTER_RADIUS,
  appendPost,
  boardCenterFor,
  boardIdFor,
  canAddPost,
  canPostToBoard,
  cleanPost,
  clampZoom,
  contract,
  drillNext,
  emptyDrill,
  haversineMeters,
  initialView,
  isSealedPost,
  isValidBoardId,
  levelForZoom,
  makePostId,
  mergePosts,
  nearestCity,
  nearestPlace,
  nearestSampleBoard,
  parseBoardId,
  pickNewerPost,
  places,
  postsForBoard,
  recentMessageBadge,
  sampleBoardById,
  sampleBoardPosts,
  sampleBoards,
  searchLocal,
  stateAt,
  stateByCode,
  states,
  validatePost,
  zoomForState,
  type BoardPost,
} from "../components/usa-map/web/rules.ts";
import { createRelayTransport, freenetBoardAddress } from "../components/usa-map/web/freenet.ts";
import { decryptBytes, encryptBytes, openPost, prepareKey, sealWithPreparedKey } from "../components/usa-map/web/zk.ts";
import { createUsaStore } from "../server/usa-store.js";
import { createMailboxStore } from "../server/usa-mailboxes.js";
import { PAYMENT_PROVIDERS, createPaymentProvider, resolvePaymentProviderName } from "../server/payments/index.js";
import {
  cleanMailboxEnvelope,
  cleanMailboxMessage,
  formatMicros,
  isValidOwnerKey,
  mailboxActive,
  mailboxPriceText,
  renewedExpiry,
  validMailboxName,
  validateMailboxText,
} from "../components/usa-map/web/rules.ts";
import {
  createMailboxIdentity,
  openMailboxEnvelope,
  prepareMailboxKey,
  sealMailboxPayload,
} from "../components/usa-map/web/mailbox.ts";
import { createState, applyUsaDrill, applyUsaLocation, applyUsaView, createUsaState } from "../src/state.js";
import { SECTION_TABS, circleCheckoutHtml, renderApp, renderPage, usaControlsHtml } from "../server/render.js";
import { APP_SECTION_IDS } from "../src/logic.js";

const SF = { lng: -122.4194, lat: 37.7749 };
const NYC = { lng: -74.006, lat: 40.7128 };

function post(id: string, createdAt: number, boardId = boardIdFor(SF.lng, SF.lat), text = id): BoardPost {
  return {
    id,
    boardId,
    createdAt,
    author: "Neighbor",
    visibility: "public",
    payload: { kind: "note", text },
  };
}

test("USA shared contract and data match the plan and the Lean seed proofs", () => {
  assert.equal(contract.version, 1);
  assert.equal(contractJson.board.radiusMeters, 150);
  assert.equal(contractJson.board.maxTextLength, 280);
  assert.equal(contractJson.board.maxSnapshotBytes, 5242880);
  assert.equal(contractJson.board.maxVideoBytes, 26214400);
  assert.equal(contractJson.zk.iterations, 210000);
  assert.equal(contractJson.zk.keyBits, 256);
  assert.equal(contractJson.view.fallbackZoom, 3.2);
  assert.equal(contractJson.view.locationZoom, 16);
  assert.equal(contractJson.provider.styleUrl, "https://tiles.openfreemap.org/styles/bright");
  assert.deepEqual(contractJson.drill.levels, ["country", "state", "city", "address"]);

  assert.equal(regionsJson.states.length, 51);
  assert.equal(states.length, 51);
  const codes = states.map((state) => state.code);
  assert.equal(new Set(codes).size, 51);
  for (const state of states) {
    const b = state.bounds;
    assert.ok(state.lng >= b.west && state.lng <= b.east && state.lat >= b.south && state.lat <= b.north, state.code);
    assert.ok(state.lng >= -180 && state.lng <= -60 && state.lat >= 15 && state.lat <= 75, state.code);
  }
  assert.equal(regionsJson.cities.length, 80);
  for (const city of regionsJson.cities) {
    assert.ok(codes.includes(city.state), `${city.name} state ${city.state}`);
    assert.ok(city.lng >= -180 && city.lng <= -60 && city.lat >= 15 && city.lat <= 75);
  }
  assert.equal(placesJson.places.length, 18);
  assert.equal(new Set(places.map((place) => place.id)).size, 18);
  for (const place of places) {
    assert.ok(codes.includes(place.state), place.id);
    assert.ok(contractJson.places.categories.includes(place.category), place.id);
    assert.ok(place.lng >= -180 && place.lng <= -60 && place.lat >= 15 && place.lat <= 75);
  }
});

test("default view is the user location, with the USA as fallback", () => {
  const located = initialView(SF);
  assert.equal(located.source, "location");
  assert.deepEqual(located.center, [SF.lng, SF.lat]);
  assert.equal(located.zoom, 16);
  const fallback = initialView(null);
  assert.equal(fallback.source, "usa");
  assert.deepEqual(fallback.center, contract.view.fallbackCenter);
  assert.equal(fallback.zoom, contract.view.fallbackZoom);
  assert.equal(initialView({ lng: 500, lat: 0 }).source, "usa");
});

test("drill levels follow zoom thresholds and drill country to address", () => {
  assert.equal(levelForZoom(2.5), "country");
  assert.equal(levelForZoom(4.99), "country");
  assert.equal(levelForZoom(5), "state");
  assert.equal(levelForZoom(9.99), "state");
  assert.equal(levelForZoom(10), "city");
  assert.equal(levelForZoom(14.99), "city");
  assert.equal(levelForZoom(15), "address");
  assert.equal(levelForZoom(18), "address");
  assert.equal(drillNext("country"), "state");
  assert.equal(drillNext("state"), "city");
  assert.equal(drillNext("city"), "address");
  assert.equal(drillNext("address"), "address");
  assert.equal(clampZoom(1), contract.view.minZoom);
  assert.equal(clampZoom(99), contract.view.maxZoom);
  assert.equal(clampZoom(12.5), 12.5);
  assert.deepEqual(emptyDrill(), { level: "country", stateCode: "", stateName: "", city: "", address: "" });
});

test("distance and the 150 m board posting radius hold at the boundary", () => {
  assert.equal(haversineMeters(SF, SF), 0);
  const near = { lng: SF.lng, lat: SF.lat + 0.0005 }; // about 55.6 m
  const far = { lng: SF.lng, lat: SF.lat + 0.002 }; // about 222 m
  assert.ok(Math.abs(haversineMeters(SF, near) - 55.6) < 1.5);
  assert.equal(canPostToBoard(SF, SF), true);
  assert.equal(canPostToBoard(near, SF), true);
  assert.equal(canPostToBoard(far, SF), false);
  assert.equal(canPostToBoard(null, SF), false);
  // Near the boundary: just under 150 m is allowed, just over 151 m is not.
  const meterInLat = 1 / 111194.93;
  assert.equal(canPostToBoard({ lng: SF.lng, lat: SF.lat + 149.9 * meterInLat }, SF), true);
  assert.equal(canPostToBoard({ lng: SF.lng, lat: SF.lat + 150.1 * meterInLat }, SF), false);
});

test("board cells are stable and every point can post to the board of its own cell", () => {
  const id = boardIdFor(SF.lng, SF.lat);
  assert.match(id, /^b:-?\d+:-?\d+$/);
  assert.equal(isValidBoardId(id), true);
  assert.equal(isValidBoardId("bad"), false);
  assert.equal(isValidBoardId("b:1:x"), false);
  const parsed = parseBoardId(id);
  assert.ok(parsed);
  const center = boardCenterFor(SF.lng, SF.lat);
  assert.equal(boardIdFor(center.lng, center.lat), id);
  assert.equal(boardIdFor(SF.lng + 0.0002, SF.lat + 0.0002), id);
  assert.notEqual(boardIdFor(SF.lng + 0.01, SF.lat), id);
  // A user in the cell of their current location is within the 150 m radius.
  assert.equal(canPostToBoard(SF, center), true);
});

test("state, city, and restaurant lookup drills from country to address", () => {
  assert.equal(stateAt(SF.lng, SF.lat)?.code, "CA");
  assert.equal(stateAt(NYC.lng, NYC.lat)?.code, "NY");
  assert.equal(stateAt(-40, 30), null);
  assert.equal(stateByCode("TX")?.name, "Texas");
  assert.equal(stateByCode("ZZ"), null);
  const ca = stateByCode("CA");
  assert.ok(ca);
  const zoom = zoomForState(ca);
  assert.ok(zoom >= contract.view.minZoom && zoom <= contract.view.stateFitMaxZoom);
  const city = nearestCity(SF.lng, SF.lat, "CA");
  assert.equal(city?.name, "San Francisco");
  const tartine = places.find((place) => place.id === "pl-tartine");
  assert.ok(tartine);
  assert.equal(nearestPlace(tartine.lng, tartine.lat)?.id, "pl-tartine");
  assert.equal(nearestPlace(0, 0), null);
  const local = searchLocal("Tartine");
  assert.equal(local[0]?.kind, "place");
  assert.equal(local[0]?.placeId, "pl-tartine");
  assert.ok(searchLocal("San Francisco").some((item) => item.kind === "city"));
  assert.deepEqual(searchLocal(""), []);
});

test("post validation mirrors the Lean draft rules", () => {
  assert.equal(validatePost({ kind: "note", text: "" }).ok, false);
  assert.equal(validatePost({ kind: "note", text: "   " }).ok, false);
  assert.equal(validatePost({ kind: "note", text: "a".repeat(280) }).ok, true);
  assert.equal(validatePost({ kind: "note", text: "a".repeat(281) }).ok, false);
  assert.equal(validatePost({ kind: "snapshot", text: "" }).ok, false);
  assert.equal(validatePost({ kind: "snapshot", text: "", media: { type: "text/plain", size: 10 } }).ok, false);
  assert.equal(validatePost({ kind: "snapshot", text: "", media: { type: "image/png", size: 0 } }).ok, false);
  assert.equal(validatePost({ kind: "snapshot", text: "", media: { type: "image/png", size: 5242880 } }).ok, true);
  assert.equal(validatePost({ kind: "snapshot", text: "", media: { type: "image/png", size: 5242881 } }).ok, false);
  assert.equal(validatePost({ kind: "video", text: "", media: { type: "video/mp4", size: 26214400 } }).ok, true);
  assert.equal(validatePost({ kind: "video", text: "", media: { type: "video/mp4", size: 26214401 } }).ok, false);
  assert.equal(validatePost({ kind: "video", text: "", media: { type: "image/png", size: 100 } }).ok, false);
  assert.equal(validatePost({ kind: "snapshot", text: "x".repeat(281), media: { type: "image/jpeg", size: 10 } }).ok, false);
  assert.equal(validatePost({ kind: "bogus" as never, text: "hello" }).ok, false);
});

test("boards hold at most 200 posts and boards separate by cell", () => {
  assert.equal(canAddPost(199), true);
  assert.equal(canAddPost(200), false);
  let list: BoardPost[] = [];
  for (let i = 0; i < 205; i += 1) list = appendPost(list, post(`p${i}`, 1000 + i));
  assert.equal(list.length, 200);
  assert.equal(list[0].id, "p204");
  assert.equal(list[199].id, "p5");
  const otherBoard = boardIdFor(NYC.lng, NYC.lat);
  const merged = mergePosts(list, [post("nyc", 5000, otherBoard)]);
  assert.equal(postsForBoard(merged, boardIdFor(SF.lng, SF.lat)).length, 200);
  assert.equal(postsForBoard(merged, otherBoard).length, 1);
});

test("Freenet board state merge is commutative, idempotent, and keeps the newest post", () => {
  const a = [post("p1", 100), post("p2", 300), post("p3", 200)];
  const b = [post("p2", 250, undefined, "old"), post("p4", 400), post("p1", 100, undefined, "same")];
  const ab = mergePosts(a, b);
  const ba = mergePosts(b, a);
  assert.deepEqual(ab.map((item) => [item.id, item.createdAt]), ba.map((item) => [item.id, item.createdAt]));
  assert.deepEqual(mergePosts(ab, ab), ab);
  assert.deepEqual(a, [post("p1", 100), post("p2", 300), post("p3", 200)]);
  const p2 = ab.find((item) => item.id === "p2");
  assert.equal(p2?.createdAt, 300);
  assert.equal((p2?.payload as { text: string }).text, "p2");
  assert.equal(pickNewerPost(post("x", 5), post("y", 5)).id, "y");
  assert.equal(pickNewerPost(post("y", 5), post("x", 5)).id, "y");
  assert.match(makePostId(1), /^[a-z0-9]{16}$/);
  assert.notEqual(makePostId(1), makePostId(2));
});

test("cleanPost accepts only well-formed public and sealed posts", () => {
  const good = post("p1", 1234);
  assert.deepEqual(cleanPost(good as unknown as Record<string, unknown>), good);
  assert.equal(cleanPost({ ...good, boardId: "bad" } as unknown as Record<string, unknown>), null);
  assert.equal(cleanPost({ ...good, payload: { kind: "zk", v: 1 } } as unknown as Record<string, unknown>), null);
  assert.equal(
    cleanPost({ ...good, visibility: "secret" } as unknown as Record<string, unknown>),
    null,
  );
  const sealed = {
    ...good,
    visibility: "zk",
    payload: {
      v: 1,
      kind: "zk",
      kdf: "PBKDF2-SHA256",
      iterations: 210000,
      salt: "c2FsdA==",
      iv: "aXY=",
      ciphertext: "Y2lwaGVy",
    },
  };
  const cleanSealed = cleanPost(sealed as unknown as Record<string, unknown>);
  assert.ok(cleanSealed);
  assert.equal(isSealedPost(cleanSealed), true);
  assert.equal(isSealedPost(good), false);
});

test("zero-knowledge sealing hides the note and media, and opens only with the passphrase", async () => {
  const payload = { kind: "note" as const, text: "Secret ramen at 9 pm" };
  const prepared = await prepareKey("correct horse battery", 10000);
  const envelope = await sealWithPreparedKey(prepared, payload);
  assert.equal(envelope.kind, "zk");
  assert.equal(envelope.iterations, 10000);
  assert.equal(envelope.kdf, "PBKDF2-SHA256");
  const serialized = JSON.stringify(envelope);
  assert.equal(serialized.includes("Secret ramen"), false);
  assert.equal(serialized.includes("ramen"), false);

  const opened = await Effect.runPromise(openPost("correct horse battery", envelope));
  assert.deepEqual(opened.payload, payload);
  await assert.rejects(() => Effect.runPromise(openPost("wrong passphrase", envelope)));

  const bytes = new TextEncoder().encode("snapshot bytes");
  const encrypted = await encryptBytes(prepared.key, bytes);
  assert.notDeepEqual(Array.from(encrypted.bytes), Array.from(bytes));
  const decrypted = await decryptBytes(prepared.key, encrypted.iv, encrypted.bytes);
  assert.deepEqual(Array.from(decrypted), Array.from(bytes));
});

test("Freenet relay transport publishes and fetches board state", async () => {
  const calls: Array<{ url: string; method: string; body?: string }> = [];
  const state = {
    version: 1,
    boardId: "b:1:2",
    updatedAt: 99,
    transport: "local-mirror",
    posts: [post("remote", 10, "b:1:2")],
  };
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, method: init?.method ?? "GET", body: typeof init?.body === "string" ? init.body : undefined });
    if ((init?.method ?? "GET") === "GET") {
      return new Response(JSON.stringify(state), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    const incoming = JSON.parse(String(init?.body));
    return new Response(JSON.stringify({ ...state, posts: mergePosts(state.posts, [incoming]) }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
  const transport = createRelayTransport({ fetchImpl });
  const fetched = await Effect.runPromise(transport.fetchBoard("b:1:2"));
  assert.equal(fetched.ok, true);
  assert.equal(fetched.mode, "local-mirror");
  assert.equal(fetched.state?.posts.length, 1);
  const published = await Effect.runPromise(transport.publishPost(post("new", 20, "b:1:2")));
  assert.equal(published.ok, true);
  assert.equal(published.state?.posts.length, 2);
  assert.equal(calls[0].method, "GET");
  assert.equal(calls[1].method, "POST");
  assert.match(calls[0].url, /\/api\/usa\/freenet\/b%3A1%3A2$/);
  assert.equal(freenetBoardAddress("b:1:2"), "local:b:1:2");
  assert.equal(freenetBoardAddress("b:1:2", "3ZZ98ojKWUJsixNyJsgRwkBZhLxN4CV2Z5AT8dVWJh48"), "freenet:3ZZ98ojKWUJsixNyJsgRwkBZhLxN4CV2Z5AT8dVWJh48/b:1:2");

  const failed = createRelayTransport({
    fetchImpl: (async () => new Response("nope", { status: 503 })) as unknown as typeof fetch,
  });
  const fetchResult = await Effect.runPromise(failed.fetchBoard("b:1:2"));
  assert.equal(fetchResult.ok, false);
  assert.equal(fetchResult.state, null);
});

test("relay store merges boards and keeps media bytes on disk", () => {
  const dir = mkdtempSync(join(tmpdir(), "usa-store-"));
  try {
    const store = createUsaStore({ dir });
    const boardId = boardIdFor(SF.lng, SF.lat);
    const first = store.publish(boardId, post("a", 100, boardId, "first"));
    assert.equal(first.posts.length, 1);
    const second = store.publish(boardId, [post("a", 50, boardId, "older"), post("b", 200, boardId, "second")]);
    assert.equal(second.posts.length, 2);
    assert.equal((second.posts.find((item: BoardPost) => item.id === "a")?.payload as { text: string }).text, "first");
    assert.equal(second.boardId, boardId);
    assert.equal(store.transport, "local-mirror");

    const media = store.saveMedia(Buffer.from("hello-media"), { id: "mtestsave01", mime: "image/png", encrypted: false });
    assert.equal(media.size, 11);
    const stored = store.getMedia("mtestsave01");
    assert.ok(stored);
    assert.equal(stored.bytes.toString("utf8"), "hello-media");
    assert.equal(stored.meta.mime, "image/png");
    assert.equal(store.getMedia("../etc/passwd"), null);

    // A fresh store instance reads the same state back from disk.
    const reloaded = createUsaStore({ dir });
    assert.equal(reloaded.getBoard(boardId).posts.length, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("sample boards are pinned at their cell, seeded in the relay, and open with a posting guide", () => {
  assert.equal(sampleBoards.length, 6);
  assert.equal(new Set(sampleBoards.map((board) => board.id)).size, 6);
  for (const board of sampleBoards) {
    assert.equal(board.boardId, boardIdFor(board.center.lng, board.center.lat));
    const center = boardCenterFor(board.center.lng, board.center.lat);
    assert.ok(Math.abs(board.center.lng - center.lng) < 1e-9);
    assert.ok(Math.abs(board.center.lat - center.lat) < 1e-9);
    assert.ok(places.some((place) => place.id === board.placeId), board.id);
    assert.ok(board.posts.length >= 2, board.id);
    for (const item of board.posts) assert.ok(item.text.length > 0 && item.text.length <= 280);
    assert.equal(sampleBoardById(board.id)?.boardId, board.boardId);
    assert.equal(sampleBoardPosts(board).every((item) => item.boardId === board.boardId && item.visibility === "public"), true);
    assert.equal(nearestSampleBoard(board.center.lng, board.center.lat)?.id, board.id);
  }

  // The relay seeds the sample posts and keeps posts people add later.
  const dir = mkdtempSync(join(tmpdir(), "usa-sample-"));
  try {
    const store = createUsaStore({ dir });
    const sample = sampleBoards[0];
    assert.equal(store.getBoard(sample.boardId).posts.length, sample.posts.length);
    const added = store.publish(sample.boardId, post("mine", 9999999999999, sample.boardId, "My note"));
    assert.equal(added.posts.length, sample.posts.length + 1);
    const reloaded = createUsaStore({ dir });
    assert.equal(reloaded.getBoard(sample.boardId).posts.length, sample.posts.length + 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  // Opening a sample board never moves the posting board.
  const state = createState();
  applyUsaLocation(state, SF.lng, SF.lat);
  const mine = state.usa.boardId;
  const sample = applyUsaView(state, "sb-katz");
  assert.equal(sample?.id, "sb-katz");
  assert.equal(state.usa.viewBoard, "sb-katz");
  assert.equal(state.usa.boardId, mine);
  state.usa.viewedPosts = sampleBoardPosts(sample!);
  const html = usaControlsHtml(state);
  assert.match(html, /usa-board--sample/);
  assert.match(html, /How to add a simple post to this board/);
  assert.match(html, /adb emu geo fix -73\.98675 40\.72275/);
  assert.match(html, /data-usa-show-board="sb-katz"/);
  assert.match(html, /data-usa-view-close/);
  assert.match(html, /id="usa-view-board-data"/);
  assert.match(html, /Pastrami on rye with mustard/);
  // The sample-board chip section is gone; sample boards open from map pins.
  assert.equal(html.includes("data-usa-view-board"), false);
  assert.equal(html.includes("Sample boards"), false);
  assert.equal(applyUsaView(state, "not-a-board"), null);
  assert.equal(state.usa.viewBoard, "");
  const back = usaControlsHtml(state);
  assert.match(back, /Your location board/);
  assert.equal(back.includes("data-usa-view-board"), false);
  assert.equal(back.includes("Sample boards"), false);
  assert.equal(back.includes('id="usa-view-board-data"'), false);
});

test("board pins show recent message counts and cluster when close", () => {
  assert.equal(BOARD_PIN_CLUSTER_RADIUS, 56);
  assert.equal(BOARD_PIN_CLUSTER_MAX_ZOOM, 13);
  assert.equal(recentMessageBadge(0), "0");
  assert.equal(recentMessageBadge(3), "3");
  assert.equal(recentMessageBadge(99), "99");
  assert.equal(recentMessageBadge(100), "99+");
  assert.equal(recentMessageBadge(1234), "99+");
  assert.equal(recentMessageBadge(-5), "0");

  const state = createState();
  applyUsaLocation(state, SF.lng, SF.lat);
  const html = usaControlsHtml(state);
  const data = JSON.parse(html.match(/id="usa-board-data">([\s\S]*?)<\/script>/)[1]);
  assert.equal(data.pins.length, 7);
  const own = data.pins.find((pin: { id: string }) => pin.id === "own");
  const samples = data.pins.filter((pin: { kind: string }) => pin.kind === "sample");
  assert.equal(own.kind, "location");
  assert.equal(own.boardId, state.usa.boardId);
  assert.equal(own.count, state.usa.posts.length);
  assert.equal(samples.length, 6);
  for (const pin of samples) {
    assert.equal(pin.count, sampleBoardPosts(sampleBoardById(pin.id)!).length);
    assert.ok(pin.center.lng <= -60 && pin.center.lat >= 15);
  }
  assert.match(html, /id="usa-quick-form"/);
  assert.match(html, /id="usa-quick-note"/);
  assert.match(html, /Leave a message on this board/);
  assert.match(html, /More options: snapshot, video, or sealed post/);
  assert.match(html, /Send/);
});

test("USA state transitions pick the current-location board and drill breadcrumb", () => {
  const state = createState();
  assert.equal(applyUsaLocation(state, SF.lng, SF.lat), true);
  assert.equal(state.usa.boardId, boardIdFor(SF.lng, SF.lat));
  assert.equal(state.usa.canPost, true);
  assert.equal(state.usa.level, "city");
  assert.equal(state.usa.stateCode, "CA");
  assert.equal(state.usa.city, "San Francisco");
  assert.ok(state.usa.distanceMeters <= 150);
  assert.equal(applyUsaLocation(state, "abc", 2), false);

  applyUsaDrill(state, new URLSearchParams({ level: "address", stateCode: "ny", city: "New York", address: "205 E Houston St, New York, NY" }));
  assert.equal(state.usa.level, "address");
  assert.equal(state.usa.stateName, "New York");
  assert.equal(state.usa.address, "205 E Houston St, New York, NY");
  // Drilling elsewhere never moves the posting board away from the current location.
  assert.equal(state.usa.boardId, boardIdFor(SF.lng, SF.lat));
  assert.equal(state.usa.canPost, true);
});

test("USA htmx section, controls, and page shell render", () => {
  assert.ok(APP_SECTION_IDS.includes("usa"));
  assert.ok(SECTION_TABS.some((tab: { id: string }) => tab.id === "usa"));
  const state = createState();
  applyUsaLocation(state, SF.lng, SF.lat);
  const controls = usaControlsHtml(state);
  assert.match(controls, /id="usa-controls"/);
  assert.match(controls, /data-can-post="true"/);
  assert.match(controls, /data-board="b:-?\d+:-?\d+"/);
  assert.match(controls, /id="usa-search-form"/);
  assert.match(controls, /id="usa-post-form"/);
  assert.match(controls, /value="zk"/);
  assert.match(controls, /id="usa-board-data"/);
  assert.match(controls, /You can post here/);

  const blocked = createUsaState();
  const blockedHtml = usaControlsHtml({ usa: blocked });
  assert.match(blockedHtml, /data-can-post="false"/);
  assert.match(blockedHtml, /Posting is off until your location is known/);
  assert.match(blockedHtml, /id="usa-post-submit" disabled/);

  const app = renderApp(state, {});
  assert.match(app, /id="usa"/);
  assert.match(app, /id="usa-canvas"/);
  assert.match(app, /class="usa-appbar"/);
  assert.match(app, /class="usa-appbar-link is-active" href="#usa"/);
  assert.match(app, /id="usa-quick-form"/);
  assert.match(app, /USA map/);
  const page = renderPage(state, {}, "assets/main.js");
  assert.match(page, /assets\/usa-map\.css/);
  assert.match(page, /usa-canvas/);
});

test("public and sealed posts render safely in the board panel", () => {
  const boardId = boardIdFor(SF.lng, SF.lat);
  const center = boardCenterFor(SF.lng, SF.lat);
  const state = createState();
  applyUsaLocation(state, SF.lng, SF.lat);
  state.usa.posts = [
    {
      id: "pub-1",
      boardId,
      createdAt: 1767000000000,
      author: "Neighbor",
      visibility: "public",
      payload: { kind: "note", text: "<script>alert(1)</script> Tacos here" },
    },
    {
      id: "pub-2",
      boardId,
      createdAt: 1767000001000,
      author: "Neighbor",
      visibility: "public",
      payload: { kind: "snapshot", text: "", media: { id: "mabc123456", mime: "image/png", size: 1234 } },
    },
    post("fine", 10, boardId),
  ];
  state.usa.boardLng = center.lng;
  state.usa.boardLat = center.lat;
  state.usa.canPost = true;
  const html = usaControlsHtml(state);
  assert.equal(html.includes("<script>alert(1)</script>"), false);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt; Tacos here/);
  assert.match(html, /src="\/api\/usa\/media\/mabc123456"/);
  assert.match(html, /3 posts/);
});

test("personal mailbox rules price periods and validate fields", () => {
  assert.equal(contract.mailbox.priceMicros, 10000);
  assert.equal(contract.mailbox.currency, "USD");
  assert.equal(contract.mailbox.periodDays, 30);
  assert.equal(contract.mailbox.trialMicros, 0);
  assert.equal(contract.mailbox.keyAlg, "ECDH-P256");
  assert.equal(contract.mailbox.kdf, "HKDF-SHA256");
  assert.equal(contract.mailbox.cipher, "AES-256-GCM");
  assert.equal(contract.mailbox.hkdfInfo, "foodienod-mailbox-v1");
  assert.equal(formatMicros(10000), "$0.01");
  assert.equal(formatMicros(1000), "$0.001");
  assert.equal(formatMicros(50000), "$0.05");
  assert.equal(formatMicros(0), "$0");
  assert.equal(mailboxPriceText(), "$0.01 / 30 days");
  const now = 1767000000000;
  assert.equal(mailboxActive({ expiresAt: now + 1 }, now), true);
  assert.equal(mailboxActive({ expiresAt: now }, now), false);
  assert.equal(renewedExpiry(0, now), now + 30 * 86400000);
  assert.equal(renewedExpiry(now + 5 * 86400000, now), now + 35 * 86400000);
  assert.equal(validMailboxName("  Sam’s   tips "), "Sam’s tips");
  assert.equal(validMailboxName(""), null);
  assert.equal(validMailboxName("x".repeat(41)), null);
  assert.equal(validateMailboxText("hi").ok, true);
  assert.equal(validateMailboxText("x".repeat(281)).ok, false);
  assert.equal(cleanMailboxMessage({ id: "bad", mailboxId: "mb-0123456789ab", boardId: "b:-81613:25183", createdAt: 1, envelope: {} }), null);
});

test("personal mailboxes charge micro-payments and require a paid renewal", async () => {
  const dir = mkdtempSync(join(tmpdir(), "usa-mailboxes-"));
  let now = 1767000000000;
  try {
    const store = createMailboxStore({ dir, now: () => now });
    const identity = await createMailboxIdentity();
    const wallet = store.getOrCreateWallet();
    assert.equal(wallet.ok, true);
    assert.equal(wallet.wallet.balanceMicros, 0);
    assert.equal(store.getOrCreateWallet(wallet.wallet.walletId).wallet.walletId, wallet.wallet.walletId);
    const boardId = boardIdFor(SF.lng, SF.lat);
    const unfunded = store.create({
      boardId,
      name: "Sam’s tips",
      ownerKey: identity.publicKey,
      renewToken: identity.renewToken,
      walletId: wallet.wallet.walletId,
    });
    assert.equal(unfunded.ok, false);
    assert.match(unfunded.error, /Not enough wallet balance/);
    const topUp = 5_000_000;
    assert.equal(store.recordPayment({ paymentId: "cs_mailbox_1", walletId: wallet.wallet.walletId, amountMicros: topUp, provider: "stripe" }).ok, true);
    assert.equal(store.creditPayment("cs_mailbox_1").ok, true);
    const made = store.create({
      boardId,
      name: "Sam’s tips",
      ownerKey: identity.publicKey,
      renewToken: identity.renewToken,
      walletId: wallet.wallet.walletId,
    });
    assert.equal(made.ok, true);
    assert.equal(made.mailbox.active, true);
    assert.equal(made.mailbox.expiresAt, now + 30 * 86400000);
    assert.equal(made.wallet.balanceMicros, topUp - contract.mailbox.priceMicros);
    const beforeDup = store.getOrCreateWallet(wallet.wallet.walletId).wallet.balanceMicros;
    const dup = store.create({
      boardId,
      name: "  SAM’S   TIPS ",
      ownerKey: identity.publicKey,
      renewToken: identity.renewToken,
      walletId: wallet.wallet.walletId,
    });
    assert.equal(dup.ok, false);
    assert.match(dup.error, /already has a mailbox named/);
    assert.equal(store.getOrCreateWallet(wallet.wallet.walletId).wallet.balanceMicros, beforeDup);
    assert.equal(store.listBoard(boardId).length, 1);
    assert.equal(store.listBoard(boardId)[0].name, "Sam’s tips");
    assert.equal(
      store.create({ boardId, name: "", ownerKey: identity.publicKey, renewToken: identity.renewToken, walletId: wallet.wallet.walletId }).ok,
      false,
    );
    assert.equal(
      store.create({ boardId, name: "Other", ownerKey: "not-a-key", renewToken: identity.renewToken, walletId: wallet.wallet.walletId }).ok,
      false,
    );
    assert.equal(
      store.create({ boardId: "not-a-board", name: "Other", ownerKey: identity.publicKey, renewToken: identity.renewToken, walletId: wallet.wallet.walletId }).ok,
      false,
    );

    const sealed = await sealMailboxPayload(await prepareMailboxKey(identity.publicKey), { kind: "note", text: "private hello" });
    const added = store.addMessage(made.mailbox.id, { envelope: sealed });
    assert.equal(added.ok, true);
    assert.equal(store.getView(made.mailbox.id).messageCount, 1);
    assert.equal(store.listMessages(made.mailbox.id).length, 1);
    assert.equal(store.addMessage(made.mailbox.id, { envelope: { ...sealed, alg: "none" } }).ok, false);

    const stolen = await createMailboxIdentity();
    assert.equal(
      store.renew({ mailboxId: made.mailbox.id, renewToken: stolen.renewToken, walletId: wallet.wallet.walletId }).ok,
      false,
    );
    const renewed = store.renew({ mailboxId: made.mailbox.id, renewToken: identity.renewToken, walletId: wallet.wallet.walletId });
    assert.equal(renewed.ok, true);
    assert.equal(renewed.mailbox.expiresAt, now + 60 * 86400000);
    assert.equal(renewed.wallet.balanceMicros, topUp - 2 * contract.mailbox.priceMicros);

    now += 61 * 86400000;
    assert.equal(mailboxActive(store.get(made.mailbox.id), now), false);
    assert.equal(store.getView(made.mailbox.id).active, false);
    assert.equal(store.listBoard(boardId)[0].active, false);
    assert.match(store.addMessage(made.mailbox.id, { envelope: sealed }).error, /expired/);
    const reopened = store.renew({ mailboxId: made.mailbox.id, renewToken: identity.renewToken, walletId: wallet.wallet.walletId });
    assert.equal(reopened.ok, true);
    assert.equal(reopened.mailbox.active, true);
    assert.equal(reopened.mailbox.expiresAt, now + 30 * 86400000);

    while (store.listBoard(boardId).length < contract.mailbox.maxMailboxesPerBoard) {
      const extra = store.create({
        boardId,
        name: `Box ${store.listBoard(boardId).length}`,
        ownerKey: identity.publicKey,
        renewToken: identity.renewToken,
        walletId: wallet.wallet.walletId,
      });
      assert.equal(extra.ok, true);
    }
    assert.equal(
      store.create({ boardId, name: "Too many", ownerKey: identity.publicKey, renewToken: identity.renewToken, walletId: wallet.wallet.walletId }).ok,
      false,
    );
    assert.equal(
      store.create({ boardId: boardIdFor(NYC.lng, NYC.lat), name: "Broke", ownerKey: identity.publicKey, renewToken: identity.renewToken, walletId: "w-nope" }).ok,
      false,
    );
    assert.equal(store.getOrCreateWallet("w-nope").ok, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("mailbox messages are encrypted for the owner and open only with the owner key", async () => {
  const owner = await createMailboxIdentity();
  const other = await createMailboxIdentity();
  assert.equal(isValidOwnerKey(owner.publicKey), true);
  assert.equal(isValidOwnerKey(other.publicKey), true);
  assert.equal(isValidOwnerKey("nope"), false);
  const prepared = await prepareMailboxKey(owner.publicKey);
  const payload = {
    kind: "video" as const,
    text: "Only for Sam",
    media: { id: "m12345678", mime: "video/mp4", size: 2048, iv: "abcd1234abcd1234" },
  };
  const envelope = await sealMailboxPayload(prepared, payload);
  assert.equal(JSON.stringify(envelope).includes("Only for Sam"), false);
  assert.equal(JSON.stringify(envelope).includes("video/mp4"), false);
  const clean = cleanMailboxEnvelope(envelope);
  assert.ok(clean);
  assert.equal(clean.epk, envelope.epk);
  assert.equal(cleanMailboxEnvelope({ ...envelope, v: 9 }), null);
  assert.equal(cleanMailboxEnvelope({ ...envelope, ciphertext: "!!" }), null);
  const opened = await openMailboxEnvelope(owner, envelope);
  assert.deepEqual(opened.payload, payload);
  assert.ok(opened.key);
  await assert.rejects(() => openMailboxEnvelope(other, envelope));
  const tampered = { ...envelope, ciphertext: envelope.ciphertext.slice(0, -4) + "AAAA" };
  await assert.rejects(() => openMailboxEnvelope(owner, tampered));
});

test("mailbox tab lists the tile's mailboxes and a composer with encryption", async () => {
  const owner = await createMailboxIdentity();
  const boardId = boardIdFor(SF.lng, SF.lat);
  const state = createState();
  assert.equal(state.usa.panelTab, "board");
  applyUsaLocation(state, SF.lng, SF.lat);
  state.usa.canPost = true;
  state.usa.posts = [];
  const envelope = await sealMailboxPayload(await prepareMailboxKey(owner.publicKey), {
    kind: "note",
    text: "Private note for the owner",
  });
  const now = Date.now();
  const mailbox = {
    id: "mb-0123456789ab",
    boardId,
    name: "Sam’s tips",
    ownerKey: owner.publicKey,
    createdAt: now,
    expiresAt: now + 86400000,
    active: true,
    messageCount: 1,
  };
  state.usa.panelTab = "mailboxes";
  state.usa.mailboxes = [mailbox];
  const listHtml = usaControlsHtml(state);
  assert.match(listHtml, /data-usa-panel-tab="mailboxes"/);
  assert.match(listHtml, /All mailboxes for this map tile/);
  assert.match(listHtml, /Sam’s tips/);
  assert.match(listHtml, /Create &amp; pay \$0\.01/);
  assert.match(listHtml, /Pay for your mailbox · \$0\.01 \/ 30 days/);
  assert.match(listHtml, /data-usa-mailbox-save-passwords/);
  assert.match(listHtml, /Save key to Apple Passwords \/ Google Password Manager/);
  assert.match(listHtml, /data-usa-mailbox-open="mb-0123456789ab"/);
  assert.match(listHtml, /data-usa-wallet/);
  assert.match(listHtml, /data-usa-topup/);
  assert.match(listHtml, /\[data-usa-mailbox-renew\]|data-usa-mailbox-renew="mb-0123456789ab"/);
  assert.equal(listHtml.includes("Private note for the owner"), false);

  state.usa.mailbox = mailbox;
  state.usa.mailboxMessages = [{ id: "mm-0123456789ab", mailboxId: mailbox.id, boardId, createdAt: now, envelope }];
  const openedHtml = usaControlsHtml(state);
  assert.match(openedHtml, /Send encrypted message/);
  assert.match(openedHtml, /data-mailbox-msg/);
  assert.match(openedHtml, /Encrypted for the owner\. Only the owner can open it\./);
  assert.match(openedHtml, /maxlength="280"/);
  assert.match(openedHtml, /data-usa-mailbox-back/);
  assert.equal(openedHtml.includes("Private note for the owner"), false);

  // Same tile, but the user's reported location is far away: no composer.
  const farState = createState();
  applyUsaLocation(farState, SF.lng, SF.lat);
  farState.usa.userLng = NYC.lng;
  farState.usa.userLat = NYC.lat;
  farState.usa.canPost = true;
  farState.usa.panelTab = "mailboxes";
  farState.usa.mailbox = mailbox;
  farState.usa.mailboxMessages = [];
  const farHtml = usaControlsHtml(farState);
  assert.match(farHtml, /must be within 150 m of this tile’s center to leave a message/);
  assert.equal(farHtml.includes("Send encrypted message"), false);

  // A mailbox from another tile is not opened in this tile's tab.
  const otherTile = createState();
  applyUsaLocation(otherTile, NYC.lng, NYC.lat);
  otherTile.usa.canPost = true;
  otherTile.usa.panelTab = "mailboxes";
  otherTile.usa.mailbox = mailbox;
  otherTile.usa.mailboxMessages = [];
  const otherHtml = usaControlsHtml(otherTile);
  assert.match(otherHtml, /All mailboxes for this map tile/);
  assert.equal(otherHtml.includes("Sam’s tips"), false);
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

test("payment provider registry switches providers with one env value", () => {
  assert.deepEqual(PAYMENT_PROVIDERS, ["demo", "stripe", "circle", "unconfigured"]);
  assert.equal(resolvePaymentProviderName("", {}), "unconfigured");
  assert.equal(resolvePaymentProviderName("", { USA_PAYMENT_PROVIDER: "demo" }), "demo");
  assert.equal(resolvePaymentProviderName("", { STRIPE_SECRET_KEY: "sk_test_x" }), "stripe");
  assert.equal(resolvePaymentProviderName("", { CIRCLE_API_KEY: "TEST_API_KEY:x" }), "circle");
  assert.equal(resolvePaymentProviderName("", { CIRCLE_API_KEY: "TEST_API_KEY:x", STRIPE_SECRET_KEY: "sk_test_x" }), "circle");
  assert.equal(resolvePaymentProviderName("stripe", { CIRCLE_API_KEY: "TEST_API_KEY:x" }), "stripe");
  assert.equal(resolvePaymentProviderName("demo", { STRIPE_SECRET_KEY: "sk_test_x" }), "demo");
  assert.equal(resolvePaymentProviderName("STRIPE", {}), "stripe");
  assert.equal(createPaymentProvider({ env: {} }).id, "unconfigured");
  assert.equal(createPaymentProvider({ env: { USA_PAYMENT_PROVIDER: "stripe", STRIPE_SECRET_KEY: "sk_test_x" } }).id, "stripe");
  assert.equal(createPaymentProvider({ env: { CIRCLE_API_KEY: "TEST_API_KEY:x" } }).id, "circle");
  assert.equal(createPaymentProvider({ env: { USA_PAYMENT_PROVIDER: "demo", STRIPE_SECRET_KEY: "sk_test_x" } }).real, false);
  assert.throws(() => createPaymentProvider({ env: { USA_PAYMENT_PROVIDER: "paypal" } }), /Unknown payment provider/);
  const demo = createPaymentProvider({ env: { USA_PAYMENT_PROVIDER: "demo", USA_TOPUP_PACKS_USD: "0.2,5,10,5" } });
  assert.equal(demo.real, false);
  assert.equal(demo.info().provider, "demo");
  assert.deepEqual(demo.topUpOptions, [
    { amountMicros: 5_000_000, label: "$5.00" },
    { amountMicros: 10_000_000, label: "$10.00" },
  ]);
});

test("unconfigured provider refuses top-ups and never credits a wallet", async () => {
  const provider = createPaymentProvider({ env: {} });
  assert.equal(provider.id, "unconfigured");
  assert.equal(provider.real, false);
  assert.deepEqual(provider.topUpOptions, []);
  assert.equal(provider.info().provider, "unconfigured");
  const refused = await provider.createTopUp({ walletId: "w-1", amountMicros: 5_000_000, returnUrl: "http://127.0.0.1:4173/" });
  assert.equal(refused.ok, false);
  assert.match(refused.error, /STRIPE_SECRET_KEY/);
  assert.match(refused.error, /CIRCLE_API_KEY/);
  assert.match(refused.error, /USA_PAYMENT_PROVIDER=demo/);
  assert.equal(provider.verifyWebhook("{}", {}).ok, false);
});

test("demo provider credits at once and takes no money", async () => {
  const demo = createPaymentProvider({ name: "demo" });
  const topUp = await demo.createTopUp({ walletId: "w-1", amountMicros: 5_000_000, returnUrl: "http://127.0.0.1:4173/" });
  assert.equal(topUp.ok, true);
  assert.equal(topUp.immediate, true);
  assert.equal(topUp.redirectUrl, "");
  assert.match(topUp.paymentId, /^demo-/);
  assert.equal((await demo.createTopUp({ walletId: "w-1", amountMicros: 1234, returnUrl: "" })).ok, false);
  assert.equal(demo.verifyWebhook("{}", {}).ok, false);
});

test("stripe provider creates checkout sessions, reads paid status, and checks webhook signatures", async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const href = String(url);
    calls.push({ url: href, init: init ?? {} });
    if (href === "https://api.stripe.com/v1/checkout/sessions") {
      return jsonResponse({ id: "cs_test_123", url: "https://checkout.stripe.com/c/pay/cs_test_123" });
    }
    if (href === "https://api.stripe.com/v1/checkout/sessions/cs_test_123") {
      return jsonResponse({
        id: "cs_test_123",
        payment_status: "paid",
        status: "complete",
        metadata: { walletId: "w-1", amountMicros: "5000000" },
      });
    }
    return jsonResponse({ error: { message: "Not found" } }, 404);
  };
  const now = 1_800_000_000_000;
  const provider = createPaymentProvider({
    name: "stripe",
    env: { STRIPE_SECRET_KEY: "sk_test_key", STRIPE_WEBHOOK_SECRET: "whsec_test", USA_TOPUP_PACKS_USD: "5,10" },
    fetchImpl: fetchImpl as typeof fetch,
    now: () => now,
  });
  assert.equal(provider.real, true);
  assert.equal(provider.info().provider, "stripe");
  assert.equal(provider.info().real, true);

  const made = await provider.createTopUp({ walletId: "w-1", amountMicros: 5_000_000, returnUrl: "https://example.test/" });
  assert.equal(made.ok, true);
  assert.equal(made.paymentId, "cs_test_123");
  assert.equal(made.redirectUrl, "https://checkout.stripe.com/c/pay/cs_test_123");
  assert.equal(calls[0].url, "https://api.stripe.com/v1/checkout/sessions");
  const headers = calls[0].init.headers as Record<string, string>;
  assert.equal(headers.Authorization, "Bearer sk_test_key");
  const form = new URLSearchParams(String(calls[0].init.body));
  assert.equal(form.get("mode"), "payment");
  assert.equal(form.get("line_items[0][price_data][currency]"), "usd");
  assert.equal(form.get("line_items[0][price_data][unit_amount]"), "500");
  assert.equal(form.get("metadata[walletId]"), "w-1");
  assert.equal(form.get("metadata[amountMicros]"), "5000000");
  assert.equal(form.get("success_url"), "https://example.test/?usa_paid={CHECKOUT_SESSION_ID}");
  assert.equal(form.get("cancel_url"), "https://example.test/");

  const refused = await provider.createTopUp({ walletId: "w-1", amountMicros: 1234, returnUrl: "https://example.test/" });
  assert.equal(refused.ok, false);
  assert.equal(calls.length, 1);

  const status = await provider.fetchPayment("cs_test_123");
  assert.deepEqual(status, { ok: true, status: "paid", walletId: "w-1", amountMicros: 5_000_000 });
  assert.equal((await provider.fetchPayment("cs_missing")).ok, false);

  const event = JSON.stringify({
    id: "evt_1",
    type: "checkout.session.completed",
    data: { object: { id: "cs_test_123", payment_status: "paid", metadata: { walletId: "w-1", amountMicros: "5000000" } } },
  });
  const timestamp = Math.floor(now / 1000);
  const signature = createHmac("sha256", "whsec_test").update(`${timestamp}.${event}`).digest("hex");
  const good = provider.verifyWebhook(event, { "stripe-signature": `t=${timestamp},v1=${signature}` });
  assert.equal(good.ok, true);
  assert.equal(good.status, "paid");
  assert.equal(good.paymentId, "cs_test_123");
  assert.equal(good.walletId, "w-1");
  assert.equal(provider.verifyWebhook(event, { "stripe-signature": `t=${timestamp},v1=${"0".repeat(64)}` }).ok, false);
  assert.equal(provider.verifyWebhook(event, { "stripe-signature": `t=${timestamp},v1=${signature}` }).ok, true);
  assert.equal(provider.verifyWebhook(event + " ", { "stripe-signature": `t=${timestamp},v1=${signature}` }).ok, false);
  assert.equal(provider.verifyWebhook(event, { "stripe-signature": `t=${timestamp - 1000},v1=${signature}` }).ok, false);
  const unpaid = JSON.stringify({
    id: "evt_2",
    type: "checkout.session.completed",
    data: { object: { id: "cs_test_123", payment_status: "unpaid" } },
  });
  const unpaidSig = createHmac("sha256", "whsec_test").update(`${timestamp}.${unpaid}`).digest("hex");
  const ignored = provider.verifyWebhook(unpaid, { "stripe-signature": `t=${timestamp},v1=${unpaidSig}` });
  assert.equal(ignored.ok, true);
  assert.equal(ignored.status, "ignored");

  const unconfigured = createPaymentProvider({ name: "stripe", env: {} });
  const missing = await unconfigured.createTopUp({ walletId: "w-1", amountMicros: 5_000_000, returnUrl: "https://example.test/" });
  assert.equal(missing.ok, false);
  assert.match(missing.error, /STRIPE_SECRET_KEY/);
});

test("circle provider creates USDC intents, reads paid status, verifies webhooks, and renders checkout", async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const spki = publicKey.export({ type: "spki", format: "der" }).toString("base64");
  let intentStatus = "active";
  let paidAmount = "0.00";
  const address = "0xabc123";
  const fetchImpl = async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const href = String(url);
    calls.push({ url: href, init: init ?? {} });
    if (href === "https://api-sandbox.circle.com/v1/paymentIntents") {
      return jsonResponse(
        {
          data: {
            id: "pi_test_1",
            status: "created",
            amount: { amount: "5.00", currency: "USD" },
            paymentMethods: [{ type: "blockchain", chain: "BASE", address }],
            expiresOn: "2027-01-01T00:00:00.000Z",
          },
        },
        201,
      );
    }
    if (href === "https://api-sandbox.circle.com/v1/paymentIntents/pi_test_1") {
      return jsonResponse({
        data: {
          id: "pi_test_1",
          status: intentStatus,
          amount: { amount: "5.00", currency: "USD" },
          amountPaid: { amount: paidAmount, currency: "USD" },
          paymentMethods: [{ type: "blockchain", chain: "BASE", address }],
          expiresOn: "2027-01-01T00:00:00.000Z",
        },
      });
    }
    if (href === "https://api-sandbox.circle.com/v2/notifications/publicKey/key-1") {
      return jsonResponse({ data: { id: "key-1", algorithm: "ECDSA_SHA_256", publicKey: spki } });
    }
    return jsonResponse({ message: "Not found" }, 404);
  };
  const now = 1_800_000_000_000;
  const provider = createPaymentProvider({
    name: "circle",
    env: {
      CIRCLE_API_KEY: "TEST_API_KEY:test",
      CIRCLE_CHAIN: "BASE",
      CIRCLE_MERCHANT_WALLET_ID: "1000700366",
      USA_TOPUP_PACKS_USD: "5,10",
    },
    fetchImpl: fetchImpl as typeof fetch,
    now: () => now,
  });
  assert.equal(provider.real, true);
  assert.equal(provider.info().provider, "circle");
  assert.equal(provider.info().network, "BASE");

  const made = await provider.createTopUp({ walletId: "w-1", amountMicros: 5_000_000, returnUrl: "http://127.0.0.1:4173/#usa" });
  assert.equal(made.ok, true);
  assert.equal(made.paymentId, "pi_test_1");
  assert.equal(made.redirectPath, "/pay/circle/pi_test_1");
  assert.equal(made.immediate, false);
  assert.equal(made.checkout?.address, address);
  assert.equal(made.checkout?.chain, "BASE");
  assert.equal(calls[0].url, "https://api-sandbox.circle.com/v1/paymentIntents");
  const headers = calls[0].init.headers as Record<string, string>;
  assert.equal(headers.Authorization, "Bearer TEST_API_KEY:test");
  assert.ok(headers["X-Request-Id"]);
  const body = JSON.parse(String(calls[0].init.body));
  assert.equal(body.type, "transient");
  assert.equal(body.amount.amount, "5.00");
  assert.equal(body.amount.currency, "USD");
  assert.equal(body.settlementCurrency, "USD");
  assert.deepEqual(body.paymentMethods, [{ type: "blockchain", chain: "BASE" }]);
  assert.equal(body.merchantWalletId, "1000700366");
  assert.equal(body.expiresOn, new Date(now + 3_600_000).toISOString());
  assert.equal((await provider.createTopUp({ amountMicros: 1234 })).ok, false);

  const pending = await provider.fetchPayment("pi_test_1");
  assert.equal(pending.ok, true);
  assert.equal(pending.status, "pending");
  assert.equal(pending.address, address);
  assert.equal(pending.chain, "BASE");

  intentStatus = "complete";
  paidAmount = "5.00";
  const paid = await provider.fetchPayment("pi_test_1");
  assert.equal(paid.ok, true);
  assert.equal(paid.status, "paid");
  assert.equal(paid.amountMicros, 5_000_000);

  intentStatus = "complete";
  paidAmount = "4.00";
  const underpaid = await provider.fetchPayment("pi_test_1");
  assert.equal(underpaid.status, "failed");

  intentStatus = "expired";
  paidAmount = "0.00";
  const expired = await provider.fetchPayment("pi_test_1");
  assert.equal(expired.status, "failed");
  assert.equal((await provider.fetchPayment("pi_missing")).ok, false);

  const event = JSON.stringify({
    notificationId: "notice-1",
    notificationType: "mint.paymentIntents",
    notification: {
      id: "pi_test_1",
      status: "complete",
      amount: { amount: "5.00", currency: "USD" },
      amountPaid: "5.00",
    },
  });
  const signer = createSign("SHA256");
  signer.update(event);
  const signature = signer.sign(privateKey, "base64");
  const hook = await provider.verifyWebhook(event, { "x-circle-signature": signature, "x-circle-key-id": "key-1" });
  assert.equal(hook.ok, true);
  assert.equal(hook.status, "paid");
  assert.equal(hook.paymentId, "pi_test_1");
  assert.equal(hook.amountMicros, 5_000_000);
  assert.equal((await provider.verifyWebhook(event + " ", { "x-circle-signature": signature, "x-circle-key-id": "key-1" })).ok, false);
  assert.equal((await provider.verifyWebhook(event, {})).ok, false);

  // v2 payment notification carries the intent id.
  const paymentEvent = JSON.stringify({
    notificationId: "notice-2",
    notificationType: "mint.payments",
    notification: { paymentIntentId: "pi_test_1", status: "paid", amount: { amount: "5.00", currency: "USD" } },
  });
  const paymentSigner = createSign("SHA256");
  paymentSigner.update(paymentEvent);
  const paymentHook = await provider.verifyWebhook(paymentEvent, {
    "x-circle-signature": paymentSigner.sign(privateKey, "base64"),
    "x-circle-key-id": "key-1",
  });
  assert.equal(paymentHook.ok, true);
  assert.equal(paymentHook.status, "paid");
  assert.equal(paymentHook.paymentId, "pi_test_1");

  const page = circleCheckoutHtml({
    payment: { paymentId: "pi_test_1", status: "pending", amountMicros: 5_000_000 },
    address,
    chain: "BASE",
    expiresOn: "2027-01-01T00:00:00.000Z",
    returnUrl: "https://example.test/?usa_paid=pi_test_1#usa",
  });
  assert.match(page, /Pay with USDC/);
  assert.match(page, /0xabc123/);
  assert.match(page, /USDC on BASE only/);
  assert.match(page, /\$5\.00 USDC/);
  assert.match(page, /\/api\/usa\/payments\//);
  assert.match(page, /Return to Foodienod/);
});

test("wallet top-ups credit only paid payments, once, and real mode starts at zero", async () => {
  const dir = mkdtempSync(join(tmpdir(), "usa-mailbox-topup-"));
  const trialDir = mkdtempSync(join(tmpdir(), "usa-mailbox-trial-"));
  try {
    const now = Date.now();
    const provider = createPaymentProvider({ name: "demo" });
    const store = createMailboxStore({ dir, now: () => now, trialMicros: 0, funding: provider.info() });
    const identity = await createMailboxIdentity();
    const boardId = boardIdFor(SF.lng, SF.lat);
    const wallet = store.getOrCreateWallet();
    assert.equal(wallet.ok, true);
    assert.equal(wallet.wallet.balanceMicros, 0);
    assert.equal(wallet.wallet.trialMicros, 0);
    assert.equal(wallet.wallet.funding.provider, "demo");
    assert.equal(wallet.wallet.funding.topUpOptions.length > 0, true);

    const broke = store.create({
      boardId,
      name: "Box",
      ownerKey: identity.publicKey,
      renewToken: identity.renewToken,
      walletId: wallet.wallet.walletId,
    });
    assert.equal(broke.ok, false);
    assert.match(broke.error, /Not enough wallet balance/);

    const recorded = store.recordPayment({ paymentId: "cs_test_1", walletId: wallet.wallet.walletId, amountMicros: 5_000_000, provider: "stripe" });
    assert.equal(recorded.ok, true);
    assert.equal(store.recordPayment({ paymentId: "cs_test_1", walletId: wallet.wallet.walletId, amountMicros: 5_000_000, provider: "stripe" }).duplicate, true);
    assert.equal(store.recordPayment({ paymentId: "cs_bad", walletId: "w-nope", amountMicros: 5_000_000, provider: "stripe" }).ok, false);
    // A pending payment does not change the balance.
    assert.equal(store.getOrCreateWallet(wallet.wallet.walletId).wallet.balanceMicros, 0);
    assert.equal(store.pendingPayments(wallet.wallet.walletId).length, 1);

    const credited = store.creditPayment("cs_test_1");
    assert.equal(credited.ok, true);
    assert.equal(credited.duplicate, false);
    assert.equal(credited.wallet.balanceMicros, 5_000_000);
    const again = store.creditPayment("cs_test_1");
    assert.equal(again.duplicate, true);
    assert.equal(again.wallet.balanceMicros, 5_000_000);
    assert.equal(store.pendingPayments(wallet.wallet.walletId).length, 0);
    assert.equal(store.creditPayment("cs_unknown").ok, false);

    const made = store.create({
      boardId,
      name: "Box",
      ownerKey: identity.publicKey,
      renewToken: identity.renewToken,
      walletId: wallet.wallet.walletId,
    });
    assert.equal(made.ok, true);
    assert.equal(made.wallet.balanceMicros, 5_000_000 - contract.mailbox.priceMicros);
    assert.equal(made.wallet.funding.real, false);

    // A default store also starts every wallet at zero.
    const plainStore = createMailboxStore({ dir: trialDir });
    assert.equal(plainStore.getOrCreateWallet().wallet.balanceMicros, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(trialDir, { recursive: true, force: true });
  }
});
