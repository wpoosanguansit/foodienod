// Foodienod server: serves the built page and renders htmx HTML fragments.
// State lives in a per-browser session (cookie foodienod_sid) held in memory.
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanText } from "../src/logic.js";
import {
  boardCenterAtCell,
  canAddPost,
  canPostToBoard,
  cleanPost,
  contract as usaContract,
  isZkEnvelope,
  isValidBoardId,
  parseBoardId,
  postKindForMime,
  sampleBoardById,
  sampleBoards,
  validatePost,
} from "../components/usa-map/web/rules.ts";
import {
  applyCustomIngredient,
  applyDishToggle,
  applyMapFollow,
  applyMapPause,
  applyMapSelect,
  applyMapSpeed,
  applyUsaDrill,
  applyUsaLocation,
  applyUsaView,
  resetUsaDrill,
  applyLoadedGraph,
  applyMatchesLoaded,
  applyPairing,
  applyRecipeSubmit,
  createState,
  hydrateState,
  picksKey,
  setSearchResults,
  submitPost,
  toggleOfferSave,
  togglePick,
  toggleSpatialFocus,
  toggleSupport,
  EMPTY_SUBMIT,
} from "../src/state.js";
import { loadGraphFromApi, loadMatchesFromApi, searchFromApi } from "./api.js";
import { circleCheckoutHtml, mapControlsHtml, pickerChipsHtml, renderApp, renderPage, searchResultsHtml, usaControlsHtml } from "./render.js";
import { createUsaStore } from "./usa-store.js";
import { createMailboxStore } from "./usa-mailboxes.js";
import { createPaymentProvider } from "./payments/index.js";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
try {
  // Optional local keys for payment providers and the public URL.
  process.loadEnvFile(join(ROOT, ".env"));
} catch {
  // No .env file: use the process environment.
}
const DIST = join(ROOT, "dist");
const PORT = Number(process.env.PORT) || 4173;
const HOST = process.env.HOST || "127.0.0.1";
const COOKIE_NAME = "foodienod_sid";
const sessions = new Map();
// Optional data folder override for isolated local checks.
const DATA_DIR = process.env.USA_DATA_DIR ? resolve(process.env.USA_DATA_DIR) : join(ROOT, ".data", "usa-map", "freenet");
const usaStore = createUsaStore({ dir: DATA_DIR });
// Payment provider: USA_PAYMENT_PROVIDER=demo|stripe|circle (default: circle
// when CIRCLE_API_KEY is set, else stripe when STRIPE_SECRET_KEY is set, else
// unconfigured, which refuses top-ups). Every wallet starts at 0: a mailbox
// needs a confirmed top-up in every provider mode. Demo play money needs an
// explicit USA_PAYMENT_PROVIDER=demo and is labelled as taking no money.
const paymentProvider = createPaymentProvider();
const mailboxStore = createMailboxStore({
  dir: DATA_DIR,
  trialMicros: 0,
  funding: paymentProvider.info(),
});

const MIME = {
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".map": "application/json; charset=utf-8",
};

// The Vite manifest maps the client entry to its hashed bundle name.
// Read it on each page load: a new build replaces the hashed file, so a
// cached name makes the browser ask for a file that no longer exists and the
// client script never runs.
let clientEntryLast = "assets/main.js";
async function clientEntry() {
  try {
    const raw = await readFile(join(DIST, ".vite", "manifest.json"), "utf8");
    const manifest = JSON.parse(raw);
    const entry =
      Object.entries(manifest).find(([key]) => key.endsWith("src/client/main.js"))?.[1] ??
      Object.values(manifest).find((item) => item.isEntry);
    if (entry?.file) clientEntryLast = `assets/${entry.file.replace(/^\/+/, "").replace(/^assets\//, "")}`;
  } catch {
    // Keep the last known entry if the manifest is missing.
  }
  return clientEntryLast;
}

function parseCookies(req) {
  const cookies = {};
  for (const part of String(req.headers.cookie ?? "").split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    cookies[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return cookies;
}

async function readParams(req, url) {
  if (req.method === "GET") return new URLSearchParams(url.searchParams);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 2_000_000) break;
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) return new URLSearchParams();
  if (String(req.headers["content-type"] ?? "").includes("application/json")) {
    try {
      const data = JSON.parse(raw);
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(data ?? {})) params.set(key, String(value));
      return params;
    } catch {
      return new URLSearchParams();
    }
  }
  return new URLSearchParams(raw);
}

async function ensureSession(req, res) {
  const cookies = parseCookies(req);
  let sid = cookies[COOKIE_NAME];
  let session = sid ? sessions.get(sid) : null;
  if (!session) {
    sid = randomUUID();
    const state = createState();
    applyLoadedGraph(state, await loadGraphFromApi());
    session = { state };
    sessions.set(sid, session);
    res.setHeader("Set-Cookie", `${COOKIE_NAME}=${sid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`);
  }
  return session;
}

