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
const SAMPLE_BOARD_LAYERS = ["usa-sample-boards-circle", "usa-sample-boards-label"];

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

  function sampleBoardFeatures() {
    return sampleBoards.map((item) =>
      pointFeature([item.center.lng, item.center.lat], {
        id: item.id,
        boardId: item.boardId,
        name: item.name,
        placeId: item.placeId,
        city: item.city,
        state: item.state,
      }),
    );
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
    if (!loaded) return;
    const features = board
      ? [
          pointFeature([board.center.lng, board.center.lat], {
            boardId: board.boardId,
            count: board.posts.length,
            label: `${board.posts.length}`,
          }),
        ]
      : [];
    setData("usa-boards", pointCollection(features));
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

  function openBoardPopup(boardId: string, count: number): void {
    const el = document.createElement("div");
    el.className = "usa-popup";
    const title = document.createElement("strong");
    title.textContent = "Location board";
    const meta = document.createElement("p");
    meta.className = "usa-popup-meta";
    meta.textContent = `${count} ${count === 1 ? "post" : "posts"} · ${boardId}`;
    const hint = document.createElement("p");
    hint.className = "usa-popup-meta";
    hint.textContent = "Read or post in the board panel.";
    el.append(title, meta, hint);
    popup.setLngLat(board?.center ? [board.center.lng, board.center.lat] : [0, 0]).setDOMContent(el).addTo(map);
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

    map.addSource("usa-sample-boards", { type: "geojson", data: pointCollection(sampleBoardFeatures()) });
    map.addLayer({
      id: "usa-sample-boards-circle",
      type: "circle",
      source: "usa-sample-boards",
      minzoom: cfg.places.visibleMinZoom,
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 6, 10, 9, 16, 13],
        "circle-color": "#0d9488",
        "circle-opacity": 0.9,
      },
    });
    map.addLayer({
      id: "usa-sample-boards-label",
      type: "symbol",
      source: "usa-sample-boards",
      minzoom: 12.2,
      layout: {
        "text-field": ["get", "name"],
        "text-font": ["Noto Sans Regular"],
        "text-size": 11.5,
        "text-offset": [0, -1.7],
        "text-anchor": "bottom",
      },
      paint: { "text-color": "#0f766e", "text-halo-color": "#ffffff", "text-halo-width": 1.6 },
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

    map.addSource("usa-boards", { type: "geojson", data: pointCollection([]) });
    map.addLayer({
      id: "usa-boards-circle",
      type: "circle",
      source: "usa-boards",
      paint: {
        "circle-radius": 10,
        "circle-color": "#f59e0b",
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 2.5,
        "circle-opacity": 0.9,
      },
    });
    map.addLayer({
      id: "usa-boards-label",
      type: "symbol",
      source: "usa-boards",
      layout: {
        "text-field": ["get", "label"],
        "text-font": ["Noto Sans Regular"],
        "text-size": 11,
        "text-allow-overlap": true,
      },
      paint: { "text-color": "#1f2a44" },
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
    drawSampleBoard();
  }

  const onLoad = () => installLayers();
  map.on("load", onLoad);

  const onEnter = () => {
    map.getCanvas().style.cursor = "pointer";
  };
  const onLeave = () => {
    map.getCanvas().style.cursor = "";
  };
  for (const layer of [...PLACE_LAYERS, ...CITY_LAYERS, ...SAMPLE_BOARD_LAYERS, "usa-boards-circle"]) {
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

    // Sample boards open in the floating panel. Below street zoom the teal halo
    // wraps the restaurant pin; tap the restaurant, then "Open the sample board".
    if (map.getZoom() >= 11) {
      const sampleHits = map.queryRenderedFeatures(box, { layers: SAMPLE_BOARD_LAYERS });
      if (sampleHits.length > 0) {
        const props = sampleHits[0].properties as Record<string, string>;
        if (props.id) {
          popup.remove();
          selectSampleBoard(props.id, false);
          return;
        }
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

    const boardHits = map.queryRenderedFeatures(box, { layers: ["usa-boards-circle"] });
    if (boardHits.length > 0 && board) {
      openBoardPopup(board.boardId, board.posts.length);
      return;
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
      map.off("click", onClick);
      for (const layer of [...PLACE_LAYERS, ...CITY_LAYERS, ...SAMPLE_BOARD_LAYERS, "usa-boards-circle"]) {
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
