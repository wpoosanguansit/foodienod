// Browser client for the htmx app. htmx handles server-rendered fragments;
// this small script adds what must be instant: tab switching, graph pan/zoom
// and node drags, the 3D view, the movable Selected dishes window, dialog
// open/close, copy code, keyboard shortcuts, and focus restoration.
import htmx from "htmx.org";
import { APP_SECTION_IDS, moveSpatialNode, projectSpatialScene, resolveSection } from "../logic.js";
import { ariaBool, edgeGeometry, esc, truncateLabel } from "../view-helpers.js";
import { createLiveMap } from "../../components/map/web/map-view.ts";
import { createUsaMap } from "../../components/usa-map/web/map-view.ts";
import { searchPlaces, uploadMedia } from "../../components/usa-map/web/geo-runtime.ts";
import { decryptBytes, openPost, prepareKey, sealWithPreparedKey } from "../../components/usa-map/web/zk.ts";
import {
  createMailboxIdentity,
  openMailboxEnvelope,
  prepareMailboxKey,
  sealMailboxPayload,
} from "../../components/usa-map/web/mailbox.ts";
import { formatMicros, isValidOwnerKey, validateMailboxText, validatePost } from "../../components/usa-map/web/rules.ts";
import { Effect } from "effect";

window.htmx = htmx;

const SECTION_IDS = APP_SECTION_IDS;
const SPATIAL_VIEW = { yaw: -0.55, pitch: 0.32, zoom: 1 };
const SPATIAL_SIZE = { width: 1200, height: 720 };
const STORE_KEYS = {
  localRecipes: "foodienod:local-recipes:v1",
  localFeed: "foodienod:local-feed:v1",
  feedSupport: "foodienod:feed-support:v1",
  savedOffers: "foodienod:saved-offers:v1",
};
// Set when a payment provider returns the buyer with ?usa_paid=<paymentId>.
const USA_PAID_ID = new URLSearchParams(window.location.search).get("usa_paid") || "";

const client = {
  view: { scale: 1, tx: 0, ty: 0 },
  moves: {},
  panelPos: null,
  view3d: { ...SPATIAL_VIEW },
  spatialMoves: {},
  layoutKey: null,
  graphSig: null,
  drag: null,
  drag3d: null,
  panelDrag: null,
  savedFocusId: "",
  suppressClickUntil: 0,
  lastNodeClick: null,
  raising: false,
  copyTimer: null,
  lastStageSent: "",
  spatialData: null,
  nodeSummaries: {},
  nodeFocus: null,
  spatialSize: "",
  tipNodeId: "",
  tipTrigger: "hover",
  tipEl: null,
  resizeObserver: null,
  resizedStage: null,
  liveMap: null,
  mapHost: null,
  usaMap: null,
  usaHost: null,
};

const $ = (selector, root = document) => root.querySelector(selector);
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function currentSection() {
  return resolveSection(window.location.hash, SECTION_IDS);
}

// ---------------------------------------------------------------------------
// Hover summary card for graph and 3D nodes
// ---------------------------------------------------------------------------

function ensureTip() {
  if (client.tipEl && client.tipEl.isConnected) return client.tipEl;
  const tip = document.createElement("div");
  tip.id = "node-tip";
  tip.className = "node-tip";
  tip.setAttribute("role", "tooltip");
  tip.hidden = true;
  document.body.appendChild(tip);
  client.tipEl = tip;
  return tip;
}

function hideNodeTip() {
  client.tipNodeId = "";
  const tip = client.tipEl;
  if (!tip) return;
  tip.hidden = true;
  tip.classList.remove("is-visible");
}

// 3D hover magnify: the hovered model grows, comes to the front, and shows
// a larger name label. The summary card is drawn separately by showNodeTip.
function clearSpatialHover() {
  for (const el of document.querySelectorAll(".spatial-node.is-hovered")) el.classList.remove("is-hovered");
  for (const el of document.querySelectorAll(".spatial-label-wrap.is-hovered")) {
    el.classList.remove("is-hovered");
    const x = el.dataset.labelX;
    const y = el.dataset.labelY;
    if (x !== undefined && y !== undefined) el.setAttribute("transform", `translate(${x} ${y})`);
  }
}

function markSpatialHover(nodeEl, { raise = true } = {}) {
  if (!nodeEl.classList.contains("spatial-node") || nodeEl.classList.contains("is-hovered")) return;
  clearSpatialHover();
  nodeEl.classList.add("is-hovered");
  // Moving the node during a press cancels the browser click, so a focus
  // that comes from a pointer press does not reorder the SVG groups.
  const nodesGroup = nodeEl.parentElement;
  if (raise && nodesGroup) {
    // Moving a focused node drops focus for a moment. Mark the move so
    // `focusout` does not clear the hover the node was just given.
    client.raising = true;
    nodesGroup.appendChild(nodeEl);
    client.raising = false;
  }
  const id = nodeEl.dataset.nodeId || "";
  const label = document.querySelector(`.spatial-label-wrap[data-label-node-id="${CSS.escape(id)}"]`);
  if (!label) return;
  label.classList.add("is-hovered");
  const labelsGroup = label.parentElement;
  if (labelsGroup) labelsGroup.appendChild(label);
  const x = Number(label.dataset.labelX);
  const y = Number(label.dataset.labelY);
  if (Number.isFinite(x) && Number.isFinite(y)) {
    const shifted = label.dataset.labelSide === "above" ? y - 10 : y + 11;
    label.setAttribute("transform", `translate(${x} ${shifted.toFixed(1)})`);
  }
}

function fillNodeTip(tip, summary) {
  const kindLabel = summary.kind === "dish" ? "Dish" : "Ingredient";
  const emoji = summary.emoji ? `<span class="node-tip-emoji" aria-hidden="true">${esc(summary.emoji)}</span>` : "";
  tip.innerHTML = `<div class="node-tip-head">${emoji}<div><span class="node-tip-kind">${kindLabel}</span><p class="node-tip-title">${esc(summary.title)}</p></div></div>${
    summary.meta ? `<p class="node-tip-meta">${esc(summary.meta)}</p>` : ""
  }${summary.detail ? `<p class="node-tip-detail">${esc(summary.detail)}</p>` : ""}${
    summary.description ? `<p class="node-tip-desc">${esc(summary.description)}</p>` : ""
  }<p class="node-tip-hint">${esc(summary.hint)}</p>`;
}