function setStage(state, width, height) {
  const w = Math.round(Number(width));
  const h = Math.round(Number(height));
  if (Number.isFinite(w) && Number.isFinite(h) && w >= 320 && h >= 280 && w <= 4000 && h <= 4000) {
    if (state.stage.width !== w || state.stage.height !== h) {
      state.stage = { width: w, height: h };
      state.layout = null;
      state.layoutKey = "";
    }
  }
}

// Keep unsent form text when a full app fragment swaps the page.
function syncInputs(state, params) {
  if (params.has("ui_query")) state.query = params.get("ui_query") ?? "";
  if (params.has("ui_pick_filter")) state.pickFilter = params.get("ui_pick_filter") ?? "";
  if (params.has("ui_custom_ingredient")) state.customIngredient = params.get("ui_custom_ingredient") ?? "";
  if (params.has("ui_post_author")) state.postAuthor = params.get("ui_post_author") ?? "";
  if (params.has("ui_post_dish")) state.postDishId = params.get("ui_post_dish") ?? "";
  if (params.has("ui_post_note")) state.postNote = params.get("ui_post_note") ?? "";
  for (const field of ["name", "author", "country", "origin", "story", "ingredients", "steps"]) {
    if (params.has(`ui_submit_${field}`)) state.submit[field] = params.get(`ui_submit_${field}`) ?? "";
  }
  setStage(state, params.get("stageW"), params.get("stageH"));
}

async function refreshMatches(state) {
  if (state.source !== "database" || state.picks.length < 2) {
    state.matches = null;
    return;
  }
  const key = picksKey(state.picks);
  const rows = await loadMatchesFromApi(state.picks.map((pick) => pick.key));
  applyMatchesLoaded(state, key, rows);
}

async function runSearch(state, query) {
  if (!query) {
    state.search = { query: "", open: false, results: [] };
    return;
  }
  if (state.source !== "database") {
    setSearchResults(state, query, null);
    return;
  }
  const raw = await searchFromApi(query);
  setSearchResults(state, query, raw);
}

// Apply one action to the session state and return view options for the render.
async function applyAction(state, path, params) {
  const opts = { focus: params.get("ui_focus_id") || "" };
  syncInputs(state, params);
  const id = params.get("id") || "";
  switch (path) {
    case "/htmx/pick":
      togglePick(state, params.get("key") || "");
      await refreshMatches(state);
      break;
    case "/htmx/graph-node": {
      const kind = params.get("kind");
      if (kind === "dish") applyDishToggle(state, id);
      else {
        togglePick(state, id);
        await refreshMatches(state);
      }
      break;
    }
    case "/htmx/spatial-node": {
      const kind = params.get("kind");
      if (kind === "dish") applyDishToggle(state, id);
      else toggleSpatialFocus(state, kind || "ingredient", id);
      break;
    }
    case "/htmx/custom-ingredient":
      applyCustomIngredient(state);
      opts.focus = "custom-ingredient";
      if (!state.ingredientError) await refreshMatches(state);
      break;
    case "/htmx/pairing":
      applyPairing(state, params.get("keys") || "");
      await refreshMatches(state);
      break;
    case "/htmx/dish-toggle":
      applyDishToggle(state, id);
      break;
    case "/htmx/dish-details": {
      const expanded = state.expandedDishIds.includes(id);
      state.expandedDishIds = expanded
        ? state.expandedDishIds.filter((item) => item !== id)
        : [...state.expandedDishIds, id];
      break;
    }
    case "/htmx/clear-dishes":
      state.selectedDishIds = [];
      state.expandedDishIds = [];
      state.announcement = "Selected dishes cleared.";
      break;
    case "/htmx/search-submit": {
      const query = cleanText(state.query, 80);
      if (!query) break;
      if (!(state.search.open && state.search.query === query)) await runSearch(state, query);
      const first = state.search.results[0];
      if (first) applyDishToggle(state, first.id);
      else state.announcement = "No dish matches that search.";
      opts.focus = "dish-search";
      break;
    }
    case "/htmx/search-suggestion":
      state.query = params.get("value") || "";
      await runSearch(state, cleanText(state.query, 80));
      opts.focus = "dish-search";
      break;
    case "/htmx/search-close":
      state.query = "";
      state.search = { query: "", open: false, results: [] };
      opts.focus = "dish-search";
      break;
    case "/htmx/feed-tab":
      state.feedTab = params.get("tab") === "new" ? "new" : "popular";
      break;
    case "/htmx/support":
      toggleSupport(state, id);
      break;
    case "/htmx/post": {
      const result = submitPost(state);
      if (result.focusFieldId) opts.focus = result.focusFieldId;
      else if (result.feedId) {
        opts.gotoSection = "community";
        opts.focusCard = result.feedId;
      }
      break;
    }
    case "/htmx/area":
      state.activeArea = params.get("area") || "all";
      break;
    case "/htmx/offer-save":
      toggleOfferSave(state, id);
      break;
    case "/htmx/copy-result": {
      const code = params.get("code") || "";
      const ok = params.get("ok") === "true";
      state.copy = { code, status: ok ? "copied" : "error" };
      state.announcement = ok
        ? `Code ${code} copied.`
        : `Could not copy code ${code}. Select the code and copy it by hand.`;
      break;
    }
    case "/htmx/copy-reset": {
      const code = params.get("code") || "";
      if (state.copy && state.copy.code === code) state.copy = null;
      break;
    }
    case "/htmx/submit-open":
      state.submit = { open: true, ...EMPTY_SUBMIT };
      state.submitError = "";
      state.submitErrorField = "";
      opts.focus = "submit-name";
      break;
    case "/htmx/submit-close":
      state.submit = { ...state.submit, open: false };
      break;
    case "/htmx/submit-recipe": {
      const result = applyRecipeSubmit(state);
      if (result.focusFieldId) opts.focus = result.focusFieldId;
      else {
        opts.gotoSection = "community";
        opts.focusCard = result.feedId;
      }
      break;
    }
    case "/htmx/hydrate":
      hydrateState(state, params.get("store") || "");
      break;
    case "/htmx/stage":
      break;
    case "/htmx/map-pause":
      applyMapPause(state);
      break;
    case "/htmx/map-speed":
      applyMapSpeed(state, params.get("scale"));
      break;
    case "/htmx/map-select":
      applyMapSelect(state, params.get("id"));
      break;
    case "/htmx/map-follow":
      applyMapFollow(state);
      break;
    default:
      return null;
  }
  state.hydrated = true;
  return opts;
}

