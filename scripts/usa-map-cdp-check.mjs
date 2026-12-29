// Headless Chrome (CDP) check for the USA map tab: geolocation start, board
// panel, search drill-down, public post, sealed post, and sealed post opening.
// Usage: node scripts/usa-map-cdp-check.mjs [baseUrl]
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const base = process.argv[2] || "http://127.0.0.1:4199";
const port = 9333;
const profile = mkdtempSync(join(tmpdir(), "usa-cdp-"));
const chrome =
  process.env.CHROME ||
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const browser = spawn(
  chrome,
  [
    "--headless=new",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
    "--no-first-run",
    "--no-default-browser-check",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    "--window-size=1440,1000",
    "about:blank",
  ],
  { stdio: "ignore" },
);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const errors = [];

async function getWsUrl() {
  for (let i = 0; i < 40; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await res.json();
      const page = list.find((item) => item.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(250);
  }
  throw new Error("Chrome did not start");
}

let ws;
let seq = 0;
const pending = new Map();
function send(method, params = {}) {
  const id = ++seq;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }
    }, 20000);
  });
}
async function evaluate(expression) {
  const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || "evaluate failed");
  return result.result?.value;
}
async function waitFor(expression, label, timeout = 15000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const value = await evaluate(expression);
    if (value) return value;
    await sleep(200);
  }
  throw new Error(`Timed out waiting for: ${label}`);
}
function check(condition, label) {
  if (!condition) throw new Error(`Check failed: ${label}`);
  console.log(`ok - ${label}`);
}