function showNodeTip(nodeEl, trigger = "hover") {
  if (client.drag?.moved || client.drag3d?.moved) return hideNodeTip();
  const id = nodeEl.dataset.nodeId || "";
  const summary = client.nodeSummaries[id];
  if (!summary) return hideNodeTip();
  client.tipTrigger = trigger;
  const tip = ensureTip();
  if (client.tipNodeId !== id) {
    client.tipNodeId = id;
    fillNodeTip(tip, summary);
  }
  tip.hidden = false;
  const rect = nodeEl.getBoundingClientRect();
  const tipW = tip.offsetWidth;
  const tipH = tip.offsetHeight;
  const margin = 8;
  const centerX = rect.left + rect.width / 2;
  let left = clamp(centerX - tipW / 2, margin, Math.max(margin, window.innerWidth - tipW - margin));
  let top = rect.top - tipH - 12;
  if (top < margin) top = rect.bottom + 12;
  top = clamp(top, margin, Math.max(margin, window.innerHeight - tipH - margin));
  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(top)}px`;
  tip.classList.add("is-visible");
}

function postAction(url, values) {
  htmx.ajax("POST", url, { target: "#app", swap: "innerHTML", values });
}

// ---------------------------------------------------------------------------
// Live car map (components/map/web)
// ---------------------------------------------------------------------------

function readMapControls() {
  const el = document.getElementById("map-controls");
  if (!el) return { paused: false, speedScale: 1, selectedCarId: "car-0001", follow: false };
  const speed = Number(el.dataset.speed);
  return {
    paused: el.dataset.paused === "true",
    speedScale: Number.isFinite(speed) && speed > 0 ? speed : 1,
    selectedCarId: el.dataset.selected || "car-0001",
    follow: el.dataset.follow === "true",
  };
}

function postMapSelect(carId) {
  if (client.liveMap) client.liveMap.selectCar(carId);
  htmx.ajax("POST", "/htmx/map-select", {
    target: "#map-controls",
    swap: "outerHTML",
    values: { id: carId },
  });
}

function destroyLiveMap() {
  if (!client.liveMap) return;
  try {
    client.liveMap.destroy();
  } catch {
    // The container may already be gone after an htmx swap.
  }
  client.liveMap = null;
  client.mapHost = null;
}

function ensureLiveMap() {
  const host = document.getElementById("map-canvas");
  if (!host) {
    destroyLiveMap();
    return;
  }
  if (client.liveMap && client.mapHost === host) {
    client.liveMap.setState(readMapControls());
    return;
  }
  destroyLiveMap();
  const controls = readMapControls();
  try {
    client.liveMap = createLiveMap(host, { ...controls, onSelect: (id) => postMapSelect(id) });
    client.mapHost = host;
  } catch {
    client.liveMap = null;
    client.mapHost = null;
  }
}

function syncLiveMapControls() {
  if (!client.liveMap) return;
  client.liveMap.setState(readMapControls());
}

function updateMapForSection(section) {
  if (section === "map") {
    ensureLiveMap();
    client.liveMap?.setVisible(true);
  } else if (client.liveMap) {
    client.liveMap.setVisible(false);
  }
}

// ---------------------------------------------------------------------------
// USA map and location boards (components/usa-map/web)
// ---------------------------------------------------------------------------

function readUsaBoardData() {
  const el = document.getElementById("usa-board-data");
  if (!el) return null;
  try {
    return JSON.parse(el.textContent || "null");
  } catch {
    return null;
  }
}

function readUsaViewBoardData() {
  const el = document.getElementById("usa-view-board-data");
  if (!el) return null;
  try {
    return JSON.parse(el.textContent || "null");
  } catch {
    return null;
  }
}

function syncUsaControls() {
  if (!client.usaMap) return;
  const data = readUsaBoardData();
  if (data && data.boardId && data.center) {
    client.usaMap.setBoard({
      boardId: data.boardId,
      center: data.center,
      posts: Array.isArray(data.posts) ? data.posts : [],
    });
  } else {
    client.usaMap.setBoard(null);
  }
  client.usaMap.setPins(data && Array.isArray(data.pins) ? data.pins : []);
  const viewed = readUsaViewBoardData();
  client.usaMap.setSampleBoard(viewed && viewed.boardId && viewed.center ? { boardId: viewed.boardId, center: viewed.center } : null);
}

function destroyUsaMap() {
  if (client.usaMap) {
    try {
      client.usaMap.destroy();
    } catch {
      // The container may already be gone after an htmx swap.
    }
  }
  client.usaMap = null;
  client.usaHost = null;
}

// htmx swaps of #usa-controls run one at a time, so a fast drill click and a
// location report cannot replace each other's result with an older fragment.
let usaRequestChain = Promise.resolve();
function queueUsaRequest(url, values) {
  usaRequestChain = usaRequestChain
    .then(() => Promise.resolve(htmx.ajax("POST", url, { target: "#usa-controls", swap: "outerHTML", values })))
    .catch(() => {});
  return usaRequestChain;
}

function reportUsaLocation(location) {
  queueUsaRequest("/htmx/usa-location", { lng: location.lng, lat: location.lat });
}

function reportUsaDrill(drill) {
  queueUsaRequest("/htmx/usa-drill", {
    level: drill.level,
    stateCode: drill.stateCode || "",
    city: drill.city || "",
    address: drill.address || "",
  });
}

function setUsaStatus(text) {
  const el = document.getElementById("usa-search-status");
  if (el) el.textContent = text;
}

function ensureUsaMap() {
  const host = document.getElementById("usa-canvas");
  if (!host) {
    destroyUsaMap();
    return;
  }
  if (client.usaMap && client.usaHost === host) {
    syncUsaControls();
    return;
  }
  destroyUsaMap();
  try {
    client.usaMap = createUsaMap(host, {
      onLocation: (location) => reportUsaLocation(location),
      onDrill: (drill) => reportUsaDrill(drill),
      onNotice: (message) => setUsaStatus(message),
      onBoardSelect: (boardId) => queueUsaRequest("/htmx/usa-view", { boardId: boardId || "" }),
    });
    client.usaHost = host;
    syncUsaControls();
    // Default view: the user's current location, with the USA as fallback.
    client.usaMap.locateMe();
  } catch (error) {
    client.usaMap = null;
    client.usaHost = null;
    host.dataset.usaError = error instanceof Error ? error.message : String(error);
  }
}

function updateUsaForSection(section) {
  if (section === "usa") {
    ensureUsaMap();
    client.usaMap?.setVisible(true);
  } else if (client.usaMap) {
    client.usaMap.setVisible(false);
  }
}

async function runUsaSearch() {
  const input = document.getElementById("usa-search-input");
  const query = (input?.value || "").trim();
  if (!query) return;
  setUsaStatus("Searching…");
  const results = await Effect.runPromise(searchPlaces(query, client.usaMap?.getUserLocation() ?? null));
  if (!results.length) {
    setUsaStatus(`No place or address found for “${query}”.`);
    return;
  }
  const first = results[0];
  setUsaStatus(`Showing ${first.label}`);
  client.usaMap?.flyToAddress({
    lng: first.lng,
    lat: first.lat,
    address: first.label,
    stateCode: first.stateCode,
    city: first.city,
  });
}

/** Fast path for leaving a message: one public note on the current-location board. */
function submitUsaQuickPost() {
  const status = document.getElementById("usa-quick-status");
  const setStatus = (text) => {
    if (status) status.textContent = text;
  };
  const text = (document.getElementById("usa-quick-note")?.value || "").trim();
  const location = client.usaMap?.getUserLocation() ?? null;
  if (!location) {
    setStatus("Allow location first. You can post only to the board where you are.");
    return;
  }
  const check = validatePost({ kind: "note", text, media: null });
  if (!check.ok) {
    setStatus(check.errors[0] || "Write a short message first.");
    return;
  }
  setStatus("Sending…");
  queueUsaRequest("/htmx/usa-post", {
    kind: "note",
    text,
    visibility: "public",
    lng: String(location.lng),
    lat: String(location.lat),
    payload: "",
    media: "",
  });
}

async function submitUsaPost(form) {
  const status = document.getElementById("usa-post-status");
  const setStatus = (text) => {
    if (status) status.textContent = text;
  };
  const kind = document.getElementById("usa-kind")?.value || "note";
  const text = (document.getElementById("usa-note")?.value || "").trim();
  const visibility = form.querySelector('input[name="visibility"]:checked')?.value === "zk" ? "zk" : "public";
  const passphrase = document.getElementById("usa-passphrase")?.value || "";
  const file = document.getElementById("usa-media")?.files?.[0] ?? null;
  const location = client.usaMap?.getUserLocation() ?? null;
  if (!location) {
    setStatus("Allow location first. You can post only to the board where you are.");
    return;
  }
  const check = validatePost({
    kind,
    text,
    media: kind === "note" ? null : file ? { type: file.type, size: file.size } : null,
  });
  if (!check.ok) {
    setStatus(check.errors[0]);
    return;
  }
  if (visibility === "zk" && passphrase.length < 8) {
    setStatus("Use a passphrase of at least 8 characters for a sealed post.");
    return;
  }
  setStatus("Preparing your post…");
  const mediaId = kind !== "note" && file ? `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}` : "";
  let payloadValue = "";
  try {
    if (visibility === "zk") {
      const prepared = await prepareKey(passphrase);
      let sealedMedia = null;
      if (kind !== "note" && file) {
        const uploaded = await uploadMedia(file, { key: prepared.key, mediaId });
        if (!uploaded.ok) {
          setStatus(uploaded.error || "Upload failed.");
          return;
        }
        sealedMedia = { id: mediaId, mime: file.type, size: file.size, encrypted: true, iv: uploaded.iv };
      }
      const payload = { kind, text, ...(sealedMedia ? { media: sealedMedia } : {}) };
      payloadValue = JSON.stringify(await sealWithPreparedKey(prepared, payload));
    } else if (kind !== "note" && file) {
      const uploaded = await uploadMedia(file, { mediaId });
      if (!uploaded.ok) {
        setStatus(uploaded.error || "Upload failed.");
        return;
      }
    }
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "Could not prepare the post.");
    return;
  }
  queueUsaRequest("/htmx/usa-post", {
    kind,
    text,
    visibility,
    lng: String(location.lng),
    lat: String(location.lat),
    payload: payloadValue,
    media:
      visibility === "public" && kind !== "note" && file
        ? JSON.stringify({ id: mediaId, mime: file.type, size: file.size })
        : "",
  });
}

async function openSealedPost(button) {
  const article = button.closest(".usa-post");
  const output = article?.querySelector("[data-zk-output]");
  const passphrase = article?.querySelector("[data-zk-pass]")?.value || "";
  if (!article || !output) return;
  output.replaceChildren();
  let envelope = null;
  try {
    envelope = JSON.parse(article.dataset.envelope || "null");
  } catch {
    envelope = null;
  }
  if (!envelope) {
    output.textContent = "This sealed post is damaged.";
    return;
  }
  if (!passphrase) {
    output.textContent = "Enter the passphrase first.";
    return;
  }
  output.textContent = "Opening…";
  try {
    const { payload, key } = await Effect.runPromise(openPost(passphrase, envelope));
    output.replaceChildren();
    const line = document.createElement("p");
    line.className = "usa-zk-text";
    line.textContent = payload.text || "(no note)";
    output.append(line);
    if (payload.media?.id) {
      const response = await fetch(`/api/usa/media/${encodeURIComponent(payload.media.id)}`);
      if (response.ok) {
        let bytes = new Uint8Array(await response.arrayBuffer());
        if (payload.media.iv) bytes = await decryptBytes(key, payload.media.iv, bytes);
        const url = URL.createObjectURL(new Blob([bytes], { type: payload.media.mime || "application/octet-stream" }));
        if (payload.kind === "video") {
          const video = document.createElement("video");
          video.controls = true;
          video.src = url;
          video.className = "usa-post-video";
          output.append(video);
        } else {
          const image = document.createElement("img");
          image.src = url;
          image.alt = "Decrypted snapshot";
          image.className = "usa-post-image";
          output.append(image);
        }
      }
    }
    output.dataset.opened = "true";
  } catch {
    output.textContent = "Could not open this post. Check the passphrase.";
  }
}

// ---------------------------------------------------------------------------
// Personal mailboxes (web): device key, wallet with provider top-ups, encrypted messages
// ---------------------------------------------------------------------------

const MAILBOX_IDENTITY_KEY = "foodienod:usa-mailbox-identity:v1";
const MAILBOX_WALLET_KEY = "foodienod:usa-mailbox-wallet:v1";

function readMailboxIdentity() {
  try {
    const id = JSON.parse(localStorage.getItem(MAILBOX_IDENTITY_KEY) || "null");
    return id && typeof id.publicKey === "string" && typeof id.renewToken === "string" ? id : null;
  } catch {
    return null;
  }
}

function storeMailboxIdentity(identity) {
  try {
    localStorage.setItem(MAILBOX_IDENTITY_KEY, JSON.stringify(identity));
  } catch {
    // Private mode: the key lives for this page only.
  }
}

function newRenewToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

async function ensureMailboxIdentity() {
  const existing = readMailboxIdentity();
  if (existing) return existing;
  const identity = await createMailboxIdentity();
  storeMailboxIdentity(identity);
  showMailboxIdentity();
  return identity;
}

/** Show which public key this device uses for mailboxes. */
function showMailboxIdentity() {
  const code = document.querySelector("[data-usa-mailbox-pubkey]");
  const status = document.querySelector("[data-usa-mailbox-keys-status]");
  if (!code) return;
  const identity = readMailboxIdentity();
  if (!identity) {
    code.textContent = "created on your first mailbox, or download / import one below";
    if (status) status.textContent = "Your browser keeps your mailbox private key. Download the key file and keep it safe; the relay never sees the private key.";
    return;
  }
  code.textContent = identity.publicKey;
  if (status) {
    status.textContent = identity.privateJwk
      ? "Keys are on this device. Download the key file to keep a copy. The relay never sees your private key."
      : "This device uses your imported public key. Messages open only where you keep the matching private key.";
  }
}

/** Key file JSON: public key, private key, and renewal secret. */
function mailboxKeyPayload(identity) {
  return {
    version: 1,
    kind: "foodienod-mailbox-key",
    publicKey: identity.publicKey,
    privateJwk: identity.privateJwk ?? null,
    renewToken: identity.renewToken,
  };
}

/** Download the key file (public key, private key, renewal secret) to keep. */
async function downloadMailboxKeys() {
  try {
    const identity = await ensureMailboxIdentity();
    const payload = mailboxKeyPayload(identity);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "foodienod-mailbox-key.json";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showMailboxIdentity();
    setMailboxStatus("Key file downloaded. Keep it private: it opens your mailbox messages and renews your mailbox.");
  } catch {
    setMailboxStatus("Could not download the key file.");
  }
}

/** Offer the mailbox key to Apple Passwords or Google Password Manager. */
async function saveMailboxKeyToPasswords() {
  try {
    const identity = await ensureMailboxIdentity();
    const json = JSON.stringify(mailboxKeyPayload(identity));
    const PasswordCredentialClass = window.PasswordCredential;
    if (PasswordCredentialClass && navigator.credentials?.store) {
      const credential = new PasswordCredentialClass({
        id: `Foodienod mailbox ${identity.publicKey.slice(0, 12)}`,
        name: "Foodienod mailbox key",
        password: json,
      });
      await navigator.credentials.store(credential);
      showMailboxIdentity();
      setMailboxStatus("Key offered to your password manager (Apple Passwords or Google Password Manager).");
      return;
    }
    // Browsers without the Credential Management API: save the key file instead.
    await downloadMailboxKeys();
    setMailboxStatus(
      "This browser cannot open a password manager directly. The key file was downloaded; add it to Apple Passwords or Google Password Manager yourself.",
    );
  } catch {
    setMailboxStatus("Could not open the password manager. Press Download keys to save the key file instead.");
  }
}

/** Load a saved key file (public key + private key) or another public key. */
async function importMailboxKeysFile(file) {
  let data = null;
  try {
    data = JSON.parse(await file.text());
  } catch {
    data = null;
  }
  if (!data || !isValidOwnerKey(data.publicKey)) {
    setMailboxStatus("That key file is not valid. Use the foodienod-mailbox-key.json file saved from this app.");
    return;
  }
  const identity = {
    publicKey: data.publicKey,
    ...(data.privateJwk && typeof data.privateJwk === "object" ? { privateJwk: data.privateJwk } : {}),
    renewToken: typeof data.renewToken === "string" && data.renewToken.length >= 16 ? data.renewToken : newRenewToken(),
  };
  storeMailboxIdentity(identity);
  showMailboxIdentity();
  setMailboxStatus("Mailbox key loaded on this device.");
}

/** Use a public key you already own; this browser then has no private key. */
function usePastedMailboxKey() {
  const input = document.querySelector("[data-usa-mailbox-pubkey-input]");
  const publicKey = (input?.value || "").trim();
  if (!isValidOwnerKey(publicKey)) {
    setMailboxStatus("Paste a valid mailbox public key (65-byte base64 key).");
    return;
  }
  storeMailboxIdentity({ publicKey, renewToken: newRenewToken(), imported: true });
  showMailboxIdentity();
  setMailboxStatus("Using your public key. Messages open only where you keep the matching private key.");
}

async function loadMailboxWallet() {
  let walletId = "";
  try {
    walletId = localStorage.getItem(MAILBOX_WALLET_KEY) || "";
  } catch {
    walletId = "";
  }
  const response = await fetch("/api/usa/mailboxes/wallet", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ walletId, ...(USA_PAID_ID ? { paymentId: USA_PAID_ID } : {}) }),
  });
  if (!response.ok) throw new Error(`Wallet request failed (${response.status}).`);
  const data = await response.json();
  const wallet = data?.wallet;
  if (wallet?.walletId) {
    try {
      localStorage.setItem(MAILBOX_WALLET_KEY, wallet.walletId);
    } catch {
      // Ignore storage limits.
    }
  }
  return wallet;
}

function showMailboxWallet(wallet) {
  const el = document.querySelector("[data-usa-wallet]");
  if (!el || !wallet) return;
  const funding = wallet.funding || {};
  const mode = funding.real
    ? `${funding.label}${funding.network ? ` on ${funding.network}` : ""} · real payment`
    : `${funding.label || "Demo"}`;
  el.textContent = `Wallet: ${formatMicros(wallet.balanceMicros, wallet.currency)} (each mailbox costs ${formatMicros(wallet.priceMicros, wallet.currency)} / ${wallet.periodDays} days · ${mode})`;
  renderMailboxTopUp(wallet);
}

/** Add-funds buttons for the current payment provider's top-up packs. */
function renderMailboxTopUp(wallet) {
  const box = document.querySelector("[data-usa-topup]");
  if (!box) return;
  const funding = wallet.funding || {};
  box.replaceChildren();
  if (funding.provider === "unconfigured") {
    const note = document.createElement("p");
    note.className = "usa-mailbox-hint";
    note.dataset.usaTopupNote = "";
    note.textContent = "Real payment is not active. Set STRIPE_SECRET_KEY (Stripe card) or CIRCLE_API_KEY (USDC) in .env and restart the relay. For local play money only, set USA_PAYMENT_PROVIDER=demo.";
    box.append(note);
    return;
  }
  const options = Array.isArray(funding.topUpOptions) ? funding.topUpOptions : [];
  for (const option of options) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "usa-btn";
    button.dataset.usaTopup = String(option.amountMicros);
    button.textContent = `Add ${option.label}`;
    box.append(button);
  }
}

/** Start a wallet top-up with the server's payment provider. */
async function topUpUsaWallet(button) {
  const amountMicros = Number(button.dataset.usaTopup || 0);
  if (!amountMicros) return;
  setMailboxStatus("Starting the payment…");
  try {
    const wallet = await loadMailboxWallet();
    const response = await fetch("/api/usa/mailboxes/wallet/topup", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ walletId: wallet.walletId, amountMicros }),
    });
    const data = await response.json().catch(() => ({}));
    if (data.wallet) showMailboxWallet(data.wallet);
    if (!response.ok || !data.ok) {
      setMailboxStatus(data.error || `Could not start the payment (${response.status}).`);
      return;
    }
    if (data.redirectUrl) {
      window.location.href = data.redirectUrl;
      return;
    }
    setMailboxStatus(data.paid ? "Funds added to your wallet." : "Payment is still pending. Reload in a moment.");
  } catch (error) {
    setMailboxStatus(error instanceof Error ? error.message : "Could not start the payment.");
  }
}

function setMailboxStatus(text) {
  const el = document.getElementById("usa-mailbox-status");
  if (el) el.textContent = text;
}

async function renderMailboxMessage(msg, identity) {
  const output = msg.querySelector("[data-mailbox-output]");
  if (!output) return;
  let envelope = null;
  try {
    envelope = JSON.parse(msg.dataset.envelope || "null");
  } catch {
    envelope = null;
  }
  if (!envelope) {
    output.textContent = "This encrypted message is damaged.";
    return;
  }
  try {
    const { payload, key } = await openMailboxEnvelope(identity, envelope);
    output.replaceChildren();
    if (payload.text) {
      const line = document.createElement("p");
      line.className = "usa-mailbox-text";
      line.textContent = payload.text;
      output.append(line);
    }
    if (payload.media?.id) {
      const response = await fetch(`/api/usa/media/${encodeURIComponent(payload.media.id)}`);
      if (response.ok) {
        let bytes = new Uint8Array(await response.arrayBuffer());
        if (payload.media.iv) bytes = await decryptBytes(key, payload.media.iv, bytes);
        const url = URL.createObjectURL(new Blob([bytes], { type: payload.media.mime || "application/octet-stream" }));
        if (payload.kind === "video") {
          const video = document.createElement("video");
          video.controls = true;
          video.src = url;
          video.className = "usa-post-video";
          output.append(video);
        } else {
          const image = document.createElement("img");
          image.src = url;
          image.alt = "Decrypted mailbox image";
          image.className = "usa-post-image";
          output.append(image);
        }
      }
    }
    if (!output.childElementCount) {
      const line = document.createElement("p");
      line.className = "usa-mailbox-text";
      line.textContent = "(empty message)";
      output.append(line);
    }
    output.dataset.opened = "true";
  } catch {
    output.textContent = "Could not open this message. It is encrypted for the mailbox owner.";
  }
}

/** Mark the user's own mailboxes and open their encrypted messages. */
async function syncUsaMailboxes() {
  if (!document.getElementById("usa-controls")) return;
  showMailboxIdentity();
  const identity = readMailboxIdentity();
  if (identity) {
    for (const el of document.querySelectorAll("[data-owner-key]")) {
      if (el.dataset.ownerKey !== identity.publicKey) continue;
      el.classList.add("is-mine");
      for (const item of el.querySelectorAll("[data-usa-mine], [data-usa-mailbox-renew]")) {
        item.hidden = false;
        item.removeAttribute("hidden");
      }
    }
    for (const msg of document.querySelectorAll("[data-mailbox-msg]")) {
      if (msg.dataset.ownerKey !== identity.publicKey) continue;
      if (!identity.privateJwk) {
        const output = msg.querySelector("[data-mailbox-output]");
        if (output) output.textContent = "This device uses an imported public key. Open this message on the device that keeps the private key.";
        continue;
      }
      await renderMailboxMessage(msg, identity);
    }
  }
  if (document.querySelector("[data-usa-wallet]")) {
    try {
      showMailboxWallet(await loadMailboxWallet());
    } catch {
      const el = document.querySelector("[data-usa-wallet]");
      if (el) el.textContent = "Wallet: unavailable";
    }
  }
}

async function createUsaMailbox(button) {
  const boardId = button.dataset.mailboxBoard || "";
  const name = (document.getElementById("usa-mailbox-name")?.value || "").trim();
  if (!boardId) return;
  if (!name) {
    setMailboxStatus("Enter a name for your mailbox.");
    return;
  }
  setMailboxStatus("Paying and creating your mailbox…");
  try {
    const identity = await ensureMailboxIdentity();
    const wallet = await loadMailboxWallet();
    showMailboxWallet(wallet);
    const response = await fetch("/api/usa/mailboxes/create", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ boardId, name, ownerKey: identity.publicKey, renewToken: identity.renewToken, walletId: wallet.walletId }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok) {
      if (data.wallet) showMailboxWallet(data.wallet);
      setMailboxStatus(data.error || `Could not create the mailbox (${response.status}).`);
      if (String(data.error || "").includes("Not enough wallet balance")) {
        document.querySelector("[data-usa-mailbox-pay]")?.scrollIntoView({ block: "nearest" });
      }
      return;
    }
    if (data.wallet) showMailboxWallet(data.wallet);
    await queueUsaRequest("/htmx/usa-tab", { tab: "mailboxes" });
    setMailboxStatus(`Mailbox “${data.mailbox.name}” created. Active until ${new Date(data.mailbox.expiresAt).toISOString().slice(0, 10)} UTC.`);
  } catch (error) {
    setMailboxStatus(error instanceof Error ? error.message : "Could not create the mailbox.");
  }
}

async function renewUsaMailbox(mailboxId) {
  if (!mailboxId) return;
  setMailboxStatus("Paying and renewing the mailbox…");
  try {
    const identity = await ensureMailboxIdentity();
    const wallet = await loadMailboxWallet();
    showMailboxWallet(wallet);
    const response = await fetch("/api/usa/mailboxes/renew", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ mailboxId, renewToken: identity.renewToken, walletId: wallet.walletId }),
    });
    const data = await response.json().catch(() => ({}));
    if (data.wallet) showMailboxWallet(data.wallet);
    if (!response.ok || !data.ok) {
      setMailboxStatus(data.error || `Could not renew the mailbox (${response.status}).`);
      return;
    }
    await queueUsaRequest("/htmx/usa-refresh", {});
    setMailboxStatus(`Mailbox renewed. Active until ${new Date(data.mailbox.expiresAt).toISOString().slice(0, 10)} UTC.`);
  } catch (error) {
    setMailboxStatus(error instanceof Error ? error.message : "Could not renew the mailbox.");
  }
}

async function submitUsaMailboxMessage(form) {
  const mailboxId = form.dataset.mailboxId || "";
  const ownerKey = form.dataset.ownerKey || "";
  const text = (document.getElementById("usa-mailbox-text")?.value || "").trim();
  const file = document.getElementById("usa-mailbox-media")?.files?.[0] ?? null;
  const location = client.usaMap?.getUserLocation() ?? null;
  if (!mailboxId || !ownerKey) return;
  if (!location) {
    setMailboxStatus("Allow location first. You can leave a message only within 150 m of this tile’s center.");
    return;
  }
  if (!text && !file) {
    setMailboxStatus("Write a message or choose an image or video.");
    return;
  }
  const textCheck = validateMailboxText(text);
  if (!textCheck.ok) {
    setMailboxStatus(textCheck.error || "The message is too long.");
    return;
  }
  const imageOk = file && ["image/jpeg", "image/png", "image/webp"].includes(file.type);
  const videoOk = file && ["video/mp4", "video/webm", "video/quicktime"].includes(file.type);
  if (file && !imageOk && !videoOk) {
    setMailboxStatus("Choose a JPEG, PNG, WebP image or an MP4, WebM, QuickTime video.");
    return;
  }
  const kind = videoOk ? "video" : imageOk ? "snapshot" : "note";
  setMailboxStatus("Encrypting your message…");
  try {
    const prepared = await prepareMailboxKey(ownerKey);
    let media;
    if (file) {
      const uploaded = await uploadMedia(file, { key: prepared.key });
      if (!uploaded.ok) {
        setMailboxStatus(uploaded.error || "Upload failed.");
        return;
      }
      media = { id: uploaded.mediaId, mime: file.type, size: file.size, iv: uploaded.iv };
    }
    const envelope = await sealMailboxPayload(prepared, { kind, text: textCheck.text, ...(media ? { media } : {}) });
    const response = await fetch(`/api/usa/mailboxes/${encodeURIComponent(mailboxId)}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ envelope, lng: location.lng, lat: location.lat }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok) {
      setMailboxStatus(data.error || `Could not send the message (${response.status}).`);
      return;
    }
    await queueUsaRequest("/htmx/usa-refresh", {});
    setMailboxStatus("Encrypted message sent. Only the owner can open it.");
  } catch (error) {
    setMailboxStatus(error instanceof Error ? error.message : "Could not encrypt the message.");
  }
}

