// Tests for the web live car map: shared contract, deterministic simulation,
// Effect runtime, htmx controls, and page integration.
import test from "node:test";
import assert from "node:assert/strict";
import contractJson from "../components/map/shared/contract.json" with { type: "json" };
import roadsJson from "../components/map/shared/roads.json" with { type: "json" };
import { buildRoadNetwork, pickRoadIndex, sampleRoad, positionOnRoad } from "../components/map/web/roads.ts";
import {
  colorForSpeed,
  createSimulation,
  mulberry32,
  speedBand,
  stepSimulation,
} from "../components/map/web/simulation.ts";
import { createSimulationRuntime } from "../components/map/web/effect-runtime.ts";
import {
  applyMapFollow,
  applyMapPause,
  applyMapSelect,
  applyMapSpeed,
  createState,
} from "../src/state.js";
import { APP_SECTION_IDS, MAP_SECTION_ID, resolveSection } from "../src/logic.js";
import { SECTION_TABS, mapControlsHtml, mapSection, renderApp } from "../server/render.js";

test("shared contract and roads data match the plan", () => {
  assert.equal(contractJson.provider.styleUrl, "https://tiles.openfreemap.org/styles/liberty");
  assert.equal(contractJson.simulation.carCount, 1000);
  assert.equal(contractJson.simulation.tickHz, 20);
  assert.equal(contractJson.simulation.seed, 20261227);
  assert.deepEqual(contractJson.simulation.speedScales, [0.5, 1, 2, 4]);

  assert.equal(roadsJson.roads.length, 67);
  const points = roadsJson.roads.reduce((sum, road) => sum + road.points.length, 0);
  assert.equal(points, 646);
  const network = buildRoadNetwork();
  assert.ok(network.totalLength > 150000 && network.totalLength < 250000, `total length ${network.totalLength}`);
  for (const road of roadsJson.roads) {
    assert.ok(road.points.length >= 2);
    for (const point of road.points) {
      assert.equal(point.length, 2);
      assert.ok(point[0] >= roadsJson.bounds.west - 0.001 && point[0] <= roadsJson.bounds.east + 0.001);
      assert.ok(point[1] >= roadsJson.bounds.south - 0.001 && point[1] <= roadsJson.bounds.north + 0.001);
    }
  }
});

test("mulberry32 is deterministic and stays in [0, 1)", () => {
  const a = mulberry32(20261227);
  const b = mulberry32(20261227);
  for (let i = 0; i < 5; i += 1) {
    const value = a();
    assert.equal(value, b());
    assert.ok(value >= 0 && value < 1);
  }
});

test("road picking is bounded and sampling keeps the bearing", () => {
  const network = buildRoadNetwork();
  assert.equal(pickRoadIndex(network, 0), 0);
  assert.equal(pickRoadIndex(network, 0.999999), network.roads.length - 1);
  const road = 0;
  const mid = sampleRoad(network, road, network.lengths[road] / 2);
  assert.ok(Number.isFinite(mid.lng) && Number.isFinite(mid.lat));
  assert.ok(mid.bearingDeg >= 0 && mid.bearingDeg < 360);
  const forward = positionOnRoad(network, road, network.lengths[road] / 2, 1, 0.00004, 1);
  const reverse = positionOnRoad(network, road, network.lengths[road] / 2, -1, 0.00004, 1);
  const headingDiff = Math.abs(((forward.headingDeg - reverse.headingDeg + 360) % 360) - 180);
  assert.ok(headingDiff < 0.001, `heading diff ${headingDiff}`);
});

test("simulation has 1,000 cars with contract ids and is deterministic", () => {
  const first = createSimulation();
  const second = createSimulation();
  assert.equal(first.carCount, 1000);
  assert.equal(first.ids[0], "car-0001");
  assert.equal(first.ids[999], "car-1000");
  assert.deepEqual(Array.from(first.positions), Array.from(second.positions));
  assert.deepEqual(Array.from(first.roadIndex), Array.from(second.roadIndex));
  assert.deepEqual(Array.from(first.direction), Array.from(second.direction));
  for (let i = 0; i < 40; i += 1) {
    stepSimulation(first, { speedScale: 4 });
    stepSimulation(second, { speedScale: 4 });
  }
  assert.deepEqual(Array.from(first.positions), Array.from(second.positions));
  assert.deepEqual(Array.from(first.roadIndex), Array.from(second.roadIndex));
  assert.deepEqual(Array.from(first.speedMps), Array.from(second.speedMps));
});

