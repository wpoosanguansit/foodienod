// Typed access to the shared map contract. Every platform reads the same file.
import contractJson from "../shared/contract.json" with { type: "json" };
import roadsJson from "../shared/roads.json" with { type: "json" };
import driversJson from "../shared/drivers.json" with { type: "json" };

export interface MapContract {
  version: number;
  name: string;
  city: string;
  provider: {
    map: string;
    tiles: string;
    styleUrl: string;
    attribution: string;
  };
  view: {
    center: [number, number];
    zoom: number;
    minZoom: number;
    maxZoom: number;
    pitch: number;
    bearing: number;
  };
  simulation: {
    carCount: number;
    tickHz: number;
    seed: number;
    speedMinMps: number;
    speedMaxMps: number;
    speedScales: number[];
    defaultSpeedScale: number;
    laneOffsetDegrees: number;
    minGapMeters: number;
    selectedCarId: string;
    prng: string;
  };
  colors: {
    fast: string;
    medium: string;
    slow: string;
    selected: string;
    stroke: string;
    background: string;
  };
  rendering: {
    circleRadiusPx: number;
    selectedRadiusPx: number;
    strokeWidthPx: number;
    maxUpdateHz: number;
    fastThresholdMps: number;
    slowThresholdMps: number;
  };
}

export interface RoadPoint {
  0: number;
  1: number;
}

export interface RoadData {
  id: string;
  name: string;
  points: [number, number][];
}

export interface RoadsData {
  version: number;
  city: string;
  note: string;
  bounds: { west: number; east: number; south: number; north: number };
  center: [number, number];
  roads: RoadData[];
}

export interface DriverDestination {
  name: string;
  address: string;
  lng: number;
  lat: number;
}

export interface DriverProfile {
  carId: string;
  name: string;
  vehicle: string;
  rating: number;
  trips: number;
  /** Self-reported destination, or null when the driver did not enter one. */
  destination: DriverDestination | null;
}

export interface DriversData {
  version: number;
  city: string;
  note: string;
  destinationCount: number;
  drivers: DriverProfile[];
}

export const contract = contractJson as MapContract;
export const roadsData = roadsJson as RoadsData;
export const driversData = driversJson as DriversData;

const driverByCarId = new Map(driversData.drivers.map((driver) => [driver.carId, driver]));

export function driverForCar(carId: string): DriverProfile | null {
  return driverByCarId.get(carId) ?? null;
}
export type SpeedBand = "fast" | "medium" | "slow";

export function speedBand(speedMps: number, rendering: MapContract["rendering"] = contract.rendering): SpeedBand {
  if (speedMps >= rendering.fastThresholdMps) return "fast";
  if (speedMps >= rendering.slowThresholdMps) return "medium";
  return "slow";
}

export function colorForSpeed(speedMps: number, palette: MapContract["colors"] = contract.colors): string {
  const band = speedBand(speedMps);
  return band === "fast" ? palette.fast : band === "medium" ? palette.medium : palette.slow;
}
