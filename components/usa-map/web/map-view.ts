// MapLibre USA map: starts at the user's current location (or the USA when
// location is off), drills down from state to city to address, shows
// restaurant pins, and marks the board of the user's current cell.
import {
  AttributionControl,
  GeoJSONSource,
  Map as MapLibreMap,
  NavigationControl,
  Popup,
  setWorkerUrl,
  type MapMouseEvent,
} from "maplibre-gl";
import mapLibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { Effect } from "effect";
import {
  BOARD_PIN_CLUSTER_MAX_ZOOM,
  BOARD_PIN_CLUSTER_RADIUS,
  boardCenterFor,
  boardIdFor,
  clampZoom,
  contract,
  cities,
  emptyDrill,
  initialView,
  levelForZoom,
  nearestCity,
  places,
  recentMessageBadge,
  sampleBoardById,
  sampleBoards,
  states,
  stateAt,
  stateByCode,
  haversineMeters,
  zoomForState,
  type BoardPost,
  type City,
  type DrillLevel,
  type DrillState,
  type LatLng,
  type Place,
  type StateRegion,
} from "./rules.ts";
import { locate, reverseGeocode } from "./geo-runtime.ts";

export interface UsaBoardView {
  boardId: string;
  center: LatLng;
  posts: BoardPost[];
}

/** One message-board pin on the map: a sample board or the user's board. */
export interface UsaBoardPin {
  id: string;
  boardId: string;
  kind: "sample" | "location";
  name: string;
  center: LatLng;
  count: number;
}

export interface UsaMapOptions {
  location?: LatLng | null;
  onLocation?: (location: LatLng) => void;
  onDrill?: (drill: DrillState) => void;
  onNotice?: (message: string) => void;
  onBoardSelect?: (boardId: string | null) => void;
}

export interface UsaDrillTarget {
  level: DrillLevel;
  stateCode?: string;
  city?: string;
  address?: string;
  lng?: number;
  lat?: number;
}

export interface UsaMapController {
  map: MapLibreMap;
  container: HTMLElement;
  locateMe(): void;
  showCountry(): void;
  showState(code: string): void;
  flyToAddress(result: {
    lng: number;
    lat: number;
    address?: string;
    stateCode?: string;
    city?: string;
  }): void;
  applyDrill(target: UsaDrillTarget): void;
  setBoard(board: UsaBoardView | null): void;
  setPins(pins: UsaBoardPin[]): void;
  setSampleBoard(board: { boardId: string; center: LatLng } | null): void;
  showBoard(boardId: string): void;
  setDrill(drill: DrillState): void;
  zoomIn(): void;
  zoomOut(): void;
  resize(): void;
  setVisible(visible: boolean): void;
  getDrill(): DrillState;
  getUserLocation(): LatLng | null;
  destroy(): void;
}

const CLICK_PAD_PX = 8;
const PLACE_LAYERS = ["usa-places-circle", "usa-places-label"];
const CITY_LAYERS = ["usa-cities-dot", "usa-cities-label"];
const BOARD_PIN_CLUSTER_LAYERS = ["usa-board-clusters", "usa-board-cluster-count"];
const BOARD_PIN_LAYERS = [...BOARD_PIN_CLUSTER_LAYERS, "usa-board-pin"];
const PIN_ICON_SIZE = 40;
const PIN_ICON_RATIO = 2;

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Draws the message-board pin icon: a speech bubble with three message lines.
 * The recent-message badge sits at the top-right corner (red pill, white text)
 * and is left off when the board has no messages.
 */
