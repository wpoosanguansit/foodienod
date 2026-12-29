// Pure rules for the USA map and location boards. The Lean model in
// proofs/UsaMap.lean mirrors these rules, and the Android and iOS cores port
// them. No DOM, network, or crypto calls live here.
import contractJson from "../shared/contract.json" with { type: "json" };
import regionsJson from "../shared/regions.json" with { type: "json" };
import placesJson from "../shared/places.json" with { type: "json" };
import boardsJson from "../shared/boards.json" with { type: "json" };

export type Visibility = "public" | "zk";
export type PostKind = "note" | "snapshot" | "video";
export type DrillLevel = "country" | "state" | "city" | "address";

export interface LatLng {
  lng: number;
  lat: number;
}

export interface MediaRef {
  id: string;
  mime: string;
  size: number;
  encrypted?: boolean;
  iv?: string;
}

export interface PublicPayload {
  kind: PostKind;
  text: string;
  media?: MediaRef;
}

export interface ZkEnvelope {
  v: number;
  kind: "zk";
  kdf: string;
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
}

export interface BoardPost {
  id: string;
  boardId: string;
  createdAt: number;
  author: string;
  visibility: Visibility;
  payload: PublicPayload | ZkEnvelope;
}

export interface BoardState {
  version: number;
  boardId: string;
  updatedAt: number;
  posts: BoardPost[];
}

export interface UsaContract {
  version: number;
  name: string;
  provider: {
    map: string;
    tiles: string;
    styleUrl: string;
    attribution: string;
    geocoder: string;
  };
  view: {
    fallbackCenter: [number, number];
    fallbackZoom: number;
    locationZoom: number;
    minZoom: number;
    maxZoom: number;
    stateFitMaxZoom: number;
    cityZoom: number;
    addressZoom: number;
  };
  drill: { levels: DrillLevel[]; levelMinZoom: Record<DrillLevel, number> };
  board: {
    radiusMeters: number;
    cellDegrees: number;
    maxTextLength: number;
    maxSnapshotBytes: number;
    maxVideoBytes: number;
    allowedImageTypes: string[];
    allowedVideoTypes: string[];
    maxPostsPerBoard: number;
    publicBoardListLimit: number;
  };
  visibility: { modes: Visibility[]; default: Visibility };
  zk: {
    kdf: string;
    iterations: number;
    cipher: string;
    saltBytes: number;
    ivBytes: number;
    keyBits: number;
    envelopeVersion: number;
  };
  freenet: {
    contractKey: string;
    gatewayUrl: string;
    commandPath: string;
    relayPath: string;
    stateVersion: number;
  };
  mailbox: {
    priceMicros: number;
    currency: string;
    periodDays: number;
    trialMicros: number;
    maxMailboxesPerBoard: number;
    maxMessagesPerMailbox: number;
    maxNameLength: number;
    maxTextLength: number;
    maxEnvelopeChars: number;
    keyAlg: string;
    kdf: string;
    cipher: string;
    hkdfInfo: string;
    envelopeVersion: number;
  };
  places: { categories: string[]; visibleMinZoom: number; addressSearchMinZoom: number };
}

export interface StateRegion {
  code: string;
  name: string;
  lng: number;
  lat: number;
  bounds: { west: number; east: number; south: number; north: number };
}

export interface City {
  name: string;
  state: string;
  lng: number;
  lat: number;
}

export interface Place {
  id: string;
  name: string;
  category: string;
  address: string;
  city: string;
  state: string;
  lng: number;
  lat: number;
}

export const contract = contractJson as UsaContract;
export const states = regionsJson.states as StateRegion[];
export const cities = regionsJson.cities as City[];
export const places = placesJson.places as Place[];

/** A sample board pinned on the map for people to read and click through. */
export interface SampleBoardPost {
  id: string;
  createdAt: number;
  author: string;
  text: string;
}