document.addEventListener("click", (event) => {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;
  const panelTabBtn = target.closest("[data-usa-panel-tab]");
  if (panelTabBtn) {
    queueUsaRequest("/htmx/usa-tab", { tab: panelTabBtn.dataset.usaPanelTab || "board" });
    return;
  }
  const mailboxOpenBtn = target.closest("[data-usa-mailbox-open]");
  if (mailboxOpenBtn) {
    queueUsaRequest("/htmx/usa-mailbox-open", { mailboxId: mailboxOpenBtn.dataset.usaMailboxOpen || "" });
    return;
  }
  const mailboxBackBtn = target.closest("[data-usa-mailbox-back]");
  if (mailboxBackBtn) {
    queueUsaRequest("/htmx/usa-mailbox-open", { mailboxId: "" });
    return;
  }
  const mailboxCreateBtn = target.closest("[data-usa-mailbox-create]");
  if (mailboxCreateBtn) {
    createUsaMailbox(mailboxCreateBtn);
    return;
  }
  const mailboxRenewBtn = target.closest("[data-usa-mailbox-renew]");
  if (mailboxRenewBtn) {
    renewUsaMailbox(mailboxRenewBtn.dataset.usaMailboxRenew || "");
    return;
  }
  const mailboxTopUpBtn = target.closest("[data-usa-topup]");
  if (mailboxTopUpBtn) {
    topUpUsaWallet(mailboxTopUpBtn);
    return;
  }
  const mailboxExportBtn = target.closest("[data-usa-mailbox-export]");
  if (mailboxExportBtn) {
    downloadMailboxKeys();
    return;
  }
  const mailboxSavePasswordsBtn = target.closest("[data-usa-mailbox-save-passwords]");
  if (mailboxSavePasswordsBtn) {
    saveMailboxKeyToPasswords();
    return;
  }
  const mailboxImportBtn = target.closest("[data-usa-mailbox-import]");
  if (mailboxImportBtn) {
    document.querySelector("[data-usa-mailbox-keyfile]")?.click();
    return;
  }
  const mailboxUseKeyBtn = target.closest("[data-usa-mailbox-use-pubkey]");
  if (mailboxUseKeyBtn) {
    usePastedMailboxKey();
    return;
  }
  const locateBtn = target.closest("[data-usa-locate]");
  if (locateBtn) {
    client.usaMap?.locateMe();
    return;
  }
  const zoomBtn = target.closest("[data-usa-zoom]");
  if (zoomBtn) {
    if (zoomBtn.dataset.usaZoom === "in") client.usaMap?.zoomIn();
    else client.usaMap?.zoomOut();
    return;
  }
  const resetBtn = target.closest("[data-usa-reset]");
  if (resetBtn) {
    if (client.usaMap) client.usaMap.showCountry();
    else queueUsaRequest("/htmx/usa-reset", {});
    return;
  }
  const viewCloseBtn = target.closest("[data-usa-view-close]");
  if (viewCloseBtn) {
    queueUsaRequest("/htmx/usa-view", { boardId: "" });
    return;
  }
  const showBoardBtn = target.closest("[data-usa-show-board]");
  if (showBoardBtn) {
    client.usaMap?.showBoard(showBoardBtn.dataset.usaShowBoard || "");
    return;
  }
  const openBtn = target.closest("[data-zk-open]");
  if (openBtn) {
    event.preventDefault();
    openSealedPost(openBtn);
  }
});