function send(res, status, type, body, extraHeaders = {}) {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store", ...extraHeaders });
  res.end(body);
}

function sendJson(res, status, data) {
  send(res, status, MIME[".json"], JSON.stringify(data));
}

// ---------------------------------------------------------------------------
// USA map and location boards
// ---------------------------------------------------------------------------

function refreshUsaBoard(state) {
  state.usa.posts = state.usa.boardId ? usaStore.getBoard(state.usa.boardId).posts : [];
  const viewed = state.usa.viewBoard ? sampleBoardById(state.usa.viewBoard) : null;
  state.usa.viewedPosts = viewed ? usaStore.getBoard(viewed.boardId).posts : [];
  // Recent-message counts for the sample-board pins on the map.
  state.usa.sampleCounts = Object.fromEntries(
    sampleBoards.map((board) => [board.id, usaStore.getBoard(board.boardId).posts.length]),
  );
  // Mailboxes for the tile shown in the panel: the view board, or the user's board.
  const targetBoard = viewed ? viewed.boardId : state.usa.boardId;
  state.usa.mailboxTarget = targetBoard;
  state.usa.mailboxes = targetBoard ? mailboxStore.listBoard(targetBoard) : [];
  const openedId = state.usa.mailboxId;
  const opened = openedId ? mailboxStore.getView(openedId) : null;
  if (!opened || opened.boardId !== targetBoard) {
    state.usa.mailboxId = "";
    state.usa.mailbox = null;
    state.usa.mailboxMessages = [];
  } else {
    state.usa.mailbox = opened;
    state.usa.mailboxMessages = mailboxStore.listMessages(openedId);
  }
}

async function readJsonBody(req, limit) {
  const raw = await readRawBody(req, limit);
  if (raw === null) return { tooLarge: true };
  try {
    const value = JSON.parse(raw.toString("utf8") || "null");
    return value && typeof value === "object" ? { body: value } : { body: null };
  } catch {
    return { body: null };
  }
}

function mailboxCenter(boardId) {
  const cell = parseBoardId(boardId);
  return cell ? boardCenterAtCell(cell.x, cell.y) : null;
}

async function readRawBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** Public base URL the payment provider returns the buyer to. */
function publicBaseUrl(req) {
  const configured = String(process.env.USA_PUBLIC_URL || "").trim().replace(/\/+$/, "");
  if (configured) return configured;
  return `http://${req.headers.host || `${HOST}:${PORT}`}`;
}

