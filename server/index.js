// Foodienod server: serves the built page and renders htmx HTML fragments.
// State lives in a per-browser session (cookie foodienod_sid) held in memory.
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanText } from "../src/logic.js";
import {
  applyCustomIngredient,
  applyDishToggle,
  applyMapFollow,
  applyMapPause,
  applyMapSelect,
  applyMapSpeed,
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
import { mapControlsHtml, pickerChipsHtml, renderApp, renderPage, searchResultsHtml } from "./render.js";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const DIST = join(ROOT, "dist");
const PORT = Number(process.env.PORT) || 4173;
const HOST = process.env.HOST || "127.0.0.1";
const COOKIE_NAME = "foodienod_sid";
const sessions = new Map();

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