function drawBoardPinIcon(kind: UsaBoardPin["kind"], badge: string): ImageData | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = PIN_ICON_SIZE * PIN_ICON_RATIO;
  canvas.height = PIN_ICON_SIZE * PIN_ICON_RATIO;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.scale(PIN_ICON_RATIO, PIN_ICON_RATIO);
  const fill = kind === "location" ? "#f59e0b" : "#0d9488";
  // Speech bubble body.
  roundedRect(ctx, 3, 4, 32, 22, 6);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();
  // Pointer tail under the bubble.
  ctx.beginPath();
  ctx.moveTo(10, 25);
  ctx.lineTo(9, 36);
  ctx.lineTo(19, 26);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2;
  ctx.stroke();
  // Three message lines.
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  for (const y of [10, 15, 20]) {
    ctx.beginPath();
    ctx.moveTo(9, y);
    ctx.lineTo(29, y);
    ctx.stroke();
  }
  if (badge !== "0") {
    const w = badge.length === 1 ? 16 : 10 + badge.length * 5.6;
    const h = 16;
    const cx = PIN_ICON_SIZE - w / 2 - 1;
    const cy = 8;
    ctx.beginPath();
    ctx.ellipse(cx, cy, w / 2, h / 2, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#dc2626";
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 10px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(badge, cx, cy + 0.5);
  }
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

function pointCollection(features: Array<Record<string, unknown>>) {
  return { type: "FeatureCollection", features } as unknown as GeoJSON.FeatureCollection;
}

function pointFeature(coordinates: [number, number], properties: Record<string, unknown>) {
  return { type: "Feature", properties, geometry: { type: "Point", coordinates } };
}

export function createUsaMap(container: HTMLElement, options: UsaMapOptions = {}): UsaMapController {
  setWorkerUrl(mapLibreWorkerUrl);
  const cfg = contract;
  const start = initialView(options.location ?? null);
  let drill: DrillState = emptyDrill();
  let userLocation: LatLng | null = options.location ?? null;
  let board: UsaBoardView | null = null;
  let pins: UsaBoardPin[] = [];
  const pinIcons = new Set<string>();
  let sampleBoard: { boardId: string; center: LatLng } | null = null;
  let loaded = false;
  let destroyed = false;

  const map = new MapLibreMap({
    container,
    style: cfg.provider.styleUrl,
    center: start.center,
    zoom: start.zoom,
    minZoom: cfg.view.minZoom,
    maxZoom: cfg.view.maxZoom,
    attributionControl: false,
  });
  // The board panel floats on the right, so map controls sit on the left.
  map.addControl(new NavigationControl({ visualizePitch: false, showCompass: false }), "top-left");
  map.addControl(
    new AttributionControl({ compact: true, customAttribution: cfg.provider.attribution }),
    "bottom-left",
  );

  const popup = new Popup({ closeButton: true, closeOnClick: true, maxWidth: "280px", offset: 12 });

  container.dataset.usaLevel = "country";
  container.dataset.usaStates = String(states.length);
  container.dataset.usaCities = String(cities.length);
  container.dataset.usaPlaces = String(places.length);
  container.dataset.usaSampleBoards = String(sampleBoards.length);
  container.dataset.usaStart = start.source;

  function source(id: string): GeoJSONSource | undefined {
    return map.getSource(id) as GeoJSONSource | undefined;
  }

  function setData(id: string, collection: GeoJSON.FeatureCollection): void {
    source(id)?.setData(collection);
  }

  function placeFeatures() {
    return places.map((place) =>
      pointFeature([place.lng, place.lat], {
        id: place.id,
        name: place.name,
        address: place.address,
        category: place.category,
        city: place.city,
        state: place.state,
      }),
    );
  }

  function boardPinIconId(kind: UsaBoardPin["kind"], badge: string): string {
    return `usa-board-pin-${kind}-${badge}`;
  }

  function ensurePinIcons(list: UsaBoardPin[]): void {
    for (const pin of list) {
      const badge = recentMessageBadge(pin.count);
      const iconId = boardPinIconId(pin.kind, badge);
      if (pinIcons.has(iconId)) continue;
      const image = drawBoardPinIcon(pin.kind, badge);
      if (!image) continue;
      map.addImage(iconId, image, { pixelRatio: PIN_ICON_RATIO });
      pinIcons.add(iconId);
    }
  }

  function boardPinFeatures() {
    return pins.map((pin) =>
      pointFeature([pin.center.lng, pin.center.lat], {
        id: pin.id,
        boardId: pin.boardId,
        kind: pin.kind,
        name: pin.name,
        count: pin.count,
        icon: boardPinIconId(pin.kind, recentMessageBadge(pin.count)),
      }),
    );
  }

  function drawBoardPins(): void {
    if (!loaded) return;
    ensurePinIcons(pins);
    setData("usa-board-pins", pointCollection(boardPinFeatures()));
    container.dataset.usaBoardPins = String(pins.length);
    container.dataset.usaBoardPinCounts = pins.map((pin) => `${pin.id}:${pin.count}`).join(",");
  }

  /** Counts the board clusters and single pins in the current view. */
  function updateClusterStats(): void {
    if (!loaded || destroyed) return;
    const features = map.querySourceFeatures("usa-board-pins");
    const clusters = new Set<number>();
    const singles = new Set<string>();
    for (const feature of features) {
      const props = feature.properties as Record<string, unknown>;
      if (props && props.point_count !== undefined) clusters.add(Number(props.cluster_id ?? 0));
      else if (props && typeof props.id === "string") singles.add(props.id);
    }
    container.dataset.usaBoardClusters = String(clusters.size);
    container.dataset.usaVisiblePins = String(singles.size);
  }

  function cityFeatures() {
    return cities.map((city) =>
      pointFeature([city.lng, city.lat], { name: city.name, state: city.state }),
    );
  }

  function drawUser(): void {
    if (!loaded) return;
    const features = userLocation
      ? [pointFeature([userLocation.lng, userLocation.lat], { role: "user" })]
      : [];
    setData("usa-user", pointCollection(features));
    container.dataset.usaLocation = userLocation
      ? `${userLocation.lng.toFixed(6)},${userLocation.lat.toFixed(6)}`
      : "";
  }

  function drawBoard(): void {
    container.dataset.usaBoard = board?.boardId ?? "";
    container.dataset.usaPosts = String(board?.posts.length ?? 0);
    container.dataset.usaBoardCenter = board ? `${board.center.lng.toFixed(6)},${board.center.lat.toFixed(6)}` : "";
  }

  function drawSampleBoard(): void {
    if (!loaded) return;
    const features = sampleBoard
      ? [pointFeature([sampleBoard.center.lng, sampleBoard.center.lat], { role: "viewed" })]
      : [];
    setData("usa-sample-view", pointCollection(features));
    container.dataset.usaSampleBoard = sampleBoard?.boardId ?? "";
  }

  function drawPicked(point: LatLng | null): void {
    if (!loaded) return;
    setData("usa-picked", pointCollection(point ? [pointFeature([point.lng, point.lat], { role: "picked" })] : []));
    container.dataset.usaPicked = point ? `${point.lng.toFixed(6)},${point.lat.toFixed(6)}` : "";
  }

  function setDrill(next: DrillState, notify = false): void {
    drill = { ...next };
    container.dataset.usaLevel = drill.level;
    container.dataset.usaStateCode = drill.stateCode;
    container.dataset.usaCity = drill.city;
    container.dataset.usaAddress = drill.address;
    if (notify) options.onDrill?.({ ...drill });
  }

  function levelState(level: DrillLevel): DrillState {
    return { ...drill, level, address: level === "address" ? drill.address : "" };
  }

  function selectSampleBoard(id: string, fly = true): void {
    const found = sampleBoardById(id);
    if (!found) return;
    if (fly) {
      map.flyTo({ center: [found.center.lng, found.center.lat], zoom: cfg.view.locationZoom, duration: 550 });
    }
    options.onBoardSelect?.(found.id);
  }

  function openPlacePopup(place: Place): void {
    const el = document.createElement("div");
    el.className = "usa-popup";
    const title = document.createElement("strong");
    title.textContent = place.name;
    const meta = document.createElement("p");
    meta.className = "usa-popup-meta";
    meta.textContent = `${place.category} · ${place.address}, ${place.city}, ${place.state}`;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "usa-popup-btn";
    button.textContent = "Show this address";
    button.addEventListener("click", () => {
      popup.remove();
      flyToAddress({ lng: place.lng, lat: place.lat, address: `${place.address}, ${place.city}, ${place.state}`, stateCode: place.state, city: place.city });
    });
    el.append(title, meta, button);
    const sample = sampleBoards.find((item) => item.placeId === place.id);
    if (sample) {
      const boardButton = document.createElement("button");
      boardButton.type = "button";
      boardButton.className = "usa-popup-btn usa-popup-btn--sample";
      boardButton.textContent = `Open the ${sample.name} sample board`;
      boardButton.addEventListener("click", () => {
        popup.remove();
        selectSampleBoard(sample.id, false);
      });
      el.append(boardButton);
    }
    popup.setLngLat([place.lng, place.lat]).setDOMContent(el).addTo(map);
  }

  function nearestCityFor(point: LatLng, stateCode: string): City | null {
    return nearestCity(point.lng, point.lat, stateCode, 2.5) ?? nearestCity(point.lng, point.lat, "", 1.5);
  }

  function flyToState(state: StateRegion): void {
    map.fitBounds(
      [
        [state.bounds.west, state.bounds.south],
        [state.bounds.east, state.bounds.north],
      ],
      { padding: 44, maxZoom: cfg.view.stateFitMaxZoom, duration: 650 },
    );
  }

  function showState(code: string): void {
    const state = stateByCode(code);
    if (!state) return;
    flyToState(state);
    setDrill({ level: "state", stateCode: state.code, stateName: state.name, city: "", address: "" }, true);
  }

  function flyToAddress(result: { lng: number; lat: number; address?: string; stateCode?: string; city?: string }): void {
    const point = { lng: result.lng, lat: result.lat };
    const state = (result.stateCode ? stateByCode(result.stateCode) : null) ?? stateAt(point.lng, point.lat);
    const city = result.city || nearestCityFor(point, state?.code ?? "")?.name || "";
    drawPicked(point);
    map.flyTo({ center: [point.lng, point.lat], zoom: cfg.view.addressZoom, duration: 650 });
    setDrill(
      {
        level: "address",
        stateCode: state?.code ?? "",
        stateName: state?.name ?? "",
        city,
        address: result.address || "Selected address",
      },
      true,
    );
  }

  function applyDrill(target: UsaDrillTarget): void {
    if (target.level === "country") {
      showCountry();
      return;
    }
    if (target.level === "state" && target.stateCode) {
      showState(target.stateCode);
      return;
    }
    if (target.lng !== undefined && target.lat !== undefined) {
      flyToAddress({
        lng: target.lng,
        lat: target.lat,
        address: target.address ?? drill.address,
        stateCode: target.stateCode ?? drill.stateCode,
        city: target.city ?? drill.city,
      });
      return;
    }
    const state = stateByCode(target.stateCode ?? drill.stateCode);
    if (target.level === "city" && target.city) {
      const city =
        cities.find((item) => item.name === target.city && (!state || item.state === state.code)) ??
        cities.find((item) => item.name === target.city);
      if (city) {
        map.flyTo({ center: [city.lng, city.lat], zoom: cfg.view.cityZoom, duration: 650 });
        setDrill(
          {
            level: "city",
            stateCode: state?.code ?? city.state,
            stateName: state?.name ?? stateByCode(city.state)?.name ?? "",
            city: city.name,
            address: "",
          },
          true,
        );
        return;
      }
    }
    if (state) showState(state.code);
  }

  function showCountry(): void {
    drawPicked(null);
    map.flyTo({ center: cfg.view.fallbackCenter, zoom: cfg.view.fallbackZoom, duration: 650 });
    setDrill(emptyDrill(), true);
  }

  function handleLocation(result: { location: LatLng | null; message: string }, initial: boolean): void {
    options.onNotice?.(result.message);
    if (!result.location) {
      container.dataset.usaStart = "usa";
      return;
    }
    container.dataset.usaStart = "location";
    userLocation = result.location;
    drawUser();
    map.flyTo({
      center: [result.location.lng, result.location.lat],
      zoom: Math.max(map.getZoom(), cfg.view.locationZoom),
      duration: initial ? 0 : 500,
    });
    const state = stateAt(userLocation.lng, userLocation.lat);
    const city = state ? nearestCityFor(userLocation, state.code) : null;
    if (drill.level === "country") {
      // The location report sets the breadcrumb on the server for this case,
      // so only one htmx request is sent.
      setDrill(
        {
          level: state ? "city" : "country",
          stateCode: state?.code ?? "",
          stateName: state?.name ?? "",
          city: city?.name ?? "",
          address: "",
        },
        false,
      );
    }
    options.onLocation?.(result.location);
  }

  let askedLocation = false;
  function locateMe(): void {
    const first = !askedLocation;
    askedLocation = true;
    Effect.runPromise(locate()).then((result) => handleLocation(result, first));
  }

  function installLayers(): void {
    if (loaded || destroyed) return;
    map.addSource("usa-cities", { type: "geojson", data: pointCollection(cityFeatures()) });
    map.addLayer({
      id: "usa-cities-dot",
      type: "circle",
      source: "usa-cities",
      minzoom: 4.2,
      maxzoom: 11.5,
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 4.2, 3, 8, 5.5],
        "circle-color": "#1f2a44",
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 1.2,
      },
    });
    map.addLayer({
      id: "usa-cities-label",
      type: "symbol",
      source: "usa-cities",
      minzoom: 4.6,
      maxzoom: 11.5,
      layout: {
        "text-field": ["get", "name"],
        "text-font": ["Noto Sans Regular"],
        "text-size": 11.5,
        "text-offset": [0, 1.1],
        "text-anchor": "top",
      },
      paint: { "text-color": "#1f2a44", "text-halo-color": "#ffffff", "text-halo-width": 1.5 },
    });

    map.addSource("usa-places", { type: "geojson", data: pointCollection(placeFeatures()) });
    map.addLayer({
      id: "usa-places-circle",
      type: "circle",
      source: "usa-places",
      minzoom: cfg.places.visibleMinZoom,
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 3.6, 10, 6, 15, 8],
        "circle-color": "#c2410c",
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 1.5,
      },
    });
    map.addLayer({
      id: "usa-places-label",
      type: "symbol",
      source: "usa-places",
      minzoom: 11,
      layout: {
        "text-field": ["get", "name"],
        "text-font": ["Noto Sans Regular"],
        "text-size": 12,
        "text-offset": [0, 1.2],
        "text-anchor": "top",
      },
      paint: { "text-color": "#7c2d12", "text-halo-color": "#ffffff", "text-halo-width": 1.6 },
    });

    // Message-board pins for sample boards and the user's board, clustered when
    // they sit close together at low zoom. Each pin shows its recent-message count.
    map.addSource("usa-board-pins", {
      type: "geojson",
      data: pointCollection([]),
      cluster: true,
      clusterRadius: BOARD_PIN_CLUSTER_RADIUS,
      clusterMaxZoom: BOARD_PIN_CLUSTER_MAX_ZOOM,
    });
    map.addLayer({
      id: "usa-board-clusters",
      type: "circle",
      source: "usa-board-pins",
      filter: ["has", "point_count"],
      paint: {
        "circle-radius": ["step", ["get", "point_count"], 22, 3, 27, 6, 33],
        "circle-color": "#0f766e",
        "circle-opacity": 0.95,
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 2.5,
      },
    });
    map.addLayer({
      id: "usa-board-cluster-count",
      type: "symbol",
      source: "usa-board-pins",
      filter: ["has", "point_count"],
      layout: {
        "text-field": ["concat", ["to-string", ["get", "point_count"]], " boards"],
        "text-font": ["Noto Sans Regular"],
        "text-size": 11,
        "text-allow-overlap": true,
      },
      paint: { "text-color": "#ffffff", "text-halo-color": "#0f766e", "text-halo-width": 1 },
    });
    map.addLayer({
      id: "usa-board-pin",
      type: "symbol",
      source: "usa-board-pins",
      filter: ["!", ["has", "point_count"]],
      layout: {
        "icon-image": ["get", "icon"],
        "icon-anchor": "center",
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
      },
    });

    map.addSource("usa-sample-view", { type: "geojson", data: pointCollection([]) });
    map.addLayer({
      id: "usa-sample-view-ring",
      type: "circle",
      source: "usa-sample-view",
      paint: {
        "circle-radius": 20,
        "circle-color": "#0d9488",
        "circle-opacity": 0.18,
        "circle-stroke-color": "#0d9488",
        "circle-stroke-width": 2.5,
        "circle-stroke-opacity": 0.9,
      },
    });

    map.addSource("usa-picked", { type: "geojson", data: pointCollection([]) });
    map.addLayer({
      id: "usa-picked-circle",
      type: "circle",
      source: "usa-picked",
      paint: {
        "circle-radius": 8,
        "circle-color": "#0057ff",
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 2.5,
      },
    });

    map.addSource("usa-user", { type: "geojson", data: pointCollection([]) });
    map.addLayer({
      id: "usa-user-halo",
      type: "circle",
      source: "usa-user",
      paint: { "circle-radius": 16, "circle-color": "#0057ff", "circle-opacity": 0.16 },
    });
    map.addLayer({
      id: "usa-user-dot",
      type: "circle",
      source: "usa-user",
      paint: {
        "circle-radius": 6.5,
        "circle-color": "#0057ff",
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 2.5,
      },
    });
    loaded = true;
    drawUser();
    drawBoard();
    drawBoardPins();
    drawSampleBoard();
  }

  const onLoad = () => installLayers();
  map.on("load", onLoad);
  map.on("idle", updateClusterStats);

  const onEnter = () => {
    map.getCanvas().style.cursor = "pointer";
  };
  const onLeave = () => {
    map.getCanvas().style.cursor = "";
  };
  for (const layer of [...PLACE_LAYERS, ...CITY_LAYERS, ...BOARD_PIN_LAYERS]) {
    map.on("mouseenter", layer, onEnter);
    map.on("mouseleave", layer, onLeave);
  }

  const onClick = (event: MapMouseEvent) => {
    if (!loaded) return;
    const pad = CLICK_PAD_PX;
    const box: [[number, number], [number, number]] = [
      [event.point.x - pad, event.point.y - pad],
      [event.point.x + pad, event.point.y + pad],
    ];
    const point = { lng: event.lngLat.lng, lat: event.lngLat.lat };

    // A cluster of board pins zooms in until its pins separate.
    const clusterHits = map.queryRenderedFeatures(box, { layers: BOARD_PIN_CLUSTER_LAYERS });
    if (clusterHits.length > 0) {
      const feature = clusterHits[0];
      const clusterId = Number(feature.properties?.cluster_id ?? (feature.properties as Record<string, unknown>)?.cluster_id);
      const geometry = feature.geometry as GeoJSON.Point;
      const coords = geometry.coordinates as [number, number];
      popup.remove();
      const src = source("usa-board-pins");
      if (src && Number.isFinite(clusterId)) {
        src.getClusterExpansionZoom(clusterId).then((zoom) => {
          if (destroyed) return;
          map.flyTo({ center: coords, zoom: clampZoom(Math.max(zoom, map.getZoom() + 0.5)), duration: 550 });
        }).catch(() => {
          map.flyTo({ center: coords, zoom: clampZoom(map.getZoom() + 1.5), duration: 550 });
        });
      } else {
        map.flyTo({ center: coords, zoom: clampZoom(map.getZoom() + 1.5), duration: 550 });
      }
      return;
    }

    // A message-board pin opens its board in the floating panel to read and add messages.
    const pinHits = map.queryRenderedFeatures(box, { layers: ["usa-board-pin"] });
    if (pinHits.length > 0) {
      const props = pinHits[0].properties as Record<string, string>;
      popup.remove();
      if (props.kind === "sample" && props.id) {
        selectSampleBoard(props.id, false);
        return;
      }
      if (props.kind === "location") {
        options.onBoardSelect?.("");
        return;
      }
    }

    const placeHits = map.queryRenderedFeatures(box, { layers: PLACE_LAYERS });
    if (placeHits.length > 0) {
      const props = placeHits[0].properties as Record<string, string>;
      const place = places.find((item) => item.id === props.id);
      if (place) {
        openPlacePopup(place);
        return;
      }
    }

    const cityHits = map.queryRenderedFeatures(box, { layers: CITY_LAYERS });
    if (cityHits.length > 0) {
      const props = cityHits[0].properties as Record<string, string>;
      const city = cities.find((item) => item.name === props.name && item.state === props.state);
      if (city) {
        popup.remove();
        const state = stateByCode(city.state);
        map.flyTo({ center: [city.lng, city.lat], zoom: cfg.view.cityZoom, duration: 650 });
        setDrill(
          { level: "city", stateCode: city.state, stateName: state?.name ?? "", city: city.name, address: "" },
          true,
        );
        return;
      }
    }

    if (map.getZoom() >= cfg.drill.levelMinZoom.city) {
      popup.remove();
      drawPicked(point);
      const state = stateAt(point.lng, point.lat);
      const city = state ? nearestCityFor(point, state.code) : null;
      setDrill(
        {
          level: "address",
          stateCode: state?.code ?? "",
          stateName: state?.name ?? "",
          city: city?.name ?? "",
          address: "Dropped pin",
        },
        true,
      );
      Effect.runPromise(reverseGeocode(point)).then((name) => {
        if (!name || destroyed) return;
        const picked = container.dataset.usaPicked || "";
        if (picked !== `${point.lng.toFixed(6)},${point.lat.toFixed(6)}`) return;
        if (drill.level !== "address") return;
        setDrill({ ...drill, address: name }, true);
      });
      return;
    }

    const state = stateAt(point.lng, point.lat);
    if (state) {
      popup.remove();
      showState(state.code);
    } else {
      options.onNotice?.("Pick a state or city on the map, or search for an address.");
    }
  };
  map.on("click", onClick);

  const onVisibility = () => {
    if (!destroyed && document.visibilityState !== "hidden") map.resize();
  };
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisibility);

  return {
    map,
    container,
    locateMe,
    showCountry,
    showState,
    flyToAddress,
    applyDrill,
    setBoard(next: UsaBoardView | null) {
      board = next ? { ...next, posts: Array.isArray(next.posts) ? next.posts : [] } : null;
      drawBoard();
    },
    setPins(next: UsaBoardPin[]) {
      pins = Array.isArray(next) ? next.filter((pin) => pin && pin.center && Number.isFinite(pin.center.lng) && Number.isFinite(pin.center.lat)) : [];
      drawBoardPins();
    },
    setSampleBoard(next: { boardId: string; center: LatLng } | null) {
      sampleBoard = next ? { boardId: next.boardId, center: next.center } : null;
      drawSampleBoard();
    },
    showBoard(boardId: string) {
      const found = sampleBoardById(boardId);
      if (!found) return;
      map.flyTo({ center: [found.center.lng, found.center.lat], zoom: cfg.view.locationZoom, duration: 600 });
    },
    setDrill(next: DrillState) {
      setDrill(next, false);
    },
    zoomIn() {
      map.zoomTo(clampZoom(map.getZoom() + 1), { duration: 200 });
    },
    zoomOut() {
      map.zoomTo(clampZoom(map.getZoom() - 1), { duration: 200 });
    },
    resize() {
      map.resize();
    },
    setVisible(visible: boolean) {
      if (visible) map.resize();
    },
    getDrill() {
      return { ...drill };
    },
    getUserLocation() {
      return userLocation;
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisibility);
      map.off("load", onLoad);
      map.off("idle", updateClusterStats);
      map.off("click", onClick);
      for (const layer of [...PLACE_LAYERS, ...CITY_LAYERS, ...BOARD_PIN_LAYERS]) {
        map.off("mouseenter", layer, onEnter);
        map.off("mouseleave", layer, onLeave);
      }
      popup.remove();
      map.remove();
    },
  };
}

/** Current drill level from a map zoom, exported for the controller and tests. */
export function usaLevelForZoom(zoom: number): DrillLevel {
  return levelForZoom(zoom, contract);
}

/** Board for the user's current cell, with the contract radius check. */
export function userBoard(location: LatLng): { boardId: string; center: LatLng; distanceMeters: number } {
  const center = boardCenterFor(location.lng, location.lat);
  const boardId = boardIdFor(location.lng, location.lat);
  return { boardId, center, distanceMeters: haversineMeters(location, center) };
}
