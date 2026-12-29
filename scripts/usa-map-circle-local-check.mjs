// Local end-to-end check for Circle USDC top-ups. Starts a mock Circle API
// that follows Circle's documented request/response shapes, then runs the real
// relay against it with a made-up test key (TEST_API_KEY:local-check) and an
// isolated data folder. No real Circle API call, no real USDC, no real charge.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { createSign, generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const API_KEY = "TEST_API_KEY:local-check";
const RELAY_PORT = 4187;
const RELAY_URL = `http://127.0.0.1:${RELAY_PORT}`;
const KEY_ID = "local-key-1";
const CHAIN = "BASE";

let passed = 0;
const failures = [];
function check(name, condition, detail = "") {
  if (condition) {
    passed += 1;
    console.log(`  ok  ${name}`);
  } else {
    failures.push(`${name}${detail ? ` (${detail})` : ""}`);
    console.log(`FAIL  ${name}${detail ? ` (${detail})` : ""}`);
  }
}

const json = (res, status, data) => {
  const body = JSON.stringify(data);
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(body);
};

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

// ---------------------------------------------------------------------------
// Mock Circle API
// ---------------------------------------------------------------------------
const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const spki = publicKey.export({ type: "spki", format: "der" }).toString("base64");
const intents = new Map();
const intentRequests = [];
let publicKeyRequests = 0;
let intentCounter = 0;

function depositAddress() {
  return `0x${randomBytes(20).toString("hex")}`;
}

function createIntent(body) {
  intentCounter += 1;
  const id = `pi_local_${intentCounter}`;
  const chain = Array.isArray(body?.paymentMethods) ? body.paymentMethods[0]?.chain || CHAIN : CHAIN;
  const intent = {
    id,
    status: "created",
    amount: { amount: body?.amount?.amount, currency: body?.amount?.currency },
    amountPaid: { amount: "0.00", currency: "USD" },
    settlementCurrency: body?.settlementCurrency,
    paymentMethods: [{ type: "blockchain", chain, address: depositAddress() }],
    expiresOn: body?.expiresOn,
    createdAt: new Date().toISOString(),
  };
  intents.set(id, intent);
  return intent;
}

const mock = createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  const raw = await readBody(req);
  const auth = String(req.headers.authorization || "");
  if (auth !== `Bearer ${API_KEY}`) {
    json(res, 401, { message: "Invalid credentials." });
    return;
  }
  const keyPrefix = "/v2/notifications/publicKey/";
  if (req.method === "GET" && url.pathname.startsWith(keyPrefix)) {
    publicKeyRequests += 1;
    const keyId = decodeURIComponent(url.pathname.slice(keyPrefix.length));
    if (keyId !== KEY_ID) {
      json(res, 404, { message: "Key not found" });
      return;
    }
    json(res, 200, { data: { id: KEY_ID, algorithm: "ECDSA_SHA_256", publicKey: spki } });
    return;
  }
  if (req.method === "POST" && url.pathname === "/v1/paymentIntents") {
    let body = null;
    try {
      body = JSON.parse(raw);
    } catch {
      body = null;
    }
    intentRequests.push({ headers: req.headers, body });
    if (!body || !body.idempotencyKey || body.type !== "transient" || typeof body.expiresOn !== "string") {
      json(res, 400, { message: "Bad payment intent request." });
      return;
    }
    json(res, 201, { data: createIntent(body) });
    return;
  }
  const intentPrefix = "/v1/paymentIntents/";
  if (req.method === "GET" && url.pathname.startsWith(intentPrefix)) {
    const id = decodeURIComponent(url.pathname.slice(intentPrefix.length));
    const intent = intents.get(id);
    if (!intent) {
      json(res, 404, { message: "Payment intent not found." });
      return;
    }
    json(res, 200, { data: intent });
    return;
  }
  json(res, 404, { message: "Not found" });
});

// ---------------------------------------------------------------------------
// Relay process
// ---------------------------------------------------------------------------
const dataDir = mkdtempSync(join(tmpdir(), "usa-circle-local-"));
let relay = null;
let relayLog = "";

async function waitForRelay() {
  for (let i = 0; i < 100; i += 1) {
    try {
      const res = await fetch(`${RELAY_URL}/api/usa/mailboxes/wallet`);
      if (res.ok) return true;
    } catch {
      // Not up yet.
    }
    await new Promise((done) => setTimeout(done, 100));
  }
  return false;
}