document.addEventListener(
  "submit",
  (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    if (form.id === "usa-search-form") {
      event.preventDefault();
      runUsaSearch();
    } else if (form.id === "usa-post-form") {
      event.preventDefault();
      submitUsaPost(form);
    } else if (form.id === "usa-quick-form") {
      event.preventDefault();
      submitUsaQuickPost();
    } else if (form.id === "usa-mailbox-form") {
      event.preventDefault();
      submitUsaMailboxMessage(form);
    }
  },
  true,
);

// ---------------------------------------------------------------------------
// Sections and tabs
// ---------------------------------------------------------------------------

function applySection(section, { push = false, scroll = false, focusTab = false } = {}) {
  hideNodeTip();
  for (const tab of document.querySelectorAll("[data-section-tab]")) {
    const active = tab.dataset.sectionTab === section;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-selected", ariaBool(active));
    tab.setAttribute("tabindex", active ? "0" : "-1");
  }
  for (const panel of document.querySelectorAll("[data-section-panel]")) {
    panel.hidden = panel.id !== section;
  }
  const panel = $("#selected-dishes");
  const host = section === "3d" ? $(".spatial-canvas") : $(".graph-canvas");
  if (panel && host && panel.parentElement !== host) host.appendChild(panel);
  applyPanelPos();
  updateMapForSection(section);
  updateUsaForSection(section);
  if (scroll) {
    const target = document.getElementById(section);
    if (target) {
      const header = $(".site-header");
      const offset = (header?.offsetHeight ?? 0) + 8;
      const top = target.getBoundingClientRect().top + window.scrollY - offset;
      window.scrollTo({ top: Math.max(0, top), behavior: "auto" });
    }
  }
  if (push && window.location.hash !== `#${section}`) {
    try {
      window.history.pushState(null, "", `#${section}`);
    } catch {
      window.location.hash = section;
    }
  }
  if (focusTab) {
    const tab = document.getElementById(`tab-${section}`);
    if (tab && typeof tab.focus === "function") tab.focus({ preventScroll: true });
  }
  if (section === "studio") requestAnimationFrame(fitGraphStage);
}

// ---------------------------------------------------------------------------
// 2D graph view: pan, zoom, node drags
// ---------------------------------------------------------------------------

function graphStageInfo() {
  const stage = $("#graph-stage");
  if (!stage) return null;
  return {
    stage,
    width: Number(stage.dataset.layoutWidth) || 1200,
    height: Number(stage.dataset.layoutHeight) || 720,
    dense: stage.dataset.layoutDense === "true",
  };
}

function applyGraphView() {
  const viewport = $(".graph-viewport");
  if (!viewport) return;
  viewport.setAttribute(
    "transform",
    `translate(${client.view.tx.toFixed(1)} ${client.view.ty.toFixed(1)}) scale(${client.view.scale.toFixed(3)})`,
  );
}

function nodePosition(id) {
  if (client.moves[id]) return client.moves[id];
  const el = document.querySelector(`.gnode[data-node-id="${CSS.escape(id)}"]`);
  if (!el) return null;
  const match = /translate\(\s*([-\d.]+)[ ,]+([-\d.]+)\)/.exec(el.getAttribute("transform") || "");
  return match ? { x: Number(match[1]), y: Number(match[2]) } : null;
}