export interface SampleBoard {
  id: string;
  name: string;
  placeId: string;
  boardId: string;
  center: LatLng;
  city: string;
  state: string;
  address: string;
  posts: SampleBoardPost[];
}

export const sampleBoards = boardsJson.boards as SampleBoard[];

export function sampleBoardById(id: string): SampleBoard | null {
  return sampleBoards.find((board) => board.id === id || board.boardId === id) ?? null;
}

/** Seed posts of a sample board in relay wire shape. */
export function sampleBoardPosts(board: SampleBoard): BoardPost[] {
  return board.posts.map((post) => ({
    id: post.id,
    boardId: board.boardId,
    createdAt: post.createdAt,
    author: post.author,
    visibility: "public" as Visibility,
    payload: { kind: "note" as PostKind, text: post.text },
  }));
}

/** Nearest sample board within a radius in meters, for map taps. */
export function nearestSampleBoard(lng: number, lat: number, maxMeters = 80): SampleBoard | null {
  let best: SampleBoard | null = null;
  let bestDistance = maxMeters;
  for (const board of sampleBoards) {
    const distance = haversineMeters({ lng, lat }, board.center);
    if (distance <= bestDistance) {
      best = board;
      bestDistance = distance;
    }
  }
  return best;
}

const LEVEL_ORDER: DrillLevel[] = ["country", "state", "city", "address"];
// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------

const EARTH_RADIUS_METERS = 6371008.8;

export function haversineMeters(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function withinRadius(a: LatLng, b: LatLng, radiusMeters: number = contract.board.radiusMeters): boolean {
  return haversineMeters(a, b) <= radiusMeters;
}

export function canPostToBoard(
  user: LatLng | null,
  boardCenter: LatLng,
  radiusMeters: number = contract.board.radiusMeters,
): boolean {
  return user !== null && withinRadius(user, boardCenter, radiusMeters);
}

// ---------------------------------------------------------------------------
// Board cells
// ---------------------------------------------------------------------------

function cellIndex(value: number, cellDegrees: number): number {
  return Math.floor(value / cellDegrees);
}

export function boardCellFor(
  lng: number,
  lat: number,
  cellDegrees: number = contract.board.cellDegrees,
): { x: number; y: number } {
  return { x: cellIndex(lng, cellDegrees), y: cellIndex(lat, cellDegrees) };
}

export function boardIdAtCell(x: number, y: number): string {
  return `b:${x}:${y}`;
}

export function boardIdFor(lng: number, lat: number, cellDegrees: number = contract.board.cellDegrees): string {
  const cell = boardCellFor(lng, lat, cellDegrees);
  return boardIdAtCell(cell.x, cell.y);
}

export function boardCenterFor(
  lng: number,
  lat: number,
  cellDegrees: number = contract.board.cellDegrees,
): LatLng {
  const cell = boardCellFor(lng, lat, cellDegrees);
  return {
    lng: (cell.x + 0.5) * cellDegrees,
    lat: (cell.y + 0.5) * cellDegrees,
  };
}

export function boardCenterAtCell(x: number, y: number, cellDegrees: number = contract.board.cellDegrees): LatLng {
  return { lng: (x + 0.5) * cellDegrees, lat: (y + 0.5) * cellDegrees };
}

export function parseBoardId(id: string): { x: number; y: number } | null {
  const match = /^b:(-?\d+):(-?\d+)$/.exec(String(id ?? ""));
  if (!match) return null;
  const x = Number(match[1]);
  const y = Number(match[2]);
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) return null;
  return { x, y };
}

export function isValidBoardId(id: string): boolean {
  return parseBoardId(id) !== null;
}

// ---------------------------------------------------------------------------
// Zoom, drill levels, and initial view
// ---------------------------------------------------------------------------

export function clampZoom(zoom: number, cfg: UsaContract = contract): number {
  if (!Number.isFinite(zoom)) return cfg.view.fallbackZoom;
  return Math.min(cfg.view.maxZoom, Math.max(cfg.view.minZoom, zoom));
}

