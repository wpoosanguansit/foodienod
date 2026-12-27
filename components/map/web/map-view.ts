// MapLibre GL JS view for the live car map. One GeoJSON source and one circle
// layer hold all 1,000 cars; the source data object is reused on every tick.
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
import { contract, driverForCar, type DriverProfile } from "./contract.ts";
import { carIndexFromId, createSimulation, type Simulation } from "./simulation.ts";
import { createSimulationRuntime, type SimulationRuntime } from "./effect-runtime.ts";

export interface MapViewState {
  paused: boolean;
  speedScale: number;
  selectedCarId: string;
  follow: boolean;
}

export interface MapViewOptions extends Partial<MapViewState> {
  onSelect?: (carId: string) => void;
}

export interface LiveMapController {
  map: MapLibreMap;
  container: HTMLElement;
  setState(partial: Partial<MapViewState>): void;
  getState(): MapViewState;
  selectCar(carId: string, options?: { notify?: boolean }): void;
  setVisible(visible: boolean): void;
  resize(): void;
  destroy(): void;
  simulation: Simulation;
}

interface CarFeature {
  type: "Feature";
  properties: { id: string; band: string; selected: boolean; heading: number };
  geometry: { type: "Point"; coordinates: [number, number] };
}

interface CarCollection {
  type: "FeatureCollection";
  features: CarFeature[];
}

interface DestinationFeature {
  type: "Feature";
  properties: { name: string };
  geometry: { type: "Point"; coordinates: [number, number] };
}

interface DestinationCollection {
  type: "FeatureCollection";
  features: DestinationFeature[];
}