function nodeRadius(id) {
  const el = document.querySelector(`.gnode[data-node-id="${CSS.escape(id)}"]`);
  return Number(el?.dataset?.radius) || 0;
}

function updateGraphNodeDom(id) {
  const pos = client.moves[id];
  if (!pos) return;
  const nodeEl = document.querySelector(`.gnode[data-node-id="${CSS.escape(id)}"]`);
  if (nodeEl) nodeEl.setAttribute("transform", `translate(${pos.x} ${pos.y})`);
  const labelEl = document.querySelector(`.glabel[data-label-node-id="${CSS.escape(id)}"]`);
  if (labelEl) labelEl.setAttribute("transform", `translate(${pos.x} ${pos.y})`);
  const edges = document.querySelectorAll(
    `.gedge[data-edge-source="${CSS.escape(id)}"], .gedge[data-edge-target="${CSS.escape(id)}"]`,
  );
  for (const edge of edges) {
    const source = edge.dataset.edgeSource;
    const target = edge.dataset.edgeTarget;
    const a = nodePosition(source);
    const b = nodePosition(target);
    if (!a || !b) continue;
    edge.setAttribute(
      "d",
      edgeGeometry({ x: a.x, y: a.y, radius: nodeRadius(source) }, { x: b.x, y: b.y, radius: nodeRadius(target) }),
    );
  }
}

function applyGraphMoves() {
  for (const id of Object.keys(client.moves)) updateGraphNodeDom(id);
}

function zoomGraph(direction) {
  const info = graphStageInfo();
  if (!info) return;
  if (direction === "reset") {
    client.view = { scale: 1, tx: 0, ty: 0 };
    applyGraphView();
    return;
  }
  const factor = direction === "in" ? 1.22 : 1 / 1.22;
  const maxScale = info.dense ? 6 : 2.8;
  const nextScale = clamp(client.view.scale * factor, 0.8, maxScale);
  if (nextScale === client.view.scale) return;
  const cx = info.width / 2;
  const cy = info.height / 2;
  const ratio = nextScale / client.view.scale;
  client.view = {
    scale: nextScale,
    tx: cx - (cx - client.view.tx) * ratio,
    ty: cy - (cy - client.view.ty) * ratio,
  };
  applyGraphView();
}

// ---------------------------------------------------------------------------
// Selected dishes window
// ---------------------------------------------------------------------------

function clampPanel(left, top, hostW, hostH, panelW, panelH) {
  const maxLeft = Math.max(8, hostW - panelW - 8);
  const maxTop = Math.max(8, hostH - panelH - 8);
  return {
    left: Math.round(clamp(left, 8, maxLeft)),
    top: Math.round(clamp(top, 8, maxTop)),
  };
}

function applyPanelPos() {
  const panel = $("#selected-dishes");
  if (!panel) return;
  if (client.panelPos && !window.matchMedia("(max-width: 760px)").matches) {
    panel.style.left = `${client.panelPos.left}px`;
    panel.style.top = `${client.panelPos.top}px`;
  } else {
    panel.style.left = "";
    panel.style.top = "";
  }
}

// ---------------------------------------------------------------------------
// 3D view: drawn in the browser so drag and rotation stay instant
// ---------------------------------------------------------------------------

function viewNoteText(view) {
  return `Yaw ${Math.round((view.yaw * 180) / Math.PI)}° · Tilt ${Math.round((view.pitch * 180) / Math.PI)}° · Zoom ${view.zoom.toFixed(2)}×`;
}

function updateViewNote() {
  const note = $(".spatial-view-note");
  if (note) note.textContent = viewNoteText(client.view3d);
}

function spatialNodesWithMoves() {
  const baseNodes = Array.isArray(client.spatialData?.nodes) ? client.spatialData.nodes : [];
  return baseNodes.map((node) => {
    const move = client.spatialMoves[node.id];
    return move ? { ...node, x: move.x, y: move.y, z: move.z } : node;
  });
}

function renderSpatial() {
  const stage = $("#spatial-stage");
  if (!stage) return;
  client.spatialSize = `${stage.clientWidth}x${stage.clientHeight}`;
  const data = client.spatialData;
  if (!data) return;
  hideNodeTip();
  const nodes = spatialNodesWithMoves();
  const edges = Array.isArray(data.edges) ? data.edges : [];
  const width = Math.max(1, stage.clientWidth || SPATIAL_SIZE.width);
  const height = Math.max(1, stage.clientHeight || SPATIAL_SIZE.height);
  const { points } = projectSpatialScene(nodes, client.view3d, width, height);
  const selected = new Set(Array.isArray(data.selectedDishIds) ? data.selectedDishIds : []);
  const focus = data.focus && typeof data.focus === "object" ? data.focus : null;
  const focusKey = focus?.kind === "ingredient" ? focus.id : null;
  const activeDishes = new Set(selected);
  const activeIngredients = new Set();
  for (const edge of edges) {
    if (selected.has(edge.dishId)) activeIngredients.add(edge.ingredientKey);
  }
  if (focusKey) {
    activeIngredients.add(focusKey);
    for (const edge of edges) {
      if (edge.ingredientKey === focusKey) activeDishes.add(edge.dishId);
    }
  }
  const hasFocus = selected.size > 0 || Boolean(focusKey);
  const depthValues = [...points.values()].map((p) => p.depth);
  const minDepth = depthValues.length ? Math.min(...depthValues) : 0;
  const maxDepth = depthValues.length ? Math.max(...depthValues) : 0;
  const depthAlpha = (depth) => {
    if (!Number.isFinite(depth) || maxDepth <= minDepth) return 1;
    const t = Math.min(1, Math.max(0, (depth - minDepth) / (maxDepth - minDepth)));
    return 0.58 + 0.42 * t;
  };
  const nodeIndex = new Map(nodes.map((node, index) => [node.id, index]));

  const edgeParts = edges
    .map((edge, index) => {
      const a = points.get(edge.source);
      const b = points.get(edge.target);
      if (!a || !b) return null;
      const active = selected.has(edge.dishId) || edge.ingredientKey === focusKey;
      const depth = (a.depth + b.depth) / 2;
      const scale = (a.scale + b.scale) / 2;
      const classes = ["spatial-edge", active ? "is-active" : "", hasFocus && !active ? "is-dim" : ""]
        .filter(Boolean)
        .join(" ");
      return {
        depth,
        index,
        html: `<path class="${classes}" d="M ${a.x.toFixed(1)} ${a.y.toFixed(1)} L ${b.x.toFixed(1)} ${b.y.toFixed(1)}" stroke-width="${Math.max(0.55, 0.9 * scale).toFixed(2)}" stroke-opacity="${depthAlpha(depth).toFixed(2)}" data-edge-index="${index}" data-edge-dish="${esc(edge.dishId)}" data-edge-ingredient="${esc(edge.ingredientKey)}"></path>`,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.depth - b.depth || a.index - b.index);

  const ordered = [...nodes].sort((a, b) => {
    const pa = points.get(a.id);
    const pb = points.get(b.id);
    return (pa?.depth ?? 0) - (pb?.depth ?? 0) || String(a.id).localeCompare(String(b.id));
  });
  const nodeParts = [];
  const labelParts = [];
  for (const node of ordered) {
    const p = points.get(node.id);
    if (!p) continue;
    const isDish = node.type === "dish";
    const dishId = node.dishId ?? "";
    const key = node.key ?? "";
    const isSelected = isDish ? selected.has(dishId) : key === focusKey;
    const isActive = isDish ? activeDishes.has(dishId) : activeIngredients.has(key);
    const dim = hasFocus && !isActive && !isSelected;
    const aria = isDish
      ? `${node.label}. Dish model. ${isSelected ? "Selected. Double-click or press Enter to remove from selected dishes." : "Double-click or press Enter to select."} Drag to move it.`
      : `${node.label}. Ingredient. ${isSelected ? "Focused. Double-click or press Enter to clear focus." : "Double-click or press Enter to see dishes that use it."} Drag to move it.`;
    const classes = [
      "spatial-node",
      isDish ? "spatial-node--dish" : "spatial-node--ingredient",
      isSelected ? "is-selected" : "",
      isActive ? "is-active" : "",
      dim ? "is-dim" : "",
    ]
      .filter(Boolean)
      .join(" ");
    const alpha = depthAlpha(p.depth).toFixed(2);
    const shape = isDish
      ? `<ellipse class="spatial-shadow" cx="0" cy="8" rx="17" ry="6"></ellipse><ellipse class="spatial-plate-side" cx="0" cy="4" rx="19" ry="8"></ellipse><ellipse class="spatial-plate-rim" cx="0" cy="0" rx="19" ry="8"></ellipse><ellipse class="spatial-plate-inner" cx="0" cy="-1" rx="13.5" ry="5.2"></ellipse><text class="spatial-emoji" x="0" y="-1.5" text-anchor="middle" dominant-baseline="central">${esc(node.emoji ?? "🍽")}</text>`
      : '<circle class="spatial-sphere" r="7.5"></circle><circle class="spatial-sphere-shine" cx="-2.4" cy="-2.6" r="2.1"></circle>';
    nodeParts.push(
      `<g class="${classes}" transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) scale(${p.scale.toFixed(3)})" style="--depth-alpha:${alpha}" data-spatial-node="${isDish ? "dish" : "ingredient"}" data-node-id="${esc(node.id)}" data-select-dish="${isDish ? esc(dishId) : ""}" data-ingredient="${isDish ? "" : esc(key)}" role="button" tabindex="0" aria-label="${esc(aria)}" aria-pressed="${ariaBool(isSelected)}"><g class="spatial-shape">${shape}</g></g>`,
    );
    // Every node gets a label; ingredient labels stay hidden until the node is
    // active, selected, or hovered, so the hovered node can show its name.
    const label = isDish ? truncateLabel(node.label, 20) : truncateLabel(node.label, 18);
    const index = nodeIndex.get(node.id) ?? 0;
    const above = isDish && index % 2 === 1;
    const labelY = above
      ? p.y - node.radius * p.scale * 0.44 - 12
      : p.y + node.radius * p.scale * (isDish ? 0.44 : 1) + (isDish ? 15 : 13);
    const labelClasses = [
      "spatial-label-wrap",
      isDish ? "spatial-label-wrap--dish" : "spatial-label-wrap--ingredient",
      dim ? "is-dim" : "",
      isActive ? "is-active" : "",
      isSelected ? "is-selected" : "",
    ]
      .filter(Boolean)
      .join(" ");
    labelParts.push(
      `<g class="${labelClasses}" transform="translate(${p.x.toFixed(1)} ${labelY.toFixed(1)})" style="--depth-alpha:${alpha}" data-label-node-id="${esc(node.id)}" data-label-side="${above ? "above" : "below"}" data-label-x="${p.x.toFixed(1)}" data-label-y="${labelY.toFixed(1)}" aria-hidden="true"><text class="${isDish ? "spatial-label spatial-label--dish" : "spatial-label spatial-label--ingredient"}" x="0" y="0" text-anchor="middle">${esc(label)}</text></g>`,
    );
  }
  const dishCount = nodes.filter((node) => node.type === "dish").length;
  stage.innerHTML = `<svg class="spatial-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" role="group" aria-label="${esc(`3D graph of ${dishCount} dish models linked to ${nodes.length - dishCount} ingredients`)}"><g class="spatial-edges" aria-hidden="true">${edgeParts.map((item) => item.html).join("")}</g><g class="spatial-nodes">${nodeParts.join("")}</g><g class="spatial-labels" aria-hidden="true">${labelParts.join("")}</g></svg>`;
  stage.classList.toggle("is-dragging", Boolean(client.drag3d?.moved));
  updateViewNote();
}

function rotateSpatial(dyaw, dpitch) {
  const pitch = clamp(client.view3d.pitch + dpitch, -1.15, 1.15);
  client.view3d = { ...client.view3d, yaw: client.view3d.yaw + dyaw, pitch };
  renderSpatial();
}

function zoomSpatial(direction) {
  if (direction === "reset") {
    client.view3d = { ...SPATIAL_VIEW };
    renderSpatial();
    return;
  }
  const factor = direction === "in" ? 1.18 : 1 / 1.18;
  const zoom = clamp(client.view3d.zoom * factor, 0.55, 2.2);
  if (zoom === client.view3d.zoom) return;
  client.view3d = { ...client.view3d, zoom };
  renderSpatial();
}

function observeSpatialStage() {
  const stage = $("#spatial-stage");
  if (!stage || client.resizedStage === stage) return;
  if (client.resizeObserver) client.resizeObserver.disconnect();
  client.resizedStage = stage;
  if (typeof ResizeObserver !== "undefined") {
    client.resizeObserver = new ResizeObserver(() => {
      // The observer reports the size once when it starts. The stage is
      // already drawn for that size, so only redraw when the size changes.
      if (!stage.isConnected) return;
      if (`${stage.clientWidth}x${stage.clientHeight}` === client.spatialSize) return;
      renderSpatial();
    });
    client.resizeObserver.observe(stage);
  }
}

// ---------------------------------------------------------------------------
// Local storage bridge (keeps the old browser-only notes, likes, and saves)
// ---------------------------------------------------------------------------

function readStore() {
  const store = {};
  let any = false;
  for (const [key, storageKey] of Object.entries(STORE_KEYS)) {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw !== null) {
        store[key] = JSON.parse(raw);
        any = true;
      }
    } catch {
      // Ignore bad or blocked storage.
    }
  }
  return any ? store : null;
}