export function levelForZoom(zoom: number, cfg: UsaContract = contract): DrillLevel {
  const min = cfg.drill.levelMinZoom;
  if (zoom < min.state) return "country";
  if (zoom < min.city) return "state";
  if (zoom < min.address) return "city";
  return "address";
}

export function drillNext(level: DrillLevel): DrillLevel {
  const index = LEVEL_ORDER.indexOf(level);
  return LEVEL_ORDER[Math.min(LEVEL_ORDER.length - 1, index + 1)] ?? "address";
}

export interface DrillState {
  level: DrillLevel;
  stateCode: string;
  stateName: string;
  city: string;
  address: string;
}

export function emptyDrill(): DrillState {
  return { level: "country", stateCode: "", stateName: "", city: "", address: "" };
}

export function isValidLocation(value: unknown): value is LatLng {
  if (!value || typeof value !== "object") return false;
  const point = value as LatLng;
  return (
    Number.isFinite(point.lng) &&
    Number.isFinite(point.lat) &&
    point.lng >= -180 &&
    point.lng <= 180 &&
    point.lat >= -90 &&
    point.lat <= 90
  );
}

/** Default view: the user's current location when known, else the USA. */
export function initialView(
  location: LatLng | null,
  cfg: UsaContract = contract,
): { center: [number, number]; zoom: number; source: "location" | "usa" } {
  if (isValidLocation(location)) {
    return { center: [location.lng, location.lat], zoom: cfg.view.locationZoom, source: "location" };
  }
  return { center: [...cfg.view.fallbackCenter], zoom: cfg.view.fallbackZoom, source: "usa" };
}

// ---------------------------------------------------------------------------
// States, cities, places
// ---------------------------------------------------------------------------

export function stateAt(lng: number, lat: number, list: StateRegion[] = states): StateRegion | null {
  for (const state of list) {
    const b = state.bounds;
    if (lng >= b.west && lng <= b.east && lat >= b.south && lat <= b.north) return state;
  }
  return null;
}

export function stateByCode(code: string, list: StateRegion[] = states): StateRegion | null {
  return list.find((state) => state.code === code) ?? null;
}

export function nearestCity(
  lng: number,
  lat: number,
  stateCode = "",
  maxDegrees = 2,
  list: City[] = cities,
): City | null {
  let best: City | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const city of list) {
    if (stateCode && city.state !== stateCode) continue;
    const score = haversineMeters({ lng, lat }, city);
    if (score < bestScore) {
      bestScore = score;
      best = city;
    }
  }
  if (!best) return null;
  const span = haversineMeters({ lng, lat }, best);
  const maxMeters = (maxDegrees * Math.PI * EARTH_RADIUS_METERS) / 180;
  return span <= maxMeters ? best : null;
}

export function nearestPlace(lng: number, lat: number, maxMeters = 150, list: Place[] = places): Place | null {
  let best: Place | null = null;
  let bestScore = maxMeters;
  for (const place of list) {
    const distance = haversineMeters({ lng, lat }, place);
    if (distance <= bestScore) {
      bestScore = distance;
      best = place;
    }
  }
  return best;
}

export function citiesInState(stateCode: string, list: City[] = cities): City[] {
  return list.filter((city) => city.state === stateCode);
}

export function placesInState(stateCode: string, list: Place[] = places): Place[] {
  return list.filter((place) => place.state === stateCode);
}

export interface PlaceSearchResult {
  label: string;
  lng: number;
  lat: number;
  kind: "place" | "city";
  placeId?: string;
  stateCode: string;
  city: string;
  address?: string;
}

