# Shared map contract

This folder defines the data that every Foodienod live-car map uses: the web
component (`components/map/web`), the Android component
(`components/map/mobile/android`), and the iOS component
(`components/map/mobile/ios`).

## Files

- `contract.json` — visual and simulation constants.
- `roads.json` — 91 roads over downtown San Francisco (964 points, 244 km).
  Each point is `[longitude, latitude]`.
- `generate-roads.mjs` — rebuilds `roads.json` (`node components/map/shared/generate-roads.mjs`).

## Map

- Renderer: MapLibre (GL JS on web, Android SDK on Android, Native on iOS).
- Tiles and style: OpenFreeMap, style URL `https://tiles.openfreemap.org/styles/liberty`.
- Attribution: `OpenFreeMap © OpenMapTiles Data from OpenStreetMap`.

## Simulation

Constants come from `contract.json`:

- 1,000 cars, ids `car-0001` to `car-1000`.
- Tick rate 20 Hz (50 ms). Speed scales: 0.5, 1, 2, 4.
- PRNG: `mulberry32(seed)` with seed `20261227`:

```text
state = seed
next():
  state = (state + 0x6D2B79F5) mod 2^32
  t = state
  t = (t XOR (t >>> 15)) * (t OR 1) mod 2^32
  t = t XOR (t + ((t XOR (t >>> 7)) * (t OR 61) mod 2^32)) mod 2^32
  return ((t XOR (t >>> 14)) mod 2^32) / 2^32
```

### State per car

- `id`: `car-0001` … `car-1000`
- `roadIndex`: index into `roads.json`
- `direction`: `+1` or `-1`
- `distanceM`: metres along the polyline from its first point
- `speedMps`: 6.0–15.0

### Initialisation

Build a cumulative road-length table in metres (haversine or local
equirectangular metres; local metres are enough: `dx = dLng * 111320 * cos(midLat)`,
`dy = dLat * 110570`). For each car, in id order:

1. Pick a road with probability `length / totalLength` using `next()`.
2. `direction = next() < 0.5 ? -1 : 1`.
3. `distanceM = next() * roadLength`.
4. `speedMps = min + next() * (max - min)`.

### Tick

`dt = (1 / tickHz) * speedScale` seconds.

1. `distanceM += direction * speedMps * dt`.
2. If `distanceM < 0` or `distanceM > roadLength`: respawn. Pick a new
   length-weighted road, keep the same direction, start at distance 0 for
   `+1` or at `roadLength` for `-1`, and pick a new speed.
3. Convert `distanceM` to `[lng, lat]` by linear interpolation on the road
   polyline.
4. Heading is the compass bearing of the current segment (degrees clockwise
   from north), reversed when `direction = -1`.
5. Lane offset: move the point perpendicular to the heading by
   `laneOffsetDegrees`, alternating left/right by car index parity.

### Speed bands and colors

- Fast: `speedMps >= 12` → `colors.fast`.
- Medium: `8 <= speedMps < 12` → `colors.medium`.
- Slow: `speedMps < 8` → `colors.slow`.
- Selected car: `colors.selected`, radius `selectedRadiusPx`; other cars
  `circleRadiusPx`. White stroke `strokeWidthPx`.

### Rendering

- Update the GeoJSON source at most `maxUpdateHz` (20 Hz). Use one source and
  one circle layer for all 1,000 cars.
- Keep positions in a flat typed array (`Float64Array` / `DoubleArray`) and
  reuse buffers. Do not create map layers or sources per frame.
- Pause the ticker when the map is not visible.
- On selection, keep the simulation running and highlight the one car. Follow
  mode moves the camera to that car at a steady zoom.