function writeStoreFromPersist() {
  const el = document.getElementById("persist-data");
  if (!el) return;
  try {
    const data = JSON.parse(el.textContent || "{}");
    for (const [key, storageKey] of Object.entries(STORE_KEYS)) {
      if (key in data) localStorage.setItem(storageKey, JSON.stringify(data[key]));
    }
  } catch {
    // Ignore bad or blocked storage.
  }
}

// ---------------------------------------------------------------------------
// Init after a full app swap or first load
// ---------------------------------------------------------------------------

function sendStageSize(width, height) {
  const key = `${Math.round(width)}x${Math.round(height)}`;
  if (client.lastStageSent === key) return;
  client.lastStageSent = key;
  htmx.ajax("POST", "/htmx/stage", {
    target: "#app",
    swap: "innerHTML",
    values: { stageW: Math.round(width), stageH: Math.round(height) },
  });
}

// Ask the server for a graph layout that fits the real stage. A mismatch
// makes the next selection swap rebuild the layout and jump the graph.
function fitGraphStage() {
  const info = graphStageInfo();
  if (!info || currentSection() !== "studio") return;
  const width = info.stage.clientWidth;
  const height = info.stage.clientHeight;
  if (width <= 0 || height <= 0) return;
  if (Math.abs(width - info.width) > 4 || Math.abs(height - info.height) > 4) {
    sendStageSize(width, height);
  } else {
    client.lastStageSent = "";
  }
}

function initView() {
  const viewEl = $("#app-view");
  if (!viewEl) return;
  hideNodeTip();
  const savedFocus = client.savedFocusId;
  client.savedFocusId = "";

  if (viewEl.dataset.hydrated !== "true") {
    const store = readStore();
    if (store && Object.values(store).some((value) => Array.isArray(value) && value.length > 0)) {
      htmx.ajax("POST", "/htmx/hydrate", {
        target: "#app",
        swap: "innerHTML",
        values: { store: JSON.stringify(store) },
      });
      return;
    }
  }

  const gotoSection = viewEl.dataset.gotoSection;
  applySection(gotoSection || currentSection(), {
    push: Boolean(gotoSection),
    scroll: Boolean(gotoSection),
  });

  // Returning from Circle or Stripe: open Mailboxes so the wallet loads and
  // the server confirms the payment. Then remove the one-time query value.
  if (USA_PAID_ID && currentSection() === "usa" && !client.paidReturnOpened) {
    client.paidReturnOpened = true;
    queueUsaRequest("/htmx/usa-tab", { tab: "mailboxes" }).then(() => {
      const url = new URL(window.location.href);
      url.searchParams.delete("usa_paid");
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    });
  }

  const info = graphStageInfo();
  const layoutKey = info?.stage.dataset.layoutKey || "";
  if (layoutKey !== client.layoutKey) {
    client.layoutKey = layoutKey;
    // Keep pan and zoom so a layout change does not jump the view.
    client.moves = {};
    client.panelPos = null;
  }
  applyGraphView();
  applyGraphMoves();
  applyPanelPos();

  // Hover summaries for graph and 3D nodes from the server fragment.
  try {
    const parsed = JSON.parse($("#node-summaries")?.textContent || "{}");
    client.nodeSummaries = parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    client.nodeSummaries = {};
  }

  // 3D scene data from the server fragment.
  const dataEl = $("#spatial-data");
  let signature = "";
  try {
    const parsed = JSON.parse(dataEl?.textContent || "null");
    if (parsed && Array.isArray(parsed.nodes)) {
      client.spatialData = parsed;
      signature = `${parsed.nodes.map((node) => node.id).join(",")}|${parsed.edges?.length ?? 0}`;
    } else {
      client.spatialData = null;
    }
  } catch {
    client.spatialData = null;
  }
  if (signature !== client.graphSig) {
    client.graphSig = signature;
    client.spatialMoves = {};
  }
  observeSpatialStage();
  renderSpatial();
  updateViewNote();

  // Dialog open state comes from the server fragment.
  const dialog = $("#submit-dialog");
  if (dialog) {
    if (!dialog.dataset.bound) {
      dialog.dataset.bound = "1";
      dialog.addEventListener("cancel", (event) => {
        event.preventDefault();
        postAction("/htmx/submit-close", {});
      });
      dialog.addEventListener("close", () => document.documentElement.classList.remove("dialog-open"));
      dialog.addEventListener("click", (event) => {
        if (event.target === dialog) postAction("/htmx/submit-close", {});
      });
    }
    const shouldOpen = dialog.dataset.open === "true";
    if (shouldOpen && !dialog.open) {
      try {
        dialog.showModal();
        document.documentElement.classList.add("dialog-open");
      } catch {
        dialog.setAttribute("open", "");
      }
    } else if (!shouldOpen && dialog.open) {
      dialog.close();
      document.documentElement.classList.remove("dialog-open");
    }
  }

  writeStoreFromPersist();

  if (client.copyTimer) {
    clearTimeout(client.copyTimer);
    client.copyTimer = null;
  }
  if (viewEl.dataset.copyReset) {
    const code = viewEl.dataset.copyReset;
    client.copyTimer = setTimeout(() => {
      client.copyTimer = null;
      postAction("/htmx/copy-reset", { code });
    }, 1800);
  }

  const focusId = viewEl.dataset.focus || savedFocus;
  if (focusId) {
    const target = document.getElementById(focusId);
    if (target && typeof target.focus === "function") target.focus({ preventScroll: true });
  }
  const focusCardId = viewEl.dataset.focusCard;
  if (focusCardId) {
    const card = document.querySelector(`[data-feed-id="${CSS.escape(focusCardId)}"]`);
    if (card) {
      card.focus({ preventScroll: true });
      const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
      card.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "nearest" });
    }
  }

  // A full app swap replaces the graph SVGs. Keep focus, hover magnify, and
  // the summary card on the node the user was on, so the swap is not visible.
  const nodeFocus = client.nodeFocus;
  client.nodeFocus = null;
  if (nodeFocus && nodeFocus.nodeId && !focusId && !focusCardId) {
    const selector = nodeFocus.spatial ? ".spatial-node" : ".gnode";
    const el = document.querySelector(`${selector}[data-node-id="${CSS.escape(nodeFocus.nodeId)}"]`);
    if (el) {
      if (nodeFocus.focused && typeof el.focus === "function") el.focus({ preventScroll: true });
      markSpatialHover(el);
      showNodeTip(el, nodeFocus.focused ? "focus" : "hover");
    }
  }

  // Fit the server-rendered 2D layout to the real stage size.
  requestAnimationFrame(fitGraphStage);
}

// ---------------------------------------------------------------------------
// htmx wiring
// ---------------------------------------------------------------------------