/** Local place/city search. Street addresses use the online geocoder. */
export function searchLocal(query: string): PlaceSearchResult[] {
  const needle = String(query ?? "").trim().toLowerCase();
  if (!needle) return [];
  const results: PlaceSearchResult[] = [];
  for (const place of places) {
    const haystack = `${place.name} ${place.category} ${place.address} ${place.city} ${place.state}`.toLowerCase();
    if (haystack.includes(needle)) {
      results.push({
        label: `${place.name} — ${place.address}, ${place.city}, ${place.state}`,
        lng: place.lng,
        lat: place.lat,
        kind: "place",
        placeId: place.id,
        stateCode: place.state,
        city: place.city,
        address: `${place.address}, ${place.city}, ${place.state}`,
      });
    }
  }
  for (const city of cities) {
    const haystack = `${city.name} ${city.state}`.toLowerCase();
    if (haystack.includes(needle)) {
      results.push({
        label: `${city.name}, ${city.state}`,
        lng: city.lng,
        lat: city.lat,
        kind: "city",
        stateCode: city.state,
        city: city.name,
      });
    }
  }
  return results.slice(0, 8);
}

export function zoomForState(state: StateRegion, cfg: UsaContract = contract): number {
  const span = Math.max(state.bounds.east - state.bounds.west, state.bounds.north - state.bounds.south);
  const zoom = Math.log2(360 / Math.max(span, 0.2)) - 1.35;
  return clampZoom(Math.min(cfg.view.stateFitMaxZoom, zoom), cfg);
}

// ---------------------------------------------------------------------------
// Post validation and board capacity (mirrors proofs/UsaMap.lean)
// ---------------------------------------------------------------------------

export interface PostDraft {
  kind: PostKind;
  text: string;
  media?: { type: string; size: number } | null;
}

export function postKindForMime(mime: string, cfg: UsaContract = contract): PostKind | null {
  const value = String(mime ?? "").toLowerCase();
  if (cfg.board.allowedImageTypes.includes(value)) return "snapshot";
  if (cfg.board.allowedVideoTypes.includes(value)) return "video";
  return null;
}

export function mediaLimitFor(kind: PostKind, cfg: UsaContract = contract): number {
  return kind === "snapshot" ? cfg.board.maxSnapshotBytes : cfg.board.maxVideoBytes;
}

export function validatePost(draft: PostDraft, cfg: UsaContract = contract): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const kind = draft?.kind;
  const text = String(draft?.text ?? "").trim();
  if (kind !== "note" && kind !== "snapshot" && kind !== "video") {
    errors.push("Choose a note, a snapshot, or a video.");
    return { ok: false, errors };
  }
  if (kind === "note") {
    if (text.length === 0) errors.push("Write a short note.");
    if (text.length > cfg.board.maxTextLength) errors.push(`Notes can be at most ${cfg.board.maxTextLength} characters.`);
  } else {
    if (text.length > cfg.board.maxTextLength) errors.push(`Text can be at most ${cfg.board.maxTextLength} characters.`);
    const media = draft.media;
    if (!media || !media.type) {
      errors.push(kind === "snapshot" ? "Choose a snapshot to post." : "Choose a video to post.");
    } else {
      const allowed = kind === "snapshot" ? cfg.board.allowedImageTypes : cfg.board.allowedVideoTypes;
      if (!allowed.includes(String(media.type).toLowerCase())) {
        errors.push(kind === "snapshot" ? "Use a JPEG, PNG, or WebP image." : "Use an MP4, WebM, or QuickTime video.");
      }
      const limit = mediaLimitFor(kind, cfg);
      if (!Number.isFinite(media.size) || media.size <= 0) errors.push("The file is empty.");
      else if (media.size > limit) {
        errors.push(
          kind === "snapshot"
            ? `Snapshots can be at most ${Math.round(limit / 1048576)} MB.`
            : `Videos can be at most ${Math.round(limit / 1048576)} MB.`,
        );
      }
    }
  }
  return { ok: errors.length === 0, errors };
}

export function canAddPost(count: number, cfg: UsaContract = contract): boolean {
  return count < cfg.board.maxPostsPerBoard;
}

