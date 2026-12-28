// Effect-TS runtime helpers for the USA map: current location, address search
// (OpenStreetMap Nominatim with local fallback), media upload, and reverse
// geocoding. Network and permission failures resolve to explicit results so
// the UI can show a clear message.
import { Effect } from "effect";
import {
  contract,
  cities,
  places,
  isValidLocation,
  makePostId,
  searchLocal,
  type LatLng,
  type PlaceSearchResult,
} from "./rules.ts";
import { encryptBytes } from "./zk.ts";

export interface LocateResult {
  location: LatLng | null;
  source: "gps" | "fallback";
  message: string;
}

/** Geolocation as an Effect. Never fails; falls back to the USA view. */
export function locate(): Effect.Effect<LocateResult> {
  return Effect.promise<LocateResult>(
    () =>
      new Promise((resolve) => {
        const fallback = (message: string) => resolve({ location: null, source: "fallback", message });
        if (typeof navigator === "undefined" || !navigator.geolocation) {
          fallback("Location is not available. Showing the USA.");
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (position) => {
            const location = { lng: position.coords.longitude, lat: position.coords.latitude };
            if (!isValidLocation(location)) {
              fallback("Location is not valid. Showing the USA.");
              return;
            }
            resolve({ location, source: "gps", message: "Showing your current location." });
          },
          () => fallback("Location permission was not given. Showing the USA."),
          { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 },
        );
      }),
  );
}

export interface AddressResult extends PlaceSearchResult {
  source: "nominatim" | "local";
}

function nominatimEndpoint(): string {
  return `${contract.provider.geocoder.replace(/\/$/, "")}/search`;
}

async function fetchNominatim(query: string, near: LatLng | null): Promise<AddressResult[]> {
  const params = new URLSearchParams({
    format: "jsonv2",
    q: query,
    countrycodes: "us",
    limit: "4",
    addressdetails: "1",
  });
  if (near) {
    params.set("viewbox", `${near.lng - 1},${near.lat + 1},${near.lng + 1},${near.lat - 1}`);
    params.set("bounded", "0");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch(`${nominatimEndpoint()}?${params.toString()}`, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) return [];
    const rows = (await response.json()) as Array<Record<string, unknown>>;
    return rows
      .map((row) => {
        const lng = Number(row.lon);
        const lat = Number(row.lat);
        if (!isValidLocation({ lng, lat })) return null;
        const address = (row.address ?? {}) as Record<string, string>;
        const stateCode = String(address["ISO3166-2-lvl4"] ?? "").replace(/^US-/, "");
        const city = String(address.city ?? address.town ?? address.village ?? address.county ?? "");
        return {
          label: String(row.display_name ?? query),
          lng,
          lat,
          kind: "place" as const,
          stateCode,
          city,
          address: String(row.display_name ?? query),
          source: "nominatim" as const,
        };
      })
      .filter((item): item is AddressResult => item !== null);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/** Search restaurants, cities, and (when online) street addresses. */
export function searchPlaces(query: string, near: LatLng | null = null): Effect.Effect<AddressResult[]> {
  const local: AddressResult[] = searchLocal(query).map((item) => ({ ...item, source: "local" as const }));
  const trimmed = String(query ?? "").trim();
  if (!trimmed) return Effect.succeed([]);
  // A restaurant or city match is enough; otherwise ask Nominatim for addresses.
  const looksLikeAddress = /\d/.test(trimmed) || /street|st\b|avenue|ave\b|road|rd\b|blvd|boulevard|zip/i.test(trimmed);
  if (local.length > 0 && !looksLikeAddress) return Effect.succeed(local);
  return Effect.promise<AddressResult[]>(async () => {
    const remote = await fetchNominatim(trimmed, near);
    return [...remote, ...local].slice(0, 6);
  });
}

/** Reverse geocode a dropped pin. Returns the display name or "". */
export function reverseGeocode(point: LatLng): Effect.Effect<string> {
  return Effect.promise<string>(async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const url = `${contract.provider.geocoder.replace(/\/$/, "")}/reverse?format=jsonv2&lat=${point.lat}&lon=${point.lng}&zoom=18`;
      const response = await fetch(url, { headers: { Accept: "application/json" }, signal: controller.signal });
      if (!response.ok) return "";
      const row = (await response.json()) as { display_name?: string };
      return String(row.display_name ?? "");
    } catch {
      return "";
    } finally {
      clearTimeout(timer);
    }
  });
}

export interface UploadResult {
  ok: boolean;
  mediaId?: string;
  mime?: string;
  size?: number;
  encrypted?: boolean;
  iv?: string;
  error?: string;
}

/**
 * Uploads media bytes to the relay. With `key` the bytes are encrypted with
 * AES-256-GCM first, so the relay never sees the plain snapshot or video.
 */
export async function uploadMedia(
  file: File,
  options: { key?: CryptoKey | null; mediaPath?: string; mediaId?: string } = {},
): Promise<UploadResult> {
  try {
    const original = new Uint8Array(await file.arrayBuffer());
    let body: Uint8Array = original;
    let iv = "";
    let encrypted = false;
    if (options.key) {
      const result = await encryptBytes(options.key, original);
      body = result.bytes;
      iv = result.iv;
      encrypted = true;
    }
    const mediaPath = options.mediaPath ?? "/api/usa/media";
    const mediaId = options.mediaId ?? makePostId(Date.now() + original.length);
    const response = await fetch(mediaPath, {
      method: "POST",
      headers: {
        "Content-Type": "application/octet-stream",
        "X-Media-Id": mediaId,
        "X-Media-Mime": file.type || "application/octet-stream",
        "X-Media-Encrypted": encrypted ? "1" : "0",
      },
      body: body as BodyInit,
    });
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      return { ok: false, error: text || `Upload failed (${response.status}).` };
    }
    const saved = (await response.json()) as { id: string; size: number };
    return { ok: true, mediaId: saved.id, mime: file.type, size: original.length, encrypted, iv };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export { cities, places };