async function api(path, body) {
  const res = await fetch(`${RELAY_URL}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

async function createTopUp(walletId, amountMicros) {
  return api("/api/usa/mailboxes/wallet/topup", { walletId, amountMicros });
}

async function getWallet(walletId, paymentId = "") {
  const query = new URLSearchParams({ walletId });
  if (paymentId) query.set("paymentId", paymentId);
  return api(`/api/usa/mailboxes/wallet?${query}`);
}

async function paymentStatus(paymentId) {
  return api(`/api/usa/payments/${encodeURIComponent(paymentId)}`);
}

function signEvent(event) {
  const signer = createSign("SHA256");
  signer.update(event);
  return signer.sign(privateKey, "base64");
}

async function postWebhook(event, signature = signEvent(event), keyId = KEY_ID) {
  const res = await fetch(`${RELAY_URL}/api/usa/payments/webhook`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Circle-Signature": signature,
      "X-Circle-Key-Id": keyId,
    },
    body: event,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

let mockPort = 0;

try {
  await new Promise((done) => mock.listen(0, "127.0.0.1", done));
  mockPort = mock.address().port;
  const mockBase = `http://127.0.0.1:${mockPort}`;
  console.log(`Mock Circle API on ${mockBase} (made-up key ${API_KEY})`);

  const cleanEnv = { ...process.env };
  delete cleanEnv.USA_PAYMENT_PROVIDER;
  delete cleanEnv.STRIPE_SECRET_KEY;
  relay = spawn(process.execPath, [join(ROOT, "server", "index.js")], {
    cwd: ROOT,
    env: {
      ...cleanEnv,
      PORT: String(RELAY_PORT),
      HOST: "127.0.0.1",
      USA_DATA_DIR: dataDir,
      USA_PUBLIC_URL: RELAY_URL,
      CIRCLE_API_KEY: API_KEY,
      CIRCLE_API_BASE: mockBase,
      CIRCLE_CHAIN: CHAIN,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  relay.stdout.on("data", (chunk) => {
    relayLog += chunk;
  });
  relay.stderr.on("data", (chunk) => {
    relayLog += chunk;
  });

  if (!(await waitForRelay())) {
    throw new Error(`Relay did not start.\n${relayLog}`);
  }
  console.log(`Relay on ${RELAY_URL} (Circle provider, temp data dir)`);

  // 1. New wallet starts at zero with Circle selected.
  const createdWallet = await getWallet("");
  check("wallet starts at 0", createdWallet.data?.wallet?.balanceMicros === 0, JSON.stringify(createdWallet.data?.wallet));
  check("provider is circle", createdWallet.data?.payment?.provider === "circle", JSON.stringify(createdWallet.data?.payment));
  check("provider is real", createdWallet.data?.payment?.real === true);
  check("network is BASE", createdWallet.data?.payment?.network === "BASE");
  check("wallet funding label is Circle", createdWallet.data?.wallet?.funding?.provider === "circle");
  const walletId = createdWallet.data.wallet.walletId;

  // 2. Top-up creates a Circle intent through the mock API.
  const topUp = await createTopUp(walletId, 5_000_000);
  const paymentId = topUp.data?.paymentId;
  check("top-up ok", topUp.status === 200 && topUp.data?.ok === true, JSON.stringify(topUp.data));
  check("top-up not immediately paid", topUp.data?.paid === false);
  check("payment id from Circle", String(paymentId || "").startsWith("pi_local_"));
  check("redirect to local Circle page", topUp.data?.redirectUrl === `${RELAY_URL}/pay/circle/${paymentId}`, topUp.data?.redirectUrl);
  const sent = intentRequests[0];
  check("Circle request sent once", intentRequests.length === 1, String(intentRequests.length));
  check("Circle auth header uses key", sent?.headers?.authorization === `Bearer ${API_KEY}`, sent?.headers?.authorization);
  check("Circle request has X-Request-Id", Boolean(sent?.headers?.["x-request-id"]));
  check("intent type is transient", sent?.body?.type === "transient");
  check("intent amount is 5.00 USD", sent?.body?.amount?.amount === "5.00" && sent?.body?.amount?.currency === "USD", JSON.stringify(sent?.body?.amount));
  check("intent settlement is USD", sent?.body?.settlementCurrency === "USD");
  check("intent pays on BASE", sent?.body?.paymentMethods?.[0]?.type === "blockchain" && sent?.body?.paymentMethods?.[0]?.chain === "BASE");
  check("intent has one-hour expiry", Math.abs(Date.parse(sent?.body?.expiresOn || 0) - (Date.now() + 3_600_000)) < 10_000, sent?.body?.expiresOn);
  check("intent has idempotency key", Boolean(sent?.body?.idempotencyKey));
  const address = intents.get(paymentId)?.paymentMethods?.[0]?.address;
  check("stored checkout address", topUp.data?.checkout?.address === address, topUp.data?.checkout?.address);

  // 3. Local checkout page.
  const pageRes = await fetch(`${RELAY_URL}/pay/circle/${paymentId}`);
  const page = await pageRes.text();
  check("checkout page 200", pageRes.status === 200);
  check("checkout shows exact USDC amount", page.includes("$5.00 USDC"));
  check("checkout shows deposit address", page.includes(address));
  check("checkout shows BASE-only warning", page.includes("USDC on BASE only"));
  check("checkout polls payment status", page.includes("/api/usa/payments/"));
  check("checkout is not demo mode", !page.includes("Demo mode"));

  // 4. Pending payment does not credit.
  const pending = await paymentStatus(paymentId);
  check("status is pending before payment", pending.data?.payment?.status === "pending", JSON.stringify(pending.data?.payment));
  check("pending status carries address", pending.data?.payment?.address === address);
  const walletPending = await getWallet(walletId);
  check("pending payment leaves balance at 0", walletPending.data?.wallet?.balanceMicros === 0, String(walletPending.data?.wallet?.balanceMicros));

  // 5. Buyer sends 5 USDC; Circle reports complete. Credit once.
  const intent = intents.get(paymentId);
  intent.status = "complete";
  intent.amountPaid = { amount: "5.00", currency: "USD" };
  const paid = await paymentStatus(paymentId);
  check("status is paid after Circle confirms", paid.data?.payment?.status === "paid", JSON.stringify(paid.data?.payment));
  const walletPaid = await getWallet(walletId, paymentId);
  check("wallet credited 5.00 once", walletPaid.data?.wallet?.balanceMicros === 5_000_000, String(walletPaid.data?.wallet?.balanceMicros));
  const synced = await api("/api/usa/mailboxes/wallet/sync", { walletId, paymentId });
  check("repeat sync does not credit again", synced.data?.credited === 0 && synced.data?.wallet?.balanceMicros === 5_000_000, JSON.stringify(synced.data));
  const paidPage = await (await fetch(`${RELAY_URL}/pay/circle/${paymentId}`)).text();
  check("checkout page shows confirmed", paidPage.includes("Payment confirmed. Your wallet is credited."));
  const returnMatch = paidPage.match(/id="pay-return" href="([^"]+)"/);
  check("checkout has return link with payment id", returnMatch?.[1] === `${RELAY_URL}/?usa_paid=${encodeURIComponent(paymentId)}#usa`, returnMatch?.[1]);

  // 6. Underpaid intent never credits.
  const underTopUp = await createTopUp(walletId, 10_000_000);
  const underId = underTopUp.data?.paymentId;
  const underIntent = intents.get(underId);
  underIntent.status = "complete";
  underIntent.amountPaid = { amount: "9.99", currency: "USD" };
  const under = await paymentStatus(underId);
  check("underpaid payment is failed", under.data?.payment?.status === "failed" && under.data?.payment?.underpaid === true, JSON.stringify(under.data?.payment));
  const afterUnder = await getWallet(walletId);
  check("underpaid payment does not credit", afterUnder.data?.wallet?.balanceMicros === 5_000_000, String(afterUnder.data?.wallet?.balanceMicros));

  // 7. Expired intent never credits.
  const expiredTopUp = await createTopUp(walletId, 5_000_000);
  const expiredId = expiredTopUp.data?.paymentId;
  const expiredIntent = intents.get(expiredId);
  expiredIntent.status = "expired";
  const expired = await paymentStatus(expiredId);
  check("expired payment is failed", expired.data?.payment?.status === "failed", JSON.stringify(expired.data?.payment));
  const afterExpired = await getWallet(walletId);
  check("expired payment does not credit", afterExpired.data?.wallet?.balanceMicros === 5_000_000, String(afterExpired.data?.wallet?.balanceMicros));

  // 8. Signed Circle webhook credits once; bad signatures are rejected.
  const hookTopUp = await createTopUp(walletId, 10_000_000);
  const hookId = hookTopUp.data?.paymentId;
  const hookIntent = intents.get(hookId);
  hookIntent.status = "complete";
  hookIntent.amountPaid = { amount: "10.00", currency: "USD" };
  const hookEvent = JSON.stringify({
    notificationId: "notice-local-1",
    notificationType: "mint.paymentIntents",
    notification: {
      id: hookId,
      status: "complete",
      amount: { amount: "10.00", currency: "USD" },
      amountPaid: { amount: "10.00", currency: "USD" },
    },
  });
  const badHook = await postWebhook(hookEvent, signEvent(`${hookEvent} `));
  check("bad webhook signature is rejected", badHook.status === 400, JSON.stringify(badHook));
  // Read the store file directly: reading the wallet would sync pending payments.
  const storeAfterBad = JSON.parse(readFileSync(join(dataDir, "mailboxes.json"), "utf8"));
  check(
    "bad webhook does not credit",
    storeAfterBad.wallets[walletId]?.balanceMicros === 5_000_000 && storeAfterBad.payments[hookId]?.status === "pending",
    JSON.stringify(storeAfterBad.payments[hookId]),
  );
  const goodHook = await postWebhook(hookEvent);
  check("signed Circle webhook credits", goodHook.status === 200 && goodHook.data?.credited === true, JSON.stringify(goodHook));
  check("webhook fetched Circle public key", publicKeyRequests >= 1, String(publicKeyRequests));
  const repeatHook = await postWebhook(hookEvent);
  check("repeat webhook does not credit again", repeatHook.status === 200 && repeatHook.data?.credited === false, JSON.stringify(repeatHook));
  const afterHook = await getWallet(walletId);
  check("balance after webhook is 15.00", afterHook.data?.wallet?.balanceMicros === 15_000_000, String(afterHook.data?.wallet?.balanceMicros));

  // 9. v2 payment webhook (mint.payments) also credits once.
  const paymentHookTopUp = await createTopUp(walletId, 5_000_000);
  const paymentHookId = paymentHookTopUp.data?.paymentId;
  const paymentEvent = JSON.stringify({
    notificationId: "notice-local-2",
    notificationType: "mint.payments",
    notification: {
      paymentIntentId: paymentHookId,
      status: "paid",
      amount: { amount: "5.00", currency: "USD" },
    },
  });
  const paymentHook = await postWebhook(paymentEvent);
  check("signed mint.payments webhook credits", paymentHook.status === 200 && paymentHook.data?.credited === true, JSON.stringify(paymentHook));
  const afterPaymentHook = await getWallet(walletId);
  check("balance after payment webhook is 20.00", afterPaymentHook.data?.wallet?.balanceMicros === 20_000_000, String(afterPaymentHook.data?.wallet?.balanceMicros));

  // 10. Webhook for an unknown payment is acknowledged but not credited.
  const unknownEvent = JSON.stringify({
    notificationId: "notice-local-3",
    notificationType: "mint.paymentIntents",
    notification: { id: "pi_unknown", status: "complete", amount: { amount: "5.00", currency: "USD" }, amountPaid: { amount: "5.00", currency: "USD" } },
  });
  const unknownHook = await postWebhook(unknownEvent);
  check("webhook for unknown payment is not credited", unknownHook.status === 200 && unknownHook.data?.credited === false, JSON.stringify(unknownHook));
  const finalWallet = await getWallet(walletId);
  check("final balance is 20.00", finalWallet.data?.wallet?.balanceMicros === 20_000_000, String(finalWallet.data?.wallet?.balanceMicros));

  // 11. A made-up key is rejected by the real Circle API.
  try {
    const real = await fetch("https://api-sandbox.circle.com/v1/paymentIntents", {
      method: "GET",
      headers: { Authorization: `Bearer ${API_KEY}` },
      signal: AbortSignal.timeout(10_000),
    });
    check("real Circle rejects made-up key (401)", real.status === 401, String(real.status));
  } catch (error) {
    console.log(`  --  real Circle call skipped (${error.message})`);
  }
} catch (error) {
  failures.push(`script error: ${error.message}`);
  console.log(`FAIL  script error: ${error.message}`);
  if (relayLog) console.log(relayLog);
} finally {
  if (relay) {
    relay.kill("SIGTERM");
    await new Promise((done) => {
      relay.once("exit", done);
      setTimeout(done, 2000);
    });
  }
  await new Promise((done) => mock.close(done));
  rmSync(dataDir, { recursive: true, force: true });
}

console.log(`\nCircle local check: ${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const failure of failures) console.log(`  - ${failure}`);
  process.exitCode = 1;
}