/** Adds one post and caps the board at the contract limit. */
export function appendPost(posts: BoardPost[], post: BoardPost, cfg: UsaContract = contract): BoardPost[] {
  const next = [...posts, post];
  return sortPostsNewestFirst(next).slice(0, cfg.board.maxPostsPerBoard);
}

// ---------------------------------------------------------------------------
// Visibility
// ---------------------------------------------------------------------------

export function isSealedVisibility(visibility: string): boolean {
  return visibility === "zk";
}

export function isZkEnvelope(payload: unknown): payload is ZkEnvelope {
  if (!payload || typeof payload !== "object") return false;
  const value = payload as Partial<ZkEnvelope>;
  return (
    value.kind === "zk" &&
    value.v === contract.zk.envelopeVersion &&
    value.kdf === contract.zk.kdf &&
    typeof value.iterations === "number" &&
    value.iterations >= 10000 &&
    typeof value.salt === "string" &&
    value.salt.length > 0 &&
    typeof value.iv === "string" &&
    value.iv.length > 0 &&
    typeof value.ciphertext === "string" &&
    value.ciphertext.length > 0
  );
}

export function isSealedPost(post: BoardPost): boolean {
  return post.visibility === "zk" || isZkEnvelope(post.payload);
}

/** A sealed post is readable only with the passphrase key. */
export function canReadPost(post: BoardPost, hasKey: boolean): boolean {
  return !isSealedPost(post) || hasKey;
}

// ---------------------------------------------------------------------------
// Board state merge: newest entry per post id wins, ties by higher id
// ---------------------------------------------------------------------------

export function pickNewerPost(a: BoardPost, b: BoardPost): BoardPost {
  if (a.createdAt < b.createdAt) return b;
  if (b.createdAt < a.createdAt) return a;
  return a.id < b.id ? b : a;
}

export function sortPostsNewestFirst(posts: BoardPost[]): BoardPost[] {
  return [...posts].sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
}

/**
 * Commutative, idempotent merge of two board post lists. The same post id
 * keeps the newer timestamp (higher id on a tie), so any order of updates
 * yields the same board state. This is the state merge the Freenet relay uses.
 */
export function mergePosts(local: BoardPost[], remote: BoardPost[], cfg: UsaContract = contract): BoardPost[] {
  const byId = new Map<string, BoardPost>();
  for (const post of [...(Array.isArray(local) ? local : []), ...(Array.isArray(remote) ? remote : [])]) {
    if (!post || typeof post.id !== "string" || !post.id) continue;
    const existing = byId.get(post.id);
    byId.set(post.id, existing ? pickNewerPost(existing, post) : post);
  }
  const sorted = sortPostsNewestFirst([...byId.values()]);
  const counts = new Map<string, number>();
  return sorted.filter((post) => {
    const count = counts.get(post.boardId) ?? 0;
    if (count >= cfg.board.maxPostsPerBoard) return false;
    counts.set(post.boardId, count + 1);
    return true;
  });
}

export function postsForBoard(posts: BoardPost[], boardId: string): BoardPost[] {
  return sortPostsNewestFirst(posts.filter((post) => post.boardId === boardId));
}

