// MapLibre GL JS view for the live car map. One GeoJSON source and one circle
// layer hold all 1,000 cars; the source data object is reused on every tick.
import {
  AttributionControl,
  GeoJSONSource,
  Map as MapLibreMap,
  NavigationControl,
  setWorkerUrl,
  type MapMouseEvent,
} from "maplibre-gl";
import mapLibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { contract } from "./contract.ts";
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
  properties: { id: string; band: string; selected: boolean };
  geometry: { type: "Point"; coordinates: [number, number] };
}

interface CarCollection {
  type: "FeatureCollection";
  features: CarFeature[];
}

const FOLLOW_ZOOM = 15.2;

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
    properties: { id: sim.ids[index], band: sim.bands[index], selected: false },
    geometry: { type: "Point", coordinates: [sim.positions[index * 2], sim.positions[index * 2 + 1]] },
  }));
  const collection: CarCollection = { type: "FeatureCollection", features };

  // Fill the initial feature values from the simulated positions.
  for (let i = 0; i < sim.carCount; i += 1) {
    const feature = features[i];
    feature.properties.band = sim.bands[i];
    feature.properties.selected = sim.ids[i] === state.selectedCarId;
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

  function renderFrame(): void {
    if (!loaded || !source || destroyed || !visible) return;
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (now - lastRender < minUpdateMs - 1.5) return;
    lastRender = now;
    for (let i = 0; i < sim.carCount; i += 1) {
      const feature = features[i];
      feature.properties.band = sim.bands[i];
      feature.properties.selected = sim.ids[i] === state.selectedCarId;
      feature.geometry.coordinates[0] = sim.positions[i * 2];
      feature.geometry.coordinates[1] = sim.positions[i * 2 + 1];
    }
    // Reuse the same collection object; MapLibre reads it into the source.
    source.setData(collection as unknown as GeoJSON.FeatureCollection);
    // Small read-only telemetry for checks and diagnostics (not used for logic).
    container.dataset.mapTick = String(sim.tickCount);
    container.dataset.mapSample = `${sim.positions[0].toFixed(6)},${sim.positions[1].toFixed(6)}`;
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
    map.addLayer({
      id: "cars-circle",
      type: "circle",
      source: "cars",
      paint: {
        "circle-color": [
          "case",
          ["==", ["get", "selected"], true],
          cfg.colors.selected,
          ["match", ["get", "band"], "fast", cfg.colors.fast, "medium", cfg.colors.medium, cfg.colors.slow],
        ],
        "circle-radius": [
          "case",
          ["==", ["get", "selected"], true],
          cfg.rendering.selectedRadiusPx,
          cfg.rendering.circleRadiusPx,
        ],
        "circle-stroke-color": cfg.colors.stroke,
        "circle-stroke-width": cfg.rendering.strokeWidthPx,
        "circle-opacity": 0.95,
      },
    });
    loaded = true;
    renderFrame();
    updateFollow();
    runtime.start();
    applyLoopState();
  }

  const onLoad = () => installLayers();
  map.on("load", onLoad);

  const onClick = (event: MapMouseEvent) => {
    if (!loaded || !map.getLayer("cars-circle")) return;
    const hits = map.queryRenderedFeatures(event.point, { layers: ["cars-circle"] });
    const id = hits.length ? String((hits[0].properties as { id?: string } | null)?.id ?? "") : "";
    if (!id) return;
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
        if (index >= 0) state.selectedCarId = sim.ids[index];
      }
      if (typeof partial.follow === "boolean") state.follow = partial.follow;
      applyLoopState();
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
        renderFrame();
        updateFollow();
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
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisibility);
      map.off("load", onLoad);
      map.off("click", onClick);
      map.remove();
    },
  };
}