document.addEventListener("htmx:configRequest", (event) => {
  const params = event.detail.parameters;
  const set = (key, value) => {
    if (params instanceof FormData) params.set(key, value);
    else params[key] = value;
  };
  const val = (id) => document.getElementById(id)?.value ?? "";
  set("ui_query", val("dish-search"));
  set("ui_pick_filter", val("ingredient-filter"));
  set("ui_custom_ingredient", val("custom-ingredient"));
  set("ui_post_author", val("post-name"));
  set("ui_post_dish", val("post-dish"));
  set("ui_post_note", val("post-note"));
  for (const field of ["name", "author", "country", "origin", "story", "ingredients", "steps"]) {
    set(`ui_submit_${field}`, val(`submit-${field}`));
  }
  const active = document.activeElement;
  const activeId = active && active.id ? active.id : "";
  set("ui_focus_id", activeId);
  client.savedFocusId = activeId;
  const stage = document.getElementById("graph-stage");
  if (stage && stage.clientWidth > 0 && stage.clientHeight > 0) {
    set("stageW", Math.round(stage.clientWidth));
    set("stageH", Math.round(stage.clientHeight));
  }
});

// Capture the graph node before the swap, so initView can restore it.
document.addEventListener("htmx:beforeSwap", (event) => {
  const target = event.detail.target;
  if (!target || target.id !== "app") return;
  const active = document.activeElement instanceof Element ? document.activeElement.closest(".gnode, .spatial-node") : null;
  let nodeEl = active || document.querySelector(".spatial-node.is-hovered");
  if (!nodeEl && client.tipNodeId) {
    nodeEl = document.querySelector(
      `.gnode[data-node-id="${CSS.escape(client.tipNodeId)}"], .spatial-node[data-node-id="${CSS.escape(client.tipNodeId)}"]`,
    );
  }
  client.nodeFocus = nodeEl
    ? {
        spatial: nodeEl.classList.contains("spatial-node"),
        nodeId: nodeEl.dataset.nodeId || "",
        focused: Boolean(active),
      }
    : null;
});

// Run synchronously after the swap, before the browser paints, so the graph
// and the 3D stage are drawn again in the same frame and do not flash.
document.addEventListener("htmx:afterSwap", (event) => {
  const target = event.detail.target;
  if (target && target.id === "app") initView();
  else if (target && target.id === "usa-controls") {
    syncUsaControls();
    syncUsaMailboxes();
    const panel = document.getElementById("usa-controls");
    if (panel) panel.scrollTop = 0;
  }
});

document.addEventListener("htmx:afterSettle", (event) => {
  const target = event.detail.target;
  if (target && target.id === "map-controls") syncLiveMapControls();
});

document.addEventListener("change", (event) => {
  const input = event.target?.closest?.("[data-usa-mailbox-keyfile]");
  if (!input) return;
  const file = input.files && input.files[0];
  input.value = "";
  if (file) importMailboxKeysFile(file);
});

// ---------------------------------------------------------------------------
// Pointer events: graph drag/pan, 3D rotate/drag, panel drag
// ---------------------------------------------------------------------------

document.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;
  hideNodeTip();

  const graphStage = target.closest("#graph-stage");
  if (graphStage) {
    const info = graphStageInfo();
    if (!info) return;
    const nodeEl = target.closest(".gnode");
    if (nodeEl) {
      const id = nodeEl.dataset.nodeId;
      const pos = nodePosition(id) || { x: 0, y: 0 };
      client.drag = {
        mode: "node",
        pointerId: event.pointerId,
        nodeId: id,
        startX: event.clientX,
        startY: event.clientY,
        originX: pos.x,
        originY: pos.y,
        moved: false,
        perPixel: info.width / (graphStage.clientWidth || 1),
        width: info.width,
        height: info.height,
        radius: Number(nodeEl.dataset.radius) || 0,
      };
    } else {
      client.drag = {
        mode: "pan",
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originX: client.view.tx,
        originY: client.view.ty,
        moved: false,
        perPixel: info.width / (graphStage.clientWidth || 1),
      };
    }
    return;
  }

  const spatialStage = target.closest("#spatial-stage");
  if (spatialStage) {
    const nodeEl = target.closest(".spatial-node");
    if (nodeEl) {
      const id = nodeEl.dataset.nodeId;
      const base = client.spatialData?.nodes?.find((node) => node.id === id);
      const move = client.spatialMoves[id];
      const origin = move || (base ? { x: base.x, y: base.y, z: base.z } : { x: 0, y: 0, z: 0 });
      client.drag3d = {
        mode: "node",
        pointerId: event.pointerId,
        nodeId: id,
        startX: event.clientX,
        startY: event.clientY,
        originX: origin.x,
        originY: origin.y,
        originZ: origin.z,
        moved: false,
      };
    } else {
      client.drag3d = {
        mode: "rotate",
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originYaw: client.view3d.yaw,
        originPitch: client.view3d.pitch,
        moved: false,
      };
    }
    return;
  }

  const handle = target.closest("#selected-dishes-handle");
  if (handle && !target.closest("button") && !window.matchMedia("(max-width: 760px)").matches) {
    const panel = $("#selected-dishes");
    const host = panel?.offsetParent;
    if (!panel || !host || panel.hidden) return;
    const panelRect = panel.getBoundingClientRect();
    const hostRect = host.getBoundingClientRect();
    client.panelDrag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      left: Math.round(panelRect.left - hostRect.left),
      top: Math.round(panelRect.top - hostRect.top),
      hostW: host.clientWidth,
      hostH: host.clientHeight,
      panelW: panel.offsetWidth,
      panelH: panel.offsetHeight,
      moved: false,
    };
  }
});

window.addEventListener("pointermove", (event) => {
  const drag = client.drag;
  if (drag && drag.pointerId === event.pointerId) {
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) <= 5) return;
    drag.moved = true;
    client.lastNodeClick = null;
    hideNodeTip();
    $("#graph-stage")?.classList.add("is-dragging");
    if (drag.mode === "node") {
      const scale = client.view.scale || 1;
      const rawX = drag.originX + (dx * drag.perPixel) / scale;
      const rawY = drag.originY + (dy * drag.perPixel) / scale;
      const minX = drag.radius + 5;
      const maxX = Math.max(minX, drag.width - drag.radius - 5);
      const minY = drag.radius + 5;
      const maxY = Math.max(minY, drag.height - drag.radius - 5);
      client.moves[drag.nodeId] = {
        x: Math.round(clamp(rawX, minX, maxX) * 10) / 10,
        y: Math.round(clamp(rawY, minY, maxY) * 10) / 10,
      };
      updateGraphNodeDom(drag.nodeId);
    } else {
      client.view = {
        ...client.view,
        tx: drag.originX + dx * drag.perPixel,
        ty: drag.originY + dy * drag.perPixel,
      };
      applyGraphView();
    }
    return;
  }

  const drag3d = client.drag3d;
  if (drag3d && drag3d.pointerId === event.pointerId) {
    const dx = event.clientX - drag3d.startX;
    const dy = event.clientY - drag3d.startY;
    if (!drag3d.moved && Math.hypot(dx, dy) <= (drag3d.mode === "node" ? 5 : 3)) return;
    drag3d.moved = true;
    client.lastNodeClick = null;
    hideNodeTip();
    clearSpatialHover();
    $("#spatial-stage")?.classList.add("is-dragging");
    if (drag3d.mode === "node") {
      const stage = $("#spatial-stage");
      const width = Math.max(1, stage?.clientWidth || SPATIAL_SIZE.width);
      const height = Math.max(1, stage?.clientHeight || SPATIAL_SIZE.height);
      const nodes = spatialNodesWithMoves();
      const fit = projectSpatialScene(nodes, client.view3d, width, height).fit;
      client.spatialMoves[drag3d.nodeId] = moveSpatialNode(
        { x: drag3d.originX, y: drag3d.originY, z: drag3d.originZ },
        client.view3d,
        { dx, dy },
        width,
        height,
        { width, height },
        fit,
      );
    } else {
      const yaw = drag3d.originYaw + dx * 0.008;
      const pitch = clamp(drag3d.originPitch + dy * 0.008, -1.15, 1.15);
      client.view3d = { ...client.view3d, yaw, pitch };
    }
    renderSpatial();
    return;
  }

  const panelDrag = client.panelDrag;
  if (panelDrag && panelDrag.pointerId === event.pointerId) {
    const dx = event.clientX - panelDrag.startX;
    const dy = event.clientY - panelDrag.startY;
    if (!panelDrag.moved && Math.hypot(dx, dy) < 3) return;
    panelDrag.moved = true;
    $("#selected-dishes-handle")?.classList.add("is-dragging");
    client.panelPos = clampPanel(
      panelDrag.left + dx,
      panelDrag.top + dy,
      panelDrag.hostW,
      panelDrag.hostH,
      panelDrag.panelW,
      panelDrag.panelH,
    );
    applyPanelPos();
  }
});

function endPointer(event) {
  const drag = client.drag;
  if (drag && drag.pointerId === event.pointerId) {
    if (drag.moved) client.suppressClickUntil = performance.now() + 250;
    client.drag = null;
    $("#graph-stage")?.classList.remove("is-dragging");
    return;
  }
  const drag3d = client.drag3d;
  if (drag3d && drag3d.pointerId === event.pointerId) {
    if (drag3d.moved) client.suppressClickUntil = performance.now() + 250;
    client.drag3d = null;
    $("#spatial-stage")?.classList.remove("is-dragging");
    return;
  }
  const panelDrag = client.panelDrag;
  if (panelDrag && panelDrag.pointerId === event.pointerId) {
    client.panelDrag = null;
    $("#selected-dishes-handle")?.classList.remove("is-dragging");
  }
}
window.addEventListener("pointerup", endPointer);
window.addEventListener("pointercancel", endPointer);

// ---------------------------------------------------------------------------
// Clicks (only things htmx does not handle) and keyboard
// ---------------------------------------------------------------------------

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to the older copy path.
    }
  }
  const helper = document.createElement("textarea");
  helper.value = text;
  helper.setAttribute("readonly", "");
  helper.style.position = "fixed";
  helper.style.top = "-1000px";
  helper.style.opacity = "0";
  document.body.appendChild(helper);
  helper.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  }
  helper.remove();
  return copied;
}