test("cars stay on the road network and in bounds across many ticks", () => {
  const sim = createSimulation();
  const bounds = sim.network.bounds;
  for (let tick = 0; tick < 400; tick += 1) {
    stepSimulation(sim, { speedScale: 4 });
  }
  assert.equal(sim.carCount, 1000);
  assert.equal(sim.roadIndex.length, 1000);
  for (let i = 0; i < sim.carCount; i += 1) {
    const lng = sim.positions[i * 2];
    const lat = sim.positions[i * 2 + 1];
    assert.ok(Number.isFinite(lng) && Number.isFinite(lat));
    assert.ok(lng >= bounds.west - 0.002 && lng <= bounds.east + 0.002, `lng ${lng} car ${i}`);
    assert.ok(lat >= bounds.south - 0.002 && lat <= bounds.north + 0.002, `lat ${lat} car ${i}`);
    const road = sim.roadIndex[i];
    assert.ok(road >= 0 && road < sim.network.roads.length);
    assert.ok(sim.distanceM[i] >= -0.001 && sim.distanceM[i] <= sim.network.lengths[road] + 0.001);
    assert.ok(sim.speedMps[i] >= 6 && sim.speedMps[i] <= 15);
  }
});

test("respawn keeps 1,000 cars and faster speed scale moves more", () => {
  const slow = createSimulation();
  const fast = createSimulation();
  const slowStart = Array.from(slow.positions);
  const fastStart = Array.from(fast.positions);
  let respawns = 0;
  for (let i = 0; i < 300; i += 1) {
    respawns += stepSimulation(slow, { speedScale: 1 });
    stepSimulation(fast, { speedScale: 4 });
  }
  assert.equal(slow.carCount, 1000);
  assert.equal(fast.carCount, 1000);
  assert.ok(respawns > 0, "cars should respawn over 300 ticks");
  const displacement = (sim: ReturnType<typeof createSimulation>, start: number[]) => {
    let total = 0;
    for (let i = 0; i < sim.carCount; i += 1) {
      total += Math.hypot(sim.positions[i * 2] - start[i * 2], sim.positions[i * 2 + 1] - start[i * 2 + 1]);
    }
    return total;
  };
  // Most cars do not respawn in 300 ticks, so the 4x run travels farther.
  assert.ok(displacement(fast, fastStart) > displacement(slow, slowStart));
});

test("one tick never moves a car more than one tick of distance", () => {
  const base = createSimulation();
  const capped = createSimulation();
  stepSimulation(base, { speedScale: 4, dtFactor: 1 });
  stepSimulation(capped, { speedScale: 4, dtFactor: 50 });
  assert.deepEqual(Array.from(base.positions), Array.from(capped.positions));

  const sim = createSimulation();
  const before = Array.from(sim.positions);
  const roadsBefore = Array.from(sim.roadIndex);
  stepSimulation(sim, { speedScale: 4, dtFactor: 1 });
  // Max speed is 15 m/s, scale 4, tick 20 Hz => 3 m. Lane offset is tiny.
  const maxDeg = 3.5 / 110570; // ~0.000032 degrees
  for (let i = 0; i < sim.carCount; i += 1) {
    if (sim.roadIndex[i] !== roadsBefore[i]) {
      // Respawned cars start on a new road; skip their jump.
      continue;
    }
    const dlng = Math.abs(sim.positions[i * 2] - before[i * 2]);
    const dlat = Math.abs(sim.positions[i * 2 + 1] - before[i * 2 + 1]);
    assert.ok(dlng <= maxDeg * 2 && dlat <= maxDeg * 2, `car ${i} jumped ${dlng}, ${dlat}`);
  }
});

