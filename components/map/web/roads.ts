// Street network geometry: lengths, weighted road choice, interpolation, and
// compass heading. Uses local equirectangular metres, as the shared README says.
import { roadsData, type RoadData, type RoadsData } from "./contract.ts";

export interface RoadNetwork {
  roads: RoadData[];
  lengths: Float64Array;
  /** Cumulative total length up to and including each road. */
  roadCumulative: Float64Array;
  /** Cumulative distance along each road point. */
  pointCumulative: number[][];
  totalLength: number;
  bounds: RoadsData["bounds"];
}

const METRES_PER_DEG_LAT = 110570;
const METRES_PER_DEG_LNG_EQ = 111320;

export function segmentLengthM(a: [number, number], b: [number, number]): number {
  const midLat = ((a[1] + b[1]) / 2) * (Math.PI / 180);
  const dx = (b[0] - a[0]) * METRES_PER_DEG_LNG_EQ * Math.cos(midLat);
  const dy = (b[1] - a[1]) * METRES_PER_DEG_LAT;
  return Math.hypot(dx, dy);
}

export function buildRoadNetwork(data: RoadsData = roadsData): RoadNetwork {
  const roads = data.roads;
  const lengths = new Float64Array(roads.length);
  const roadCumulative = new Float64Array(roads.length);
  const pointCumulative: number[][] = [];
  let total = 0;
  for (let r = 0; r < roads.length; r += 1) {
    const points = roads[r].points;
    const cum: number[] = [0];
    let length = 0;
    for (let i = 1; i < points.length; i += 1) {
      length += segmentLengthM(points[i - 1], points[i]);
      cum.push(length);
    }
    lengths[r] = length;
    pointCumulative.push(cum);
    total += length;
    roadCumulative[r] = total;
  }
  return {
    roads,
    lengths,
    roadCumulative,
    pointCumulative,
    totalLength: total,
    bounds: data.bounds,
  };
}

/** Pick a road with probability length / totalLength using a [0,1) rng. */
export function pickRoadIndex(network: RoadNetwork, random: number): number {
  const target = random * network.totalLength;
  const cumulative = network.roadCumulative;
  let lo = 0;
  let hi = cumulative.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (cumulative[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export interface RoadSample {
  lng: number;
  lat: number;
  bearingDeg: number;
}

/** Interpolate a point and the segment bearing (degrees clockwise from north). */
export function sampleRoad(network: RoadNetwork, roadIndex: number, distanceM: number): RoadSample {
  const road = network.roads[roadIndex];
  const points = road.points;
  const cum = network.pointCumulative[roadIndex];
  const length = network.lengths[roadIndex];
  const d = Math.min(Math.max(distanceM, 0), length);
  if (points.length === 1 || length <= 0) {
    return { lng: points[0][0], lat: points[0][1], bearingDeg: 0 };
  }
  let lo = 0;
  let hi = points.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >>> 1;
    if (cum[mid] <= d) lo = mid;
    else hi = mid;
  }
  const a = points[lo];
  const b = points[lo + 1];
  const segStart = cum[lo];
  const segLength = cum[lo + 1] - segStart;
  const t = segLength > 0 ? Math.min(1, Math.max(0, (d - segStart) / segLength)) : 0;
  const lng = a[0] + (b[0] - a[0]) * t;
  const lat = a[1] + (b[1] - a[1]) * t;
  const midLat = ((a[1] + b[1]) / 2) * (Math.PI / 180);
  const east = (b[0] - a[0]) * METRES_PER_DEG_LNG_EQ * Math.cos(midLat);
  const north = (b[1] - a[1]) * METRES_PER_DEG_LAT;
  const bearingDeg = ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360;
  return { lng, lat, bearingDeg };
}

export interface CarPosition {
  lng: number;
  lat: number;
  headingDeg: number;
}

/**
 * Position on a road with direction (+1/-1), travel heading, and a small
 * perpendicular lane offset (left or right by side +1/-1).
 */
export function positionOnRoad(
  network: RoadNetwork,
  roadIndex: number,
  distanceM: number,
  direction: number,
  laneOffsetDegrees: number,
  side: number,
): CarPosition {
  const sample = sampleRoad(network, roadIndex, distanceM);
  const headingDeg = direction < 0 ? (sample.bearingDeg + 180) % 360 : sample.bearingDeg;
  const theta = (headingDeg * Math.PI) / 180;
  // Right-hand perpendicular of the travel heading in the local tangent plane.
  const east = laneOffsetDegrees * side * Math.cos(theta);
  const north = -laneOffsetDegrees * side * Math.sin(theta);
  const latRad = (sample.lat * Math.PI) / 180;
  const lng = sample.lng + east / Math.max(0.01, Math.cos(latRad));
  const lat = sample.lat + north;
  return { lng, lat, headingDeg };
}
