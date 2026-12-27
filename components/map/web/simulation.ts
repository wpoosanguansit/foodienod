// Deterministic 1,000-car simulation shared by the browser map and tests.
// Positions live in flat typed arrays and are reused every tick.
import { contract, speedBand, colorForSpeed, type MapContract, type SpeedBand } from "./contract.ts";
import { buildRoadNetwork, pickRoadIndex, positionOnRoad, type RoadNetwork } from "./roads.ts";

export interface Simulation {
  network: RoadNetwork;
  contract: MapContract;
  carCount: number;
  ids: string[];
  roadIndex: Int32Array;
  direction: Int8Array;
  distanceM: Float64Array;
  speedMps: Float64Array;
  /** Flat [lng, lat] per car, length carCount * 2. */
  positions: Float64Array;
  headings: Float32Array;
  bands: SpeedBand[];
  tickCount: number;
  random: Random;
}

export type Random = () => number;

/** Seeded PRNG from the shared contract. */
export function mulberry32(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
    t = (t ^ ((t + Math.imul(t ^ (t >>> 7), t | 61)) >>> 0)) >>> 0;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function carId(index: number): string {
  return `car-${String(index + 1).padStart(4, "0")}`;
}

export function carIndexFromId(id: string, carCount: number = contract.simulation.carCount): number {
  const match = /^car-(\d{4})$/.exec(String(id ?? "").trim().toLowerCase());
  if (!match) return -1;
  const index = Number(match[1]) - 1;
  return index >= 0 && index < carCount ? index : -1;
}

export function createSimulation(options: { network?: RoadNetwork; contract?: MapContract } = {}): Simulation {
  const cfg = options.contract ?? contract;
  const network = options.network ?? buildRoadNetwork();
  const carCount = cfg.simulation.carCount;
  const rng = mulberry32(cfg.simulation.seed);
  const sim: Simulation = {
    network,
    contract: cfg,
    carCount,
    ids: Array.from({ length: carCount }, (_, index) => carId(index)),
    roadIndex: new Int32Array(carCount),
    direction: new Int8Array(carCount),
    distanceM: new Float64Array(carCount),
    speedMps: new Float64Array(carCount),
    positions: new Float64Array(carCount * 2),
    headings: new Float32Array(carCount),
    bands: new Array<SpeedBand>(carCount),
    tickCount: 0,
    random: rng,
  };
  const minSpeed = cfg.simulation.speedMinMps;
  const maxSpeed = cfg.simulation.speedMaxMps;
  for (let i = 0; i < carCount; i += 1) {
    const road = pickRoadIndex(network, rng());
    sim.roadIndex[i] = road;
    sim.direction[i] = rng() < 0.5 ? -1 : 1;
    sim.distanceM[i] = rng() * network.lengths[road];
    sim.speedMps[i] = minSpeed + rng() * (maxSpeed - minSpeed);
  }
  enforceMinGaps(sim);
  updatePositions(sim);
  return sim;
}

function writeCarPosition(sim: Simulation, index: number): void {
  const cfg = sim.contract;
  // Right-hand traffic: every car drives on the right of its own heading, so
  // opposite directions on the same road use opposite lanes.
  const side = 1;
  const point = positionOnRoad(
    sim.network,
    sim.roadIndex[index],
    sim.distanceM[index],
    sim.direction[index],
    cfg.simulation.laneOffsetDegrees,
    side,
  );
  sim.positions[index * 2] = point.lng;
  sim.positions[index * 2 + 1] = point.lat;
  sim.headings[index] = point.headingDeg;
  sim.bands[index] = speedBand(sim.speedMps[index], cfg.rendering);
}

export function updatePositions(sim: Simulation): void {
  for (let i = 0; i < sim.carCount; i += 1) writeCarPosition(sim, i);
}

/**
 * Keep a minimum gap between cars that share a road and direction, so cars
 * never overlap. A trailing car waits behind the car ahead (it does not pass
 * or change lanes). Cars travelling opposite ways use separate lanes.
 */
export function enforceMinGaps(sim: Simulation, previous?: Float64Array): void {
  const minGap = sim.contract.simulation.minGapMeters;
  if (!(minGap > 0)) return;
  const groups = new Map<number, number[]>();
  for (let i = 0; i < sim.carCount; i += 1) {
    const key = sim.roadIndex[i] * 2 + (sim.direction[i] > 0 ? 1 : 0);
    let group = groups.get(key);
    if (!group) {
      group = [];
      groups.set(key, group);
    }
    group.push(i);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    group.sort((a, b) => sim.distanceM[a] - sim.distanceM[b] || a - b);
    const direction = sim.direction[group[0]];
    const roadLength = sim.network.lengths[sim.roadIndex[group[0]]];
    if (direction > 0) {
      let limit = Infinity;
      for (let k = group.length - 1; k >= 0; k -= 1) {
        const i = group[k];
        const prev = previous && Number.isFinite(previous[i]) ? previous[i] : 0;
        if (sim.distanceM[i] > limit - minGap) sim.distanceM[i] = Math.max(prev, limit - minGap);
        limit = sim.distanceM[i];
      }
    } else {
      let limit = -Infinity;
      for (let k = 0; k < group.length; k += 1) {
        const i = group[k];
        const prev = previous && Number.isFinite(previous[i]) ? previous[i] : roadLength;
        if (sim.distanceM[i] < limit + minGap) sim.distanceM[i] = Math.min(prev, limit + minGap);
        limit = sim.distanceM[i];
      }
    }
  }
}

export interface StepOptions {
  speedScale?: number;
  /** Frame factor. Capped at 1 so a slow frame never jumps more than one tick. */
  dtFactor?: number;
}

/**
 * Advance the simulation by one tick. Returns the number of respawns.
 * `dt = (1 / tickHz) * speedScale * min(dtFactor, 1)`.
 */
export function stepSimulation(sim: Simulation, options: StepOptions = {}): number {
  const cfg = sim.contract;
  const speedScale = options.speedScale ?? cfg.simulation.defaultSpeedScale;
  const dtFactor = Math.min(1, Math.max(0, options.dtFactor ?? 1));
  const dt = (1 / cfg.simulation.tickHz) * speedScale * dtFactor;
  const minSpeed = cfg.simulation.speedMinMps;
  const maxSpeed = cfg.simulation.speedMaxMps;
  const network = sim.network;
  const rng = sim.random;
  let respawns = 0;
  const previous = sim.distanceM.slice();
  for (let i = 0; i < sim.carCount; i += 1) {
    const dir = sim.direction[i];
    const distance = sim.distanceM[i] + dir * sim.speedMps[i] * dt;
    const road = sim.roadIndex[i];
    const length = network.lengths[road];
    if (distance < 0 || distance > length) {
      // Respawn on a new length-weighted road at the matching end.
      const nextRoad = pickRoadIndex(network, rng());
      const newLength = network.lengths[nextRoad];
      sim.roadIndex[i] = nextRoad;
      sim.distanceM[i] = dir > 0 ? 0 : newLength;
      sim.speedMps[i] = minSpeed + rng() * (maxSpeed - minSpeed);
      previous[i] = Number.NaN;
      respawns += 1;
    } else {
      sim.distanceM[i] = distance;
    }
  }
  enforceMinGaps(sim, previous);
  updatePositions(sim);
  sim.tickCount += 1;
  return respawns;
}

export { speedBand, colorForSpeed };