let expected400 = false;
try {
  ws = new WebSocket(await getWsUrl());
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const item = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) item.reject(new Error(msg.error.message));
      else item.resolve(msg.result);
    } else if (msg.method === "Runtime.exceptionThrown") {
      errors.push(msg.params.exceptionDetails.text || "exception");
    } else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
      errors.push(msg.params.args.map((a) => a.value ?? a.description ?? "").join(" "));
    } else if (msg.method === "Log.entryAdded" && msg.params.entry.level === "error") {
      // The unfunded-create check expects one 400 response from the relay.
      const text = msg.params.entry.text || "";
      if (!text.includes("status of 400") || expected400) errors.push(text);
      else expected400 = true;
    }
  };

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Log.enable");
  await send("Browser.grantPermissions", {
    origin: base,
    permissions: ["geolocation"],
  });
  await send("Emulation.setGeolocationOverride", { latitude: 37.7749, longitude: -122.4194, accuracy: 20 });
  await send("Page.navigate", { url: `${base}/#usa` });
  await sleep(1200);

  await waitFor(`document.querySelector('#usa-canvas .maplibregl-canvas') !== null`, "map canvas");
  console.log("ok - MapLibre canvas is in the USA section");
  await waitFor(`document.getElementById('usa-canvas')?.dataset.usaStart === "location"`, "start at user location");
  check(true, "default view starts at the user's current location");
  await waitFor(`document.getElementById('usa-canvas')?.dataset.usaBoard && document.getElementById('usa-controls')?.dataset.canPost === "true"`, "location board synced", 10000);
  await waitFor(`(document.getElementById('usa-canvas')?.dataset.usaLocation || '').startsWith("-122.4194")`, "user location drawn", 8000);
  const first = await evaluate(`(() => {
    const c = document.getElementById('usa-canvas');
    const ctr = document.getElementById('usa-controls');
    return { level: c.dataset.usaLevel, loc: c.dataset.usaLocation, board: c.dataset.usaBoard, canPost: ctr?.dataset.canPost, places: c.dataset.usaPlaces, states: c.dataset.usaStates, cities: c.dataset.usaCities, sampleBoards: c.dataset.usaSampleBoards };
  })()`);
  check(first.places === "18" && first.states === "51" && first.cities === "80", "map data counts load (18 places, 51 states, 80 cities)");
  check(first.sampleBoards === "6", "six sample boards are on the map");
  const sampleChips = await evaluate(`document.querySelectorAll('[data-usa-view-board]').length`);
  check(sampleChips === 0, "the sample-board chip section is removed");
  const sampleHeading = await evaluate(`document.getElementById('usa-controls')?.textContent.includes('Sample boards') === true`);
  check(sampleHeading === false, "the panel has no Sample boards heading");
  const fullscreen = await evaluate(`(() => {
    const section = document.getElementById('usa').getBoundingClientRect();
    const shell = document.querySelector('.usa-shell').getBoundingClientRect();
    const canvas = document.getElementById('usa-canvas').getBoundingClientRect();
    const panel = document.getElementById('usa-controls').getBoundingClientRect();
    const pos = getComputedStyle(document.getElementById('usa-controls')).position;
    const appbar = document.querySelector('.usa-appbar');
    const header = document.querySelector('.site-header').getBoundingClientRect();
    return { vw: window.innerWidth, vh: window.innerHeight, sectionTop: section.top, sectionLeft: section.left, sectionW: section.width, sectionH: section.height, canvasW: canvas.width, canvasH: canvas.height, overlay: pos === 'absolute' && panel.left > canvas.left && panel.top >= canvas.top && panel.right <= canvas.right + 1, appbar: appbar !== null, headerBehind: header.bottom > section.top };
  })()`);
  check(fullscreen.sectionTop === 0 && fullscreen.sectionLeft === 0 && Math.abs(fullscreen.sectionW - fullscreen.vw) <= 1 && Math.abs(fullscreen.sectionH - fullscreen.vh) <= 1, `USA map section covers the whole viewport (${fullscreen.vw}x${fullscreen.vh})`);
  check(fullscreen.canvasW >= fullscreen.sectionW - 2 && fullscreen.canvasH >= fullscreen.sectionH - 2, `map fills the screen width and height (${Math.round(fullscreen.canvasW)}x${Math.round(fullscreen.canvasH)})`);
  check(fullscreen.overlay, "board panel floats over the map");
  check(fullscreen.appbar, "a floating brand and tab bar sits over the map");
  await waitFor(`document.getElementById('usa-canvas')?.dataset.usaBoardPins !== undefined`, "board pins drawn", 8000);
  const pins = await evaluate(`(() => ({ count: document.getElementById('usa-canvas')?.dataset.usaBoardPins, counts: document.getElementById('usa-canvas')?.dataset.usaBoardPinCounts || '', err: document.getElementById('usa-canvas')?.dataset.usaError || '' }))()`);
  check(pins.count === "7", `map has seven message-board pins (6 sample boards and your board): ${pins.count} ${pins.err}`);
  check(pins.counts.includes("sb-tartine:3") && /own:\d+/.test(pins.counts), `pins carry recent-message counts (${pins.counts})`);
  check(/^b:-?\d+:-?\d+$/.test(first.board || ""), `board follows the current cell (${first.board})`);
  check(first.canPost === "true", "posting is enabled for the current-location board");
  check((first.loc || "").startsWith("-122.4194"), "user location was reported to the server");

  // Search a restaurant and drill to its address.
  await waitFor(`document.getElementById('usa-search-form') !== null`, "usa controls");
  await evaluate(`(() => {
    const input = document.getElementById('usa-search-input');
    input.value = 'Tartine';
    document.getElementById('usa-search-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  })()`);
  await waitFor(`document.getElementById('usa-canvas')?.dataset.usaAddress?.includes('Tartine') === true`, "address drill");
  await waitFor(`document.querySelector('.usa-crumb--address')?.textContent.includes('Tartine') === true`, "address breadcrumb");
  const afterSearch = await evaluate(`(() => ({
    level: document.getElementById('usa-canvas').dataset.usaLevel,
    address: document.getElementById('usa-canvas').dataset.usaAddress,
    picked: document.getElementById('usa-canvas').dataset.usaPicked,
    crumb: document.querySelector('.usa-crumb--address')?.textContent || ''
  }))()`);
  check(afterSearch.level === "address", "search drills down to the address level");
  check(afterSearch.address.includes("600 Guerrero St"), "address text shows the restaurant street address");
  check(afterSearch.crumb.includes("Tartine"), "breadcrumb shows the drilled address");
  check(/^-122\.42/.test(afterSearch.picked || ""), "address pin is placed at the restaurant");

  // Open a sample board through the relay view (map pin tap path), read its guide, then go back.
  await evaluate(`htmx.ajax("POST", "/htmx/usa-view", { target: "#usa-controls", swap: "outerHTML", values: { boardId: "sb-tartine" } })`);
  await waitFor(`document.getElementById('usa-controls')?.dataset.viewBoard === "sb-tartine"`, "sample board panel", 8000);
  const samplePanel = await evaluate(`(() => ({
    guide: document.getElementById('usa-guide')?.textContent || '',
    posts: document.getElementById('usa-posts')?.textContent || '',
    viewData: document.getElementById('usa-view-board-data') ? JSON.parse(document.getElementById('usa-view-board-data').textContent) : null,
    board: document.getElementById('usa-controls')?.dataset.board,
    canPost: document.getElementById('usa-controls')?.dataset.canPost,
    ring: document.getElementById('usa-canvas')?.dataset.usaSampleBoard,
  }))()`);
  check(samplePanel.guide.includes("adb emu geo fix -122.42475 37.76175"), "sample board shows the posting guide with the cell center");
  check(samplePanel.posts.includes("Morning bun"), "sample board shows its seeded posts");
  check(samplePanel.viewData?.boardId === "b:-81617:25174", "sample board data reaches the map highlight");
  check(samplePanel.ring === "b:-81617:25174", "viewed sample board is highlighted on the map");
  check(samplePanel.board === first.board && samplePanel.canPost === "true", "opening a sample board keeps the posting board at the current location");
  // Show the sample board on the map, go back to the location board, then click
  // the message-board pin at the center of the map to open the sample panel.
  await evaluate(`document.querySelector('[data-usa-show-board="sb-tartine"]').click()`);
  await sleep(1100);
  await evaluate(`document.querySelector('[data-usa-view-close]').click()`);
  await waitFor(`document.getElementById('usa-controls')?.dataset.viewBoard === ""`, "back to my board", 8000);
  const closed = await evaluate(`(() => ({ title: document.getElementById('usa-board-title')?.textContent || '', form: document.getElementById('usa-post-form') !== null, viewData: document.getElementById('usa-view-board-data') !== null, ring: document.getElementById('usa-canvas')?.dataset.usaSampleBoard }))()`);
  check(closed.title.includes("Your location board") && closed.form && !closed.viewData && closed.ring === "", "back to my board clears the sample board panel and highlight");
  const center = await evaluate(`(() => { const r = document.getElementById('usa-canvas').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x: center.x, y: center.y, button: "left", clickCount: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: center.x, y: center.y, button: "left", clickCount: 1 });
  await waitFor(`document.getElementById('usa-controls')?.dataset.viewBoard === "sb-tartine"`, "sample board opens from the pin click", 8000);
  console.log("ok - clicking a message-board pin opens its board in the floating panel");
  await evaluate(`document.querySelector('[data-usa-view-close]').click()`);
  await waitFor(`document.getElementById('usa-controls')?.dataset.viewBoard === ""`, "back to my board after pin click", 8000);

  // Zoom out to the USA and back to the minimum zoom: close pins cluster.
  await evaluate(`document.querySelector('[data-usa-reset]').click()`);
  await sleep(1000);
  await evaluate(`document.querySelector('[data-usa-zoom="out"]').click()`);
  await sleep(400);
  await evaluate(`document.querySelector('[data-usa-zoom="out"]').click()`);
  await sleep(400);
  await evaluate(`document.querySelector('[data-usa-zoom="out"]').click()`);
  await waitFor(`Number(document.getElementById('usa-canvas')?.dataset.usaBoardClusters || 0) > 0`, "board pins cluster when zoomed out", 8000);
  const clusters = await evaluate(`(() => ({ clusters: document.getElementById('usa-canvas')?.dataset.usaBoardClusters, pins: document.getElementById('usa-canvas')?.dataset.usaVisiblePins }))()`);
  check(Number(clusters.clusters) > 0 && Number(clusters.pins) < 7, `close board pins cluster when zoomed out (${clusters.clusters} clusters, ${clusters.pins} single pins)`);
  await evaluate(`document.querySelector('[data-usa-locate]').click()`);
  await sleep(900);

  // Leave a message with the quick box.
  const quickText = `Quick note ${Date.now()}`;
  await waitFor(`document.getElementById('usa-quick-form') !== null`, "quick message form");
  await evaluate(`(() => {
    document.getElementById('usa-quick-note').value = ${JSON.stringify(quickText)};
    document.getElementById('usa-quick-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  })()`);
  await waitFor(`document.getElementById('usa-posts')?.textContent.includes(${JSON.stringify(quickText)}) === true`, "quick post rendered", 8000);
  console.log("ok - the quick Leave a message box posts a public note to the current-location board");

  // Post a public note to the current-location board.
  const publicText = `Public note ${Date.now()}`;
  await evaluate(`(() => {
    document.getElementById('usa-kind').value = 'note';
    document.getElementById('usa-note').value = ${JSON.stringify(publicText)};
    document.querySelector('input[name="visibility"][value="public"]').checked = true;
    document.getElementById('usa-post-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  })()`);
  await waitFor(`document.getElementById('usa-posts')?.textContent.includes(${JSON.stringify(publicText)}) === true`, "public post rendered", 8000);
  console.log("ok - public note posts to the current-location board and renders");

  // Post a sealed note, then open it in place with the passphrase.
  const sealedText = `Sealed note ${Date.now()}`;
  const pass = "taco-night-2026";
  const zkBefore = await evaluate(`document.querySelectorAll('.usa-post--zk').length`);
  await evaluate(`(() => {
    document.getElementById('usa-kind').value = 'note';
    document.getElementById('usa-note').value = ${JSON.stringify(sealedText)};
    document.querySelector('input[name="visibility"][value="zk"]').checked = true;
    document.getElementById('usa-passphrase').value = ${JSON.stringify(pass)};
    document.getElementById('usa-post-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  })()`);
  await waitFor(`document.querySelectorAll('.usa-post--zk').length > ${zkBefore}`, "sealed post rendered", 12000);
  const sealedLeak = await evaluate(`document.getElementById('usa-posts').textContent.includes(${JSON.stringify(sealedText)})`);
  check(sealedLeak === false, "sealed post does not show its plaintext in the board panel");
  await evaluate(`(() => {
    const card = document.querySelector('.usa-post--zk');
    card.querySelector('details').open = true;
    card.querySelector('[data-zk-pass]').value = ${JSON.stringify(pass)};
    card.querySelector('[data-zk-open]').click();
  })()`);
  await waitFor(`document.querySelector('.usa-post--zk [data-zk-output]')?.dataset.opened === 'true'`, "sealed post opened", 10000);
  const opened = await evaluate(`document.querySelector('.usa-post--zk [data-zk-output]').textContent`);
  check(opened.includes(sealedText), "sealed post opens with the passphrase");

  // Personal mailboxes: create with micro-payment, leave an encrypted message, open as owner, renew, then view as a stranger.
  const boxName = `CDP box ${Date.now()}`;
  const boxText = `Private note ${Date.now()}`;
  await evaluate(`document.querySelector('[data-usa-panel-tab="mailboxes"]').click()`);
  await waitFor(`document.getElementById('usa-mailbox-name') !== null`, "mailbox tab", 10000);
  const walletBefore = await evaluate(`document.querySelector('[data-usa-wallet]')?.textContent || ''`);
  check(walletBefore.includes("Wallet: $0 "), `a new demo wallet starts at $0 (${walletBefore})`);
  await evaluate(`(() => {
    document.getElementById('usa-mailbox-name').value = "Unfunded box";
    document.querySelector('[data-usa-mailbox-create]').click();
  })()`);
  await waitFor(`document.getElementById('usa-mailbox-status')?.textContent.includes("Not enough wallet balance") === true`, "create without funds is refused", 10000);
  await evaluate(`document.querySelector('[data-usa-topup] button').click()`);
  await waitFor(`document.querySelector('[data-usa-wallet]')?.textContent.includes("Wallet: $5 ") === true`, "first top-up credits the wallet", 10000);
  await evaluate(`(() => {
    document.getElementById('usa-mailbox-name').value = ${JSON.stringify(boxName)};
    document.querySelector('[data-usa-mailbox-create]').click();
  })()`);
  await waitFor(`document.getElementById('usa-mailbox-status')?.textContent.includes("created") === true`, "mailbox created", 10000);
  await waitFor(`document.querySelector('.usa-mailbox-list')?.textContent.includes(${JSON.stringify(boxName)}) === true`, "mailbox listed", 8000);
  const walletAfterCreate = await evaluate(`document.querySelector('[data-usa-wallet]')?.textContent || ''`);
  check(walletAfterCreate.includes("$4.99 "), `mailbox creation charges $0.01 from the funded wallet (${walletAfterCreate})`);
  const payBox = await evaluate(`document.querySelector('[data-usa-mailbox-pay]')?.textContent || ''`);
  check(payBox.includes("Pay for your mailbox") && payBox.includes("$0.01"), "the create form shows the $0.01 payment step before Create & pay");
  const saveKeyBtn = await evaluate(`document.querySelector('[data-usa-mailbox-save-passwords]')?.textContent || ''`);
  check(saveKeyBtn.includes("Passwords"), `the mailbox keys block offers saving the key to Passwords (${saveKeyBtn})`);
  const pubKeyShown = await evaluate(`document.querySelector('[data-usa-mailbox-pubkey]')?.textContent || ''`);
  check(pubKeyShown.length > 60, `mailbox tab shows the generated public key (${pubKeyShown.slice(0, 16)}…, ${pubKeyShown.length} chars)`);
  const howtoShown = await evaluate(`document.body.textContent.includes('How to create and pay for a mailbox')`);
  check(howtoShown === true, "mailbox tab shows the temporary howto");
  await evaluate(`(() => {
    const item = [...document.querySelectorAll('.usa-mailbox-item')].find((el) => el.textContent.includes(${JSON.stringify(boxName)}));
    item.querySelector('[data-usa-mailbox-open]').click();
  })()`);
  await waitFor(`document.getElementById('usa-mailbox-form') !== null`, "mailbox opened for owner", 10000);
  const beforeRenew = await evaluate(`document.querySelector('.usa-mailbox-meta')?.textContent || ''`);
  await evaluate(`(() => {
    document.getElementById('usa-mailbox-text').value = ${JSON.stringify(boxText)};
    document.getElementById('usa-mailbox-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  })()`);
  await waitFor(`document.getElementById('usa-mailbox-status')?.textContent.includes("Encrypted message sent") === true`, "mailbox message sent", 10000);
  await waitFor(`document.getElementById('usa-mailbox-messages')?.textContent.includes(${JSON.stringify(boxText)}) === true`, "owner decrypts mailbox message", 10000);
  const envelopeLeak = await evaluate(`(() => {
    const cards = [...document.querySelectorAll('[data-mailbox-msg]')];
    return cards.some((el) => (el.dataset.envelope || '').includes(${JSON.stringify(boxText)}));
  })()`);
  check(envelopeLeak === false, "mailbox message is stored as ciphertext only (no plaintext in the envelope)");
  const mailOwn = await evaluate(`(() => {
    const badge = document.querySelector('.usa-mailboxes [data-usa-mine]');
    return !!badge && !badge.hidden;
  })()`);
  check(mailOwn === true, "the owner's own mailbox is marked Yours");
  await evaluate(`document.querySelector('[data-usa-mailbox-renew]').click()`);
  await waitFor(`document.getElementById('usa-mailbox-status')?.textContent.includes("renewed") === true`, "mailbox renewed", 10000);
  const afterRenew = await evaluate(`document.querySelector('.usa-mailbox-meta')?.textContent || ''`);
  check(beforeRenew !== afterRenew, "renewal moves the mailbox expiry forward");
  await evaluate(`document.querySelector('[data-usa-mailbox-back]').click()`);
  await waitFor(`document.getElementById('usa-mailbox-name') !== null`, "back to the mailbox list", 8000);
  await waitFor(`document.querySelector('[data-usa-wallet]')?.textContent.includes("$4.98 ") === true`, "wallet shows the renewal charge", 10000);
  const walletAfterRenew = await evaluate(`document.querySelector('[data-usa-wallet]')?.textContent || ''`);
  check(walletAfterRenew.includes("$4.98 "), `renewing charges another $0.01 (${walletAfterRenew})`);
  // Wallet top-up through the payment provider (demo mode here: no real charge).
  const topUpLabel = await evaluate(`document.querySelector('[data-usa-topup] button')?.textContent || ''`);
  check(topUpLabel.includes("Add $"), `wallet shows a provider top-up button (${topUpLabel})`);
  check(walletAfterRenew.includes("Demo mode") && walletAfterRenew.includes("no real charge"), "demo mode says it takes no real charge");
  await evaluate(`document.querySelector('[data-usa-topup] button').click()`);
  await waitFor(`document.querySelector('[data-usa-wallet]')?.textContent.includes("$9.98 ") === true`, "top-up credits the wallet", 10000);
  const walletAfterTopUp = await evaluate(`document.querySelector('[data-usa-wallet]')?.textContent || ''`);
  check(walletAfterTopUp.includes("$9.98 "), `a second top-up adds $5.00 to the wallet (${walletAfterTopUp})`);
  // A stranger (fresh browser identity) sees the message locked.
  await evaluate(`localStorage.removeItem('foodienod:usa-mailbox-identity:v1')`);
  await evaluate(`document.querySelector('[data-usa-panel-tab="board"]').click()`);
  await waitFor(`document.getElementById('usa-mailbox-name') === null`, "back on board tab", 8000);
  await evaluate(`document.querySelector('[data-usa-panel-tab="mailboxes"]').click()`);
  await waitFor(`document.querySelectorAll('.usa-mailbox-item').length > 0`, "mailbox list reloaded", 10000);
  await evaluate(`(() => {
    const item = [...document.querySelectorAll('.usa-mailbox-item')].find((el) => el.textContent.includes(${JSON.stringify(boxName)}));
    item.querySelector('[data-usa-mailbox-open]').click();
  })()`);
  await waitFor(`document.getElementById('usa-mailbox-messages')?.textContent.includes("Encrypted for the owner") === true`, "stranger sees locked mailbox message", 10000);
  const strangerLeak = await evaluate(`document.getElementById('usa-mailbox-messages').textContent.includes(${JSON.stringify(boxText)})`);
  check(strangerLeak === false, "a non-owner cannot read the mailbox message");
  console.log("ok - personal mailbox tab: create, pay, encrypt, decrypt as owner, renew, locked for others");

  const boardData = await evaluate(`(() => { const el = document.getElementById('usa-board-data'); return el ? JSON.parse(el.textContent) : null; })()`);
  check(boardData && boardData.posts.length >= 2, `relay board keeps both posts (${boardData?.posts.length})`);

  check(errors.length === 0, `zero console errors (${errors.length})`);
  if (errors.length) console.log(errors.join("\n"));
  console.log("USA map CDP check passed");
} catch (error) {
  console.error("USA map CDP check failed:", error.message);
  if (errors.length) console.error("Console errors:\n" + errors.join("\n"));
  process.exitCode = 1;
} finally {
  try {
    ws?.close();
  } catch {}
  browser.kill("SIGKILL");
  await sleep(200);
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {}
}