/** Accepts only plain post fields so untrusted input cannot add extra keys. */
export function cleanPost(raw: Record<string, unknown>): BoardPost | null {
  if (!raw || typeof raw !== "object") return null;
  const id = typeof raw.id === "string" ? raw.id.slice(0, 80) : "";
  const boardId = typeof raw.boardId === "string" && isValidBoardId(raw.boardId) ? raw.boardId : "";
  const visibility: Visibility = raw.visibility === "zk" ? "zk" : raw.visibility === "public" ? "public" : ("" as Visibility);
  const createdAt = Number(raw.createdAt);
  const payload = raw.payload && typeof raw.payload === "object" ? (raw.payload as PublicPayload | ZkEnvelope) : null;
  if (!id || !boardId || !visibility || !payload || !Number.isFinite(createdAt)) return null;
  const author = typeof raw.author === "string" ? raw.author.slice(0, 40) : "";
  if (visibility === "zk") {
    if (!isZkEnvelope(payload)) return null;
    return { id, boardId, createdAt, author, visibility, payload };
  }
  const kind = (payload as PublicPayload).kind;
  if (kind !== "note" && kind !== "snapshot" && kind !== "video") return null;
  const text = typeof (payload as PublicPayload).text === "string" ? (payload as PublicPayload).text.slice(0, 400) : "";
  const media = (payload as PublicPayload).media;
  const clean: PublicPayload = { kind, text };
  if (media && typeof media.id === "string" && typeof media.mime === "string" && Number.isFinite(media.size)) {
    clean.media = { id: media.id.slice(0, 80), mime: media.mime, size: Number(media.size) };
  }
  return { id, boardId, createdAt, author, visibility, payload: clean };
}

const ID_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";

/** Board pins closer than this many pixels cluster at low zoom. */
export const BOARD_PIN_CLUSTER_RADIUS = 56;
/** Pins stop clustering at this zoom and show one message-board pin each. */
export const BOARD_PIN_CLUSTER_MAX_ZOOM = 13;
/** Highest number shown in the recent-message badge before it becomes 99+. */
export const RECENT_MESSAGE_BADGE_CAP = 99;

/**
 * Text for the recent-message badge on a board pin. The board keeps the newest
 * posts (at most 200), so its post count is the number of recent messages.
 * Values above the cap show as "99+".
 */
export function recentMessageBadge(count: number, cap: number = RECENT_MESSAGE_BADGE_CAP): string {
  const n = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  return n > cap ? `${cap}+` : String(n);
}

// ---------------------------------------------------------------------------
// Personal mailboxes (P-070)
// ---------------------------------------------------------------------------

export interface Mailbox {
  id: string;
  boardId: string;
  name: string;
  ownerKey: string;
  createdAt: number;
  expiresAt: number;
}

export interface MailboxView extends Mailbox {
  active: boolean;
  messageCount: number;
}

export interface MailboxEnvelope {
  v: number;
  alg: string;
  kdf: string;
  cipher: string;
  epk: string;
  salt: string;
  iv: string;
  ciphertext: string;
}

export interface MailboxMessage {
  id: string;
  mailboxId: string;
  boardId: string;
  createdAt: number;
  envelope: MailboxEnvelope;
}

const MICROS_PER_USD = 1_000_000;
const DAY_MS = 86_400_000;

/** Short USD text for a micro-payment amount (1000 micros -> "$0.001"). */
export function formatMicros(micros: number, currency: string = contract.mailbox.currency): string {
  const value = Number.isFinite(micros) ? Math.max(0, Math.floor(micros)) : 0;
  const usd = (value / MICROS_PER_USD).toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
  return currency === "USD" ? `$${usd || "0"}` : `${usd} ${currency}`;
}

export function mailboxPriceText(cfg: UsaContract = contract): string {
  return `${formatMicros(cfg.mailbox.priceMicros, cfg.mailbox.currency)} / ${cfg.mailbox.periodDays} days`;
}

export function mailboxActive(mailbox: { expiresAt: number }, now: number = Date.now()): boolean {
  return Number.isFinite(mailbox.expiresAt) && mailbox.expiresAt > now;
}

/** A renewal adds one period from now, or from the current end while active. */
export function renewedExpiry(expiresAt: number, now: number, periodDays: number = contract.mailbox.periodDays): number {
  const base = Math.max(Number.isFinite(expiresAt) ? expiresAt : 0, now);
  return base + periodDays * DAY_MS;
}

export function validMailboxName(name: unknown, cfg: UsaContract = contract): string | null {
  if (typeof name !== "string") return null;
  const clean = name.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (!clean || clean.length > cfg.mailbox.maxNameLength) return null;
  return clean;
}