// Double-click selects a graph node; a single click only focuses or hovers it,
// so a click at the end of a drag cannot change the selection.
// Two clicks on the same node are paired here instead of using the browser
// dblclick event: the browser drops dblclick when the node was raised or
// replaced between the two clicks, or when the pointer drifted a little.
const DOUBLE_CLICK_MS = 500;
function selectNodeOnClick(nodeEl) {
  const now = performance.now();
  if (now < client.suppressClickUntil) {
    client.lastNodeClick = null;
    return;
  }
  const spatial = nodeEl.classList.contains("spatial-node");
  const kind = spatial ? nodeEl.dataset.spatialNode : nodeEl.dataset.graphNode;
  const id = kind === "dish" ? nodeEl.dataset.selectDish : nodeEl.dataset.ingredient;
  const last = client.lastNodeClick;
  if (last && last.spatial === spatial && last.kind === kind && last.id === id && now - last.time <= DOUBLE_CLICK_MS) {
    client.lastNodeClick = null;
    postAction(spatial ? "/htmx/spatial-node" : "/htmx/graph-node", { kind, id });
    return;
  }
  client.lastNodeClick = { spatial, kind, id, time: now };
}

document.addEventListener("click", (event) => {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;

  const nodeEl = target.closest(".gnode, .spatial-node");
  if (nodeEl) {
    selectNodeOnClick(nodeEl);
    return;
  }

  const tab = target.closest("[data-section-tab]");
  if (tab) {
    event.preventDefault();
    const id = tab.dataset.sectionTab;
    applySection(id, { push: true, scroll: true });
    if (id === "3d") renderSpatial();
    return;
  }

  const zoom = target.closest("[data-graph-zoom]");
  if (zoom) {
    zoomGraph(zoom.dataset.graphZoom);
    return;
  }
  if (target.closest("[data-graph-reset]")) {
    zoomGraph("reset");
    return;
  }

  const rotate = target.closest("[data-spatial-rotate]");
  if (rotate) {
    const [dyaw, dpitch] = String(rotate.dataset.spatialRotate || "0,0").split(",").map(Number);
    rotateSpatial(dyaw || 0, dpitch || 0);
    return;
  }
  const spatialZoom = target.closest("[data-spatial-zoom]");
  if (spatialZoom) {
    zoomSpatial(spatialZoom.dataset.spatialZoom);
    return;
  }

  const copyBtn = target.closest("[data-copy-code]");
  if (copyBtn) {
    const code = copyBtn.dataset.copyCode || "";
    const offerId = copyBtn.dataset.offerId || "";
    copyText(code).then((ok) => postAction("/htmx/copy-result", { code, offerId, ok: ok ? "true" : "false" }));
  }
});

document.addEventListener("keydown", (event) => {
  const target = event.target instanceof Element ? event.target : null;

  if (event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey) {
    const active = document.activeElement;
    const tag = active?.tagName;
    const dialogOpen = document.querySelector("#submit-dialog")?.open;
    if (!dialogOpen && tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
      event.preventDefault();
      if (currentSection() !== "studio") applySection("studio", { push: true, scroll: true });
      const input = document.getElementById("dish-search");
      if (input) {
        const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
        input.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
        input.focus({ preventScroll: true });
        if (input.value) input.dispatchEvent(new Event("input", { bubbles: true }));
      }
      return;
    }
  }
  if (!target) return;

  if (target.id === "dish-search") {
    if (event.key === "Enter") {
      event.preventDefault();
      postAction("/htmx/search-submit", { q: target.value });
    } else if (event.key === "Escape") {
      event.preventDefault();
      target.value = "";
      postAction("/htmx/search-close", { q: "" });
    } else if (event.key === "ArrowDown") {
      const results = document.getElementById("search-results");
      const first = results && !results.hidden ? results.querySelector(".search-result") : null;
      if (first) {
        event.preventDefault();
        first.focus();
      }
    }
    return;
  }

  if (target.closest("#search-results") && ["ArrowDown", "ArrowUp", "Escape"].includes(event.key)) {
    const buttons = Array.from(document.querySelectorAll(".search-result"));
    if (!buttons.length) return;
    if (event.key === "Escape") {
      event.preventDefault();
      postAction("/htmx/search-close", { q: "" });
      return;
    }
    event.preventDefault();
    const index = buttons.indexOf(document.activeElement);
    const step = event.key === "ArrowDown" ? 1 : -1;
    buttons[(Math.max(0, index) + step + buttons.length) % buttons.length]?.focus();
    return;
  }

  if (target.closest("#section-tabs") && ["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) {
    event.preventDefault();
    const index = SECTION_IDS.indexOf(currentSection());
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % SECTION_IDS.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + SECTION_IDS.length) % SECTION_IDS.length;
    else if (event.key === "Home") next = 0;
    else next = SECTION_IDS.length - 1;
    const id = SECTION_IDS[next];
    applySection(id, { push: true, scroll: true, focusTab: true });
    if (id === "3d") renderSpatial();
    return;
  }

  const gnode = target.closest(".gnode");
  if (gnode) {
    const kind = gnode.dataset.graphNode;
    const id = kind === "dish" ? gnode.dataset.selectDish : gnode.dataset.ingredient;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      postAction("/htmx/graph-node", { kind, id });
      return;
    }
    const arrows = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const direction = arrows[event.key];
    if (!direction) return;
    event.preventDefault();
    const info = graphStageInfo();
    const nodeId = gnode.dataset.nodeId;
    const pos = nodePosition(nodeId);
    if (!info || !pos) return;
    const radius = Number(gnode.dataset.radius) || 0;
    const step = (event.shiftKey ? 3 : 1) * 12;
    const minX = radius + 5;
    const maxX = Math.max(minX, info.width - radius - 5);
    const minY = radius + 5;
    const maxY = Math.max(minY, info.height - radius - 5);
    client.moves[nodeId] = {
      x: Math.round(clamp(pos.x + direction[0] * step, minX, maxX) * 10) / 10,
      y: Math.round(clamp(pos.y + direction[1] * step, minY, maxY) * 10) / 10,
    };
    updateGraphNodeDom(nodeId);
    return;
  }

  const snode = target.closest(".spatial-node");
  if (snode) {
    const kind = snode.dataset.spatialNode;
    const id = kind === "dish" ? snode.dataset.selectDish : snode.dataset.ingredient;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      postAction("/htmx/spatial-node", { kind, id });
      return;
    }
    const turns = {
      ArrowLeft: [-0.25, 0],
      ArrowRight: [0.25, 0],
      ArrowUp: [0, -0.18],
      ArrowDown: [0, 0.18],
    };
    const turn = turns[event.key];
    if (!turn) return;
    event.preventDefault();
    const step = event.shiftKey ? 2 : 1;
    rotateSpatial(turn[0] * step, turn[1] * step);
    return;
  }

  const handle = target.closest("#selected-dishes-handle");
  if (handle && !target.closest("button") && !window.matchMedia("(max-width: 760px)").matches) {
    const arrows = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const direction = arrows[event.key];
    if (!direction) return;
    event.preventDefault();
    const panel = $("#selected-dishes");
    const host = panel?.offsetParent;
    if (!panel || !host) return;
    const panelRect = panel.getBoundingClientRect();
    const hostRect = host.getBoundingClientRect();
    const step = event.shiftKey ? 48 : 16;
    client.panelPos = clampPanel(
      Math.round(panelRect.left - hostRect.left) + direction[0] * step,
      Math.round(panelRect.top - hostRect.top) + direction[1] * step,
      host.clientWidth,
      host.clientHeight,
      panel.offsetWidth,
      panel.offsetHeight,
    );
    applyPanelPos();
  }
});

// ---------------------------------------------------------------------------
// Hover and focus summary card for graph nodes
// ---------------------------------------------------------------------------

document.addEventListener("pointerover", (event) => {
  if (event.pointerType === "touch") return;
  if (client.drag || client.drag3d) return;
  const target = event.target instanceof Element ? event.target : null;
  const nodeEl = target?.closest(".gnode, .spatial-node");
  if (!nodeEl) return;
  markSpatialHover(nodeEl);
  showNodeTip(nodeEl);
});
document.addEventListener("pointerout", (event) => {
  const target = event.target instanceof Element ? event.target : null;
  const nodeEl = target?.closest(".gnode, .spatial-node");
  if (!nodeEl) return;
  const next = event.relatedTarget instanceof Element ? event.relatedTarget : null;
  if (next && nodeEl.contains(next)) return;
  if (nodeEl.classList.contains("spatial-node")) clearSpatialHover();
  hideNodeTip();
});
document.addEventListener("focusin", (event) => {
  const target = event.target instanceof Element ? event.target : null;
  const nodeEl = target?.closest(".gnode, .spatial-node");
  if (!nodeEl) return;
  const spatial = nodeEl.classList.contains("spatial-node");
  const raise = !(client.drag || client.drag3d);
  const moved = raise && spatial && !nodeEl.classList.contains("is-hovered");
  markSpatialHover(nodeEl, { raise });
  // Raising a focused SVG node moves it in the DOM and drops focus. Put focus
  // back once, after the event, so Enter and the arrow keys still work.
  if (moved) {
    queueMicrotask(() => {
      if (!nodeEl.isConnected || document.activeElement === nodeEl) return;
      const active = document.activeElement;
      if (active && active !== document.body) return;
      nodeEl.focus({ preventScroll: true });
    });
  }
  showNodeTip(nodeEl, "focus");
});
document.addEventListener("focusout", (event) => {
  if (client.raising) return;
  const target = event.target instanceof Element ? event.target : null;
  const nodeEl = target?.closest(".gnode, .spatial-node");
  if (!nodeEl) return;
  if (nodeEl.classList.contains("spatial-node")) clearSpatialHover();
  hideNodeTip();
});
function onViewportScroll() {
  const active = document.activeElement;
  if (client.tipTrigger === "focus" && active instanceof Element && active.matches(".gnode, .spatial-node")) {
    showNodeTip(active, "focus");
    return;
  }
  hideNodeTip();
}
window.addEventListener("scroll", onViewportScroll, { capture: true, passive: true });

// ---------------------------------------------------------------------------
// Window events
// ---------------------------------------------------------------------------

window.addEventListener("hashchange", () => applySection(currentSection(), { scroll: true }));
window.addEventListener("popstate", () => applySection(currentSection(), { scroll: true }));

let resizeTimer = null;
window.addEventListener("resize", () => {
  if (resizeTimer) clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    resizeTimer = null;
    const info = graphStageInfo();
    if (!info || currentSection() !== "studio") return;
    const width = info.stage.clientWidth;
    const height = info.stage.clientHeight;
    if (width > 0 && height > 0 && (Math.abs(width - info.width) > 4 || Math.abs(height - info.height) > 4)) {
      sendStageSize(width, height);
    }
    renderSpatial();
    applyPanelPos();
    client.liveMap?.resize();
    client.usaMap?.resize();
  }, 180);
});

initView();