/** Check one pending payment with the provider and credit it when it is paid. */
async function checkPayment(payment) {
  if (!payment || payment.provider !== paymentProvider.id || payment.status !== "pending") {
    return { state: payment?.status || "pending", details: null, credit: null };
  }
  let status;
  try {
    status = await paymentProvider.fetchPayment(payment.paymentId);
  } catch {
    return { state: "pending", details: null, credit: null };
  }
  if (!status?.ok) return { state: "pending", details: null, credit: null };
  if (status.status === "paid") {
    // Never credit more than the pack price, and never credit an underpayment.
    if (Number.isFinite(status.amountMicros) && status.amountMicros > 0 && status.amountMicros + 0.5 < payment.amountMicros) {
      mailboxStore.markPaymentFailed(payment.paymentId);
      return { state: "failed", details: status, credit: null, underpaid: true };
    }
    const credit = mailboxStore.creditPayment(payment.paymentId);
    return { state: credit.ok ? "paid" : "failed", details: status, credit };
  }
  if (status.status === "failed") {
    const underpaid =
      Number.isFinite(status.paidMicros) &&
      Number.isFinite(status.requiredMicros) &&
      status.requiredMicros > 0 &&
      status.paidMicros + 0.5 < status.requiredMicros;
    mailboxStore.markPaymentFailed(payment.paymentId);
    return { state: "failed", details: status, credit: null, underpaid };
  }
  return { state: "pending", details: status, credit: null };
}

/** Ask the payment provider about pending top-ups of a wallet and credit paid ones. */
async function syncWalletPayments(walletId, paymentId = "") {
  let payments = [];
  if (paymentId) {
    const one = mailboxStore.getPayment(paymentId);
    if (one && (!walletId || one.walletId === walletId)) payments = [one];
  } else if (walletId) {
    payments = mailboxStore.pendingPayments(walletId);
  }
  let credited = 0;
  for (const payment of payments) {
    if (payment.provider !== paymentProvider.id || payment.status !== "pending") continue;
    const checked = await checkPayment(payment);
    if (checked.state === "paid" && checked.credit?.ok && !checked.credit.duplicate) credited += 1;
  }
  return credited;
}