test("speed bands and colors follow the contract thresholds", () => {
  assert.equal(speedBand(12), "fast");
  assert.equal(speedBand(11.99), "medium");
  assert.equal(speedBand(8), "medium");
  assert.equal(speedBand(7.99), "slow");
  assert.equal(colorForSpeed(13), contractJson.colors.fast);
  assert.equal(colorForSpeed(9), contractJson.colors.medium);
  assert.equal(colorForSpeed(6), contractJson.colors.slow);
});

test("Effect runtime ticks, pauses, and stops", async () => {
  const sim = createSimulation();
  const runtime = createSimulationRuntime(sim, { onTick: () => {} });
  runtime.start();
  runtime.setSpeedScale(2);
  await new Promise((resolve) => setTimeout(resolve, 130));
  assert.ok(sim.tickCount >= 1, `expected ticks, got ${sim.tickCount}`);
  runtime.pause(true);
  const pausedAt = sim.tickCount;
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(sim.tickCount, pausedAt);
  runtime.pause(false);
  await new Promise((resolve) => setTimeout(resolve, 110));
  assert.ok(sim.tickCount > pausedAt);
  runtime.stop();
  const stoppedAt = sim.tickCount;
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(sim.tickCount, stoppedAt);
  assert.equal(runtime.isRunning(), false);
});

test("map state transitions clamp speed and car ids", () => {
  const state = createState();
  assert.equal(state.mapPaused, false);
  assert.equal(state.mapSpeedScale, 1);
  assert.equal(state.mapSelectedCar, "car-0001");
  assert.equal(state.mapFollow, false);

  applyMapPause(state);
  assert.equal(state.mapPaused, true);
  applyMapPause(state);
  assert.equal(state.mapPaused, false);

  applyMapSpeed(state, 4);
  assert.equal(state.mapSpeedScale, 4);
  applyMapSpeed(state, 3);
  assert.equal(state.mapSpeedScale, 4);
  applyMapSpeed(state, 0.5);
  assert.equal(state.mapSpeedScale, 0.5);

  applyMapSelect(state, "car-0500");
  assert.equal(state.mapSelectedCar, "car-0500");
  applyMapSelect(state, "car-9999");
  assert.equal(state.mapSelectedCar, "car-0500");
  applyMapSelect(state, "truck");
  assert.equal(state.mapSelectedCar, "car-0500");

  applyMapFollow(state);
  assert.equal(state.mapFollow, true);
  applyMapFollow(state);
  assert.equal(state.mapFollow, false);
});

test("map tab and htmx controls render in the app shell", () => {
  assert.ok(SECTION_TABS.some((tab) => tab.id === MAP_SECTION_ID && tab.label === "Live map"));
  assert.ok(APP_SECTION_IDS.includes("map"));
  assert.equal(resolveSection("#map", APP_SECTION_IDS), "map");

  const state = createState();
  const controls = mapControlsHtml(state);
  assert.match(controls, /id="map-controls"/);
  assert.match(controls, /hx-post="\/htmx\/map-pause"/);
  assert.match(controls, /hx-post="\/htmx\/map-follow"/);
  assert.match(controls, /hx-post="\/htmx\/map-select"/);
  for (const scale of [0.5, 1, 2, 4]) {
    assert.match(controls, new RegExp(`data-map-speed="${scale}"`));
  }

  state.mapPaused = true;
  state.mapSpeedScale = 2;
  state.mapSelectedCar = "car-0042";
  state.mapFollow = true;
  const updated = mapControlsHtml(state);
  assert.match(updated, /data-paused="true"/);
  assert.match(updated, /data-speed="2"/);
  assert.match(updated, /data-selected="car-0042"/);
  assert.match(updated, /data-follow="true"/);
  assert.match(updated, /Resume/);

  const section = mapSection(state);
  assert.match(section, /id="map"/);
  assert.match(section, /id="map-canvas"/);

  const app = renderApp(state);
  assert.match(app, /id="tab-map"/);
  assert.match(app, /id="map"/);
  assert.match(app, /Live map/);
});