const FOLLOW_ZOOM = 15.2;
const DESTINATION_COLOR = "#6a1b9a";
const CLICK_PAD_PX = 8;
const POPUP_FADE_MS = 5000;

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number): void {
  const r = Math.min(radius, w / 2, h / 2);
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

// Draws a top-down car that points north; MapLibre rotates it by heading.
function createCarImage(color: string, size: number, selected: boolean): ImageData {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas is not available");
  const cx = size / 2;
  const cy = size / 2;
  const bodyW = size * 0.46;
  const bodyH = size * 0.82;
  const radius = size * 0.2;
  const left = cx - bodyW / 2;
  const top = cy - bodyH / 2;
  ctx.fillStyle = color;
  roundedRect(ctx, left, top, bodyW, bodyH, radius);
  ctx.fill();
  ctx.lineWidth = selected ? 2.5 : 1.5;
  ctx.strokeStyle = selected ? "#111111" : "#ffffff";
  ctx.stroke();
  // Windows and roof.
  ctx.fillStyle = "rgba(16, 28, 40, 0.78)";
  roundedRect(ctx, cx - bodyW * 0.32, cy - bodyH * 0.22, bodyW * 0.64, bodyH * 0.2, radius * 0.4);
  ctx.fill();
  roundedRect(ctx, cx - bodyW * 0.32, cy + bodyH * 0.08, bodyW * 0.64, bodyH * 0.16, radius * 0.35);
  ctx.fill();
  ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
  roundedRect(ctx, cx - bodyW * 0.18, cy - bodyH * 0.01, bodyW * 0.36, bodyH * 0.08, radius * 0.3);
  ctx.fill();
  // Headlights.
  ctx.fillStyle = "#fff6d0";
  roundedRect(ctx, cx - bodyW * 0.38, cy - bodyH * 0.39, bodyW * 0.18, bodyH * 0.05, 1);
  ctx.fill();
  roundedRect(ctx, cx + bodyW * 0.2, cy - bodyH * 0.39, bodyW * 0.18, bodyH * 0.05, 1);
  ctx.fill();
  return ctx.getImageData(0, 0, size, size);
}

export function createLiveMap(container: HTMLElement, options: MapViewOptions = {}): LiveMapController {
  // Vite emits the MapLibre worker as a separate asset. Point MapLibre at that
  // URL so tile decoding works in the built bundle (and in dev).
  setWorkerUrl(mapLibreWorkerUrl);
  const cfg = contract;
  const sim = createSimulation();
  const state: MapViewState = {
    paused: options.paused ?? false,
    speedScale: options.speedScale ?? cfg.simulation.defaultSpeedScale,
    selectedCarId: options.selectedCarId ?? cfg.simulation.selectedCarId,
    follow: options.follow ?? false,
  };

  // One reusable FeatureCollection: 1,000 features created once, mutated in place.
  const features: CarFeature[] = Array.from({ length: sim.carCount }, (_, index) => ({
    type: "Feature",
    properties: { id: sim.ids[index], band: sim.bands[index], selected: false, heading: 0 },
    geometry: { type: "Point", coordinates: [sim.positions[index * 2], sim.positions[index * 2 + 1]] },
  }));
  const collection: CarCollection = { type: "FeatureCollection", features };
  // One feature holds the selected driver's self-reported destination, if any.
  const destinationCollection: DestinationCollection = { type: "FeatureCollection", features: [] };

  // Fill the initial feature values from the simulated positions.
  for (let i = 0; i < sim.carCount; i += 1) {
    const feature = features[i];
    feature.properties.band = sim.bands[i];
    feature.properties.selected = sim.ids[i] === state.selectedCarId;
    feature.properties.heading = sim.headings[i];
    feature.geometry.coordinates[0] = sim.positions[i * 2];
    feature.geometry.coordinates[1] = sim.positions[i * 2 + 1];
  }

  const map = new MapLibreMap({
    container,
    style: cfg.provider.styleUrl,
    center: cfg.view.center,
    zoom: cfg.view.zoom,
    minZoom: cfg.view.minZoom,
    maxZoom: cfg.view.maxZoom,
    pitch: cfg.view.pitch,
    bearing: cfg.view.bearing,
    attributionControl: false,
  });
  map.addControl(new NavigationControl({ visualizePitch: false }), "top-right");
  map.addControl(
    new AttributionControl({ compact: true, customAttribution: cfg.provider.attribution }),
    "bottom-right",
  );

  let loaded = false;
  let visible = true;
  let pageVisible = typeof document === "undefined" ? true : document.visibilityState !== "hidden";
  let destroyed = false;
  let lastRender = 0;
  let source: GeoJSONSource | null = null;
  const minUpdateMs = 1000 / cfg.rendering.maxUpdateHz;

  // Uber-style driver card that stays above the selected car on the map.
  const popupEl = document.createElement("div");
  popupEl.className = "map-car-popup";
  popupEl.id = "map-car-popup";
  const popup = new Popup({
    closeButton: false,
    closeOnClick: false,
    offset: [0, -10],
    className: "map-car-popup-wrap",
    maxWidth: "270px",
  });
  let popupCarId = "";
  // Clicking the selected car again closes the popup until a car is clicked again.
  let popupOpen = true;
  // A popup fades out over 5 s after it opens if no car is clicked again.
  let popupOpenedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
  let popupRaf = 0;

  function popupAutoAlpha(): number {
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    return Math.max(0, Math.min(1, 1 - (now - popupOpenedAt) / POPUP_FADE_MS));
  }

  function stopPopupTicker(): void {
    if (popupRaf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(popupRaf);
    popupRaf = 0;
  }

  function startPopupTicker(): void {
    if (popupRaf || typeof requestAnimationFrame !== "function") return;
    const step = () => {
      popupRaf = 0;
      if (destroyed || !popupOpen || !popupCarId) return;
      fadePopup();
      if (popupOpen && popupCarId) popupRaf = requestAnimationFrame(step);
    };
    popupRaf = requestAnimationFrame(step);
  }

  function openPopup(): void {
    popupOpen = true;
    popupOpenedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
  }

  function fillPopup(driver: DriverProfile): void {
    popupEl.replaceChildren();
    const head = document.createElement("p");
    head.className = "map-popup-head";
    const name = document.createElement("strong");
    name.textContent = driver.name;
    const rating = document.createElement("span");
    rating.textContent = `★ ${driver.rating.toFixed(2)}`;
    head.append(name, rating);
    const vehicle = document.createElement("p");
    vehicle.className = "map-popup-vehicle";
    vehicle.textContent = `${driver.vehicle} · ${driver.trips.toLocaleString("en-US")} trips`;
    popupEl.append(head, vehicle);
    const destination = document.createElement("p");
    if (driver.destination) {
      destination.className = "map-popup-dest";
      destination.textContent = `Heading to ${driver.destination.name}`;
      const address = document.createElement("p");
      address.className = "map-popup-address";
      address.textContent = driver.destination.address;
      popupEl.append(destination, address);
    } else {
      destination.className = "map-popup-dest map-popup-dest--none";
      destination.textContent = "No destination reported";
      popupEl.append(destination);
    }
  }

  function updatePopup(): void {
    if (destroyed) return;
    container.dataset.mapPopup = popupOpen ? "open" : "closed";
    const driver = driverForCar(state.selectedCarId);
    if (!driver || !popupOpen) {
      popup.remove();
      popupCarId = "";
      stopPopupTicker();
      return;
    }
    if (popupCarId !== driver.carId) {
      popupCarId = driver.carId;
      fillPopup(driver);
      popup.setDOMContent(popupEl);
    }
    if (loaded && visible) {
      const index = carIndexFromId(state.selectedCarId, sim.carCount);
      if (index >= 0) popup.setLngLat([sim.positions[index * 2], sim.positions[index * 2 + 1]]).addTo(map);
      fadePopup();
      startPopupTicker();
    }
  }

  // Fade the popup as the car nears the edge of the map, so it disappears
  // gradually when the car moves out of focus. It also fades out over 5 s
  // after it opens if no car is clicked again.
  function fadePopup(): void {
    if (!popupCarId || !popupOpen || !loaded || !visible) return;
    const index = carIndexFromId(state.selectedCarId, sim.carCount);
    if (index < 0) return;
    const auto = popupAutoAlpha();
    if (auto <= 0) {
      popupOpen = false;
      updatePopup();
      return;
    }
    const point = map.project([sim.positions[index * 2], sim.positions[index * 2 + 1]]);
    const width = map.getContainer().clientWidth;
    const height = map.getContainer().clientHeight;
    if (width <= 0 || height <= 0) return;
    const edge = Math.min(point.x, width - point.x, point.y, height - point.y);
    const edgeAlpha = Math.max(0, Math.min(1, (edge - 40) / 80));
    const alpha = Math.min(edgeAlpha, auto);
    // Fade the MapLibre wrapper so the popup background fades with the text.
    const wrap = popupEl.closest(".maplibregl-popup") as HTMLElement | null;
    const target = wrap ?? popupEl;
    target.style.opacity = alpha.toFixed(3);
    target.style.pointerEvents = alpha < 0.05 ? "none" : "";
  }

  function movePopup(): void {
    if (!popupCarId || !popupOpen || !loaded || !visible) return;
    const index = carIndexFromId(state.selectedCarId, sim.carCount);
    if (index < 0) return;
    popup.setLngLat([sim.positions[index * 2], sim.positions[index * 2 + 1]]);
    fadePopup();
  }

  // Keep the fade in step when the user pans or zooms, even while paused.
  map.on("move", fadePopup);
  map.on("resize", fadePopup);

  function applyLoopState(): void {
    if (!runtime || destroyed) return;
    runtime.pause(state.paused || !visible || !pageVisible);
  }

  function updateFollow(): void {
    if (!state.follow || !loaded || !visible) return;
    const index = carIndexFromId(state.selectedCarId, sim.carCount);
    if (index < 0) return;
    map.jumpTo({
      center: [sim.positions[index * 2], sim.positions[index * 2 + 1]],
      zoom: Math.max(map.getZoom(), FOLLOW_ZOOM),
    });
  }

  function updateDestination(): void {
    const destination = driverForCar(state.selectedCarId)?.destination ?? null;
    destinationCollection.features.length = 0;
    if (destination) {
      destinationCollection.features.push({
        type: "Feature",
        properties: { name: destination.name },
        geometry: { type: "Point", coordinates: [destination.lng, destination.lat] },
      });
    }
    if (loaded) {
      const destinationSource = map.getSource("destination") as GeoJSONSource | undefined;
      destinationSource?.setData(destinationCollection as unknown as GeoJSON.FeatureCollection);
    }
    container.dataset.mapDestination = destination ? `${destination.name}|${destination.lng},${destination.lat}` : "";
    container.dataset.mapSelected = state.selectedCarId;
    updatePopup();
  }

  function renderFrame(): void {
    if (!loaded || !source || destroyed || !visible) return;
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (now - lastRender < minUpdateMs - 1.5) return;
    lastRender = now;
    for (let i = 0; i < sim.carCount; i += 1) {
      const feature = features[i];
      feature.properties.band = sim.bands[i];
      feature.properties.selected = sim.ids[i] === state.selectedCarId;
      feature.properties.heading = sim.headings[i];
      feature.geometry.coordinates[0] = sim.positions[i * 2];
      feature.geometry.coordinates[1] = sim.positions[i * 2 + 1];
    }
    // Reuse the same collection object; MapLibre reads it into the source.
    source.setData(collection as unknown as GeoJSON.FeatureCollection);
    // Small read-only telemetry for checks and diagnostics (not used for logic).
    container.dataset.mapTick = String(sim.tickCount);
    container.dataset.mapSample = `${sim.positions[0].toFixed(6)},${sim.positions[1].toFixed(6)}`;
    movePopup();
    updateFollow();
  }

  const runtime: SimulationRuntime = createSimulationRuntime(sim, {
    tickHz: cfg.simulation.tickHz,
    onTick: () => renderFrame(),
  });

  function installLayers(): void {
    if (loaded || destroyed) return;
    map.addSource("cars", { type: "geojson", data: collection as unknown as GeoJSON.FeatureCollection });
    const added = map.getSource("cars") as GeoJSONSource | undefined;
    source = added ?? (map.getSource("cars") as GeoJSONSource);
    // Top-down car icons, rotated by heading like a ride-hailing map.
    map.addImage("car-fast", createCarImage(cfg.colors.fast, 24, false));
    map.addImage("car-medium", createCarImage(cfg.colors.medium, 24, false));
    map.addImage("car-slow", createCarImage(cfg.colors.slow, 24, false));
    map.addImage("car-selected", createCarImage(cfg.colors.selected, 34, true));
    map.addLayer({
      id: "cars-symbol",
      type: "symbol",
      source: "cars",
      layout: {
        "icon-image": [
          "case",
          ["==", ["get", "selected"], true],
          "car-selected",
          ["match", ["get", "band"], "fast", "car-fast", "medium", "car-medium", "car-slow"],
        ],
        "icon-rotate": ["get", "heading"],
        "icon-rotation-alignment": "map",
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
        "icon-size": ["interpolate", ["linear"], ["zoom"], 12, 0.5, 13.1, 0.64, 15, 0.88, 17, 1.15],
      },
    });
    map.addSource("destination", {
      type: "geojson",
      data: destinationCollection as unknown as GeoJSON.FeatureCollection,
    });
    map.addLayer({
      id: "destination-circle",
      type: "circle",
      source: "destination",
      paint: {
        "circle-radius": 7,
        "circle-color": DESTINATION_COLOR,
        "circle-stroke-color": cfg.colors.stroke,
        "circle-stroke-width": 2,
      },
    });
    map.addLayer({
      id: "destination-label",
      type: "symbol",
      source: "destination",
      layout: {
        "text-field": ["get", "name"],
        "text-font": ["Noto Sans Regular"],
        "text-size": 12,
        "text-offset": [0, 1.3],
        "text-anchor": "top",
        "text-allow-overlap": true,
      },
      paint: {
        "text-color": DESTINATION_COLOR,
        "text-halo-color": "#ffffff",
        "text-halo-width": 1.5,
      },
    });
    loaded = true;
    updateDestination();
    renderFrame();
    updateFollow();
    runtime.start();
    applyLoopState();
  }

  const onLoad = () => installLayers();
  map.on("load", onLoad);

  const onCarEnter = () => {
    map.getCanvas().style.cursor = "pointer";
  };
  const onCarLeave = () => {
    map.getCanvas().style.cursor = "";
  };
  map.on("mouseenter", "cars-symbol", onCarEnter);
  map.on("mouseleave", "cars-symbol", onCarLeave);

  const onClick = (event: MapMouseEvent) => {
    if (!loaded || !map.getLayer("cars-symbol")) return;
    // Car icons are small, so accept a click a few pixels around the pointer.
    const pad = CLICK_PAD_PX;
    const box: [[number, number], [number, number]] = [
      [event.point.x - pad, event.point.y - pad],
      [event.point.x + pad, event.point.y + pad],
    ];
    const hits = map.queryRenderedFeatures(box, { layers: ["cars-symbol"] });
    const id = hits.length ? String((hits[0].properties as { id?: string } | null)?.id ?? "") : "";
    if (!id) return;
    // Clicking the same car again closes its popup; after it fades out,
    // clicking the same car opens it again.
    if (id === state.selectedCarId && popupOpen) {
      popupOpen = false;
      updateDestination();
      return;
    }
    selectCar(id, { notify: true });
  };
  map.on("click", onClick);

  const onVisibility = () => {
    pageVisible = document.visibilityState !== "hidden";
    if (visible && pageVisible) map.resize();
    applyLoopState();
  };
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisibility);

  function selectCar(carId: string, selectOptions: { notify?: boolean } = {}): void {
    const index = carIndexFromId(carId, sim.carCount);
    if (index < 0) return;
    state.selectedCarId = sim.ids[index];
    openPopup();
    updateDestination();
    if (loaded) renderFrame();
    if (selectOptions.notify) options.onSelect?.(state.selectedCarId);
  }

  return {
    map,
    container,
    simulation: sim,
    setState(partial: Partial<MapViewState>) {
      if (typeof partial.paused === "boolean") state.paused = partial.paused;
      if (typeof partial.speedScale === "number" && Number.isFinite(partial.speedScale) && partial.speedScale > 0) {
        state.speedScale = partial.speedScale;
        runtime.setSpeedScale(partial.speedScale);
      }
      if (typeof partial.selectedCarId === "string") {
        const index = carIndexFromId(partial.selectedCarId, sim.carCount);
        if (index >= 0 && sim.ids[index] !== state.selectedCarId) {
          state.selectedCarId = sim.ids[index];
          openPopup();
        }
      }
      if (typeof partial.follow === "boolean") state.follow = partial.follow;
      applyLoopState();
      updateDestination();
      renderFrame();
      updateFollow();
    },
    getState() {
      return { ...state };
    },
    selectCar,
    setVisible(next: boolean) {
      visible = next;
      if (visible) {
        map.resize();
        updatePopup();
        renderFrame();
        updateFollow();
      } else {
        popup.remove();
        stopPopupTicker();
      }
      applyLoopState();
    },
    resize() {
      map.resize();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      runtime.stop();
      stopPopupTicker();
      popup.remove();
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisibility);
      map.off("load", onLoad);
      map.off("click", onClick);
      map.off("mouseenter", "cars-symbol", onCarEnter);
      map.off("mouseleave", "cars-symbol", onCarLeave);
      map.remove();
    },
  };
}