/** Validate and publish one post to the board of the user's current cell. */
async function applyUsaPost(state, params) {
  const usa = state.usa;
  usa.postError = "";
  usa.notice = "";
  const lng = Number(params.get("lng"));
  const lat = Number(params.get("lat"));
  // The board is always the cell of the reported current location.
  if (Number.isFinite(lng) && Number.isFinite(lat)) applyUsaLocation(state, lng, lat);
  const user = usa.userLng !== null && usa.userLat !== null ? { lng: usa.userLng, lat: usa.userLat } : null;
  const center = usa.boardLng !== null && usa.boardLat !== null ? { lng: usa.boardLng, lat: usa.boardLat } : null;
  if (!usa.boardId || !center || !user || !canPostToBoard(user, center, usaContract.board.radiusMeters)) {
    usa.postError = `You can only post to the board at your current location (within ${usaContract.board.radiusMeters} m of its center). Allow location and try again.`;
    usa.notice = "";
    return;
  }
  const count = usaStore.getBoard(usa.boardId).posts.length;
  if (!canAddPost(count, usaContract)) {
    usa.postError = "This board is full. It holds 200 posts.";
    return;
  }
  const visibility = params.get("visibility") === "zk" ? "zk" : "public";
  const createdAt = Date.now();
  const id = `p-${createdAt.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  let post;
  if (visibility === "zk") {
    let envelope = null;
    try {
      envelope = JSON.parse(params.get("payload") || "null");
    } catch {
      envelope = null;
    }
    if (!isZkEnvelope(envelope)) {
      usa.postError = "The sealed post is not valid. Enter a passphrase of at least 8 characters and try again.";
      return;
    }
    if (JSON.stringify(envelope).length > 20000) {
      usa.postError = "The sealed post is too large.";
      return;
    }
    post = { id, boardId: usa.boardId, createdAt, author: "Neighbor", visibility: "zk", payload: envelope };
  } else {
    const rawKind = params.get("kind");
    const kind = rawKind === "snapshot" || rawKind === "video" ? rawKind : "note";
    const text = cleanText(params.get("text") || "", usaContract.board.maxTextLength);
    let media = null;
    try {
      media = JSON.parse(params.get("media") || "null");
    } catch {
      media = null;
    }
    let mediaType = null;
    let mediaId = "";
    if (kind !== "note" && media && typeof media === "object") {
      const stored = usaStore.getMedia(String(media.id || ""));
      if (stored && !stored.meta.encrypted) {
        mediaType = stored.meta.mime;
        mediaId = stored.meta.id;
      }
    }
    const draft = {
      kind,
      text,
      media: kind === "note" ? null : mediaType ? { type: mediaType, size: usaStore.getMedia(mediaId).meta.size } : null,
    };
    const check = validatePost(draft, usaContract);
    if (!check.ok) {
      usa.postError = check.errors[0];
      return;
    }
    const payload = { kind, text };
    if (kind !== "note") {
      const stored = usaStore.getMedia(mediaId);
      payload.media = { id: stored.meta.id, mime: stored.meta.mime, size: stored.meta.size };
    }
    post = { id, boardId: usa.boardId, createdAt, author: "Neighbor", visibility: "public", payload };
  }
  const published = usaStore.publish(usa.boardId, post);
  usa.posts = published.posts;
  usa.notice = visibility === "zk" ? "Sealed post added to your board." : "Post added to your board.";
  usa.postError = "";
  state.announcement = usa.notice;
}

async function serveStatic(res, pathname) {
  const relative = normalize(pathname).replace(/^(\.\.[/\\])+/, "").replace(/^[/\\]+/, "");
  if (!relative || relative.startsWith(".")) return false;
  const filePath = join(DIST, relative);
  if (!filePath.startsWith(DIST)) return false;
  try {
    const info = await stat(filePath);
    if (!info.isFile()) return false;
    const data = await readFile(filePath);
    res.writeHead(200, {
      "Content-Type": MIME[extname(filePath)] ?? "application/octet-stream",
      "Cache-Control": pathname.startsWith("/assets/") ? "public, max-age=3600" : "no-cache",
    });
    res.end(data);
    return true;
  } catch {
    return false;
  }
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
    const pathname = decodeURIComponent(url.pathname);

    if (req.method === "GET" && (pathname === "/" || pathname === "/index.html")) {
      const session = await ensureSession(req, res);
      const html = renderPage(session.state, {}, await clientEntry());
      send(res, 200, MIME[".html"], html);
      return;
    }

    // Freenet relay: board contract state merge (GET current, POST publish).
    if (pathname.startsWith("/api/usa/freenet/")) {
      let boardId = pathname.slice("/api/usa/freenet/".length);
      try {
        boardId = decodeURIComponent(boardId);
      } catch {
        boardId = "";
      }
      if (!isValidBoardId(boardId)) {
        send(res, 400, "text/plain; charset=utf-8", "Bad board id");
        return;
      }
      if (req.method === "GET") {
        sendJson(res, 200, usaStore.getBoard(boardId));
        return;
      }
      if (req.method === "POST") {
        const raw = await readRawBody(req, 60000);
        if (raw === null) {
          send(res, 413, "text/plain; charset=utf-8", "Board update too large");
          return;
        }
        let data = null;
        try {
          data = JSON.parse(raw.toString("utf8"));
        } catch {
          data = null;
        }
        const rawPosts = Array.isArray(data?.posts) ? data.posts : data?.post ? [data.post] : [data];
        const incoming = rawPosts
          .map((item) => cleanPost(item))
          .filter((post) => post && post.boardId === boardId);
        if (incoming.length === 0) {
          send(res, 400, "text/plain; charset=utf-8", "No valid post");
          return;
        }
        sendJson(res, 200, usaStore.publish(boardId, incoming));
        return;
      }
      send(res, 405, "text/plain; charset=utf-8", "Method not allowed");
      return;
    }

    // Personal mailboxes: wallets, payment top-ups, mailbox lists, encrypted messages.
    if (pathname === "/api/usa/mailboxes/wallet" && (req.method === "GET" || req.method === "POST")) {
      let walletId = String(url.searchParams.get("walletId") || "");
      let paymentId = String(url.searchParams.get("paymentId") || "");
      if (req.method === "POST") {
        const parsed = await readJsonBody(req, 4000);
        if (parsed.tooLarge) {
          send(res, 413, "text/plain; charset=utf-8", "Body too large");
          return;
        }
        walletId = String(parsed.body?.walletId || walletId);
        paymentId = String(parsed.body?.paymentId || paymentId);
      }
      // A returning buyer may have the payment id but not the wallet id (for
      // example after opening checkout in another browser). Resolve the wallet
      // from the recorded payment, then confirm it with the provider.
      const confirmed = paymentId ? mailboxStore.getPayment(paymentId) : null;
      if (confirmed && confirmed.provider === paymentProvider.id && (!walletId || confirmed.walletId === walletId)) {
        walletId = confirmed.walletId;
      }
      await syncWalletPayments(walletId, paymentId);
      const result = mailboxStore.getOrCreateWallet(walletId);
      sendJson(res, 200, { ...result, payment: paymentProvider.info() });
      return;
    }

    if (pathname === "/api/usa/mailboxes/wallet/topup" && req.method === "POST") {
      const parsed = await readJsonBody(req, 4000);
      if (parsed.tooLarge) {
        send(res, 413, "text/plain; charset=utf-8", "Body too large");
        return;
      }
      const walletResult = mailboxStore.getOrCreateWallet(String(parsed.body?.walletId || ""));
      const wallet = walletResult.wallet;
      const amountMicros = Number(parsed.body?.amountMicros);
      let created;
      try {
        created = await paymentProvider.createTopUp({
          walletId: wallet.walletId,
          amountMicros,
          returnUrl: `${publicBaseUrl(req)}/#usa`,
        });
      } catch {
        created = { ok: false, error: "The payment provider is not reachable." };
      }
      if (!created?.ok) {
        sendJson(res, 400, { ok: false, error: created?.error || "Could not start the payment.", wallet, payment: paymentProvider.info() });
        return;
      }
      const recorded = mailboxStore.recordPayment({
        paymentId: created.paymentId,
        walletId: wallet.walletId,
        amountMicros,
        provider: paymentProvider.id,
        checkout: created.checkout || null,
      });
      if (!recorded.ok) {
        sendJson(res, 500, { ok: false, error: recorded.error || "The payment could not be recorded.", wallet, payment: paymentProvider.info() });
        return;
      }
      if (created.immediate) mailboxStore.creditPayment(created.paymentId);
      const redirectUrl = created.redirectUrl || (created.redirectPath ? `${publicBaseUrl(req)}${created.redirectPath}` : "");
      sendJson(res, 200, {
        ok: true,
        wallet: mailboxStore.getOrCreateWallet(wallet.walletId).wallet,
        payment: paymentProvider.info(),
        paymentId: created.paymentId,
        redirectUrl,
        checkout: created.checkout || null,
        paid: Boolean(created.immediate),
      });
      return;
    }

    if (pathname === "/api/usa/mailboxes/wallet/sync" && req.method === "POST") {
      const parsed = await readJsonBody(req, 4000);
      if (parsed.tooLarge) {
        send(res, 413, "text/plain; charset=utf-8", "Body too large");
        return;
      }
      let walletId = String(parsed.body?.walletId || "");
      const paymentId = String(parsed.body?.paymentId || "");
      const confirmed = paymentId ? mailboxStore.getPayment(paymentId) : null;
      if (confirmed && confirmed.provider === paymentProvider.id && (!walletId || confirmed.walletId === walletId)) {
        walletId = confirmed.walletId;
      }
      const credited = await syncWalletPayments(walletId, paymentId);
      const result = mailboxStore.getOrCreateWallet(walletId);
      sendJson(res, 200, {
        ...result,
        payment: paymentProvider.info(),
        credited,
        pending: mailboxStore.pendingPayments(result.wallet.walletId).length,
      });
      return;
    }

    // Payment status for the local Circle checkout page. It is safe to expose:
    // the id is a random provider id, and the response has no wallet secret.
    if (pathname.startsWith("/api/usa/payments/") && req.method === "GET" && pathname !== "/api/usa/payments/webhook") {
      const paymentId = pathname.slice("/api/usa/payments/".length);
      const payment = mailboxStore.getPayment(paymentId);
      if (!payment) {
        sendJson(res, 404, { ok: false, error: "Payment not found." });
        return;
      }
      const checked = await checkPayment(payment);
      const current = mailboxStore.getPayment(payment.paymentId) || payment;
      sendJson(res, 200, {
        ok: true,
        payment: {
          paymentId: current.paymentId,
          status: current.status,
          amountMicros: current.amountMicros,
          provider: current.provider,
          address: checked.details?.address || current.address || "",
          chain: checked.details?.chain || current.chain || paymentProvider.info().network || "",
          expiresOn: checked.details?.expiresOn || current.expiresOn || "",
          underpaid: Boolean(checked.underpaid),
        },
      });
      return;
    }

    // Local checkout page for Circle USDC: shows the one-time deposit address
    // and polls the relay until Circle confirms the payment.
    if (req.method === "GET" && pathname.startsWith("/pay/circle/")) {
      const paymentId = pathname.slice("/pay/circle/".length);
      const payment = mailboxStore.getPayment(paymentId);
      if (!payment || payment.provider !== "circle") {
        send(res, 404, "text/plain; charset=utf-8", "Payment not found");
        return;
      }
      const checked = payment.provider === paymentProvider.id ? await checkPayment(payment) : { details: null };
      const current = mailboxStore.getPayment(payment.paymentId) || payment;
      const html = circleCheckoutHtml({
        payment: current,
        address: checked.details?.address || current.address || "",
        chain: checked.details?.chain || current.chain || paymentProvider.info().network || "BASE",
        expiresOn: checked.details?.expiresOn || current.expiresOn || "",
        returnUrl: `${publicBaseUrl(req)}/?usa_paid=${encodeURIComponent(payment.paymentId)}#usa`,
      });
      send(res, 200, MIME[".html"], html);
      return;
    }

    // Payment provider webhook (for example Stripe or Circle). The body must
    // stay raw for signature verification; never parse it before verifyWebhook.
    if (pathname === "/api/usa/payments/webhook" && req.method === "POST") {
      const raw = await readRawBody(req, 1_000_000);
      if (raw === null) {
        send(res, 413, "text/plain; charset=utf-8", "Body too large");
        return;
      }
      let hook;
      try {
        hook = await paymentProvider.verifyWebhook(raw, req.headers);
      } catch {
        hook = { ok: false, error: "The webhook could not be verified." };
      }
      if (!hook?.ok) {
        sendJson(res, 400, { ok: false, error: hook?.error || "Invalid webhook." });
        return;
      }
      if (hook.status !== "paid" || !hook.paymentId) {
        sendJson(res, 200, { received: true, ignored: true });
        return;
      }
      const payment = mailboxStore.getPayment(hook.paymentId);
      if (!payment) {
        // A signed event for a payment we never recorded: acknowledge it so
        // the provider does not retry, but do not credit anything.
        sendJson(res, 200, { received: true, credited: false });
        return;
      }
      if (hook.walletId && hook.walletId !== payment.walletId) {
        sendJson(res, 400, { ok: false, error: "The payment does not match this wallet." });
        return;
      }
      if (Number.isFinite(hook.amountMicros) && hook.amountMicros > 0 && hook.amountMicros + 0.5 < payment.amountMicros) {
        sendJson(res, 200, { received: true, credited: false, underpaid: true });
        return;
      }
      const credited = mailboxStore.creditPayment(hook.paymentId);
      sendJson(res, 200, { received: true, credited: Boolean(credited.ok && !credited.duplicate) });
      return;
    }

    if (pathname === "/api/usa/mailboxes" && req.method === "GET") {
      const boardId = url.searchParams.get("boardId") || "";
      sendJson(res, 200, {
        boardId,
        now: mailboxStore.now(),
        currency: usaContract.mailbox.currency,
        priceMicros: usaContract.mailbox.priceMicros,
        periodDays: usaContract.mailbox.periodDays,
        mailboxes: mailboxStore.listBoard(boardId),
      });
      return;
    }

    if (pathname === "/api/usa/mailboxes/create" && req.method === "POST") {
      const parsed = await readJsonBody(req, 16000);
      if (parsed.tooLarge) {
        send(res, 413, "text/plain; charset=utf-8", "Body too large");
        return;
      }
      if (!parsed.body) {
        sendJson(res, 400, { ok: false, error: "The mailbox request is not valid." });
        return;
      }
      const result = mailboxStore.create(parsed.body);
      sendJson(res, result.ok ? 201 : 400, result);
      return;
    }

    if (pathname === "/api/usa/mailboxes/renew" && req.method === "POST") {
      const parsed = await readJsonBody(req, 8000);
      if (parsed.tooLarge) {
        send(res, 413, "text/plain; charset=utf-8", "Body too large");
        return;
      }
      if (!parsed.body) {
        sendJson(res, 400, { ok: false, error: "The renewal request is not valid." });
        return;
      }
      const result = mailboxStore.renew(parsed.body);
      sendJson(res, result.ok ? 200 : 400, result);
      return;
    }

    if (pathname.startsWith("/api/usa/mailboxes/") && pathname.endsWith("/messages")) {
      const mailboxId = pathname.slice("/api/usa/mailboxes/".length, -"/messages".length);
      const mailbox = mailboxStore.get(mailboxId);
      if (!mailbox) {
        sendJson(res, 404, { ok: false, error: "Mailbox not found." });
        return;
      }
      if (req.method === "GET") {
        sendJson(res, 200, {
          ok: true,
          mailbox: mailboxStore.getView(mailboxId),
          messages: mailboxStore.listMessages(mailboxId),
        });
        return;
      }
      if (req.method === "POST") {
        const parsed = await readJsonBody(req, 60000);
        if (parsed.tooLarge) {
          send(res, 413, "text/plain; charset=utf-8", "Body too large");
          return;
        }
        const body = parsed.body;
        const center = mailboxCenter(mailbox.boardId);
        const user = body ? { lng: Number(body.lng), lat: Number(body.lat) } : null;
        if (!body || !center || !user || !Number.isFinite(user.lng) || !Number.isFinite(user.lat) || !canPostToBoard(user, center, usaContract.board.radiusMeters)) {
          sendJson(res, 403, {
            ok: false,
            error: `You can leave a message in this mailbox only within ${usaContract.board.radiusMeters} m of the board center.`,
          });
          return;
        }
        const result = mailboxStore.addMessage(mailboxId, body);
        sendJson(res, result.ok ? 201 : 400, result);
        return;
      }
      send(res, 405, "text/plain; charset=utf-8", "Method not allowed");
      return;
    }

    // Media upload (raw bytes) and read. Zero-knowledge media is ciphertext.
    if (pathname === "/api/usa/media" && req.method === "POST") {
      const mime = String(req.headers["x-media-mime"] || "application/octet-stream").toLowerCase();
      const kind = postKindForMime(mime, usaContract);
      if (!kind) {
        send(res, 415, "text/plain; charset=utf-8", "Unsupported media type");
        return;
      }
      const id = String(req.headers["x-media-id"] || "");
      if (!/^[a-z0-9]{6,40}$/.test(id)) {
        send(res, 400, "text/plain; charset=utf-8", "Bad media id");
        return;
      }
      const limit = kind === "video" ? usaContract.board.maxVideoBytes : usaContract.board.maxSnapshotBytes;
      const raw = await readRawBody(req, limit);
      if (raw === null) {
        send(res, 413, "text/plain; charset=utf-8", "Media too large");
        return;
      }
      if (raw.length === 0) {
        send(res, 400, "text/plain; charset=utf-8", "Empty media");
        return;
      }
      const meta = usaStore.saveMedia(raw, {
        id,
        mime,
        encrypted: req.headers["x-media-encrypted"] === "1",
      });
      sendJson(res, 201, meta);
      return;
    }

    if (pathname.startsWith("/api/usa/media/") && req.method === "GET") {
      const item = usaStore.getMedia(pathname.slice("/api/usa/media/".length));
      if (!item) {
        send(res, 404, "text/plain; charset=utf-8", "Media not found");
        return;
      }
      send(res, 200, item.meta.encrypted ? "application/octet-stream" : item.meta.mime, item.bytes);
      return;
    }

    // USA map htmx fragments: location, breadcrumb drill, reset, refresh, post.
    if (pathname.startsWith("/htmx/usa-") && (req.method === "POST" || req.method === "GET")) {
      const session = await ensureSession(req, res);
      const params = await readParams(req, url);
      const action = pathname.slice("/htmx/usa-".length);
      if (action === "location") {
        applyUsaLocation(session.state, params.get("lng"), params.get("lat"));
        refreshUsaBoard(session.state);
      } else if (action === "drill") {
        applyUsaDrill(session.state, params);
      } else if (action === "view") {
        applyUsaView(session.state, params.get("boardId"));
      } else if (action === "reset") {
        resetUsaDrill(session.state);
      } else if (action === "refresh") {
        refreshUsaBoard(session.state);
      } else if (action === "post") {
        await applyUsaPost(session.state, params);
      } else if (action === "tab") {
        session.state.usa.panelTab = params.get("tab") === "mailboxes" ? "mailboxes" : "board";
        if (session.state.usa.panelTab === "board") session.state.usa.mailboxId = "";
      } else if (action === "mailbox-open") {
        session.state.usa.panelTab = "mailboxes";
        session.state.usa.mailboxId = String(params.get("mailboxId") || "").slice(0, 40);
      } else {
        send(res, 404, "text/plain; charset=utf-8", "Unknown action");
        return;
      }
      session.state.hydrated = true;
      refreshUsaBoard(session.state);
      send(res, 200, MIME[".html"], usaControlsHtml(session.state));
      return;
    }

    if (pathname === "/htmx/search" || pathname === "/htmx/picker") {
      const session = await ensureSession(req, res);
      const params = await readParams(req, url);
      syncInputs(session.state, params);
      if (pathname === "/htmx/search") {
        const query = cleanText(params.get("q") ?? session.state.query, 80);
        session.state.query = params.get("q") ?? session.state.query;
        await runSearch(session.state, query);
        send(res, 200, MIME[".html"], searchResultsHtml(session.state));
      } else {
        session.state.pickFilter = params.get("f") ?? params.get("ui_pick_filter") ?? session.state.pickFilter;
        send(res, 200, MIME[".html"], pickerChipsHtml(session.state));
      }
      return;
    }

    if (pathname.startsWith("/htmx/") && (req.method === "POST" || req.method === "GET")) {
      const session = await ensureSession(req, res);
      const params = await readParams(req, url);
      const opts = await applyAction(session.state, pathname, params);
      if (!opts) {
        send(res, 404, "text/plain; charset=utf-8", "Unknown action");
        return;
      }
      if (pathname.startsWith("/htmx/map-")) {
        // Map controls swap only the control fragment.
        send(res, 200, MIME[".html"], mapControlsHtml(session.state));
        return;
      }
      send(res, 200, MIME[".html"], renderApp(session.state, opts));
      return;
    }

    if (req.method === "GET" && pathname === "/favicon.ico") {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method === "GET" && (await serveStatic(res, pathname))) return;

    if (req.method === "GET" && !pathname.startsWith("/htmx/") && !pathname.includes(".")) {
      // Unknown page route: serve the app shell (hash routing handles sections).
      const session = await ensureSession(req, res);
      send(res, 200, MIME[".html"], renderPage(session.state, {}, await clientEntry()));
      return;
    }

    send(res, 404, "text/plain; charset=utf-8", "Not found");
  } catch (error) {
    console.error("Server error:", error);
    send(res, 500, "text/plain; charset=utf-8", "Server error");
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Foodienod htmx server on http://${HOST}:${PORT}/`);
});