/** True when the board already has a mailbox with the same name (case-insensitive). */
export function mailboxNameTaken(mailboxes: Array<{ name: string }>, name: string): boolean {
  const normalize = (value: unknown) =>
    String(value || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
  const clean = normalize(name);
  if (!clean) return false;
  return (Array.isArray(mailboxes) ? mailboxes : []).some((mailbox) => normalize(mailbox?.name) === clean);
}

export function isValidMailboxId(id: unknown): boolean {
  return typeof id === "string" && /^mb-[a-z0-9]{8,32}$/.test(id);
}

/** Raw P-256 public key: 65 bytes, uncompressed point (starts with 0x04), base64. */
export function isValidOwnerKey(key: unknown): boolean {
  if (typeof key !== "string" || key.length < 80 || key.length > 100) return false;
  try {
    const binary = atob(key);
    return binary.length === 65 && binary.charCodeAt(0) === 4;
  } catch {
    return false;
  }
}

/** Accepts only plain envelope fields with bounded base64 strings. */
export function cleanMailboxEnvelope(raw: unknown, cfg: UsaContract = contract): MailboxEnvelope | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const b64 = (v: unknown, min: number, max: number): string | null => {
    if (typeof v !== "string" || v.length < min || v.length > max) return null;
    return /^[A-Za-z0-9+/]+={0,2}$/.test(v) ? v : null;
  };
  const epk = b64(value.epk, 80, 100);
  const salt = b64(value.salt, 16, 32);
  const iv = b64(value.iv, 12, 24);
  const ciphertext = b64(value.ciphertext, 16, cfg.mailbox.maxEnvelopeChars);
  if (Number(value.v) !== cfg.mailbox.envelopeVersion) return null;
  if (value.alg !== cfg.mailbox.keyAlg || value.kdf !== cfg.mailbox.kdf || value.cipher !== cfg.mailbox.cipher) return null;
  if (!epk || !salt || !iv || !ciphertext) return null;
  return {
    v: cfg.mailbox.envelopeVersion,
    alg: cfg.mailbox.keyAlg,
    kdf: cfg.mailbox.kdf,
    cipher: cfg.mailbox.cipher,
    epk,
    salt,
    iv,
    ciphertext,
  };
}

/** Accepts only plain mailbox-message fields; the relay stores ciphertext only. */
export function cleanMailboxMessage(raw: Record<string, unknown>, cfg: UsaContract = contract): MailboxMessage | null {
  if (!raw || typeof raw !== "object") return null;
  const id = typeof raw.id === "string" && /^mm-[a-z0-9]{8,32}$/.test(raw.id) ? raw.id : "";
  const mailboxId = isValidMailboxId(raw.mailboxId) ? String(raw.mailboxId) : "";
  const boardId = typeof raw.boardId === "string" && isValidBoardId(raw.boardId) ? raw.boardId : "";
  const createdAt = Number(raw.createdAt);
  const envelope = cleanMailboxEnvelope(raw.envelope, cfg);
  if (!id || !mailboxId || !boardId || !Number.isFinite(createdAt) || !envelope) return null;
  return { id, mailboxId, boardId, createdAt, envelope };
}

/** Free-text message body for an encrypted mailbox message. */
export function validateMailboxText(text: unknown, cfg: UsaContract = contract): { ok: boolean; text: string; error?: string } {
  const clean = String(text ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
  if (clean.length > cfg.mailbox.maxTextLength) {
    return { ok: false, text: clean, error: `A mailbox message can hold up to ${cfg.mailbox.maxTextLength} characters.` };
  }
  return { ok: true, text: clean };
}

export function makePostId(seed = 0): string {
  let out = "";
  let state = (Math.floor(Math.abs(seed)) + 0x9e3779b9) >>> 0;
  for (let i = 0; i < 16; i += 1) {
    state = (Math.imul(state ^ (state >>> 15), 2246822519) + i) >>> 0;
    out += ID_ALPHABET[state % ID_ALPHABET.length];
  }
  return out;
}
